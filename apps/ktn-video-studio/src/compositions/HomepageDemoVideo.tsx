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
import scriptsDataVi from '../data/homepage-demo-scripts.json';
import scriptsDataEn from '../data/homepage-demo-scripts-en.json';
import audioManifestVi from '../data/homepage-demo-audio-manifest.json';
import audioManifestEn from '../data/homepage-demo-audio-en-manifest.json';
import clipsManifestVi from '../data/homepage-demo-clips-manifest.json';
import clipsManifestEn from '../data/homepage-demo-clips-en-manifest.json';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import {
  AnimatedScoreCard,
  KineticTextBlock,
  LeaderboardHighlightsCard,
  RadicalFusionChip,
} from '../components/promo/KineticStage';

export type HomepageDemoTrack = 'web' | 'zoom';
export type HomepageDemoVariant = 'desktop' | 'mobile';
export type HomepageDemoLang = 'vi' | 'en';

interface DemoSceneDef {
  id: string;
  part: 'intro' | 'main' | 'practice' | 'outro';
  partLabel: string;
  kind: string;
  badge: string;
  headlineTop: string;
  headlineHighlight: string;
  callout?: string;
  clipKey: string;
  spoken: string;
  subtitle: string;
}

interface ClipEntry {
  file: string;
  durationSec: number;
}

const BGM_LOOP_FRAMES = Math.round(17.14 * 30);

const IntroPillsStrip: React.FC<{
  items: Array<{ label: string; bg: string; border: string; text: string }>;
  compact?: boolean;
}> = ({ items, compact = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: 10,
      }}
    >
      {items.map((it, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (16 + idx * 5)),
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
              fontSize: compact ? 20 : 15.5,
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

const NotificationFourGroupsStrip: React.FC<{ compact?: boolean; lang?: HomepageDemoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';
  const groups = [
    { num: '1', label: isEn ? 'Class reminders (30m prior)' : 'Nhắc lịch học (trước 30p)', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
    { num: '2', label: isEn ? 'Homework & teacher grades' : 'Bài tập & điểm cô chấm', bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46' },
    { num: '3', label: isEn ? 'Class messages & Q&A' : 'Tin nhắn & hỏi đáp lớp', bg: '#EFF6FF', border: '#BFDBFE', text: '#1D4ED8' },
    { num: '4', label: isEn ? 'Academic & tuition notices' : 'Học vụ & lịch học phí', bg: '#FFFBEB', border: '#FDE68A', text: '#92400E' },
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 10,
        width: '100%',
        maxWidth: compact ? 860 : 570,
      }}
    >
      {groups.map((g, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (16 + idx * 14)),
          fps,
          config: { damping: 14, stiffness: 195 },
        });
        return (
          <div
            key={g.num}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: compact ? '10px 14px' : '9px 13px',
              borderRadius: 14,
              backgroundColor: g.bg,
              border: `1.5px solid ${g.border}`,
              color: g.text,
              fontFamily: KTN_FONTS.sans,
              fontSize: compact ? 19 : 15,
              fontWeight: 800,
              boxShadow: '0 6px 14px rgba(0,0,0,0.04)',
              opacity: s,
              transform: `translateY(${interpolate(s, [0, 1], [12, 0])}px) scale(${interpolate(s, [0, 1], [0.92, 1])})`,
            }}
          >
            <span
              style={{
                width: compact ? 28 : 24,
                height: compact ? 28 : 24,
                borderRadius: 999,
                backgroundColor: g.text,
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: compact ? 16 : 13,
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              {g.num}
            </span>
            <span style={{ lineHeight: 1.25 }}>{g.label}</span>
          </div>
        );
      })}
    </div>
  );
};

const FlashcardStepStrip: React.FC<{ compact?: boolean; lang?: HomepageDemoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const steps =
    lang === 'en'
      ? ['1. Flip flashcard', '2. Hear native voice', '3. Trace every stroke']
      : ['1. Lật thẻ chữ', '2. Nghe đọc mẫu', '3. Tập viết nét'];
  const activeIdx = Math.min(2, Math.floor(frame / 55));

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

const GamesModeStrip: React.FC<{ compact?: boolean; lang?: HomepageDemoLang }> = ({
  compact = false,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';

  const items = [
    { label: isEn ? '4 Vocabulary Games' : '4 Trò chơi ôn từ', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
    { label: isEn ? 'Panda Cheer Squad' : 'Gấu trúc cổ vũ', bg: '#ECFDF5', border: '#6EE7B7', text: '#065F46' },
    { label: isEn ? '2-Player Word Battle' : 'Đấu ghép chữ 2 người', bg: '#FEF3C7', border: '#FDE68A', text: '#92400E' },
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: compact ? 'center' : 'flex-start',
        gap: 10,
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
              fontSize: compact ? 20 : 15.5,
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

const SceneWidget: React.FC<{ kind: string; compact?: boolean; lang?: HomepageDemoLang }> = ({
  kind,
  compact,
  lang = 'vi',
}) => {
  const isEn = lang === 'en';
  switch (kind) {
    case 'hook_web':
      return (
        <IntroPillsStrip
          compact={compact}
          items={[
            { label: isEn ? 'Full Video Roadmap' : 'Video đủ lộ trình', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
            { label: isEn ? 'Detailed Exercises' : 'Bài tập chi tiết', bg: '#FFFBEB', border: '#FDE68A', text: '#92400E' },
            { label: isEn ? 'Real Teacher Coaching' : 'Cô giáo kèm cặp thật', bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46' },
          ]}
        />
      );
    case 'hook_zoom':
      return (
        <IntroPillsStrip
          compact={compact}
          items={[
            { label: isEn ? 'In-Person Class Quality' : 'Kèm cặp như trực tiếp', bg: '#FEF2F2', border: '#FECACA', text: '#991B1B' },
            { label: isEn ? 'Portal & Class Chat' : 'Sổ liên lạc & nhóm lớp', bg: '#FFFBEB', border: '#FDE68A', text: '#92400E' },
            { label: isEn ? '4 Smart Alert Groups' : '4 nhóm thông báo', bg: '#ECFDF5', border: '#A7F3D0', text: '#065F46' },
          ]}
        />
      );
    case 'coaching':
      return <AnimatedScoreCard compact={compact} lang={lang} />;
    case 'notifications_4':
      return <NotificationFourGroupsStrip compact={compact} lang={lang} />;
    case 'flashcards':
      return <FlashcardStepStrip compact={compact} lang={lang} />;
    case 'radicals':
      return <RadicalFusionChip compact={compact} lang={lang} />;
    case 'games':
      return <GamesModeStrip compact={compact} lang={lang} />;
    case 'leaderboard':
      return <LeaderboardHighlightsCard compact={compact} lang={lang} />;
    default:
      return null;
  }
};

const ZoomLiveShowcaseOverlay: React.FC<{
  durationFrames: number;
  compact?: boolean;
  lang?: HomepageDemoLang;
}> = ({ durationFrames, compact = false, lang = 'vi' }) => {
  const frame = useCurrentFrame();
  const isEn = lang === 'en';
  const splitFrame = Math.floor(durationFrames * 0.48);
  const opacity = interpolate(
    frame,
    [0, 10, Math.max(20, splitFrame - 14), splitFrame],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  if (opacity <= 0.01) return null;

  const scale1 = interpolate(frame, [0, splitFrame], [1.0, 1.07], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const showSecond = frame >= Math.floor(splitFrame * 0.52);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity,
        backgroundColor: '#18181B',
        overflow: 'hidden',
        zIndex: 12,
      }}
    >
      <Img
        src={staticFile(
          showSecond
            ? 'homepage-demo-assets/real_class_speaking_live.jpg'
            : 'homepage-demo-assets/real_class_interactive_didi.jpg'
        )}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale1})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.05) 45%, rgba(24,24,27,0.82) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: compact ? 18 : 28,
          right: compact ? 18 : 28,
          bottom: compact ? 22 : 26,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontFamily: KTN_FONTS.sans,
        }}
      >
        <span
          style={{
            alignSelf: 'flex-start',
            padding: compact ? '5px 12px' : '5px 14px',
            borderRadius: 999,
            backgroundColor: '#D97706',
            color: '#FFFFFF',
            fontSize: compact ? 16 : 14,
            fontWeight: 800,
          }}
        >
          {isEn ? 'REAL SMALL-GROUP ZOOM CLASS' : 'LỚP ZOOM SĨ SỐ NHỎ THỰC TẾ'}
        </span>
        <div
          style={{
            fontSize: compact ? 22 : 24,
            fontWeight: 800,
            color: '#FFFFFF',
            lineHeight: 1.3,
          }}
        >
          {isEn
            ? 'Teachers watch mouth shapes & correct pronunciation live for every child'
            : <>Cô giáo sửa khẩu hình &amp; tương tác trực tiếp với từng con</>}
        </div>
      </div>
    </div>
  );
};

const TrackOutroStage: React.FC<{ track: HomepageDemoTrack; isMobile: boolean; lang?: HomepageDemoLang }> = ({
  track,
  isMobile,
  lang = 'vi',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isEn = lang === 'en';

  const cards = isEn
    ? track === 'web'
      ? [
          {
            tag: 'FLEXIBLE STUDY TIME',
            title: 'Video lessons & timestamped notes',
            desc: 'Complete roadmap from preschool to standard certificates · Auto-saved daily progress.',
            accent: '#991B1B',
            bg: '#FEF2F2',
            border: '#FECACA',
          },
          {
            tag: 'STANDARD ROADMAP',
            title: 'Structured workbooks & detailed exercises',
            desc: 'Practice listening, reading, and writing step by step right after each video.',
            accent: '#B45309',
            bg: '#FFFBEB',
            border: '#FDE68A',
          },
          {
            tag: 'REAL COACHING + PRACTICE HUB',
            title: 'Personal teacher grading & 605 flashcards, 214 radicals, 4 games',
            desc: 'Send notebook photos or voice clips for corrections, Q&A answers, and weekly Class Cup fun.',
            accent: '#047857',
            bg: '#ECFDF5',
            border: '#A7F3D0',
          },
        ]
      : [
          {
            tag: 'CLOSE LIVE GUIDANCE',
            title: 'Small 4–8 student classes or 1-on-1 coaching',
            desc: 'Live pronunciation correction like an in-person room · One-tap schedule access.',
            accent: '#991B1B',
            bg: '#FEF2F2',
            border: '#FECACA',
          },
          {
            tag: 'PORTAL & FOCUSED CHAT',
            title: 'Quality tracking & distraction-free class chat',
            desc: 'Track attendance, pending homework, and pinned schedules — with all 4 alert groups.',
            accent: '#B45309',
            bg: '#FFFBEB',
            border: '#FDE68A',
          },
          {
            tag: 'DAILY PRACTICE HUB',
            title: '605 flashcards, 214 visual radicals & 4 fun games',
            desc: 'Reinforce words after every Zoom class and climb the Leaderboard for the Class Cup.',
            accent: '#047857',
            bg: '#ECFDF5',
            border: '#A7F3D0',
          },
        ]
    : track === 'web'
      ? [
          {
            tag: 'CHỦ ĐỘNG GIỜ HỌC',
            title: 'Video bài giảng & ghi chú theo mốc giờ',
            desc: 'Đủ lộ trình từ mầm non đến chứng chỉ chuẩn · Tự lưu tiến độ học mỗi ngày.',
            accent: '#991B1B',
            bg: '#FEF2F2',
            border: '#FECACA',
          },
          {
            tag: 'LỘ TRÌNH CHUẨN',
            title: 'Giáo trình & hệ thống bài tập chi tiết',
            desc: 'Thực hành nghe, đọc, viết từng bước ngay sau mỗi bài giảng.',
            accent: '#B45309',
            bg: '#FFFBEB',
            border: '#FDE68A',
          },
          {
            tag: 'CÔ KÈM THẬT + TỰ LUYỆN',
            title: 'Cô chấm sửa tận tâm & 605 thẻ, 214 bộ thủ, 4 trò chơi',
            desc: 'Gửi ảnh vở hoặc thu âm để cô sửa lỗi, giải đáp và thi đua Cúp Lớp mỗi tuần.',
            accent: '#047857',
            bg: '#ECFDF5',
            border: '#A7F3D0',
          },
        ]
      : [
          {
            tag: 'TRỰC TIẾP SÁT SAO',
            title: 'Sĩ số nhỏ 4–8 bé hoặc 1 kèm 1 chất lượng cao',
            desc: 'Cô sửa khẩu hình và phát âm trực tiếp · Tối ưu lịch học để con vào lớp dễ dàng.',
            accent: '#991B1B',
            bg: '#FEF2F2',
            border: '#FECACA',
          },
          {
            tag: 'SỔ LIÊN LẠC & NHÓM LỚP',
            title: 'Kiểm tra chất lượng học tập & trò chuyện tập trung',
            desc: 'Theo dõi chuyên cần, bài tập cần sửa, ghim lịch cố định — đủ 4 nhóm thông báo.',
            accent: '#B45309',
            bg: '#FFFBEB',
            border: '#FDE68A',
          },
          {
            tag: 'ÔN LUYỆN MỖI NGÀY',
            title: 'Trọn bộ 605 thẻ từ vựng, 214 bộ thủ & 4 trò chơi vui',
            desc: 'Củng cố từ vựng sau buổi Zoom và cùng bạn bè thi đua trên Bảng Xếp Hạng lớp.',
            accent: '#047857',
            bg: '#ECFDF5',
            border: '#A7F3D0',
          },
        ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: isMobile ? 18 : 16,
        width: '100%',
        fontFamily: KTN_FONTS.sans,
      }}
    >
      {cards.map((c, idx) => {
        const s = spring({
          frame: Math.max(0, frame - (10 + idx * 8)),
          fps,
          config: { damping: 15, stiffness: 185 },
        });
        return (
          <div
            key={c.tag}
            style={{
              padding: isMobile ? '22px 26px' : '20px 24px',
              borderRadius: 22,
              backgroundColor: '#FFFFFF',
              border: `2px solid ${c.border}`,
              boxShadow: '0 14px 30px rgba(24,24,27,0.08)',
              transform: `translateY(${interpolate(s, [0, 1], [24, 0])}px)`,
              opacity: s,
            }}
          >
            <span
              style={{
                display: 'inline-block',
                padding: isMobile ? '4px 12px' : '4px 11px',
                borderRadius: 999,
                backgroundColor: c.bg,
                color: c.accent,
                fontSize: isMobile ? 16 : 13,
                fontWeight: 800,
                letterSpacing: '0.05em',
                marginBottom: 8,
              }}
            >
              {c.tag}
            </span>
            <div style={{ fontSize: isMobile ? 27 : 22, fontWeight: 800, color: KTN_COLORS.ink, marginBottom: 4 }}>
              {c.title}
            </div>
            <div style={{ fontSize: isMobile ? 21 : 16.5, fontWeight: 500, color: KTN_COLORS.inkSoft, lineHeight: 1.42 }}>
              {c.desc}
            </div>
          </div>
        );
      })}

      <div
        style={{
          marginTop: 4,
          padding: isMobile ? '16px 24px' : '14px 20px',
          borderRadius: 18,
          background: 'linear-gradient(90deg, #991B1B, #B91C1C 65%, #D97706)',
          color: '#FFFFFF',
          fontSize: isMobile ? 22 : 17.5,
          fontWeight: 800,
          textAlign: 'center',
          boxShadow: '0 14px 32px rgba(153,27,27,0.25)',
        }}
      >
        {isEn
          ? <>Tap &ldquo;Book Free Trial&rdquo; or &ldquo;Chat for Advice&rdquo; right below!</>
          : <>Bấm &ldquo;Đăng ký học thử 0đ&rdquo; hoặc &ldquo;Nhắn tư vấn chọn gói&rdquo; ngay bên dưới!</>}
      </div>
    </div>
  );
};

const SceneSlide: React.FC<{
  track: HomepageDemoTrack;
  scene: DemoSceneDef;
  durationFrames: number;
  variant: HomepageDemoVariant;
  lang: HomepageDemoLang;
  clip: ClipEntry;
}> = ({ track, scene, durationFrames, variant, lang, clip }) => {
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
  const safeClipSec = Math.max(2, (clip.durationSec || 6) - 0.15);
  const rate =
    safeClipSec > sceneSec + 0.4
      ? Math.min(1.55, Number((safeClipSec / sceneSec).toFixed(3)))
      : 1;
  const loopFrames = Math.max(45, Math.floor((safeClipSec / rate) * fps));

  const hasWidget = [
    'hook_web',
    'hook_zoom',
    'coaching',
    'notifications_4',
    'flashcards',
    'radicals',
    'games',
    'leaderboard',
  ].includes(scene.kind);

  if (scene.kind === 'outro_web' || scene.kind === 'outro_zoom') {
    return (
      <AbsoluteFill style={{ opacity: fadeOut }}>
        <div
          style={{
            position: 'absolute',
            top: isMobile ? 102 : 96,
            left: isMobile ? 54 : 60,
            right: isMobile ? 54 : 60,
            bottom: isMobile ? 132 : 92,
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: isMobile ? 'flex-start' : 'space-between',
            gap: isMobile ? 34 : 48,
          }}
        >
          <div
            style={{
              width: isMobile ? '100%' : 620,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: isMobile ? 'center' : 'flex-start',
              gap: 18,
            }}
          >
            <Img
              src={staticFile('brand/ktn-logo.png')}
              style={{
                width: isMobile ? 96 : 86,
                height: isMobile ? 96 : 86,
                borderRadius: 22,
                boxShadow: '0 14px 32px rgba(153,27,27,0.18)',
              }}
            />
            <KineticTextBlock
              badge={scene.badge}
              headlineTop={scene.headlineTop}
              headlineHighlight={scene.headlineHighlight}
              callout={scene.callout}
              align={isMobile ? 'center' : 'left'}
              compact={isMobile}
            />
          </div>

          <div style={{ width: isMobile ? '100%' : 1080, flexShrink: 0 }}>
            <TrackOutroStage track={track} isMobile={isMobile} lang={lang} />
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (isMobile) {
    const screenW = hasWidget ? 470 : 526;
    const screenH = Math.round((screenW * 844) / 390);
    const phoneW = screenW + 20;
    const phoneH = screenH + 38;
    const phoneTop = scene.kind === 'notifications_4' ? 660 : hasWidget ? 576 : 476;

    return (
      <AbsoluteFill style={{ opacity: fadeOut }}>
        <div
          style={{
            position: 'absolute',
            top: 100,
            left: 52,
            right: 52,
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

        {hasWidget && (
          <div
            style={{
              position: 'absolute',
              top: 472,
              left: 44,
              right: 44,
              display: 'flex',
              justifyContent: 'center',
              zIndex: 15,
            }}
          >
            <SceneWidget kind={scene.kind} compact lang={lang} />
          </div>
        )}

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
                playbackRate={rate}
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            </Loop>

            {scene.kind === 'zoom_live' && (
              <ZoomLiveShowcaseOverlay durationFrames={durationFrames} compact lang={lang} />
            )}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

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
          {hasWidget && <SceneWidget kind={scene.kind} lang={lang} />}
        </div>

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
              {isEn
                ? track === 'web'
                  ? 'Little Confucius · Student Web Course Preview'
                  : 'Little Confucius · Live Zoom Class Preview'
                : track === 'web'
                  ? 'Khổng Tử Nhí · Trải nghiệm Khóa Web cho con'
                  : 'Khổng Tử Nhí · Trải nghiệm Lớp Zoom cho con'}
            </div>
            <div style={{ width: 42 }} />
          </div>

          <div style={{ width: 1120, height: 700, position: 'relative', backgroundColor: '#FFFDF9' }}>
            <Loop durationInFrames={loopFrames}>
              <OffthreadVideo
                src={staticFile(clip.file)}
                playbackRate={rate}
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'fill',
                }}
              />
            </Loop>

            {scene.kind === 'zoom_live' && (
              <ZoomLiveShowcaseOverlay durationFrames={durationFrames} lang={lang} />
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const HomepageDemoVideo: React.FC<{
  track: HomepageDemoTrack;
  variant: HomepageDemoVariant;
  lang?: HomepageDemoLang;
}> = ({ track = 'web', variant, lang = 'vi' }) => {
  const frame = useCurrentFrame();
  const isMobile = variant === 'mobile';
  const isEn = lang === 'en';
  const scriptsData = isEn ? scriptsDataEn : scriptsDataVi;
  const audioManifest = isEn ? audioManifestEn : audioManifestVi;
  const clipsManifest = isEn ? clipsManifestEn : clipsManifestVi;
  const trackData = (scriptsData.tracks as Record<string, { scenes: DemoSceneDef[] }>)[track];
  const trackAudio = (audioManifest.tracks as Record<
    string,
    {
      totalFrames: number;
      scenes: Array<{
        id: string;
        part: string;
        audioFile: string;
        audioStartOffsetFrames: number;
        audioDurationFrames: number;
        fromFrame: number;
        durationFrames: number;
      }>;
    }
  >)[track];

  const scenes = trackData.scenes;
  const timeline = trackAudio.scenes;
  const totalFrames = Number(trackAudio.totalFrames);
  const clipMap = (isMobile ? clipsManifest.mobile : clipsManifest.desktop) as Record<string, ClipEntry>;

  const activeEntryIdx = timeline.findIndex(
    (t) => frame >= t.fromFrame && frame < t.fromFrame + t.durationFrames
  );
  const currentScene = activeEntryIdx >= 0 ? scenes[activeEntryIdx] : scenes[scenes.length - 1];
  const progressPct = Math.min(100, (frame / Math.max(1, totalFrames)) * 100);

  const orb1X = Math.sin(frame * 0.018) * 35;
  const orb1Y = Math.cos(frame * 0.014) * 28;
  const orb2X = Math.cos(frame * 0.016) * 40;
  const orb2Y = Math.sin(frame * 0.02) * 30;

  const bgmSlices: number[] = [];
  for (let start = 0; start < totalFrames; start += BGM_LOOP_FRAMES) {
    bgmSlices.push(start);
  }

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#FDFBF7',
        backgroundImage: 'radial-gradient(rgba(153, 27, 27, 0.045) 1.2px, transparent 1.2px)',
        backgroundSize: '26px 26px',
        fontFamily: KTN_FONTS.sans,
        overflow: 'hidden',
      }}
    >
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
            background: 'linear-gradient(90deg, #CB3D30, #D97706)',
          }}
        />
      </div>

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
            backgroundColor: 'rgba(255,255,255,0.92)',
            border: `1.5px solid ${KTN_COLORS.goldBorder}`,
            fontSize: isMobile ? 19 : 14,
            fontWeight: 800,
            color: KTN_COLORS.primary,
          }}
        >
          {currentScene?.partLabel || (isEn ? 'LITTLE CONFUCIUS ACADEMY' : 'KHỔNG TỬ NHÍ')}
        </div>
      </div>

      {bgmSlices.map((startFrame) => {
        const dur = Math.min(BGM_LOOP_FRAMES, totalFrames - startFrame);
        return (
          <Sequence key={`bgm-${startFrame}`} from={startFrame} durationInFrames={dur}>
            <Audio
              src={staticFile(audioManifest.sfx.bgm)}
              volume={(localF) => {
                const gFrame = startFrame + localF;
                const fadeIn = interpolate(gFrame, [0, 18], [0.03, 0.13], {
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

      {scenes.map((scene, idx) => {
        const tInfo = timeline[idx];
        const clip = clipMap[scene.clipKey] || Object.values(clipMap)[0];
        const sfxFile =
          scene.part === 'practice' || scene.kind === 'coaching' || scene.part === 'outro'
            ? audioManifest.sfx.sparkle
            : audioManifest.sfx.pop;

        return (
          <React.Fragment key={scene.id}>
            <Sequence from={tInfo.fromFrame} durationInFrames={tInfo.durationFrames}>
              <SceneSlide
                track={track}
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
              <Audio src={staticFile(sfxFile)} volume={0.2} />
            </Sequence>
          </React.Fragment>
        );
      })}

      {currentScene && (
        <div
          style={{
            position: 'absolute',
            bottom: isMobile ? 32 : 20,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'center',
            padding: '0 34px',
            zIndex: 50,
          }}
        >
          <div
            style={{
              maxWidth: isMobile ? 960 : 1240,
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
