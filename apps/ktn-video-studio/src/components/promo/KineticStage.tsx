import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { KTN_COLORS, KTN_FONTS } from '../../styles/theme';

interface KineticTextProps {
  badge?: string;
  headlineTop: string;
  headlineHighlight: string;
  callout?: string;
  align?: 'left' | 'center';
  compact?: boolean;
}

export const KineticTextBlock: React.FC<KineticTextProps> = ({
  badge,
  headlineTop,
  headlineHighlight,
  callout,
  align = 'left',
  compact = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const badgeSpring = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 200, mass: 0.7 },
  });

  const highlightSweep = interpolate(frame, [10, 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const calloutSpring = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: { damping: 16, stiffness: 180 },
  });

  const words = headlineTop.split(' ');

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: align === 'center' ? 'center' : 'flex-start',
        textAlign: align,
        fontFamily: KTN_FONTS.sans,
      }}
    >
      {badge && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: compact ? '7px 16px' : '7px 15px',
            borderRadius: 999,
            backgroundColor: KTN_COLORS.primaryLight,
            border: `1.5px solid ${KTN_COLORS.primaryBorder}`,
            color: KTN_COLORS.primary,
            fontSize: compact ? 20 : 15,
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            transform: `scale(${interpolate(badgeSpring, [0, 1], [0.82, 1])}) translateY(${interpolate(badgeSpring, [0, 1], [-12, 0])}px)`,
            opacity: badgeSpring,
            marginBottom: compact ? 14 : 14,
            boxShadow: '0 6px 18px rgba(153, 27, 27, 0.08)',
          }}
        >
          <span
            style={{
              width: compact ? 9 : 8,
              height: compact ? 9 : 8,
              borderRadius: 999,
              backgroundColor: KTN_COLORS.primary,
            }}
          />
          {badge}
        </div>
      )}

      {/* Staggered Word-by-Word Pop Headline */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: align === 'center' ? 'center' : 'flex-start',
          columnGap: compact ? 14 : 12,
          rowGap: 4,
          marginBottom: compact ? 12 : 12,
        }}
      >
        {words.map((w, idx) => {
          const wSpring = spring({
            frame: Math.max(0, frame - (3 + idx * 3)),
            fps,
            config: { damping: 14, stiffness: 230, mass: 0.65 },
          });
          return (
            <span
              key={`${w}-${idx}`}
              style={{
                display: 'inline-block',
                fontSize: compact ? 54 : 46,
                fontWeight: 800,
                lineHeight: 1.12,
                letterSpacing: '-0.025em',
                color: KTN_COLORS.ink,
                transform: `translateY(${interpolate(wSpring, [0, 1], [24, 0])}px) rotate(${interpolate(wSpring, [0, 1], [-2.5, 0])}deg)`,
                opacity: wSpring,
              }}
            >
              {w}
            </span>
          );
        })}
      </div>

      {/* Special Highlight Pill with Brush Sweep */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: compact ? '12px 26px' : '11px 22px',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 14px 32px rgba(153, 27, 27, 0.22)',
          transform: `rotate(${interpolate(highlightSweep, [0, 1], [-2.2, -0.8])}deg) scale(${interpolate(highlightSweep, [0, 0.8, 1], [0.92, 1.03, 1])})`,
          marginBottom: compact ? 14 : 16,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(120deg, #991B1B 0%, #B91C1C 62%, #D97706 100%)',
            clipPath: `inset(0 ${(1 - highlightSweep) * 100}% 0 0 round 16px)`,
          }}
        />
        <span
          style={{
            position: 'relative',
            zIndex: 1,
            fontSize: compact ? 46 : 38,
            fontWeight: 800,
            lineHeight: 1.16,
            letterSpacing: '-0.015em',
            color: '#FFFFFF',
            opacity: interpolate(highlightSweep, [0.18, 0.65], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
          }}
        >
          {headlineHighlight}
        </span>
      </div>

      {callout && (
        <div
          style={{
            fontSize: compact ? 24 : 21,
            fontWeight: 600,
            lineHeight: 1.4,
            color: KTN_COLORS.inkSoft,
            maxWidth: compact ? 860 : 540,
            opacity: calloutSpring,
            transform: `translateY(${interpolate(calloutSpring, [0, 1], [14, 0])}px)`,
          }}
        >
          {callout}
        </div>
      )}
    </div>
  );
};

export const AnimatedScoreCard: React.FC<{ compact?: boolean; lang?: 'vi' | 'en' }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: Math.max(0, frame - 20),
    fps,
    config: { damping: 14, stiffness: 180 },
  });
  const scoreVal = interpolate(frame, [22, 52], [0, 9.5], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 14,
        padding: compact ? '12px 22px' : '14px 20px',
        borderRadius: 18,
        backgroundColor: '#ECFDF5',
        border: '2px solid #6EE7B7',
        boxShadow: '0 14px 28px rgba(4, 120, 87, 0.14)',
        transform: `scale(${interpolate(enter, [0, 1], [0.8, 1])}) translateY(${interpolate(enter, [0, 1], [16, 0])}px)`,
        opacity: enter,
      }}
    >
      <div
        style={{
          padding: compact ? '6px 14px' : '8px 16px',
          borderRadius: 12,
          backgroundColor: '#047857',
          color: '#FFFFFF',
          fontFamily: KTN_FONTS.mono,
          fontSize: compact ? 30 : 28,
          fontWeight: 800,
        }}
      >
        {scoreVal.toFixed(1)}/10
      </div>
      <div style={{ textAlign: 'left', fontFamily: KTN_FONTS.sans }}>
        <div style={{ fontSize: compact ? 22 : 17, fontWeight: 800, color: '#065F46' }}>
          {isEn ? 'Teacher graded & praised!' : 'Cô giáo đã chấm & khen!'}
        </div>
        <div style={{ fontSize: compact ? 18 : 14, fontWeight: 600, color: '#047857' }}>
          {isEn ? 'Clear & natural 3rd-tone pronunciation' : 'Phát âm thanh 3 rất rõ và tự nhiên'}
        </div>
      </div>
    </div>
  );
};

export const RadicalFusionChip: React.FC<{ compact?: boolean; lang?: 'vi' | 'en' }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const merge = spring({
    frame: Math.max(0, frame - 24),
    fps,
    config: { damping: 12, stiffness: 170 },
  });
  const pop = spring({
    frame: Math.max(0, frame - 34),
    fps,
    config: { damping: 11, stiffness: 220 },
  });

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? 14 : 12,
        padding: compact ? '12px 24px' : '12px 18px',
        borderRadius: 20,
        backgroundColor: '#FFFBEB',
        border: '2px solid #FCD34D',
        boxShadow: '0 12px 28px rgba(180, 83, 9, 0.14)',
        opacity: merge,
        transform: `translateY(${interpolate(merge, [0, 1], [16, 0])}px)`,
      }}
    >
      <span
        style={{
          padding: '6px 14px',
          borderRadius: 12,
          backgroundColor: '#FFE4E6',
          color: '#9F1239',
          fontSize: compact ? 32 : 26,
          fontWeight: 800,
        }}
      >
        女
      </span>
      <span style={{ fontSize: compact ? 26 : 22, fontWeight: 800, color: '#B45309' }}>+</span>
      <span
        style={{
          padding: '6px 14px',
          borderRadius: 12,
          backgroundColor: '#E0F2FE',
          color: '#075985',
          fontSize: compact ? 32 : 26,
          fontWeight: 800,
        }}
      >
        子
      </span>
      <span style={{ fontSize: compact ? 26 : 22, fontWeight: 800, color: '#B45309' }}>=</span>
      <span
        style={{
          padding: '6px 16px',
          borderRadius: 12,
          backgroundColor: '#991B1B',
          color: '#FDE047',
          fontSize: compact ? 34 : 28,
          fontWeight: 800,
          transform: `scale(${interpolate(pop, [0, 0.7, 1], [0.5, 1.18, 1])})`,
        }}
      >
        好
      </span>
      <span style={{ fontSize: compact ? 21 : 16, fontWeight: 800, color: '#78350F', marginLeft: 4 }}>
        {isEn ? 'Goodness · Love' : 'Tốt đẹp · Yêu thương'}
      </span>
    </div>
  );
};

export const GamesModeBadges: React.FC<{ compact?: boolean; lang?: 'vi' | 'en' }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';

  const items = [
    { label: isEn ? 'Panda Cheer Squad' : 'Gấu trúc cổ vũ', bg: '#ECFDF5', border: '#6EE7B7', text: '#065F46' },
    { label: isEn ? 'Zombie Defense' : 'Bắn Zombie', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
    { label: isEn ? '1v1 Word Match' : 'Đấu ghép chữ 1-1', bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' },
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
          frame: Math.max(0, frame - (16 + idx * 5)),
          fps,
          config: { damping: 14, stiffness: 205 },
        });
        return (
          <div
            key={it.label}
            style={{
              padding: compact ? '8px 16px' : '9px 16px',
              borderRadius: 999,
              backgroundColor: it.bg,
              border: `1.5px solid ${it.border}`,
              color: it.text,
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 20 : 16,
              fontWeight: 800,
              boxShadow: '0 8px 18px rgba(0,0,0,0.05)',
              transform: `scale(${interpolate(s, [0, 1], [0.78, 1])}) translateY(${interpolate(s, [0, 1], [12, 0])}px)`,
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

export const LeaderboardHighlightsCard: React.FC<{ compact?: boolean; lang?: 'vi' | 'en' }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';

  const rows = [
    {
      tag: isEn ? 'Podium' : 'Bục Vàng',
      label: isEn ? (compact ? 'Daily Top 3' : 'Daily Top 3 Spotlight') : (compact ? 'Top 3 mỗi ngày' : 'Vinh danh Top 3 mỗi ngày'),
      bg: '#FEF3C7',
      border: '#F59E0B',
      badge: '#B45309',
    },
    {
      tag: isEn ? 'Rankings' : 'Xếp hạng',
      label: isEn ? 'Weekly · Monthly · Yearly' : 'Tuần · Tháng · Năm',
      bg: '#FFFFFF',
      border: '#E5E7EB',
      badge: '#4B5563',
    },
    {
      tag: isEn ? 'Class Cup' : 'Thi đua',
      label: isEn ? (compact ? 'Your Class Cup' : 'Compete by Class') : (compact ? 'Riêng Lớp của con' : 'Xem riêng theo Lớp của con'),
      bg: '#FFFFFF',
      border: '#FECACA',
      badge: '#991B1B',
    },
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: compact ? 'row' : 'column',
        flexWrap: 'nowrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: compact ? 8 : 10,
        width: compact ? 'auto' : '100%',
        maxWidth: compact ? 996 : 490,
        padding: compact ? '9px 12px' : '14px 16px',
        borderRadius: compact ? 16 : 20,
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        border: `2px solid ${KTN_COLORS.goldBorder}`,
        boxShadow: '0 14px 32px rgba(180, 83, 9, 0.14)',
        fontFamily: KTN_FONTS.sans,
      }}
    >
      {rows.map((r, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (16 + idx * 5)),
          fps,
          config: { damping: 14, stiffness: 200 },
        });
        return (
          <div
            key={r.tag}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: compact ? 6 : 12,
              padding: compact ? '6px 11px' : '9px 14px',
              borderRadius: 12,
              backgroundColor: r.bg,
              border: `1.5px solid ${r.border}`,
              whiteSpace: 'nowrap',
              transform: `translateY(${interpolate(s, [0, 1], [14, 0])}px) scale(${interpolate(s, [0, 1], [0.92, 1])})`,
              opacity: s,
            }}
          >
            <span
              style={{
                fontSize: compact ? 15 : 14,
                fontWeight: 800,
                color: r.badge,
                letterSpacing: '0.02em',
              }}
            >
              {r.tag}
            </span>
            <span style={{ fontSize: compact ? 15 : 16, fontWeight: 700, color: KTN_COLORS.ink }}>
              {r.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const InstallStepPills: React.FC<{ variant: 'desktop' | 'mobile'; compact?: boolean; lang?: 'vi' | 'en' }> = ({
  variant,
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';

  const steps =
    variant === 'desktop'
      ? (isEn
          ? ['1. Click Download', '2. Save to Computer', '3. Install & Launch']
          : ['1. Bấm nút Tải xuống', '2. Tải về máy tính', '3. Cài đặt sẵn dùng ngay'])
      : (isEn
          ? ['Android: ⋮ → Install app', 'iPhone: Share ↑ → Home Screen']
          : ['Android: dấu ⋮ → Cài ứng dụng', 'iPhone: Chia sẻ ↑ → Màn hình chính']);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: 10,
      }}
    >
      {steps.map((label, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (16 + idx * 5)),
          fps,
          config: { damping: 14, stiffness: 205 },
        });
        return (
          <div
            key={label}
            style={{
              padding: compact ? '8px 14px' : '9px 15px',
              borderRadius: 999,
              backgroundColor: idx === 0 ? '#FEF2F2' : idx === 1 ? '#FEF3C7' : '#ECFDF5',
              border: `1.5px solid ${idx === 0 ? '#FECACA' : idx === 1 ? '#FDE68A' : '#6EE7B7'}`,
              color: idx === 0 ? '#991B1B' : idx === 1 ? '#92400E' : '#065F46',
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 18 : 15.5,
              fontWeight: 800,
              boxShadow: '0 8px 18px rgba(0,0,0,0.05)',
              transform: `scale(${interpolate(s, [0, 1], [0.8, 1])})`,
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

export const NotifReadyChips: React.FC<{ compact?: boolean; lang?: 'vi' | 'en' }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';
  const items = isEn
    ? ['1. Tap Bell Icon', '2. Enable Alerts', '3. Click Allow']
    : ['1. Bấm hình Chuông', '2. Bật thông báo', '3. Chọn Cho phép'];

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: 8,
      }}
    >
      {items.map((txt, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (14 + idx * 5)),
          fps,
          config: { damping: 14, stiffness: 195 },
        });
        const highlight = idx === 2;
        return (
          <div
            key={txt}
            style={{
              padding: compact ? '8px 14px' : '8px 14px',
              borderRadius: 12,
              backgroundColor: highlight ? '#065F46' : '#FFFFFF',
              border: `1.5px solid ${highlight ? '#065F46' : KTN_COLORS.goldBorder}`,
              color: highlight ? '#FFFFFF' : KTN_COLORS.ink,
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 18 : 15,
              fontWeight: 800,
              transform: `scale(${interpolate(s, [0, 1], [0.84, 1])})`,
              opacity: s,
            }}
          >
            {txt}
          </div>
        );
      })}
    </div>
  );
};
