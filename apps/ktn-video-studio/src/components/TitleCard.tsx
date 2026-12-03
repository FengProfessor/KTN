import React from 'react';
import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import type { BrandConfig, VideoScriptDef, VideoScene } from '../types';

interface TitleCardProps {
  video: VideoScriptDef;
  scene: VideoScene;
  brand: BrandConfig;
}

export const TitleCard: React.FC<TitleCardProps> = ({ video, scene, brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardRise = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const agendaItems = scene.agenda || [];

  return (
    <div
      style={{
        flex: 1,
        display: 'grid',
        gridTemplateColumns: '1.25fr 0.9fr',
        gap: 36,
        alignItems: 'center',
        padding: '12px 12px',
      }}
    >
      {/* Left Hero Editorial Block */}
      <div
        style={{
          backgroundColor: KTN_COLORS.surface,
          borderRadius: 28,
          border: `1.5px solid ${KTN_COLORS.border}`,
          padding: '48px 50px',
          boxShadow: '0 20px 44px rgba(24, 24, 27, 0.06)',
          position: 'relative',
          overflow: 'hidden',
          transform: `translateY(${(1 - cardRise) * 28}px)`,
          opacity: cardRise,
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 8,
            backgroundColor: KTN_COLORS.primary,
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 26 }}>
          <Img
            src={staticFile('brand/ktn-logo.png')}
            style={{
              width: 68,
              height: 68,
              borderRadius: 16,
              objectFit: 'cover',
              border: `2px solid ${KTN_COLORS.primaryBorder}`,
            }}
          />
          <div>
            <div
              style={{
                display: 'inline-block',
                backgroundColor: KTN_COLORS.primaryLight,
                color: KTN_COLORS.primary,
                border: `1px solid ${KTN_COLORS.primaryBorder}`,
                fontSize: 14,
                fontWeight: 800,
                letterSpacing: '0.06em',
                padding: '5px 14px',
                borderRadius: 999,
              }}
            >
              {video.badge}
            </div>
            <div style={{ fontSize: 15, color: KTN_COLORS.muted, fontWeight: 600, marginTop: 6 }}>
              {video.audience} · {video.dateMeta || `Đồng bộ bảng giá ${brand.updatedDate}`}
            </div>
          </div>
        </div>

        <h1
          style={{
            margin: 0,
            fontSize: 48,
            fontWeight: 800,
            lineHeight: 1.22,
            color: KTN_COLORS.ink,
            letterSpacing: '-0.02em',
          }}
        >
          {video.title}
        </h1>

        <p
          style={{
            marginTop: 22,
            marginBottom: 32,
            fontSize: 22,
            lineHeight: 1.55,
            color: KTN_COLORS.inkSoft,
            fontWeight: 500,
          }}
        >
          {video.subtitle}
        </p>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            backgroundColor: KTN_COLORS.goldLight,
            border: `1.5px solid ${KTN_COLORS.goldBorder}`,
            borderRadius: 14,
            padding: '12px 20px',
            color: KTN_COLORS.gold,
            fontSize: 16,
            fontWeight: 700,
          }}
        >
          <ShieldCheck size={20} strokeWidth={2.4} />
          <span>{video.footerBadge || `Tài liệu đào tạo chính thức · ${brand.name} · Hotline ${brand.hotline}`}</span>
        </div>
      </div>

      {/* Right Structured Agenda Card */}
      <div
        style={{
          backgroundColor: KTN_COLORS.primary,
          borderRadius: 28,
          padding: '44px 40px',
          color: '#FFFFFF',
          boxShadow: '0 22px 48px rgba(153, 27, 27, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          gap: 22,
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '0.1em', color: '#FDE68A' }}>
          NỘI DUNG CHÍNH TRONG VIDEO
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {agendaItems.map((item, idx) => {
            const itemSpring = spring({
              frame: Math.max(0, frame - 8 - idx * 7),
              fps,
              config: { damping: 16, stiffness: 140 },
            });
            return (
              <div
                key={item}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 14,
                  backgroundColor: 'rgba(255, 255, 255, 0.11)',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  borderRadius: 16,
                  padding: '16px 18px',
                  opacity: itemSpring,
                  transform: `translateX(${(1 - itemSpring) * 24}px)`,
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 999,
                    backgroundColor: '#FDE68A',
                    color: KTN_COLORS.primaryDark,
                    fontFamily: KTN_FONTS.mono,
                    fontSize: 15,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  {idx + 1}
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.4 }}>{item}</div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 4,
            paddingTop: 18,
            borderTop: '1px solid rgba(255, 255, 255, 0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 15,
            fontWeight: 600,
            color: '#FEE2E2',
          }}
        >
          <CheckCircle2 size={18} />
          <span>{video.captureSourceLabel || 'Quay từ giao diện thật ứng dụng KTN · Chuẩn Full HD 1080p'}</span>
        </div>
      </div>
    </div>
  );
};
