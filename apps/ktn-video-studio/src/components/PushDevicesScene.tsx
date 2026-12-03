import React from 'react';
import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { BellRing, Info, Laptop, Smartphone } from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import { getActiveSegment } from './FrameChrome';
import type { AudioSceneManifest, CapturedScreen, VideoScene } from '../types';

interface PushDevicesSceneProps {
  scene: VideoScene;
  sceneManifest: AudioSceneManifest;
  mobileCapture: CapturedScreen | undefined;
}

export const PushDevicesScene: React.FC<PushDevicesSceneProps> = ({
  scene,
  sceneManifest,
  mobileCapture,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const devices = scene.devices || [];
  const activeSeg = getActiveSegment(sceneManifest.segments, frame);
  const activeDeviceIdx = typeof activeSeg?.focusStep === 'number' ? activeSeg.focusStep : 0;

  const bannerSpring = spring({
    frame: Math.max(0, frame - 26),
    fps,
    config: { damping: 14, stiffness: 130 },
  });

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: 33, fontWeight: 800, color: KTN_COLORS.ink }}>
          {scene.headline}
        </h2>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: KTN_COLORS.goldLight,
            border: `1.5px solid ${KTN_COLORS.goldBorder}`,
            color: KTN_COLORS.gold,
            borderRadius: 999,
            padding: '7px 16px',
            fontSize: 14,
            fontWeight: 800,
          }}
        >
          <BellRing size={17} />
          <span>BẮT BUỘC LÀM KHI NHẬN MÁY</span>
        </div>
      </div>

      {/* Main Content: Left Phone Frame (Real Mobile Capture) + Right 3 Device Cards */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '370px 1fr', gap: 30, minHeight: 0 }}>
        {/* Real Mobile Phone Preview with Simulated Push Banner */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              width: 336,
              height: 700,
              borderRadius: 42,
              backgroundColor: '#18181B',
              padding: 11,
              boxShadow: '0 24px 54px rgba(24, 24, 27, 0.24)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                flex: 1,
                borderRadius: 32,
                overflow: 'hidden',
                backgroundColor: '#FFFFFF',
                position: 'relative',
              }}
            >
              {mobileCapture && (
                <Img
                  src={staticFile(mobileCapture.file)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }}
                />
              )}

              {/* Focus Ring on real "Bật TB máy" button */}
              {mobileCapture?.targets?.pushBtn && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${mobileCapture.targets.pushBtn.x * 100 - 1.5}%`,
                    top: `${mobileCapture.targets.pushBtn.y * 100 - 0.8}%`,
                    width: `${mobileCapture.targets.pushBtn.w * 100 + 3}%`,
                    height: `${mobileCapture.targets.pushBtn.h * 100 + 1.6}%`,
                    borderRadius: 12,
                    border: `3px solid ${KTN_COLORS.primary}`,
                    boxShadow: '0 0 0 5px rgba(153, 27, 27, 0.18)',
                  }}
                />
              )}

              {/* Realistic Web Push Notification Banner Dropping Down */}
              <div
                style={{
                  position: 'absolute',
                  left: 12,
                  right: 12,
                  bottom: 18,
                  backgroundColor: 'rgba(24, 24, 27, 0.95)',
                  color: '#FFFFFF',
                  borderRadius: 18,
                  padding: '13px 15px',
                  boxShadow: '0 14px 32px rgba(0,0,0,0.34)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  transform: `translateY(${(1 - bannerSpring) * 40}px)`,
                  opacity: bannerSpring,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <BellRing size={15} color="#FDE68A" />
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#FDE68A' }}>KHỔNG TỬ NHÍ · TƯ VẤN</span>
                  </div>
                  <span style={{ fontSize: 11, color: '#A1A1AA' }}>Bây giờ</span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.35 }}>
                  Khách mới · Chị Nguyễn Thu Hà (Web)
                </div>
                <div style={{ fontSize: 12.5, color: '#D4D4D8', marginTop: 2 }}>
                  “Chị muốn đăng ký học thử Zoom 0đ cho bé 6 tuổi...”
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 3 Device Setup Columns + Smart Routing Footer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'space-between' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18, flex: 1 }}>
            {devices.map((dev, idx) => {
              const isActive = idx === activeDeviceIdx;
              const Icon = idx === 2 ? Laptop : Smartphone;
              const accent = idx === 1 ? KTN_COLORS.primary : idx === 0 ? KTN_COLORS.emerald : KTN_COLORS.blue;

              return (
                <div
                  key={dev.name}
                  style={{
                    backgroundColor: KTN_COLORS.surface,
                    borderRadius: 22,
                    border: isActive ? `2.5px solid ${accent}` : `1.5px solid ${KTN_COLORS.border}`,
                    borderTop: `7px solid ${accent}`,
                    padding: '22px 22px',
                    boxShadow: isActive
                      ? '0 18px 36px rgba(24, 24, 27, 0.1)'
                      : '0 6px 16px rgba(24, 24, 27, 0.04)',
                    opacity: isActive ? 1 : 0.72,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        backgroundColor: `${accent}16`,
                        color: accent,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon size={22} />
                    </div>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: accent,
                        backgroundColor: `${accent}14`,
                        padding: '4px 10px',
                        borderRadius: 999,
                      }}
                    >
                      {dev.badge}
                    </span>
                  </div>

                  <div style={{ fontSize: 20, fontWeight: 800, color: KTN_COLORS.ink, lineHeight: 1.3 }}>
                    {dev.name}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 }}>
                    {dev.steps.map((st, sIdx) => (
                      <div key={st} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 7,
                            backgroundColor: isActive ? accent : KTN_COLORS.bgAlt,
                            color: isActive ? '#FFFFFF' : KTN_COLORS.inkSoft,
                            fontFamily: KTN_FONTS.mono,
                            fontSize: 13,
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: 2,
                          }}
                        >
                          {sIdx + 1}
                        </span>
                        <span style={{ fontSize: 16, lineHeight: 1.48, fontWeight: 500, color: KTN_COLORS.inkSoft }}>
                          {st}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Smart Routing Rule Strip */}
          <div
            style={{
              backgroundColor: KTN_COLORS.emeraldLight,
              border: `1.5px solid ${KTN_COLORS.emeraldBorder}`,
              borderRadius: 18,
              padding: '16px 22px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              color: '#065F46',
            }}
          >
            <Info size={24} style={{ flexShrink: 0 }} />
            <div style={{ fontSize: 17.5, fontWeight: 700, lineHeight: 1.45 }}>
              {scene.ruleNote}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
