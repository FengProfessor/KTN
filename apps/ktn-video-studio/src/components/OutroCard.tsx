import React from 'react';
import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { CheckCircle2, Globe, PhoneCall } from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import type { BrandConfig, VideoScene } from '../types';

interface OutroCardProps {
  scene: VideoScene;
  brand: BrandConfig;
}

export const OutroCard: React.FC<OutroCardProps> = ({ scene, brand }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const highlights = scene.highlights || [];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 26, justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 800,
              letterSpacing: '0.09em',
              color: KTN_COLORS.primary,
              marginBottom: 8,
            }}
          >
            {scene.outroEyebrow || 'TỔNG KẾT & GHI NHỚ NHANH'}
          </div>
          <h2 style={{ margin: 0, fontSize: 38, fontWeight: 800, color: KTN_COLORS.ink }}>
            {scene.headline}
          </h2>
        </div>
        <Img
          src={staticFile('brand/ktn-logo.png')}
          style={{
            width: 72,
            height: 72,
            borderRadius: 18,
            border: `2px solid ${KTN_COLORS.primaryBorder}`,
          }}
        />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(1, highlights.length)}, 1fr)`,
          gap: 24,
        }}
      >
        {highlights.map((h, idx) => {
          const rise = spring({
            frame: Math.max(0, frame - idx * 8),
            fps,
            config: { damping: 16, stiffness: 120 },
          });
          return (
            <div
              key={h.tag}
              style={{
                backgroundColor: KTN_COLORS.surface,
                borderRadius: 22,
                border: `1.5px solid ${KTN_COLORS.border}`,
                borderTop: `6px solid ${idx === 0 ? KTN_COLORS.primary : idx === 1 ? KTN_COLORS.gold : KTN_COLORS.emerald}`,
                padding: '28px 28px',
                boxShadow: '0 14px 32px rgba(24, 24, 27, 0.06)',
                transform: `translateY(${(1 - rise) * 26}px)`,
                opacity: rise,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  color: idx === 0 ? KTN_COLORS.primary : idx === 1 ? KTN_COLORS.gold : KTN_COLORS.emerald,
                }}
              >
                <CheckCircle2 size={18} strokeWidth={2.5} />
                <span>{h.tag}</span>
              </div>
              <div style={{ fontSize: 21, lineHeight: 1.55, fontWeight: 600, color: KTN_COLORS.ink }}>
                {h.text}
              </div>
            </div>
          );
        })}
      </div>

      {/* Official Links Footer Strip */}
      <div
        style={{
          backgroundColor: KTN_COLORS.primary,
          color: '#FFFFFF',
          borderRadius: 20,
          padding: '22px 32px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '0 16px 36px rgba(153, 27, 27, 0.18)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Globe size={24} color="#FDE68A" />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#FDE68A', letterSpacing: '0.06em' }}>
              {scene.urlFooterLabel || 'ĐƯỜNG DẪN CHÍNH THỨC HỆ THỐNG'}
            </div>
            <div style={{ fontFamily: KTN_FONTS.mono, fontSize: 17, fontWeight: 700, marginTop: 3 }}>
              {scene.urlFooterValue || `${brand.loginUrl} · ${brand.publicConsultUrl}`}
            </div>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            backgroundColor: 'rgba(255,255,255,0.14)',
            border: '1px solid rgba(255,255,255,0.24)',
            borderRadius: 14,
            padding: '10px 20px',
            fontSize: 18,
            fontWeight: 800,
          }}
        >
          <PhoneCall size={20} color="#FDE68A" />
          <span>Hotline: {brand.hotline}</span>
        </div>
      </div>
    </div>
  );
};
