import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import type { AudioSceneManifest, AudioSegmentManifest, VoiceRole } from '../types';

const VOICE_BADGE: Record<VoiceRole, { label: string; bg: string; fg: string }> = {
  narrator: { label: 'Hướng dẫn', bg: KTN_COLORS.primary, fg: '#FFFFFF' },
  advisor: { label: 'Tư vấn viên', bg: '#047857', fg: '#FFFFFF' },
  advisor_male: { label: 'Tư vấn viên', bg: '#047857', fg: '#FFFFFF' },
  bot: { label: 'Bot KTN', bg: '#B45309', fg: '#FFFFFF' },
  customer: { label: 'Phụ huynh', bg: '#2563EB', fg: '#FFFFFF' },
  customer_female: { label: 'Phụ huynh', bg: '#2563EB', fg: '#FFFFFF' },
};

export function getActiveSegment(
  segments: AudioSegmentManifest[],
  localFrame: number
): AudioSegmentManifest | null {
  if (segments.length === 0) return null;
  if (localFrame < segments[0].startFrame) {
    return segments[0];
  }
  let active = segments[0];
  for (let i = 0; i < segments.length; i += 1) {
    if (localFrame >= segments[i].startFrame) {
      active = segments[i];
    } else {
      break;
    }
  }
  return active;
}

interface FrameChromeProps {
  videoTitle: string;
  chapter: string;
  sceneIndex: number;
  totalScenes: number;
  globalFrame: number;
  totalVideoFrames: number;
  sceneManifest: AudioSceneManifest;
  showSpeakerBadge?: boolean;
  children: React.ReactNode;
}

export const FrameChrome: React.FC<FrameChromeProps> = ({
  videoTitle,
  chapter,
  sceneIndex,
  totalScenes,
  globalFrame,
  totalVideoFrames,
  sceneManifest,
  showSpeakerBadge = false,
  children,
}) => {
  const localFrame = useCurrentFrame();
  const dur = sceneManifest.durationFrames;
  const opacity = interpolate(
    localFrame,
    [0, 10, Math.max(11, dur - 10), dur],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const activeSeg = getActiveSegment(sceneManifest.segments, localFrame);
  const progressPct = Math.min(100, Math.max(0, (globalFrame / Math.max(1, totalVideoFrames)) * 100));

  return (
    <AbsoluteFill
      style={{
        backgroundColor: KTN_COLORS.bg,
        fontFamily: KTN_FONTS.sans,
        color: KTN_COLORS.ink,
        overflow: 'hidden',
      }}
    >
      {/* Audio tracks locked precisely to each segment's startFrame */}
      {sceneManifest.segments.map((seg) => (
        <Sequence
          key={`${sceneManifest.id}-aud-${seg.index}`}
          from={seg.startFrame}
          durationInFrames={seg.durationFrames + 8}
        >
          <Audio src={staticFile(seg.file)} volume={1} />
        </Sequence>
      ))}

      {/* Subtle top progress track */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 5,
          backgroundColor: KTN_COLORS.border,
          zIndex: 40,
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            backgroundColor: KTN_COLORS.primary,
          }}
        />
      </div>

      {/* Top Editorial Header Bar (Height 72px) */}
      <div
        style={{
          position: 'absolute',
          top: 5,
          left: 0,
          right: 0,
          height: 70,
          padding: '0 48px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'rgba(255, 255, 255, 0.92)',
          borderBottom: `1.5px solid ${KTN_COLORS.border}`,
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Img
            src={staticFile('brand/ktn-logo.png')}
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              objectFit: 'cover',
              border: `1px solid ${KTN_COLORS.border}`,
            }}
          />
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.02em' }}>
              HỌC VIỆN KHỔNG TỬ NHÍ
            </div>
            <div style={{ fontSize: 13, fontWeight: 500, color: KTN_COLORS.muted, marginTop: 1 }}>
              {videoTitle}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              backgroundColor: KTN_COLORS.primaryLight,
              border: `1.5px solid ${KTN_COLORS.primaryBorder}`,
              color: KTN_COLORS.primary,
              borderRadius: 999,
              padding: '7px 18px',
              fontSize: 15,
              fontWeight: 700,
            }}
          >
            {chapter}
          </div>
          <div
            style={{
              fontFamily: KTN_FONTS.mono,
              fontSize: 14,
              fontWeight: 700,
              color: KTN_COLORS.muted,
              backgroundColor: KTN_COLORS.bg,
              border: `1px solid ${KTN_COLORS.border}`,
              borderRadius: 999,
              padding: '7px 14px',
            }}
          >
            {String(sceneIndex + 1).padStart(2, '0')}/{String(totalScenes).padStart(2, '0')}
          </div>
        </div>
      </div>

      {/* Main Content Stage (Safe Zone y=75..954, height=879px) */}
      <div
        style={{
          position: 'absolute',
          top: 75,
          left: 0,
          right: 0,
          bottom: 120,
          opacity,
          padding: '26px 48px 18px 48px',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
        }}
      >
        {children}
      </div>

      {/* Dedicated Bottom Subtitle Bar (Safe Zone y=960..1080 — NEVER overlaps stage) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 120,
          padding: '0 64px 20px 64px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 35,
          pointerEvents: 'none',
        }}
      >
        {activeSeg && (
          <div
            style={{
              backgroundColor: KTN_COLORS.subtitleBg,
              color: '#FFFFFF',
              borderRadius: 18,
              padding: '15px 28px',
              maxWidth: 1680,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.18)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
            }}
          >
            {showSpeakerBadge && (
              <span
                style={{
                  backgroundColor: VOICE_BADGE[activeSeg.voice].bg,
                  color: VOICE_BADGE[activeSeg.voice].fg,
                  fontSize: 15,
                  fontWeight: 800,
                  padding: '5px 13px',
                  borderRadius: 10,
                  flexShrink: 0,
                  letterSpacing: '0.02em',
                }}
              >
                {VOICE_BADGE[activeSeg.voice].label}
              </span>
            )}
            <span
              style={{
                fontSize: 23,
                fontWeight: 600,
                lineHeight: 1.42,
                letterSpacing: '0.005em',
                textAlign: showSpeakerBadge ? 'left' : 'center',
              }}
            >
              {showSpeakerBadge
                ? activeSeg.subtitle.replace(/^\[[^\]]+\]:\s*/, '')
                : activeSeg.subtitle}
            </span>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
