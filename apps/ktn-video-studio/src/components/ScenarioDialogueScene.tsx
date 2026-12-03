import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { AlertTriangle, Bot, CheckCircle2, Headset, QrCode, ShieldAlert, User } from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import { getActiveSegment } from './FrameChrome';
import type { AudioSceneManifest, VideoScene } from '../types';

interface ScenarioDialogueSceneProps {
  scene: VideoScene;
  sceneManifest: AudioSceneManifest;
}

const BADGE_PALETTE = {
  emerald: { bg: KTN_COLORS.emeraldLight, fg: KTN_COLORS.emerald, border: KTN_COLORS.emeraldBorder },
  amber: { bg: KTN_COLORS.goldLight, fg: KTN_COLORS.gold, border: KTN_COLORS.goldBorder },
  gold: { bg: KTN_COLORS.goldLight, fg: KTN_COLORS.gold, border: KTN_COLORS.goldBorder },
  crimson: { bg: KTN_COLORS.primaryLight, fg: KTN_COLORS.primary, border: KTN_COLORS.primaryBorder },
};

export const ScenarioDialogueScene: React.FC<ScenarioDialogueSceneProps> = ({
  scene,
  sceneManifest,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const messages = scene.messages || [];
  const activeSeg = getActiveSegment(sceneManifest.segments, frame);

  // Determine how many turns are visible so far based on segment startFrames
  let revealedUpTo = 0;
  for (const seg of sceneManifest.segments) {
    if (frame >= seg.startFrame - 4 && typeof seg.turnIndex === 'number') {
      revealedUpTo = Math.max(revealedUpTo, seg.turnIndex);
    }
  }
  const activeTurn = typeof activeSeg?.turnIndex === 'number' ? activeSeg.turnIndex : revealedUpTo;

  const badgeStyle = BADGE_PALETTE[scene.actionColor || 'crimson'];
  const hasClaimed = messages
    .slice(0, revealedUpTo + 1)
    .some((m) => m.sender === 'system' || m.sender === 'advisor' || m.sender === 'vietqr');

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Scenario Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              backgroundColor: KTN_COLORS.primary,
              color: '#FFFFFF',
              fontFamily: KTN_FONTS.mono,
              fontSize: 16,
              fontWeight: 800,
              padding: '8px 16px',
              borderRadius: 12,
              flexShrink: 0,
            }}
          >
            KỊCH BẢN {scene.scenarioNumber}
          </div>
          <h2 style={{ margin: 0, fontSize: 28, fontWeight: 800, color: KTN_COLORS.ink, lineHeight: 1.25 }}>
            {scene.scenarioTitle}
          </h2>
        </div>

        <div
          style={{
            backgroundColor: badgeStyle.bg,
            color: badgeStyle.fg,
            border: `1.5px solid ${badgeStyle.border}`,
            borderRadius: 999,
            padding: '7px 16px',
            fontSize: 13.5,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          {scene.actionBadge}
        </div>
      </div>

      {/* Main Split: Left 58% Live KTN Chat Replay · Right 42% Advisor Playbook */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.38fr 1fr', gap: 24, minHeight: 0 }}>
        {/* Left: Authentic KTN Consultation Chat Window */}
        <div
          style={{
            backgroundColor: KTN_COLORS.surface,
            borderRadius: 22,
            border: `1.5px solid ${KTN_COLORS.borderStrong}`,
            boxShadow: '0 18px 40px rgba(24, 24, 27, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Chat Header */}
          <div
            style={{
              backgroundColor: KTN_COLORS.primary,
              color: '#FFFFFF',
              padding: '14px 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 999,
                  backgroundColor: 'rgba(255,255,255,0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <User size={20} />
              </div>
              <div>
                <div style={{ fontSize: 17.5, fontWeight: 800 }}>{scene.customerName}</div>
                <div style={{ fontSize: 13, color: '#FEE2E2', fontWeight: 600 }}>
                  Kênh: {scene.channelLabel} · Hộp thư Tư vấn KTN
                </div>
              </div>
            </div>

            <div
              style={{
                backgroundColor: hasClaimed ? '#FEF3C7' : 'rgba(255,255,255,0.18)',
                color: hasClaimed ? '#92400E' : '#FFFFFF',
                borderRadius: 999,
                padding: '6px 14px',
                fontSize: 12.5,
                fontWeight: 800,
              }}
            >
              {hasClaimed ? scene.botStateAfterClaim : 'Bot đang hỗ trợ tự động'}
            </div>
          </div>

          {/* Chat Messages Stream */}
          <div
            style={{
              flex: 1,
              backgroundColor: '#FAF8F5',
              padding: '22px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: 15,
              overflow: 'hidden',
              justifyContent: 'flex-start',
            }}
          >
            {messages.map((msg, idx) => {
              if (idx > revealedUpTo) return null;

              const segForTurn = sceneManifest.segments.find((s) => s.turnIndex === idx);
              const enterFrame =
                idx === 0
                  ? frame
                  : segForTurn
                  ? Math.max(0, frame - (segForTurn.startFrame - 4))
                  : 20;
              const pop = spring({ frame: enterFrame, fps, config: { damping: 16, stiffness: 140 } });
              const isSpeakingNow = idx === activeTurn;

              if (msg.sender === 'system') {
                const isPaymentEvent = msg.text.includes('SePay');
                return (
                  <div
                    key={idx}
                    style={{
                      alignSelf: 'center',
                      backgroundColor: isPaymentEvent ? KTN_COLORS.emeraldLight : KTN_COLORS.primaryLight,
                      border: `1.5px solid ${isPaymentEvent ? KTN_COLORS.emeraldBorder : KTN_COLORS.primaryBorder}`,
                      color: isPaymentEvent ? '#065F46' : KTN_COLORS.primaryDark,
                      borderRadius: 999,
                      padding: '8px 18px',
                      fontSize: 14.5,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      opacity: pop,
                      transform: `scale(${0.92 + pop * 0.08})`,
                    }}
                  >
                    {isPaymentEvent ? <CheckCircle2 size={16} /> : <Headset size={16} />}
                    <span>{msg.text}</span>
                  </div>
                );
              }

              if (msg.sender === 'vietqr') {
                return (
                  <div
                    key={idx}
                    style={{
                      alignSelf: 'flex-end',
                      width: '86%',
                      backgroundColor: KTN_COLORS.emeraldLight,
                      border: `2px solid ${KTN_COLORS.emerald}`,
                      borderRadius: 18,
                      padding: '15px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      boxShadow: isSpeakingNow ? '0 10px 24px rgba(4,120,87,0.18)' : 'none',
                      opacity: pop,
                      transform: `translateY(${(1 - pop) * 16}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 68,
                        height: 68,
                        borderRadius: 12,
                        backgroundColor: '#FFFFFF',
                        border: `1.5px solid ${KTN_COLORS.emeraldBorder}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <QrCode size={46} color={KTN_COLORS.ink} />
                    </div>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: KTN_COLORS.emerald, marginBottom: 4 }}>
                        {msg.name}
                      </div>
                      <div style={{ fontSize: 15.5, fontWeight: 700, color: KTN_COLORS.ink, lineHeight: 1.45 }}>
                        {msg.text}
                      </div>
                    </div>
                  </div>
                );
              }

              const isCustomer = msg.sender === 'customer';
              const isBot = msg.sender === 'bot';

              return (
                <div
                  key={idx}
                  style={{
                    alignSelf: isCustomer ? 'flex-start' : 'flex-end',
                    maxWidth: '88%',
                    opacity: pop,
                    transform: `translateY(${(1 - pop) * 16}px)`,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 4,
                      justifyContent: isCustomer ? 'flex-start' : 'flex-end',
                      fontSize: 13,
                      fontWeight: 700,
                      color: isCustomer ? '#1D4ED8' : isBot ? KTN_COLORS.gold : KTN_COLORS.primary,
                    }}
                  >
                    {isBot && <Bot size={14} />}
                    {!isCustomer && !isBot && <Headset size={14} />}
                    <span>{msg.name}</span>
                    {isSpeakingNow && (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 999,
                          backgroundColor: isCustomer ? '#2563EB' : KTN_COLORS.primary,
                        }}
                      />
                    )}
                  </div>
                  <div
                    style={{
                      backgroundColor: isCustomer
                        ? '#FFFFFF'
                        : isBot
                        ? KTN_COLORS.goldLight
                        : KTN_COLORS.primaryLight,
                      border: isSpeakingNow
                        ? `2px solid ${isCustomer ? '#2563EB' : isBot ? KTN_COLORS.gold : KTN_COLORS.primary}`
                        : `1.5px solid ${
                            isCustomer
                              ? KTN_COLORS.border
                              : isBot
                              ? KTN_COLORS.goldBorder
                              : KTN_COLORS.primaryBorder
                          }`,
                      borderRadius: isCustomer ? '18px 18px 18px 4px' : '18px 18px 4px 18px',
                      padding: '13px 17px',
                      fontSize: 16.5,
                      lineHeight: 1.48,
                      fontWeight: 600,
                      color: KTN_COLORS.ink,
                      boxShadow: isSpeakingNow ? '0 8px 22px rgba(24,24,27,0.09)' : 'none',
                    }}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Structured Advisor Playbook Card */}
        {scene.playbook && (
          <div
            style={{
              backgroundColor: KTN_COLORS.surface,
              borderRadius: 22,
              border: `1.5px solid ${KTN_COLORS.border}`,
              padding: '24px 26px',
              boxShadow: '0 14px 32px rgba(24, 24, 27, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.07em' }}>
              CÁCH XỬ LÝ CHUẨN
            </div>

            <div
              style={{
                backgroundColor: KTN_COLORS.bg,
                borderRadius: 15,
                padding: '16px 18px',
                border: `1px solid ${KTN_COLORS.border}`,
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 800, color: KTN_COLORS.muted, marginBottom: 6 }}>
                1 · DẤU HIỆU NHẬN BIẾT
              </div>
              <div style={{ fontSize: 17.5, fontWeight: 600, color: KTN_COLORS.ink, lineHeight: 1.5 }}>
                {scene.playbook.signal}
              </div>
            </div>

            <div
              style={{
                backgroundColor: KTN_COLORS.emeraldLight,
                borderRadius: 15,
                padding: '16px 18px',
                border: `1px solid ${KTN_COLORS.emeraldBorder}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: KTN_COLORS.emerald,
                  marginBottom: 6,
                }}
              >
                <CheckCircle2 size={16} />
                <span>2 · VIỆC CẦN LÀM NGAY</span>
              </div>
              <div style={{ fontSize: 17.5, fontWeight: 700, color: '#065F46', lineHeight: 1.5 }}>
                {scene.playbook.decision}
              </div>
            </div>

            <div
              style={{
                backgroundColor: KTN_COLORS.goldLight,
                borderRadius: 15,
                padding: '16px 18px',
                border: `1px solid ${KTN_COLORS.goldBorder}`,
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 800, color: KTN_COLORS.gold, marginBottom: 8 }}>
                3 · HỌC PHÍ & QUYỀN LỢI (23/11/2026)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {scene.playbook.pricing.map((p) => (
                  <div
                    key={p}
                    style={{
                      fontSize: 16.5,
                      fontWeight: 700,
                      color: KTN_COLORS.ink,
                      lineHeight: 1.45,
                      paddingLeft: 12,
                      borderLeft: `3.5px solid ${KTN_COLORS.gold}`,
                    }}
                  >
                    {p}
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                backgroundColor: KTN_COLORS.primaryLight,
                borderRadius: 15,
                padding: '16px 18px',
                border: `1.5px solid ${KTN_COLORS.primaryBorder}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13.5,
                  fontWeight: 800,
                  color: KTN_COLORS.primary,
                  marginBottom: 6,
                }}
              >
                <ShieldAlert size={16} />
                <span>4 · ĐIỀU CẦN TRÁNH</span>
              </div>
              <div style={{ fontSize: 16.5, fontWeight: 700, color: KTN_COLORS.primaryDark, lineHeight: 1.5 }}>
                {scene.playbook.avoid}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
