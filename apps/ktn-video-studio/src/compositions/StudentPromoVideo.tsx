import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import promoScriptsVi from '../data/promo-scripts.json';
import promoScriptsEn from '../data/promo-scripts-en.json';
import promoAudioVi from '../data/promo-audio-manifest.json';
import promoAudioEn from '../data/promo-audio-en-manifest.json';
import promoClipsVi from '../data/promo-clips-manifest.json';
import promoClipsEn from '../data/promo-clips-en-manifest.json';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import {
  AnimatedScoreCard,
  GamesModeBadges,
  InstallStepPills,
  KineticTextBlock,
  LeaderboardHighlightsCard,
  NotifReadyChips,
  RadicalFusionChip,
} from '../components/promo/KineticStage';
import {
  DesktopDownloadProgressCard,
  DesktopNotifPromptCard,
  MobileNotifOverlayCard,
  MobileSplitInstallStage,
} from '../components/promo/SetupSimulators';

export type PromoVariant = 'desktop' | 'mobile';
export type PromoLang = 'vi' | 'en';

interface PromoSceneDef {
  id: string;
  kind: string;
  stepNum?: string;
  badge: string;
  headlineTop: string;
  headlineHighlight: string;
  callout?: string;
  statPill?: string;
  clipKey: string;
  clipStartSec?: number;
  spoken: string;
  subtitle: string;
}

interface ClipEntry {
  file: string;
  durationSec: number;
}

const BGM_LOOP_FRAMES = Math.round(17.14 * 30);

const FeaturePillsStrip: React.FC<{ compact?: boolean; lang?: PromoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';
  const items = [
    { label: isEn ? '1-Tap Schedule' : 'Lịch học 1 chạm', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
    { label: isEn ? 'Visual Radicals' : 'Bộ thủ ghép chữ', bg: '#FFFBEB', border: '#FDE68A', text: '#92400E' },
    { label: isEn ? 'Games · Leaderboard' : 'Chơi vui · Bảng vàng', bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46' },
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: compact ? 10 : 10,
      }}
    >
      {items.map((it, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (20 + idx * 5)),
          fps,
          config: { damping: 14, stiffness: 210 },
        });
        return (
          <div
            key={it.label}
            style={{
              padding: compact ? '8px 16px' : '8px 15px',
              borderRadius: 999,
              backgroundColor: it.bg,
              border: `1.5px solid ${it.border}`,
              color: it.text,
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 20 : 16,
              fontWeight: 800,
              boxShadow: '0 8px 18px rgba(0,0,0,0.05)',
              transform: `scale(${interpolate(s, [0, 1], [0.75, 1])}) translateY(${interpolate(s, [0, 1], [12, 0])}px)`,
              opacity: s,
            }}
          >
            {it.label}
          </div>
        );
      })}
    </div>
  );
};

const FlashcardStepStrip: React.FC<{ compact?: boolean; lang?: PromoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const steps =
    lang === 'en'
      ? ['1. Flip flashcard', '2. Hear audio', '3. Trace strokes']
      : ['1. Lật thẻ chữ', '2. Nghe đọc mẫu', '3. Tập viết nét'];
  const activeIdx = Math.min(2, Math.floor(frame / 45));

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: 8,
      }}
    >
      {steps.map((label, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (14 + idx * 5)),
          fps,
          config: { damping: 15, stiffness: 190 },
        });
        const isActive = idx === activeIdx;
        return (
          <div
            key={label}
            style={{
              padding: compact ? '8px 15px' : '8px 14px',
              borderRadius: 12,
              backgroundColor: isActive ? KTN_COLORS.primary : '#FFFFFF',
              border: `1.5px solid ${isActive ? KTN_COLORS.primary : KTN_COLORS.borderStrong}`,
              color: isActive ? '#FFFFFF' : KTN_COLORS.inkSoft,
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 19 : 15,
              fontWeight: 700,
              boxShadow: isActive ? '0 8px 20px rgba(153,27,27,0.22)' : '0 4px 12px rgba(0,0,0,0.04)',
              transform: `scale(${interpolate(s, [0, 1], [0.85, 1])})`,
              opacity: s,
            }}
          >
            {label}
          </div>
        );
      })}
    </div>
  );
};

const ReminderNotificationChip: React.FC<{ compact?: boolean; lang?: PromoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';
  const pop = spring({
    frame: Math.max(0, frame - 22),
    fps,
    config: { damping: 13, stiffness: 200 },
  });
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: compact ? '10px 18px' : '11px 18px',
        borderRadius: 16,
        backgroundColor: '#FFFFFF',
        border: `2px solid ${KTN_COLORS.goldBorder}`,
        boxShadow: '0 12px 26px rgba(180,83,9,0.12)',
        opacity: pop,
        transform: `translateY(${interpolate(pop, [0, 1], [14, 0])}px)`,
        fontFamily: KTN_FONTS.sans,
      }}
    >
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: 999,
          backgroundColor: '#16A34A',
          boxShadow: '0 0 0 4px rgba(22, 163, 74, 0.2)',
        }}
      />
      <span style={{ fontSize: compact ? 20 : 16, fontWeight: 800, color: KTN_COLORS.ink }}>
        {isEn ? 'Automatic alerts before every class' : 'Chuông nhắc sẵn trước giờ học'}
      </span>
    </div>
  );
};

const SceneWidget: React.FC<{ sceneId: string; compact?: boolean; lang?: PromoLang }> = ({
  sceneId,
  compact,
  lang = 'vi',
}) => {
  switch (sceneId) {
    case 'p_01_hook':
      return <FeaturePillsStrip compact={compact} lang={lang} />;
    case 'p_03_learning_hw':
      return <AnimatedScoreCard compact={compact} lang={lang} />;
    case 'p_04_radicals':
      return <RadicalFusionChip compact={compact} lang={lang} />;
    case 'p_05_flashcards':
      return <FlashcardStepStrip compact={compact} lang={lang} />;
    case 'p_06_games_pvp':
      return <GamesModeBadges compact={compact} lang={lang} />;
    case 'p_07_leaderboard':
      return <LeaderboardHighlightsCard compact={compact} lang={lang} />;
    case 'p_08_chat':
      return <ReminderNotificationChip compact={compact} lang={lang} />;
    case 'p_09_install_desktop':
      return <InstallStepPills variant="desktop" compact={compact} lang={lang} />;
    case 'p_10_enable_notif_desktop':
    case 'p_10_enable_notif_mobile':
      return <NotifReadyChips compact={compact} lang={lang} />;
    default:
      return null;
  }
};

const SceneSlide: React.FC<{
  scene: PromoSceneDef;
  durationFrames: number;
  variant: PromoVariant;
  lang: PromoLang;
  clip: ClipEntry;
}> = ({ scene, durationFrames, variant, lang, clip }) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 160, mass: 0.85 },
  });
  const fadeOut = interpolate(
    frame,
    [Math.max(0, durationFrames - 8), durationFrames],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const floatY = Math.sin(frame * 0.045) * 4;

  const isMobile = variant === 'mobile';
  const sceneSec = durationFrames / fps;
  const trimOffsetFrames = Math.round((scene.clipStartSec || 0) * fps);
  const remainingClipSec = Math.max(2, clip.durationSec - (scene.clipStartSec || 0) - 0.12);
  const rate =
    remainingClipSec > sceneSec + 0.25
      ? Math.min(2.4, Number((remainingClipSec / sceneSec).toFixed(3)))
      : 1;
  const loopFrames = Math.max(45, Math.floor((remainingClipSec / rate) * fps));

  const isSplitMobileInstall = isMobile && scene.id === 'p_09_install_mobile';
  const hasWidget =
    scene.id === 'p_01_hook' ||
    scene.id === 'p_03_learning_hw' ||
    scene.id === 'p_04_radicals' ||
    scene.id === 'p_05_flashcards' ||
    scene.id === 'p_06_games_pvp' ||
    scene.id === 'p_07_leaderboard' ||
    scene.id === 'p_08_chat' ||
    scene.id === 'p_09_install_desktop' ||
    scene.id === 'p_10_enable_notif_desktop' ||
    scene.id === 'p_10_enable_notif_mobile';

  // End-card spotlight overlay for last ~2.5s of final outro scene
  const outroCardMix =
    scene.id.startsWith('p_10_enable_notif')
      ? interpolate(frame, [Math.max(20, durationFrames - 78), Math.max(35, durationFrames - 60)], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  if (isMobile) {
    const screenW = hasWidget ? 490 : 534;
    const screenH = Math.round((screenW * 844) / 390);
    const phoneW = screenW + 20;
    const phoneH = screenH + 38;
    const phoneTop = hasWidget ? 572 : 476;

    return (
      <AbsoluteFill style={{ opacity: fadeOut }}>
        {/* Upper Kinetic Headline Stage */}
        <div
          style={{
            position: 'absolute',
            top: 102,
            left: 56,
            right: 56,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <KineticTextBlock
            badge={scene.badge}
            headlineTop={scene.headlineTop}
            headlineHighlight={scene.headlineHighlight}
            callout={scene.callout}
            align="center"
            compact
          />
        </div>

        {/* Dedicated Slot for Animated Pill / Score / Fusion / Leaderboard */}
        {hasWidget && (
          <div
            style={{
              position: 'absolute',
              top: 468,
              left: 48,
              right: 48,
              display: 'flex',
              justifyContent: 'center',
              zIndex: 15,
            }}
          >
            <SceneWidget sceneId={scene.id} compact lang={lang} />
          </div>
        )}

        {isSplitMobileInstall ? (
          <MobileSplitInstallStage durationFrames={durationFrames} lang={lang} />
        ) : (
          /* Crisp Real Mobile Device Mockup (390x844 ratio) */
          <div
            style={{
              position: 'absolute',
              top: phoneTop,
              left: '50%',
              width: phoneW,
              height: phoneH,
              transform: `translate(-50%, ${interpolate(enter, [0, 1], [65, floatY])}px) scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
              borderRadius: 46,
              padding: '26px 10px 12px',
              backgroundColor: '#18181B',
              boxShadow: '0 28px 72px rgba(24, 24, 27, 0.24), 0 0 0 2px rgba(255,255,255,0.6) inset',
              zIndex: 10,
            }}
          >
            {/* Phone speaker pill inside top bezel strip — never overlaps app viewport */}
            <div
              style={{
                position: 'absolute',
                top: 9,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 72,
                height: 8,
                borderRadius: 999,
                backgroundColor: '#3F3F46',
                zIndex: 20,
              }}
            />
            <div
              style={{
                width: screenW,
                height: screenH,
                borderRadius: 34,
                overflow: 'hidden',
                backgroundColor: '#FFFDF9',
                position: 'relative',
              }}
            >
              <Loop durationInFrames={loopFrames}>
                <OffthreadVideo
                  src={staticFile(clip.file)}
                  trimBefore={trimOffsetFrames}
                  playbackRate={rate}
                  muted
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                />
              </Loop>

              {scene.id === 'p_10_enable_notif_mobile' && (
                <MobileNotifOverlayCard durationFrames={durationFrames} lang={lang} />
              )}
            </div>

            {outroCardMix > 0.01 && (
              <div
                style={{
                  position: 'absolute',
                  inset: '26px 10px 12px',
                  borderRadius: 34,
                  backgroundColor: 'rgba(250, 246, 239, 0.96)',
                  opacity: outroCardMix,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 36,
                  textAlign: 'center',
                  zIndex: 25,
                  fontFamily: KTN_FONTS.sans,
                }}
              >
                <Img
                  src={staticFile('brand/ktn-logo.png')}
                  style={{ width: 112, height: 112, borderRadius: 28, marginBottom: 22, boxShadow: '0 14px 32px rgba(153,27,27,0.2)' }}
                />
                <div style={{ fontSize: 22, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.06em' }}>
                  {isEn ? 'LITTLE CONFUCIUS ACADEMY' : 'HỌC VIỆN KHỔNG TỬ NHÍ'}
                </div>
                <div style={{ fontSize: 38, fontWeight: 800, color: KTN_COLORS.ink, marginTop: 12, lineHeight: 1.2 }}>
                  {isEn
                    ? <>Learn happily every day,<br />master Chinese step by step!</>
                    : <>Học vui mỗi ngày,<br />giỏi tiếng Trung từng bước!</>}
                </div>
              </div>
            )}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // DESKTOP 1920x1080 LAYOUT
  return (
    <AbsoluteFill style={{ opacity: fadeOut }}>
      <div
        style={{
          position: 'absolute',
          top: 96,
          left: 60,
          right: 60,
          bottom: 92,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 44,
        }}
      >
        {/* Left Editorial Kinetic Column */}
        <div
          style={{
            width: 620,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 24,
            transform: `translateX(${interpolate(enter, [0, 1], [-24, 0])}px)`,
          }}
        >
          <KineticTextBlock
            badge={scene.badge}
            headlineTop={scene.headlineTop}
            headlineHighlight={scene.headlineHighlight}
            callout={scene.callout}
            align="left"
          />
          {hasWidget && <SceneWidget sceneId={scene.id} lang={lang} />}
        </div>

        {/* Right Clean Live Desktop Browser Frame (Exact 16:10 inner aspect) */}
        <div
          style={{
            width: 1120,
            flexShrink: 0,
            borderRadius: 22,
            overflow: 'hidden',
            backgroundColor: '#FFFFFF',
            border: `1.5px solid ${KTN_COLORS.borderStrong}`,
            boxShadow: '0 30px 76px rgba(24, 24, 27, 0.16), 0 8px 24px rgba(153, 27, 27, 0.06)',
            transform: `translateY(${interpolate(enter, [0, 1], [34, floatY * 0.7])}px) scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
            position: 'relative',
          }}
        >
          {/* Minimal Chrome Bar */}
          <div
            style={{
              height: 36,
              backgroundColor: '#F4F1EA',
              borderBottom: `1px solid ${KTN_COLORS.border}`,
              padding: '0 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', gap: 7 }}>
              <span style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#F87171' }} />
              <span style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#FBBF24' }} />
              <span style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: '#34D399' }} />
            </div>
            <div
              style={{
                padding: '3px 18px',
                borderRadius: 999,
                backgroundColor: '#FFFFFF',
                border: `1px solid ${KTN_COLORS.border}`,
                fontFamily: KTN_FONTS.sans,
                fontSize: 12,
                fontWeight: 700,
                color: KTN_COLORS.inkSoft,
              }}
            >
              {isEn ? 'Little Confucius · Your Study Space' : 'Khổng Tử Nhí · Góc học tập của con'}
            </div>
            <div style={{ width: 42 }} />
          </div>

          <div style={{ width: 1120, height: 700, position: 'relative', backgroundColor: '#FFFDF9' }}>
            <Loop durationInFrames={loopFrames}>
              <OffthreadVideo
                src={staticFile(clip.file)}
                trimBefore={trimOffsetFrames}
                playbackRate={rate}
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'fill',
                }}
              />
            </Loop>

            {scene.id === 'p_09_install_desktop' && (
              <DesktopDownloadProgressCard durationFrames={durationFrames} lang={lang} />
            )}

            {scene.id === 'p_10_enable_notif_desktop' && (
              <DesktopNotifPromptCard durationFrames={durationFrames} lang={lang} />
            )}

            {outroCardMix > 0.01 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: 'rgba(250, 246, 239, 0.96)',
                  opacity: outroCardMix,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 48,
                  textAlign: 'center',
                  fontFamily: KTN_FONTS.sans,
                }}
              >
                <Img
                  src={staticFile('brand/ktn-logo.png')}
                  style={{ width: 118, height: 118, borderRadius: 30, marginBottom: 24, boxShadow: '0 16px 36px rgba(153,27,27,0.2)' }}
                />
                <div style={{ fontSize: 20, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.08em' }}>
                  {isEn ? 'LITTLE CONFUCIUS ACADEMY' : 'HỌC VIỆN KHỔNG TỬ NHÍ'}
                </div>
                <div style={{ fontSize: 44, fontWeight: 800, color: KTN_COLORS.ink, marginTop: 12, lineHeight: 1.22 }}>
                  {isEn
                    ? <>Have fun learning every day with your teacher &amp; friends!</>
                    : <>Học thật vui mỗi ngày cùng cô giáo &amp; bạn bè!</>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const StudentPromoVideo: React.FC<{ variant: PromoVariant; lang?: PromoLang }> = ({
  variant,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const isMobile = variant === 'mobile';
  const isEn = lang === 'en';
  const promoScriptsData = isEn ? promoScriptsEn : promoScriptsVi;
  const promoAudioManifest = isEn ? promoAudioEn : promoAudioVi;
  const promoClipsManifest = isEn ? promoClipsEn : promoClipsVi;
  const rawScripts = promoScriptsData as unknown as {
    scenes: PromoSceneDef[];
    desktopTail?: PromoSceneDef[];
    mobileTail?: PromoSceneDef[];
  };
  const scenes: PromoSceneDef[] = [
    ...rawScripts.scenes,
    ...((isMobile ? rawScripts.mobileTail : rawScripts.desktopTail) || []),
  ];
  const audioVariant =
    (promoAudioManifest as any).variants?.[variant] || promoAudioManifest;
  const timeline = audioVariant.scenes as Array<{
    id: string;
    audioFile: string;
    audioStartOffsetFrames: number;
    audioDurationFrames: number;
    fromFrame: number;
    durationFrames: number;
  }>;
  const totalFrames = Number(audioVariant.totalFrames || promoAudioManifest.totalFrames);
  const clipMap = (
    isMobile ? promoClipsManifest.mobile : promoClipsManifest.desktop
  ) as Record<string, ClipEntry>;

  const activeEntryIdx = timeline.findIndex(
    (t) => frame >= t.fromFrame && frame < t.fromFrame + t.durationFrames
  );
  const currentScene = activeEntryIdx >= 0 ? scenes[activeEntryIdx] : scenes[scenes.length - 1];
  const progressPct = Math.min(100, (frame / Math.max(1, totalFrames)) * 100);

  // Subtle ambient background drift
  const orb1X = Math.sin(frame * 0.018) * 35;
  const orb1Y = Math.cos(frame * 0.014) * 28;
  const orb2X = Math.cos(frame * 0.016) * 40;
  const orb2Y = Math.sin(frame * 0.02) * 30;

  // BGM slices so audio stays smoothly loop-seamless with crisp intro/outro fade
  const bgmSlices: number[] = [];
  for (let start = 0; start < totalFrames; start += BGM_LOOP_FRAMES) {
    bgmSlices.push(start);
  }

  return (
    <AbsoluteFill
      style={{
        backgroundColor: KTN_COLORS.bg,
        backgroundImage:
          'radial-gradient(rgba(153, 27, 27, 0.045) 1.2px, transparent 1.2px)',
        backgroundSize: '26px 26px',
        fontFamily: KTN_FONTS.sans,
        overflow: 'hidden',
      }}
    >
      {/* Warm Aura Accents */}
      <div
        style={{
          position: 'absolute',
          top: -140 + orb1Y,
          left: -120 + orb1X,
          width: 560,
          height: 560,
          borderRadius: 999,
          background: 'radial-gradient(circle, rgba(251, 191, 36, 0.22) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -160 + orb2Y,
          right: -120 + orb2X,
          width: 620,
          height: 620,
          borderRadius: 999,
          background: 'radial-gradient(circle, rgba(153, 27, 27, 0.14) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Top Progress Bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 5,
          backgroundColor: 'rgba(153, 27, 27, 0.12)',
          zIndex: 50,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            background: 'linear-gradient(90deg, #991B1B, #D97706)',
          }}
        />
      </div>

      {/* Minimal Header Brand Bar */}
      <div
        style={{
          position: 'absolute',
          top: 5,
          left: 0,
          right: 0,
          height: isMobile ? 76 : 70,
          padding: isMobile ? '0 36px' : '0 60px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 40,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Img
            src={staticFile('brand/ktn-logo.png')}
            style={{
              width: isMobile ? 44 : 40,
              height: isMobile ? 44 : 40,
              borderRadius: 11,
              border: `1px solid ${KTN_COLORS.borderStrong}`,
            }}
          />
          <span
            style={{
              fontSize: isMobile ? 22 : 16,
              fontWeight: 800,
              color: KTN_COLORS.primary,
              letterSpacing: '0.03em',
            }}
          >
            {isEn ? 'LITTLE CONFUCIUS ACADEMY' : 'KHỔNG TỬ NHÍ'}
          </span>
        </div>

        <div
          style={{
            padding: isMobile ? '6px 16px' : '5px 14px',
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.9)',
            border: `1.5px solid ${KTN_COLORS.borderStrong}`,
            fontSize: isMobile ? 19 : 14,
            fontWeight: 700,
            color: KTN_COLORS.inkSoft,
          }}
        >
          {isEn ? (isMobile ? 'For Mobile' : 'For Desktop') : (isMobile ? 'Dành cho Điện thoại' : 'Dành cho Máy tính')}
        </div>
      </div>

      {/* Cheerful Background Music */}
      {bgmSlices.map((startFrame) => {
        const dur = Math.min(BGM_LOOP_FRAMES, totalFrames - startFrame);
        return (
          <Sequence key={`bgm-${startFrame}`} from={startFrame} durationInFrames={dur}>
            <Audio
              src={staticFile(promoAudioManifest.sfx.bgm)}
              volume={(localF) => {
                const gFrame = startFrame + localF;
                const fadeIn = interpolate(gFrame, [0, 18], [0.03, 0.14], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
                const fadeOut = interpolate(gFrame, [totalFrames - 36, totalFrames], [fadeIn, 0.02], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
                return fadeOut;
              }}
            />
          </Sequence>
        );
      })}

      {/* Scene Sequence & Voiceover & Transition SFX */}
      {scenes.map((scene, idx) => {
        const tInfo = timeline[idx];
        const clip = clipMap[scene.clipKey] || Object.values(clipMap)[0];
        const sfxFile =
          scene.id === 'p_03_learning_hw' ||
          scene.id === 'p_04_radicals' ||
          scene.id === 'p_06_games_pvp' ||
          scene.id === 'p_07_leaderboard' ||
          scene.id.startsWith('p_10_enable_notif')
            ? promoAudioManifest.sfx.sparkle
            : promoAudioManifest.sfx.pop;

        return (
          <React.Fragment key={scene.id}>
            <Sequence from={tInfo.fromFrame} durationInFrames={tInfo.durationFrames}>
              <SceneSlide
                scene={scene}
                durationFrames={tInfo.durationFrames}
                variant={variant}
                lang={lang}
                clip={clip}
              />
            </Sequence>

            <Sequence
              from={tInfo.fromFrame + tInfo.audioStartOffsetFrames}
              durationInFrames={tInfo.audioDurationFrames}
            >
              <Audio src={staticFile(tInfo.audioFile)} volume={1.0} />
            </Sequence>

            <Sequence from={tInfo.fromFrame + 2} durationInFrames={18}>
              <Audio src={staticFile(sfxFile)} volume={0.22} />
            </Sequence>
          </React.Fragment>
        );
      })}

      {/* Clean Bottom Caption Pill */}
      {currentScene && (
        <div
          style={{
            position: 'absolute',
            bottom: isMobile ? 34 : 20,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            padding: '0 36px',
            zIndex: 50,
          }}
        >
          <div
            style={{
              maxWidth: isMobile ? 960 : 1200,
              padding: isMobile ? '13px 28px' : '10px 26px',
              borderRadius: 999,
              backgroundColor: 'rgba(24, 24, 27, 0.90)',
              color: '#FFFFFF',
              fontSize: isMobile ? 25 : 21,
              fontWeight: 600,
              lineHeight: 1.38,
              textAlign: 'center',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.2)',
            }}
          >
            {currentScene.subtitle}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
