import React from 'react';
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Lock } from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import { getActiveSegment } from './FrameChrome';
import type { AudioSceneManifest, CapturedScreen, TargetBox, VideoScene } from '../types';

interface BrowserStageProps {
  scene: VideoScene;
  sceneManifest: AudioSceneManifest;
  capture: CapturedScreen | undefined;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeEffectiveZoom(requestedZoom: number | undefined, box: TargetBox | null): number {
  if (!box) return 1.0;
  const desired = requestedZoom ?? 1.24;
  // Cap zoom so the highlighted box + generous breathing context ALWAYS stays inside the viewport
  const maxForW = box.w > 0 ? 0.82 / box.w : 1.8;
  const maxForH = box.h > 0 ? 0.76 / box.h : 1.8;
  return clamp(Math.min(desired, maxForW, maxForH), 1.0, 1.55);
}

export const BrowserStage: React.FC<BrowserStageProps> = ({ scene, sceneManifest, capture }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const steps = scene.steps || [];
  const activeSeg = getActiveSegment(sceneManifest.segments, frame);
  const activeStepIndex =
    typeof activeSeg?.focusStep === 'number'
      ? clamp(activeSeg.focusStep, 0, Math.max(0, steps.length - 1))
      : 0;

  // Determine transition start frame for smooth camera glide when activeStepIndex changes
  const activeSegmentObj =
    sceneManifest.segments.find((s) => s.focusStep === activeStepIndex) || sceneManifest.segments[0];
  const prevSegmentObj =
    activeStepIndex > 0
      ? sceneManifest.segments.find((s) => s.focusStep === activeStepIndex - 1) || sceneManifest.segments[0]
      : null;

  const currentStep = steps[activeStepIndex];
  const prevStep = activeStepIndex > 0 ? steps[activeStepIndex - 1] : null;

  const currentBox: TargetBox | null =
    (currentStep && capture?.targets?.[currentStep.target]) || null;
  const prevBox: TargetBox | null =
    (prevStep && capture?.targets?.[prevStep.target]) || null;

  const segStart = activeStepIndex === 0 ? 0 : activeSegmentObj ? activeSegmentObj.startFrame : 0;
  const localStepFrame = Math.max(0, frame - segStart);
  const moveSpring = spring({
    frame: localStepFrame,
    fps,
    config: { damping: 20, stiffness: 90, mass: 0.9 },
  });

  // Compute virtual camera zoom & pan (Screen Studio style, clamped so edges never expose blank space)
  const targetZoom = computeEffectiveZoom(currentStep?.zoom, currentBox);
  const fromZoom = prevSegmentObj && prevBox ? computeEffectiveZoom(prevStep?.zoom, prevBox) : 1.0;

  const zoom = interpolate(moveSpring, [0, 1], [fromZoom, targetZoom]);

  const fromCx = prevBox ? prevBox.cx : 0.5;
  const fromCy = prevBox ? prevBox.cy : 0.5;
  const toCx = currentBox ? currentBox.cx : 0.5;
  const toCy = currentBox ? currentBox.cy : 0.5;

  const cx = interpolate(moveSpring, [0, 1], [fromCx, toCx]);
  const cy = interpolate(moveSpring, [0, 1], [fromCy, toCy]);

  // Clamp pan so zoomed image always fills 100% of browser viewport frame
  const maxPanX = Math.max(0, (zoom - 1) / (2 * zoom)) * 100;
  const maxPanY = Math.max(0, (zoom - 1) / (2 * zoom)) * 100;
  const rawTx = (0.5 - cx) * 100;
  const rawTy = (0.5 - cy) * 100;
  const tx = clamp(rawTx, -maxPanX, maxPanX);
  const ty = clamp(rawTy, -maxPanY, maxPanY);

  // Subtle click ripple pulse right after cursor arrives
  const clickPhase = clamp((localStepFrame - 22) / 28, 0, 1);
  const rippleScale = interpolate(clickPhase, [0, 1], [0.5, 2.3]);
  const rippleOpacity = interpolate(clickPhase, [0, 0.2, 1], [0, 0.75, 0]);

  const screenshotSrc = capture ? staticFile(capture.file) : '';

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Scene Headline Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2
          style={{
            margin: 0,
            fontSize: 33,
            fontWeight: 800,
            color: KTN_COLORS.ink,
            letterSpacing: '-0.015em',
          }}
        >
          {scene.headline}
        </h2>
        <div
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: KTN_COLORS.primary,
            backgroundColor: KTN_COLORS.primaryLight,
            border: `1px solid ${KTN_COLORS.primaryBorder}`,
            borderRadius: 999,
            padding: '6px 15px',
          }}
        >
          {scene.contextBadge || 'Giao diện thực tế ứng dụng KTN'}
        </div>
      </div>

      {/* Main Split: Left 66% Browser Frame + Right 34% Step Callout Cards */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1.92fr 1fr', gap: 28, minHeight: 0 }}>
        {/* Left: Clean macOS/Chrome Browser Frame with Zoom-to-Target Camera */}
        <div
          style={{
            backgroundColor: KTN_COLORS.surface,
            borderRadius: 22,
            border: `1.5px solid ${KTN_COLORS.borderStrong}`,
            boxShadow: '0 22px 48px rgba(24, 24, 27, 0.11)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Browser Chrome Header */}
          <div
            style={{
              height: 44,
              backgroundColor: '#F3F1EC',
              borderBottom: `1px solid ${KTN_COLORS.border}`,
              padding: '0 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', gap: 7 }}>
              <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: '#EF4444' }} />
              <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: '#F59E0B' }} />
              <span style={{ width: 11, height: 11, borderRadius: 999, backgroundColor: '#10B981' }} />
            </div>
            <div
              style={{
                flex: 1,
                backgroundColor: '#FFFFFF',
                border: `1px solid ${KTN_COLORS.border}`,
                borderRadius: 9,
                height: 28,
                padding: '0 12px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontFamily: KTN_FONTS.mono,
                fontSize: 13,
                fontWeight: 600,
                color: KTN_COLORS.inkSoft,
                overflow: 'hidden',
                whiteSpace: 'nowrap',
              }}
            >
              <Lock size={13} color={KTN_COLORS.emerald} />
              <span>https://{(scene.urlBar || 'khongtunhi.com').replace(/^https?:\/\//i, '')}</span>
            </div>
          </div>

          {/* Browser Viewport Canvas — exact 16:10 inner frame so Playwright 1440x900 coords align ±1px */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              overflow: 'hidden',
              backgroundColor: '#FAF8F5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 10',
                maxHeight: '100%',
                transformOrigin: 'center center',
                transform: `scale(${zoom}) translate(${tx}%, ${ty}%)`,
              }}
            >
              {screenshotSrc && (
                <Img
                  src={screenshotSrc}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    display: 'block',
                  }}
                />
              )}

              {/* Crisp Focus Box Highlight around the real measured target button */}
              {currentBox && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${Math.max(0, currentBox.x * 100 - 0.5)}%`,
                    top: `${Math.max(0, currentBox.y * 100 - 0.6)}%`,
                    width: `${Math.min(100, currentBox.w * 100 + 1.0)}%`,
                    height: `${Math.min(100, currentBox.h * 100 + 1.2)}%`,
                    borderRadius: 10,
                    border: `3px solid ${KTN_COLORS.primary}`,
                    backgroundColor: 'rgba(153, 27, 27, 0.08)',
                    boxShadow: '0 0 0 6px rgba(153, 27, 27, 0.14)',
                    opacity: interpolate(moveSpring, [0.4, 1], [0, 1], { extrapolateLeft: 'clamp' }),
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: currentBox.y < 0.05 ? 4 : -14,
                      left: currentBox.x < 0.03 ? 4 : -14,
                      width: 28,
                      height: 28,
                      borderRadius: 999,
                      backgroundColor: KTN_COLORS.primary,
                      color: '#FFFFFF',
                      fontFamily: KTN_FONTS.mono,
                      fontSize: 14,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 4px 10px rgba(0,0,0,0.22)',
                    }}
                  >
                    {currentStep?.num || activeStepIndex + 1}
                  </div>
                </div>
              )}

              {/* Animated Vector Mouse Cursor + Click Pulse */}
              {currentBox && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${cx * 100}%`,
                    top: `${cy * 100}%`,
                    pointerEvents: 'none',
                    zIndex: 20,
                  }}
                >
                  {clickPhase > 0 && clickPhase < 1 && (
                    <div
                      style={{
                        position: 'absolute',
                        left: -18,
                        top: -18,
                        width: 36,
                        height: 36,
                        borderRadius: 999,
                        border: `3px solid ${KTN_COLORS.primary}`,
                        opacity: rippleOpacity,
                        transform: `scale(${rippleScale})`,
                      }}
                    />
                  )}
                  <svg
                    width="30"
                    height="30"
                    viewBox="0 0 28 28"
                    style={{
                      filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.32))',
                      transform: 'translate(-4px, -3px)',
                    }}
                  >
                    <path
                      d="M5 3L22 14.5L14.2 16.4L10.4 23.5L5 3Z"
                      fill="#18181B"
                      stroke="#FFFFFF"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Structured Step-by-Step Guide Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'center' }}>
          {steps.map((step, idx) => {
            const isActive = idx === activeStepIndex;
            const cardPop = spring({
              frame: Math.max(0, frame - idx * 6),
              fps,
              config: { damping: 18, stiffness: 130 },
            });
            return (
              <div
                key={step.num + step.title}
                style={{
                  backgroundColor: isActive ? KTN_COLORS.surface : '#FAF8F5',
                  borderRadius: 20,
                  border: isActive
                    ? `2px solid ${KTN_COLORS.primary}`
                    : `1.5px solid ${KTN_COLORS.border}`,
                  borderLeft: isActive
                    ? `8px solid ${KTN_COLORS.primary}`
                    : `1.5px solid ${KTN_COLORS.border}`,
                  padding: '22px 24px',
                  boxShadow: isActive
                    ? '0 16px 34px rgba(153, 27, 27, 0.12)'
                    : '0 4px 12px rgba(24, 24, 27, 0.03)',
                  opacity: cardPop * (isActive ? 1 : 0.62),
                  transform: `translateY(${(1 - cardPop) * 18}px) scale(${isActive ? 1.01 : 0.99})`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      backgroundColor: isActive ? KTN_COLORS.primary : KTN_COLORS.border,
                      color: isActive ? '#FFFFFF' : KTN_COLORS.inkSoft,
                      fontFamily: KTN_FONTS.mono,
                      fontSize: 16,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {step.num}
                  </div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 800,
                      color: isActive ? KTN_COLORS.primaryDark : KTN_COLORS.ink,
                      lineHeight: 1.3,
                    }}
                  >
                    {step.title}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: 17,
                    lineHeight: 1.55,
                    color: KTN_COLORS.inkSoft,
                    fontWeight: 500,
                    paddingLeft: 46,
                  }}
                >
                  {step.desc}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
