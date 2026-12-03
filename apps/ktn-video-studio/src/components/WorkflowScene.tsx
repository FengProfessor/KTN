import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  ArrowRight,
  BookOpen,
  Bot,
  ClipboardCheck,
  GraduationCap,
  Headset,
  Lock,
  MessageSquare,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { KTN_COLORS, KTN_FONTS } from '../styles/theme';
import { getActiveSegment } from './FrameChrome';
import type { AudioSceneManifest, CustomWorkflowCard, VideoScene, WorkflowNoteBox } from '../types';

interface WorkflowSceneProps {
  scene: VideoScene;
  sceneManifest: AudioSceneManifest;
}

const ROLES_DATA = [
  {
    code: 'Tài khoản Học viên',
    title: 'Học viên & Phụ huynh',
    icon: Users,
    accent: '#2563EB',
    canSee: 'Khóa học video · Bài tập · Điểm danh · Lịch học · Trò chuyện lớp',
    restricted: 'Không vào được khu vực quản trị hay Hộp thư Tư vấn',
    highlight: false,
  },
  {
    code: 'Tài khoản Giáo viên',
    title: 'Giáo viên đứng lớp',
    icon: GraduationCap,
    accent: '#B45309',
    canSee: 'Lớp phụ trách · Điểm danh · Chấm bài tập · Hỏi đáp bài giảng',
    restricted: 'Chỉ thấy lớp mình giảng dạy, tách biệt số liệu tài chính',
    highlight: false,
  },
  {
    code: 'Tài khoản Quản lý',
    title: 'Chủ trung tâm / Quản lý',
    icon: ShieldCheck,
    accent: '#047857',
    canSee: 'Toàn bộ trung tâm + đủ 4 mục Tư vấn (Hộp thư · Cảnh báo AI · Báo cáo · Cài đặt)',
    restricted: 'Toàn quyền tạo/khóa tài khoản, giao ca & giám sát doanh thu',
    highlight: false,
  },
  {
    code: 'Tài khoản Tư vấn viên',
    title: 'Tư vấn viên',
    icon: Headset,
    accent: KTN_COLORS.primary,
    canSee: 'CHỈ thấy duy nhất Hộp thư Tư vấn 3 cột (Web · Zalo OA · Messenger)',
    restricted: 'KHÔNG vào khu học tập · KHÔNG xem danh sách học viên · KHÔNG sửa Cài đặt',
    highlight: true,
  },
];

export const WorkflowScene: React.FC<WorkflowSceneProps> = ({ scene, sceneManifest }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const activeSeg = getActiveSegment(sceneManifest.segments, frame);
  const focusStep = typeof activeSeg?.focusStep === 'number' ? activeSeg.focusStep : 0;

  if (scene.mode === 'roles') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.08em' }}>
            BẢO MẬT DỮ LIỆU TRUNG TÂM
          </div>
          <h2 style={{ margin: '6px 0 0 0', fontSize: 34, fontWeight: 800, color: KTN_COLORS.ink }}>
            {scene.headline}
          </h2>
        </div>

        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 22 }}>
          {ROLES_DATA.map((role, idx) => {
            const Icon = role.icon;
            const rise = spring({
              frame: Math.max(0, frame - idx * 6),
              fps,
              config: { damping: 16, stiffness: 120 },
            });
            const emphasized = focusStep === 1 ? role.highlight : true;
            return (
              <div
                key={role.code}
                style={{
                  backgroundColor: role.highlight && focusStep === 1 ? KTN_COLORS.primaryLight : KTN_COLORS.surface,
                  borderRadius: 22,
                  border:
                    role.highlight && focusStep === 1
                      ? `2.5px solid ${KTN_COLORS.primary}`
                      : `1.5px solid ${KTN_COLORS.border}`,
                  borderLeft: `8px solid ${role.accent}`,
                  padding: '26px 28px',
                  boxShadow:
                    role.highlight && focusStep === 1
                      ? '0 20px 42px rgba(153, 27, 27, 0.16)'
                      : '0 8px 20px rgba(24, 24, 27, 0.05)',
                  opacity: rise * (emphasized ? 1 : 0.56),
                  transform: `translateY(${(1 - rise) * 20}px)`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 14,
                        backgroundColor: `${role.accent}18`,
                        color: role.accent,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon size={25} />
                    </div>
                    <div>
                      <div style={{ fontSize: 23, fontWeight: 800, color: KTN_COLORS.ink }}>{role.title}</div>
                      <div
                        style={{
                          fontFamily: KTN_FONTS.mono,
                          fontSize: 13,
                          fontWeight: 700,
                          color: role.accent,
                          marginTop: 2,
                        }}
                      >
                        {role.code}
                      </div>
                    </div>
                  </div>
                  {role.highlight && (
                    <span
                      style={{
                        backgroundColor: KTN_COLORS.primary,
                        color: '#FFFFFF',
                        fontSize: 12.5,
                        fontWeight: 800,
                        padding: '6px 13px',
                        borderRadius: 999,
                      }}
                    >
                      DÀNH CHO TƯ VẤN VIÊN
                    </span>
                  )}
                </div>

                <div style={{ fontSize: 18.5, lineHeight: 1.5, fontWeight: 600, color: KTN_COLORS.ink }}>
                  {role.canSee}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 15.5,
                    fontWeight: 600,
                    color: role.highlight ? KTN_COLORS.primaryDark : KTN_COLORS.muted,
                    backgroundColor: role.highlight ? '#FFFFFF' : KTN_COLORS.bg,
                    border: `1px solid ${role.highlight ? KTN_COLORS.primaryBorder : KTN_COLORS.border}`,
                    borderRadius: 12,
                    padding: '10px 14px',
                  }}
                >
                  <Lock size={16} style={{ flexShrink: 0 }} />
                  <span>{role.restricted}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const WORKFLOW_ICON_MAP = {
    message: MessageSquare,
    bot: Bot,
    usercheck: UserCheck,
    qrcode: QrCode,
    graduation: GraduationCap,
    shield: ShieldCheck,
    book: BookOpen,
    clipboard: ClipboardCheck,
    sparkles: Sparkles,
  } as const;

  const WORKFLOW_COLOR_MAP = {
    primary: KTN_COLORS.primary,
    gold: KTN_COLORS.gold,
    emerald: KTN_COLORS.emerald,
    blue: KTN_COLORS.blue,
  } as const;

  const NOTE_TONE_STYLES = {
    gold: { bg: KTN_COLORS.goldLight, border: KTN_COLORS.goldBorder, title: KTN_COLORS.gold },
    primary: { bg: KTN_COLORS.primaryLight, border: KTN_COLORS.primaryBorder, title: KTN_COLORS.primary },
    emerald: { bg: KTN_COLORS.emeraldLight, border: KTN_COLORS.emeraldBorder, title: KTN_COLORS.emerald },
    blue: { bg: KTN_COLORS.blueLight, border: KTN_COLORS.blueBorder, title: KTN_COLORS.blue },
  } as const;

  // Semi-automatic or custom 4-Step Flow Diagram
  const defaultCards = [
    {
      step: 'BƯỚC 1',
      title: 'Khách nhắn 3 kênh',
      sub: 'Trang Tư vấn · Zalo OA · Messenger',
      desc: 'Máy nhân viên lập tức báo tin ngay mỗi lượt khách nhắn.',
      icon: MessageSquare,
      color: KTN_COLORS.blue,
      activeOn: [0],
    },
    {
      step: 'BƯỚC 2',
      title: 'Bot tiếp khách 3 giây đầu',
      sub: '72 mẫu trả lời chuẩn 23/11/2026',
      desc: 'Khách hỏi chung → Bot hỏi tuổi bé, gợi ý tự học hay lớp Zoom và xin số điện thoại.',
      icon: Bot,
      color: KTN_COLORS.gold,
      activeOn: [0],
    },
    {
      step: 'BƯỚC 3',
      title: 'Bấm [Nhận ca] bất cứ lúc nào',
      sub: 'Khách gấp · Lớp VIP · Kiểm tra 200k',
      desc: 'Ngay khi bấm Nhận ca → Bot DỪNG HẲN 100%, không bao giờ xen ngang nữa!',
      icon: UserCheck,
      color: KTN_COLORS.primary,
      activeOn: [1, 2],
    },
    {
      step: 'BƯỚC 4',
      title: 'Chốt đơn VietQR & Đóng ca',
      sub: 'SePay tự đối soát · Mở khóa tự động',
      desc: 'Tạo mã VietQR ngay trong khung tin, hẹn gọi lại hoặc Đóng ca đúng kết quả.',
      icon: QrCode,
      color: KTN_COLORS.emerald,
      activeOn: [2],
    },
  ];

  const cards = scene.workflowSteps?.length
    ? scene.workflowSteps.map((c: CustomWorkflowCard, idx: number) => ({
        step: c.step,
        title: c.title,
        sub: c.sub,
        desc: c.desc,
        icon: WORKFLOW_ICON_MAP[c.iconName || 'clipboard'] || ClipboardCheck,
        color: WORKFLOW_COLOR_MAP[c.colorKey || 'primary'] || KTN_COLORS.primary,
        activeOn: c.activeOn?.length ? c.activeOn : [idx],
      }))
    : defaultCards;

  const noteBoxes: WorkflowNoteBox[] = scene.workflowNotes?.length
    ? scene.workflowNotes
    : [
        {
          title: 'KHI NÀO ĐỂ BOT ĐÓN KHÁCH?',
          text: 'Khách hỏi chung chung (“Học phí sao?”, “Khóa cho bé mới?”) → Bot hỏi tuổi, phân biệt Web với Zoom và xin số điện thoại.',
          tone: 'gold',
        },
        {
          title: 'KHI NÀO BẤM [NHẬN CA] NGAY?',
          text: 'Khách đòi gặp người thật · Lớp VIP · Kiểm tra đầu vào 200k · Kèm 1 kèm 1 · Khiếu nại hoặc bảo lưu.',
          tone: 'primary',
        },
      ];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24, justifyContent: 'center' }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 800, color: KTN_COLORS.primary, letterSpacing: '0.08em' }}>
          {scene.workflowEyebrow || 'CƠ CHẾ VẬN HÀNH THÔNG MINH'}
        </div>
        <h2 style={{ margin: '6px 0 0 0', fontSize: 35, fontWeight: 800, color: KTN_COLORS.ink }}>
          {scene.headline}
        </h2>
      </div>

      {/* 4-Step Horizontal Flow */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 34px 1fr 34px 1fr 34px 1fr', alignItems: 'stretch', gap: 8 }}>
        {cards.map((c, idx) => {
          const Icon = c.icon;
          const isActive = c.activeOn.includes(focusStep);
          const pop = spring({
            frame: Math.max(0, frame - idx * 7),
            fps,
            config: { damping: 16, stiffness: 120 },
          });
          return (
            <React.Fragment key={c.step}>
              <div
                style={{
                  backgroundColor: KTN_COLORS.surface,
                  borderRadius: 22,
                  border: isActive ? `2.5px solid ${c.color}` : `1.5px solid ${KTN_COLORS.border}`,
                  borderTop: `8px solid ${c.color}`,
                  padding: '26px 22px',
                  boxShadow: isActive ? '0 20px 40px rgba(24,24,27,0.11)' : '0 6px 14px rgba(24,24,27,0.04)',
                  opacity: pop * (isActive ? 1 : 0.65),
                  transform: `translateY(${(1 - pop) * 24}px) scale(${isActive ? 1.02 : 0.99})`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      fontFamily: KTN_FONTS.mono,
                      fontSize: 13,
                      fontWeight: 800,
                      color: c.color,
                      backgroundColor: `${c.color}16`,
                      padding: '5px 11px',
                      borderRadius: 8,
                    }}
                  >
                    {c.step}
                  </span>
                  <Icon size={26} color={c.color} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: KTN_COLORS.ink, lineHeight: 1.3 }}>
                  {c.title}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: c.color }}>{c.sub}</div>
                <div style={{ fontSize: 16.5, lineHeight: 1.55, color: KTN_COLORS.inkSoft, fontWeight: 500 }}>
                  {c.desc}
                </div>
              </div>
              {idx < cards.length - 1 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ArrowRight size={28} color={KTN_COLORS.borderStrong} strokeWidth={2.5} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Bottom Decision Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, noteBoxes.length)}, 1fr)`, gap: 22 }}>
        {noteBoxes.map((note) => {
          const style = NOTE_TONE_STYLES[note.tone || 'gold'];
          return (
            <div
              key={note.title}
              style={{
                backgroundColor: style.bg,
                border: `1.5px solid ${style.border}`,
                borderRadius: 18,
                padding: '18px 24px',
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 800, color: style.title, marginBottom: 6 }}>
                {note.title}
              </div>
              <div style={{ fontSize: 17, lineHeight: 1.5, color: KTN_COLORS.ink, fontWeight: 600 }}>
                {note.text}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
