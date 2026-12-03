import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import type { VideoScene } from '../types';

interface PricingMatrixSceneProps {
  scene: VideoScene;
}

const AGE_CARDS = [
  {
    age: 'Bé 4 tuổi',
    track: 'Chưa đủ tuổi chính khóa',
    color: '#64748B',
    lines: [
      'Chính khóa KTN bắt đầu từ 5 tuổi.',
      'Tư vấn nhẹ nhàng, mời phụ huynh theo dõi trước — đủ 5 tuổi vào Lộ Mini.',
    ],
  },
  {
    age: '5 – 6 tuổi (Mầm non)',
    track: 'Lộ Mini · Mã MINI-01',
    color: '#047857',
    lines: [
      'Web tự học: 360.000đ/tháng · 1.080.000đ/3 tháng',
      'Lớp Zoom 60 phút (4–6 bé): 2.500.000đ/3 tháng (1.500k + 1.000k)',
      'VIP Lộ Mini: 4.500.000đ/3 tháng · Tặng Học thử Zoom 0đ',
    ],
  },
  {
    age: '7 – 11 tuổi (Tiểu học)',
    track: 'Lộ 1 · Mã KIDS-01',
    color: KTN_COLORS.primary,
    lines: [
      'Web tự học: 360.000đ/tháng · 1.080.000đ/3 tháng',
      'Lớp Zoom 75 phút (4–6 bé): 2.900.000đ/3 tháng (1.500k + 1.400k)',
      'VIP Lộ 1: 5.000.000đ/3 tháng (2.500k + 2.500k)',
    ],
  },
  {
    age: '12 – 18 tuổi (Cấp 2–3)',
    track: 'HSK Mini · Mã HSK-MINI',
    color: '#B45309',
    lines: [
      'Web tự học: 360.000đ/tháng · 1.080.000đ/3 tháng',
      'Lớp Zoom 90 phút (6–8 bạn): 5.000.000đ/40 buổi (2.500k + 2.500k)',
      'Nền tảng Pinyin, giao tiếp & định hướng chứng chỉ HSK',
    ],
  },
];

const EXTRA_CARDS = [
  {
    title: '21 Khóa Video lẻ & Trọn bộ COMBO-6',
    badge: 'MỞ KHÓA TỰ ĐỘNG',
    color: KTN_COLORS.primary,
    detail: 'Video lẻ: 360k/1 tháng · 720k/2 tháng · 1.080k/3 tháng  |  Trọn bộ COMBO-6: 2.990.000đ (gốc 6.000.000đ)',
  },
  {
    title: 'Kiểm tra đầu vào & Học thử',
    badge: 'PHÂN BIỆT RÕ',
    color: '#2563EB',
    detail: 'Bé đã học nơi khác muốn vào lớp cao hơn → Kiểm tra 200.000đ  |  Bé mới tinh → Học thử Zoom 0đ',
  },
  {
    title: 'Văn hóa 1 kèm 1 & Người đi làm 1 kèm 1',
    badge: 'NHẬN CA NGAY',
    color: '#047857',
    detail: 'Văn hóa Cấp 3: 1.530k/1.400k/820k · Cấp 1–2: 1.250k/1.100k/750k  |  Đi làm: Cơ bản 963k · Chuyên sâu 1.500k',
  },
];

export const PricingMatrixScene: React.FC<PricingMatrixSceneProps> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.08em' }}>
            BẢNG TRA CỨU NHANH CHO TƯ VẤN VIÊN
          </div>
          <h2 style={{ margin: '4px 0 0 0', fontSize: 33, fontWeight: 800, color: KTN_COLORS.ink }}>
            {scene.headline}
          </h2>
        </div>
        <div
          style={{
            fontFamily: KTN_FONTS.mono,
            fontSize: 14,
            fontWeight: 800,
            color: '#FFFFFF',
            backgroundColor: KTN_COLORS.primary,
            padding: '8px 16px',
            borderRadius: 10,
          }}
        >
          BẢNG GIÁ CHUẨN · 23/11/2026
        </div>
      </div>

      {/* Top 4 Age Track Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 18 }}>
        {AGE_CARDS.map((card, idx) => {
          const pop = spring({
            frame: Math.max(0, frame - idx * 5),
            fps,
            config: { damping: 16, stiffness: 120 },
          });
          return (
            <div
              key={card.age}
              style={{
                backgroundColor: KTN_COLORS.surface,
                borderRadius: 20,
                border: `1.5px solid ${KTN_COLORS.border}`,
                borderTop: `7px solid ${card.color}`,
                padding: '20px 20px',
                boxShadow: '0 10px 26px rgba(24, 24, 27, 0.05)',
                opacity: pop,
                transform: `translateY(${(1 - pop) * 18}px)`,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 21, fontWeight: 800, color: card.color }}>{card.age}</div>
              <div
                style={{
                  fontFamily: KTN_FONTS.mono,
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: KTN_COLORS.ink,
                  backgroundColor: KTN_COLORS.bg,
                  padding: '5px 10px',
                  borderRadius: 8,
                }}
              >
                {card.track}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 4 }}>
                {card.lines.map((line) => (
                  <div
                    key={line}
                    style={{
                      fontSize: 15.5,
                      lineHeight: 1.48,
                      fontWeight: 600,
                      color: KTN_COLORS.inkSoft,
                      paddingLeft: 12,
                      borderLeft: `3px solid ${card.color}55`,
                    }}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom 3 High-Value Policy Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, justifyContent: 'center' }}>
        {EXTRA_CARDS.map((ex, idx) => {
          const pop = spring({
            frame: Math.max(0, frame - 18 - idx * 6),
            fps,
            config: { damping: 18, stiffness: 120 },
          });
          return (
            <div
              key={ex.title}
              style={{
                backgroundColor: KTN_COLORS.surface,
                borderRadius: 16,
                border: `1.5px solid ${KTN_COLORS.border}`,
                borderLeft: `7px solid ${ex.color}`,
                padding: '16px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
                opacity: pop,
                transform: `translateX(${(1 - pop) * 20}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 340 }}>
                <span
                  style={{
                    fontFamily: KTN_FONTS.mono,
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: ex.color,
                    padding: '5px 10px',
                    borderRadius: 8,
                    flexShrink: 0,
                  }}
                >
                  {ex.badge}
                </span>
                <span style={{ fontSize: 18.5, fontWeight: 800, color: KTN_COLORS.ink }}>{ex.title}</span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 600, color: KTN_COLORS.inkSoft, flex: 1 }}>
                {ex.detail}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
