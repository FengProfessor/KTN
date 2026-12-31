import React, { useEffect, useState } from 'react';
import {
  Shield,
  Save,
  Plus,
  Trash2,
  BookOpen,
  Users,
  AlertCircle,
  Bot,
  Eye,
  KeyRound,
  RotateCcw,
  ChevronDown,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import {
  buildCourseDurationPreset,
  getCourseDurationUnitOptions,
  parseCourseDurationPreset,
} from '@/lib/utils';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import type {
  ConsultationAdvisor,
  ConsultationAdvisorRole,
  ConsultationBotFlow,
  ConsultationExample,
  ConsultationGuidanceConfig,
  CourseDurationPreset,
  CourseDurationUnit,
  KtnCourse,
} from '@/types/ktn.types';
import { detectConsultationExamplePii } from '../utils/consultationHelpers';

interface ConsultationSettingsPanelProps {
  isDemoMode: boolean;
  isOpsManager?: boolean;
  advisors: ConsultationAdvisor[];
  courses: KtnCourse[];
  onAdvisorsChanged: () => void;
  onSandboxEventTriggered?: () => void;
}

const DEFAULT_GUIDANCE: ConsultationGuidanceConfig = {
  course_ids: [],
  duration_presets: {},
  policy: 'Tư vấn lịch sự, không tự bịa học phí/ưu đãi/link thanh toán ngoài dữ liệu hệ thống.',
  examples: [],
  bot_enabled: true,
  checkout_enabled: true,
};

const DEFAULT_BOT_FLOW: ConsultationBotFlow = {
  welcome_message:
    'Chào anh/chị! Em là Trợ lý Tư vấn & Hỗ trợ Học Viện Khổng Tử Nhí (KTN). Anh/chị cần tìm khóa học hay hỗ trợ lịch học, nghỉ học, học bù, học phí ạ?',
  root_buttons: {
    kids: 'Tìm khóa cho bé (5–18 tuổi)',
    adult: 'Tiếng Trung người đi làm',
    support: 'Hỗ trợ học viên (Lịch · Nghỉ · Bù · Học phí)',
    trial: 'Học thử & Cách học',
    handoff: 'Chat trực tiếp với tư vấn viên',
  },
  support_intro:
    'Em hỗ trợ ngay cho học viên & phụ huynh KTN ạ! Anh/chị chọn "Xác minh SĐT" để tra lịch học/đơn hàng, hoặc chọn "Tạo phiếu hỗ trợ" để gửi yêu cầu nghỉ học, học bù, bảo lưu, học phí, kỹ thuật nhé.',
  kids_intro:
    'KTN chia lộ trình riêng theo từng độ tuổi (5–6 tuổi: Lộ Mini · Tiểu học từ 7 tuổi: Lộ 1 · Cấp 2–3: HSK Mini; bé 4 tuổi chưa đủ tuổi sẽ được tư vấn thời điểm phù hợp). Bé nhà mình đang ở nhóm tuổi nào ạ?',
  kids_branches: {
    age_4_6: {
      label: 'Bé 5–6 tuổi (Mầm non · Lộ Mini)',
      reply:
        'Với bé 5–6 tuổi mới làm quen, KTN tư vấn Lộ Mini (làm quen nghe nói, phản xạ tự nhiên):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có video mẫu, giáo trình, tài liệu và nộp bài trên hệ thống để cô chấm/nhận xét.\n• Học Zoom trực tiếp cùng cô (sửa phát âm, tương tác 2 chiều): 2.500.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.000.000đ) · VIP Lộ Mini: 4.500.000đ/3 tháng (2.500.000đ + 2.000.000đ).\n• Lưu ý: bé 4 tuổi hiện chưa đủ tuổi bắt đầu chính khóa, anh/chị nhắn tuổi bé để em tư vấn thời điểm phù hợp ạ.',
      course_id: '65e7636a0a1b61000825c2ef',
    },
    age_7_11: {
      label: 'Bé 7–11 tuổi (Tiểu học · Lộ 1)',
      reply:
        'Với bé tiểu học từ 7 tuổi trở lên mới bắt đầu, KTN tư vấn bắt đầu từ Lộ 1 (nền tảng Pinyin phát âm chuẩn, giao tiếp phản xạ rồi làm quen chữ Hán):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có giáo trình, tài liệu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét.\n• Học Zoom trực tiếp cùng cô (nhắc nhở, tương tác & sửa phát âm trực tiếp): 2.900.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.400.000đ); hoặc lớp VIP Lộ 1: 5.000.000đ/3 tháng (chia 2 đợt: 2.500.000đ + 2.500.000đ). Nếu bé đã từng học nơi khác, có thể làm bài kiểm tra đầu vào (phí test 200.000đ).',
      course_id: '65e769bd637339000870618f',
    },
    age_12_15: {
      label: 'Bé 12–18 tuổi (Cấp 2–3 · HSK Mini)',
      reply:
        'Với học sinh cấp 2–3 mới bắt đầu, KTN tư vấn lộ trình HSK Mini / HSK nhập môn (hệ thống Pinyin, từ vựng, ngữ pháp giao tiếp & nền tảng chứng chỉ HSK):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có giáo trình, tài liệu và bài tập nộp giáo viên chấm/nhận xét.\n• Học Zoom trực tiếp cùng giảng viên: 5.000.000đ/40 buổi (chia 2 đợt: 2.500.000đ + 2.500.000đ).',
      course_id: 'HSK_MINI',
    },
  },
  adult_intro:
    'Khổng Tử Nhí tư vấn trực tiếp ngay trên Web theo đúng mục tiêu công việc của anh/chị (kèm 1:1 linh hoạt buổi tối/cuối tuần hoặc khóa video nền tảng HSK). Anh/chị ưu tiên mục tiêu nào ạ?',
  adult_branches: {
    office: {
      label: 'Giao tiếp công sở · Gói Cơ bản 963k',
      reply:
        '• Gói Cơ bản 1 kèm 1 (963.000đ/tháng · 8 buổi/tháng): phù hợp người mới bắt đầu hoặc mất gốc muốn xây nền tảng phát âm, pinyin và giao tiếp công sở đều đặn.\n• Có buổi trải nghiệm 1:1 trực tiếp với giáo viên trước khi xếp lớp. Bấm "Chat với tư vấn viên xếp lịch 1:1" ngay bên dưới để em kiểm tra giờ trống (tối/cuối tuần) trên Web luôn ạ.',
    },
    trade: {
      label: 'Nhập hàng · Đàm phán đối tác (1.500k)',
      reply:
        '• Gói Chuyên sâu 1 kèm 1 (1.500.000đ/tháng · 8 buổi/tháng): tập trung tình huống thực tế trao đổi nhà cung cấp, báo giá nhập hàng, từ vựng ngành & xử lý công việc nhanh với đối tác.\n• Bấm "Chat với tư vấn viên xếp lịch 1:1" ngay trên Web để cô kiểm tra ca trống khớp giờ rảnh của anh/chị ạ.',
    },
    hsk: {
      label: 'Tự học nền tảng / Chứng chỉ HSK 3.0',
      reply:
        'Nếu anh/chị muốn chủ động học ngoài giờ trên điện thoại hoặc máy tính trước khi lên 1:1, khóa Video Tiêu Chuẩn New HSK (3.0) giúp nắm chắc từ vựng, phát âm và cấu trúc câu theo chuẩn mới (gói Web 360.000đ/tháng · combo 3 tháng 1.080.000đ).',
      course_id: '6adadba969897b0002482ca5',
    },
  },
  trial_intro:
    'Tại KTN hiện có 2 hình thức học: Web tự học linh hoạt (360.000đ/tháng · combo 3 tháng 1.080.000đ) và lớp Zoom trực tiếp theo ca cố định cùng giáo viên. Anh/chị muốn xem chi tiết hình thức nào ạ?',
  trial_video: {
    label: 'Học Web tự học (Xem bài mẫu · 360k/tháng)',
    reply:
      'Khóa Web tự học mở linh hoạt mọi lúc trên điện thoại, iPad và máy tính: có video bài giảng mẫu để bé nghe luyện theo, đầy đủ giáo trình, tài liệu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét theo quyền lợi gói (360.000đ/tháng hoặc combo 3 tháng 1.080.000đ). Nếu bé cần cô sửa phát âm và nhắc nhở trực tiếp trong buổi học thì nên chọn lớp Zoom ạ.',
  },
  trial_live: {
    label: 'Học thử Zoom 0đ cùng cô (Trực tiếp online)',
    reply:
      'Lớp Zoom có giáo viên tương tác 2 chiều, khuyến khích nói, nhắc nhở tập trung và sửa phát âm trực tiếp theo ca cố định. KTN hỗ trợ 1 buổi học thử 0đ (kèm đánh giá phát âm/năng khiếu miễn phí) cho bé mới bắt đầu. Anh/chị bấm nút bên dưới để nối tư vấn viên xếp lịch học thử ngay trên Web ạ.',
  },
};

function mergeBotFlow(raw?: ConsultationBotFlow | null): ConsultationBotFlow {
  if (!raw || typeof raw !== 'object') return DEFAULT_BOT_FLOW;
  return {
    welcome_message: raw.welcome_message || DEFAULT_BOT_FLOW.welcome_message,
    root_buttons: { ...DEFAULT_BOT_FLOW.root_buttons, ...(raw.root_buttons || {}) },
    support_intro: raw.support_intro || DEFAULT_BOT_FLOW.support_intro,
    kids_intro: raw.kids_intro || DEFAULT_BOT_FLOW.kids_intro,
    kids_branches: {
      age_4_6: { ...DEFAULT_BOT_FLOW.kids_branches.age_4_6, ...(raw.kids_branches?.age_4_6 || {}) },
      age_7_11: { ...DEFAULT_BOT_FLOW.kids_branches.age_7_11, ...(raw.kids_branches?.age_7_11 || {}) },
      age_12_15: { ...DEFAULT_BOT_FLOW.kids_branches.age_12_15, ...(raw.kids_branches?.age_12_15 || {}) },
    },
    adult_intro: raw.adult_intro || DEFAULT_BOT_FLOW.adult_intro,
    adult_branches: {
      office: { ...DEFAULT_BOT_FLOW.adult_branches.office, ...(raw.adult_branches?.office || {}) },
      trade: { ...DEFAULT_BOT_FLOW.adult_branches.trade, ...(raw.adult_branches?.trade || {}) },
      hsk: { ...DEFAULT_BOT_FLOW.adult_branches.hsk, ...(raw.adult_branches?.hsk || {}) },
    },
    trial_intro: raw.trial_intro || DEFAULT_BOT_FLOW.trial_intro,
    trial_video: { ...DEFAULT_BOT_FLOW.trial_video, ...(raw.trial_video || {}) },
    trial_live: { ...DEFAULT_BOT_FLOW.trial_live, ...(raw.trial_live || {}) },
  };
}

type PreviewFlowStep =
  | 'ROOT'
  | 'KIDS'
  | 'KIDS_4_6'
  | 'KIDS_7_11'
  | 'KIDS_12_15'
  | 'ADULT'
  | 'ADULT_OFFICE'
  | 'ADULT_TRADE'
  | 'ADULT_HSK'
  | 'TRIAL'
  | 'TRIAL_VIDEO'
  | 'TRIAL_LIVE'
  | 'HANDOFF';

export const ConsultationSettingsPanel: React.FC<ConsultationSettingsPanelProps> = ({
  isDemoMode,
  isOpsManager = false,
  advisors,
  courses,
  onAdvisorsChanged,
  onSandboxEventTriggered: _onSandboxEventTriggered,
}) => {
  const { tr } = useI18n();
  const addToast = useUiStore((s) => s.addToast);

  const [guidance, setGuidance] = useState<ConsultationGuidanceConfig>(DEFAULT_GUIDANCE);
  const [customDurationCourses, setCustomDurationCourses] = useState<Record<string, boolean>>({});
  const [botFlow, setBotFlow] = useState<ConsultationBotFlow>(DEFAULT_BOT_FLOW);
  const [previewStep, setPreviewStep] = useState<PreviewFlowStep>('ROOT');
  const [maxExamples, setMaxExamples] = useState(120);
  const [piiError, setPiiError] = useState<string | null>(null);
  const [savingGuidance, setSavingGuidance] = useState(false);

  const [newAdvEmail, setNewAdvEmail] = useState('');
  const [newAdvName, setNewAdvName] = useState('');
  const [newAdvRole, setNewAdvRole] = useState<ConsultationAdvisorRole>('advisor');
  const [newAdvPassword, setNewAdvPassword] = useState('');
  const [editingPwdEmail, setEditingPwdEmail] = useState<string | null>(null);
  const [editingPwdValue, setEditingPwdValue] = useState('');
  const [savingAdv, setSavingAdv] = useState(false);
  const [lastCreatedCredentials, setLastCreatedCredentials] = useState<{
    email: string;
    name: string;
    role: ConsultationAdvisorRole;
    password: string;
  } | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  useEffect(() => {
    let active = true;
    if (isDemoMode) {
      setGuidance({
        ...DEFAULT_GUIDANCE,
        course_ids: courses.slice(0, 2).map((c) => c.id),
      });
      return;
    }
    void ktnApi
      .getConsultationGuidance()
      .then((res) => {
        if (active && res?.config) {
          setGuidance(res.config);
          if (res.config.bot_flow) {
            setBotFlow(mergeBotFlow(res.config.bot_flow));
          }
        }
      })
      .catch(() => {
        // tolerate missing/unmocked guidance during partial setups
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, courses]);

  const handleLoadResearchDraft = async () => {
    try {
      if (isDemoMode) {
        setGuidance((prev) => ({
          ...prev,
          examples: [
            ...prev.examples,
            {
              question: 'Bé 6 tuổi chưa biết gì nên học khóa nào?',
              answer: 'Bé 6 tuổi mới bắt đầu phù hợp với lộ trình Chinese For Kids làm quen phát âm và từ vựng qua hình ảnh.',
              hints: ['trẻ em', '6 tuổi', 'mới bắt đầu'],
            },
          ].slice(0, maxExamples),
        }));
        return;
      }
      const draft = await ktnApi.getConsultationGuidanceDraft();
      setMaxExamples(draft.maxExamples || 120);
      if (draft.bot_flow) {
        setBotFlow(mergeBotFlow(draft.bot_flow));
      }
      setGuidance((prev) => ({
        ...prev,
        policy: draft.policy || prev.policy,
        examples: (draft.examples || []).slice(0, draft.maxExamples || 120),
      }));
      addToast({
        title: tr(`Đã nạp ${draft.examples?.length || 0} mẫu nghiên cứu`, 'Loaded research draft'),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Không thể nạp bộ mẫu', 'Failed to load draft'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleSaveGuidance = async () => {
    setPiiError(null);
    if (guidance.examples.length > maxExamples) {
      setPiiError(
        tr(
          `Số lượng mẫu vượt quá giới hạn ${maxExamples}.`,
          `Examples exceed limit of ${maxExamples}.`
        )
      );
      return;
    }
    if (guidance.course_ids.length > 10) {
      setPiiError(tr('Tối đa 10 khóa học tư vấn.', 'Max 10 courses.'));
      return;
    }

    for (let i = 0; i < guidance.examples.length; i++) {
      const ex = guidance.examples[i];
      const joined = `${ex.question}\n${ex.answer}\n${(ex.hints || []).join(' ')}`;
      const pii = detectConsultationExamplePii(joined);
      if (pii.hasPii) {
        setPiiError(
          tr(
            `Mẫu #${i + 1} chứa thông tin nhạy cảm (${pii.reasons.join(', ')}) — vui lòng xóa email, SĐT hoặc link trước khi lưu.`,
            `Example #${i + 1} contains personal info (${pii.reasons.join(', ')}) — remove email, phone, or URL before saving.`
          )
        );
        return;
      }
    }

    const flowTexts = [
      botFlow.welcome_message,
      botFlow.kids_intro,
      botFlow.adult_intro,
      botFlow.trial_intro,
      ...Object.values(botFlow.root_buttons),
      ...Object.values(botFlow.kids_branches).flatMap((b) => [b.label, b.reply]),
      ...Object.values(botFlow.adult_branches).flatMap((b) => [b.label, b.reply]),
      botFlow.trial_video.label,
      botFlow.trial_video.reply,
      botFlow.trial_live.label,
      botFlow.trial_live.reply,
    ].join('\n');
    const flowPii = detectConsultationExamplePii(flowTexts);
    if (flowPii.hasPii) {
      setPiiError(
        tr(
          `Kịch bản trả lời tự động chứa thông tin cá nhân (${flowPii.reasons.join(', ')}) — vui lòng xóa email, SĐT hoặc link trước khi lưu.`,
          `Auto-reply flow contains personal info (${flowPii.reasons.join(', ')}) — remove email, phone, or link before saving.`
        )
      );
      return;
    }

    setSavingGuidance(true);
    try {
      if (!isDemoMode) {
        const res = await ktnApi.saveConsultationGuidance({
          policy: guidance.policy,
          examples: guidance.examples,
          course_ids: guidance.course_ids,
          duration_presets: guidance.duration_presets,
          bot_enabled: guidance.bot_enabled,
          checkout_enabled: guidance.checkout_enabled,
          bot_flow: botFlow,
        });
        if (res?.config) {
          setGuidance(res.config);
          if (res.config.bot_flow) setBotFlow(mergeBotFlow(res.config.bot_flow));
        }
      }
      addToast({
        title: tr('Đã lưu cài đặt tư vấn', 'Consultation settings saved'),
        variant: 'success',
      });
    } catch (err) {
      setPiiError(err instanceof Error ? err.message : tr('Lưu thất bại', 'Save failed'));
    } finally {
      setSavingGuidance(false);
    }
  };

  const handleSaveAdvisor = async (payload: {
    email: string;
    name: string;
    active: boolean;
    role: ConsultationAdvisorRole;
    password?: string;
  }) => {
    setSavingAdv(true);
    try {
      if (!isDemoMode) {
        await ktnApi.saveConsultationAdvisor(payload);
      }
      if (payload.password && payload.password.trim()) {
        setLastCreatedCredentials({
          email: payload.email,
          name: payload.name,
          role: payload.role,
          password: payload.password.trim(),
        });
        setCopiedCredentials(false);
      }
      onAdvisorsChanged();
      addToast({
        title: tr(`Đã cập nhật nhân sự ${payload.email}`, `Saved advisor ${payload.email}`),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Lỗi lưu nhân sự', 'Advisor save error'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSavingAdv(false);
    }
  };

  const toggleCourseInCatalog = (courseId: string) => {
    setGuidance((prev) => {
      const exists = prev.course_ids.includes(courseId);
      if (exists) {
        return { ...prev, course_ids: prev.course_ids.filter((id) => id !== courseId) };
      }
      if (prev.course_ids.length >= 10) return prev;
      return {
        ...prev,
        course_ids: [...prev.course_ids, courseId],
        duration_presets: {
          ...prev.duration_presets,
          [courseId]: prev.duration_presets[courseId] || '1m',
        },
      };
    });
  };

  return (
    <div data-testid="crm-settings-panel" className="min-w-0 max-w-full space-y-4 overflow-x-hidden text-xs">
      {/* Advisors Management */}
      <section
        data-testid="crm-advisor-staff-section"
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900">
            <Users className="h-4 w-4 text-red-800" />
            <span>{tr('Nhân sự tư vấn & Phân quyền', 'Consultation Staff & Permissions')}</span>
          </h3>
          <span className="text-[11px] text-stone-500">
            {tr(
              'Tư vấn viên: đăng nhập chỉ thấy Hộp thư Tư vấn · Quản lý: toàn quyền',
              'Advisor: Consultation Inbox only · Manager: Full access'
            )}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-2">
          <input
            type="email"
            data-testid="crm-new-advisor-email"
            value={newAdvEmail}
            onChange={(e) => setNewAdvEmail(e.target.value)}
            placeholder="advisor@khongtunhi.com"
            className="min-w-[170px] flex-1 rounded-xl border border-stone-200 px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            data-testid="crm-new-advisor-name"
            value={newAdvName}
            onChange={(e) => setNewAdvName(e.target.value)}
            placeholder={tr('Họ tên nhân viên', 'Advisor name')}
            className="min-w-[140px] flex-1 rounded-xl border border-stone-200 px-3 py-1.5 text-xs"
          />
          <select
            data-testid="crm-new-advisor-role"
            value={isOpsManager ? 'advisor' : newAdvRole}
            onChange={(e) =>
              setNewAdvRole((isOpsManager ? 'advisor' : e.target.value) as ConsultationAdvisorRole)
            }
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="advisor">{tr('Tư vấn viên', 'Advisor')}</option>
            {!isOpsManager && <option value="manager">{tr('Quản lý', 'Manager')}</option>}
          </select>
          <input
            type="password"
            data-testid="crm-new-advisor-password"
            value={newAdvPassword}
            onChange={(e) => setNewAdvPassword(e.target.value)}
            placeholder={tr(
              !isOpsManager && newAdvRole === 'manager'
                ? 'Mật khẩu Web (>=8 ký tự)'
                : 'Mật khẩu Web (>=6 ký tự)',
              'Web Password'
            )}
            className="min-w-[165px] rounded-xl border border-stone-200 px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            data-testid="crm-add-advisor-btn"
            disabled={!newAdvEmail.trim() || savingAdv}
            onClick={async () => {
              const targetRole: ConsultationAdvisorRole = isOpsManager ? 'advisor' : newAdvRole;
              const pwd = newAdvPassword.trim();
              const minLen = targetRole === 'manager' ? 8 : 6;
              if (pwd && pwd.length < minLen) {
                addToast({
                  title: tr(`Mật khẩu phải từ ${minLen} ký tự trở lên.`, `Password must be at least ${minLen} chars.`),
                  variant: 'error',
                });
                return;
              }
              await handleSaveAdvisor({
                email: newAdvEmail.trim(),
                name: newAdvName.trim() || newAdvEmail.trim(),
                active: true,
                role: targetRole,
                ...(pwd ? { password: pwd } : {}),
              });
              setNewAdvEmail('');
              setNewAdvName('');
              setNewAdvPassword('');
            }}
            className="rounded-xl bg-red-800 px-3 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-40"
          >
            {tr('Thêm / Cập nhật', 'Save Advisor')}
          </button>
        </div>

        {lastCreatedCredentials && (
          <div
            data-testid="crm-advisor-credentials-banner"
            className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50/90 p-3 text-xs text-emerald-950"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <p className="font-bold text-emerald-950">
                  {tr(
                    `Đã lưu thông tin đăng nhập cho ${lastCreatedCredentials.name}`,
                    `Saved login credentials for ${lastCreatedCredentials.name}`
                  )}
                </p>
                <p className="text-[11px] text-emerald-900">
                  {tr('Link đăng nhập:', 'Login link:')}{' '}
                  <span className="font-mono font-semibold select-all">
                    {typeof window !== 'undefined'
                      ? window.location.hash
                        ? `${window.location.origin}${window.location.pathname}#/login`
                        : `${window.location.origin}/login`
                      : 'https://khongtunhi.com/hoc'}
                  </span>
                </p>
                <p className="text-[11px] text-emerald-900">
                  Email: <span className="font-mono font-bold select-all">{lastCreatedCredentials.email}</span> ·{' '}
                  {tr('Mật khẩu:', 'Password:')}{' '}
                  <span className="font-mono font-bold select-all">{lastCreatedCredentials.password}</span> ·{' '}
                  {tr('Quyền:', 'Role:')}{' '}
                  <strong>
                    {lastCreatedCredentials.role === 'manager'
                      ? tr('Quản lý', 'Manager')
                      : tr('Tư vấn viên (chỉ thấy Tư vấn)', 'Advisor (Consultation only)')}
                  </strong>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="crm-copy-advisor-credentials-btn"
                  onClick={async () => {
                    const loginUrl =
                      typeof window !== 'undefined'
                        ? window.location.hash
                          ? `${window.location.origin}${window.location.pathname}#/login`
                          : `${window.location.origin}/login`
                        : 'https://khongtunhi.com/hoc';
                    const roleLabel =
                      lastCreatedCredentials.role === 'manager'
                        ? 'Quản lý Tư vấn'
                        : 'Tư vấn viên (chỉ mở Hộp thư Tư vấn)';
                    const msg =
                      `Tài khoản Tư vấn KTN (${lastCreatedCredentials.name}):\n` +
                      `• Link đăng nhập: ${loginUrl}\n` +
                      `• Email: ${lastCreatedCredentials.email}\n` +
                      `• Mật khẩu: ${lastCreatedCredentials.password}\n` +
                      `• Quyền: ${roleLabel}\n` +
                      `Lưu ý: Sau khi đăng nhập, hãy bấm nút "Bật TB máy" ở thanh trên để nhận thông báo khi có lượt tư vấn mới.`;
                    try {
                      await navigator.clipboard.writeText(msg);
                      setCopiedCredentials(true);
                      addToast({
                        title: tr('Đã sao chép thông tin bàn giao cho nhân viên', 'Copied credentials to clipboard'),
                        variant: 'success',
                      });
                    } catch {
                      addToast({
                        title: tr('Hãy bôi đen sao chép thủ công', 'Please copy the text manually'),
                        variant: 'warning',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  {copiedCredentials ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  <span>
                    {copiedCredentials
                      ? tr('Đã sao chép', 'Copied')
                      : tr('Sao chép gửi nhân viên', 'Copy for Staff')}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={tr('Đóng', 'Close')}
                  onClick={() => setLastCreatedCredentials(null)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-3 divide-y divide-stone-100">
          {advisors.map((adv) => {
            const isLockedManagerRow = Boolean(isOpsManager && adv.role === 'manager');
            return (
            <div key={adv.email} className="space-y-2 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-bold text-stone-900">
                    {adv.name} <span className="font-mono text-stone-500">({adv.email})</span>
                  </p>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                    {adv.role === 'manager' ? tr('Quản lý', 'Manager') : tr('Tư vấn viên', 'Advisor')}
                  </span>
                  {adv.has_custom_password ? (
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                      {tr('Đã đặt mật khẩu Web', 'Web Password Set')}
                    </span>
                  ) : (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                      {tr('Chưa đặt MK riêng', 'No Web Password')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isLockedManagerRow ? (
                    <span
                      data-testid={`crm-advisor-senior-locked-${adv.email}`}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      {tr('Chỉ Quản lý cấp cao chỉnh sửa', 'Senior Admin only')}
                    </span>
                  ) : (
                    <>
                      <select
                        aria-label={tr('Vai trò nhân sự', 'Staff role')}
                        data-testid={`crm-advisor-role-select-${adv.email}`}
                        disabled={savingAdv}
                        value={adv.role === 'manager' ? 'manager' : 'advisor'}
                        onChange={(e) =>
                          void handleSaveAdvisor({
                            email: adv.email,
                            name: adv.name,
                            active: adv.active !== false,
                            role: (isOpsManager ? 'advisor' : e.target.value) as ConsultationAdvisorRole,
                          })
                        }
                        className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700"
                      >
                        <option value="advisor">{tr('Tư vấn viên (chỉ Tư vấn)', 'Advisor (Consult only)')}</option>
                        {!isOpsManager && <option value="manager">{tr('Quản lý', 'Manager')}</option>}
                      </select>
                      <button
                        type="button"
                        data-testid={`crm-change-pwd-btn-${adv.email}`}
                        onClick={() => {
                          if (editingPwdEmail === adv.email) {
                            setEditingPwdEmail(null);
                            setEditingPwdValue('');
                          } else {
                            setEditingPwdEmail(adv.email);
                            setEditingPwdValue('');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                      >
                        <KeyRound className="h-3 w-3 text-red-800" />
                        <span>{tr('Đặt / Đổi MK', 'Set Password')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingAdv}
                        onClick={() => {
                          const nextActive = !(adv.active !== false);
                          if (
                            !nextActive &&
                            typeof window !== 'undefined' &&
                            !window.confirm(
                              tr(
                                `Tạm khóa tài khoản "${adv.name || adv.email}"? Các ca đang mở hoặc chờ sẽ được trả về hàng đợi chung để tư vấn viên khác tiếp nhận.`,
                                `Deactivate "${adv.name || adv.email}"? Open or waiting threads will be released back to the shared queue.`
                              )
                            )
                          ) {
                            return;
                          }
                          void handleSaveAdvisor({
                            email: adv.email,
                            name: adv.name,
                            active: nextActive,
                            role: adv.role || 'advisor',
                          });
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                          adv.active !== false
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-stone-200 bg-stone-100 text-stone-600'
                        }`}
                      >
                        {adv.active !== false ? tr('Đang hoạt động', 'Active') : tr('Tạm khóa', 'Inactive')}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!isLockedManagerRow && editingPwdEmail === adv.email && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2">
                  <input
                    type="password"
                    data-testid={`crm-inline-pwd-input-${adv.email}`}
                    value={editingPwdValue}
                    onChange={(e) => setEditingPwdValue(e.target.value)}
                    placeholder={tr(
                      adv.role === 'manager' ? 'Nhập mật khẩu mới (>=8 ký tự)...' : 'Nhập mật khẩu mới (>=6 ký tự)...',
                      'New password...'
                    )}
                    className="min-w-[200px] flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingAdv || !editingPwdValue.trim()}
                    onClick={async () => {
                      const pwd = editingPwdValue.trim();
                      const minLen = adv.role === 'manager' ? 8 : 6;
                      if (pwd.length < minLen) {
                        addToast({
                          title: tr(`Mật khẩu phải từ ${minLen} ký tự trở lên.`, `Password must be at least ${minLen} chars.`),
                          variant: 'error',
                        });
                        return;
                      }
                      await handleSaveAdvisor({
                        email: adv.email,
                        name: adv.name,
                        active: adv.active !== false,
                        role: adv.role || 'advisor',
                        password: pwd,
                      });
                      setEditingPwdEmail(null);
                      setEditingPwdValue('');
                    }}
                    className="rounded-lg bg-red-800 px-3 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-40"
                  >
                    {tr('Lưu mật khẩu', 'Save Password')}
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      </section>

      {/* Kill-switches & Guidance */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900">
            <Shield className="h-4 w-4 text-red-800" />
            <span>{tr('Cài đặt tự động & Khóa học tư vấn', 'Auto-Reply & Courses')}</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="crm-load-draft-btn"
              onClick={() => void handleLoadResearchDraft()}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 font-bold text-stone-800 hover:bg-stone-100"
            >
              <BookOpen className="h-3.5 w-3.5 text-red-800" />
              <span>{tr('Nạp bộ câu hỏi mẫu', 'Load Sample Q&A')}</span>
            </button>
            <button
              type="button"
              data-testid="crm-save-guidance-btn"
              disabled={savingGuidance}
              onClick={() => void handleSaveGuidance()}
              className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-3.5 py-1.5 font-bold text-white hover:bg-red-900 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{tr('Lưu cấu hình', 'Save Settings')}</span>
            </button>
          </div>
        </div>

        {piiError && (
          <div
            role="alert"
            data-testid="crm-guidance-pii-error"
            className="mt-3 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{piiError}</span>
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div>
              <p className="font-bold text-stone-900">{tr('Bật Trợ lý tư vấn tự động', 'Enable Auto-Reply')}</p>
              <p className="text-[11px] text-stone-500">
                {tr('Tạm dừng phản hồi tự động khi cần', 'Pause automated web replies')}
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="crm-toggle-bot-enabled"
              checked={guidance.bot_enabled}
              onChange={(e) =>
                setGuidance((prev) => ({ ...prev, bot_enabled: e.target.checked }))
              }
              className="h-4 w-4 accent-red-800"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div>
              <p className="font-bold text-stone-900">{tr('Cho phép tạo đơn VietQR mới', 'Enable New VietQR Orders')}</p>
              <p className="text-[11px] text-stone-500">
                {tr('Tạm ngừng tạo đơn mới (đơn đã tạo vẫn xác nhận tự động)', 'Pause new orders (existing transfers still auto-verify)')}
              </p>
            </div>
            <input
              type="checkbox"
              data-testid="crm-toggle-checkout-enabled"
              checked={guidance.checkout_enabled}
              onChange={(e) =>
                setGuidance((prev) => ({ ...prev, checkout_enabled: e.target.checked }))
              }
              className="h-4 w-4 accent-red-800"
            />
          </label>
        </div>

        {/* Course Catalog & Duration Presets (<= 10) */}
        <div className="mt-3">
          <p className="font-bold text-stone-700">
            {tr('Khóa học được phép tư vấn & tạo đơn', 'Active Courses')} (
            {guidance.course_ids.length}/10)
          </p>
          <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {courses.map((c) => {
              const checked = guidance.course_ids.includes(c.id);
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 px-2.5 py-1.5"
                >
                  <label className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCourseInCatalog(c.id)}
                      className="accent-red-800"
                    />
                    <span className="truncate font-semibold text-stone-800">{c.title}</span>
                  </label>
                  {checked && (() => {
                    const isBundleCourse = c.id === 'BUNDLE_YCT_ALL' || Boolean(c.isBundle);
                    const currentPreset =
                      guidance.duration_presets[c.id] || (isBundleCourse ? 'unlimited' : '1m');
                    const isFixed = ['1w', '2w', '1m', '2m', '3m', 'unlimited'].includes(currentPreset);
                    const isCustomMode = Boolean(customDurationCourses[c.id]) || !isFixed;
                    const parsedDur = parseCourseDurationPreset(currentPreset);
                    const customUnit = parsedDur.unit === 'unlimited' ? 'm' : parsedDur.unit;
                    return (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <select
                          data-testid={`guidance-duration-select-${c.id}`}
                          value={isCustomMode ? 'custom' : currentPreset}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'custom') {
                              setCustomDurationCourses((prev) => ({ ...prev, [c.id]: true }));
                              if (currentPreset === 'unlimited' || !isFixed) {
                                setGuidance((prev) => ({
                                  ...prev,
                                  duration_presets: {
                                    ...prev.duration_presets,
                                    [c.id]: '1m',
                                  },
                                }));
                              }
                              return;
                            }
                            setCustomDurationCourses((prev) => ({ ...prev, [c.id]: false }));
                            setGuidance((prev) => ({
                              ...prev,
                              duration_presets: {
                                ...prev.duration_presets,
                                [c.id]: val as CourseDurationPreset,
                              },
                            }));
                          }}
                          className="rounded border border-stone-200 px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="1w">{tr('1 tuần', '1 week')}</option>
                          <option value="2w">{tr('2 tuần', '2 weeks')}</option>
                          <option value="1m">{tr('1 tháng', '1 month')}</option>
                          <option value="2m">{tr('2 tháng', '2 months')}</option>
                          <option value="3m">{tr('3 tháng', '3 months')}</option>
                          {isBundleCourse && (
                            <option value="unlimited">{tr('Không giới hạn', 'Unlimited')}</option>
                          )}
                          <option value="custom">{tr('Tự nhập…', 'Custom…')}</option>
                        </select>
                        {isCustomMode && (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={365}
                              step={1}
                              data-testid={`guidance-duration-value-${c.id}`}
                              value={parsedDur.unit === 'unlimited' ? 1 : parsedDur.value}
                              onChange={(e) =>
                                setGuidance((prev) => ({
                                  ...prev,
                                  duration_presets: {
                                    ...prev.duration_presets,
                                    [c.id]: buildCourseDurationPreset(
                                      e.target.value,
                                      customUnit
                                    ) as CourseDurationPreset,
                                  },
                                }))
                              }
                              className="w-14 rounded border border-stone-200 px-1.5 py-0.5 text-[11px] font-semibold"
                            />
                            <select
                              data-testid={`guidance-duration-unit-${c.id}`}
                              value={customUnit}
                              onChange={(e) =>
                                setGuidance((prev) => ({
                                  ...prev,
                                  duration_presets: {
                                    ...prev.duration_presets,
                                    [c.id]: buildCourseDurationPreset(
                                      parsedDur.value || 1,
                                      e.target.value as CourseDurationUnit
                                    ) as CourseDurationPreset,
                                  },
                                }))
                              }
                              className="rounded border border-stone-200 px-1.5 py-0.5 text-[11px]"
                            >
                              {getCourseDurationUnitOptions()
                                .filter((u) => u.id !== 'unlimited')
                                .map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.label}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>

        {/* Advanced AI Policy & Sample Q&A (collapsed by default so daily operations stay clean) */}
        <details className="group mt-4 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold text-stone-700 hover:text-stone-950">
            <span>
              {tr(
                `Nâng cao: Nguyên tắc trả lời & Câu hỏi mẫu (${guidance.examples.length}/${maxExamples})`,
                `Advanced: Reply Guidelines & Sample Q&A (${guidance.examples.length}/${maxExamples})`
              )}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 transition-transform group-open:rotate-180" />
          </summary>

          {/* Policy */}
          <div className="mt-3">
            <label className="block font-bold text-stone-700">
              {tr('Nguyên tắc trả lời tự động', 'Auto-Reply Guidelines')}
            </label>
            <textarea
              rows={3}
              value={guidance.policy}
              onChange={(e) => setGuidance((prev) => ({ ...prev, policy: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-white p-2.5 text-xs"
            />
          </div>

          {/* Examples (<= 120) */}
          <div className="mt-3">
            <div className="flex items-center justify-between">
              <p className="font-bold text-stone-700">
                {tr('Câu hỏi & trả lời mẫu (không chứa thông tin cá nhân)', 'Sample Q&A (No personal info)')} (
                {guidance.examples.length}/{maxExamples})
              </p>
              <button
                type="button"
                data-testid="crm-add-example-btn"
                disabled={guidance.examples.length >= maxExamples}
                onClick={() =>
                  setGuidance((prev) => ({
                    ...prev,
                    examples: [...prev.examples, { question: '', answer: '', hints: [] }],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{tr('Thêm mẫu', 'Add Example')}</span>
              </button>
            </div>

            <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
              {guidance.examples.map((ex, idx) => (
                <div
                  key={idx}
                  className="space-y-1.5 rounded-xl border border-stone-200 bg-white p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-600">#{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setGuidance((prev) => ({
                          ...prev,
                          examples: prev.examples.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-red-700 hover:text-red-900"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    data-testid={`crm-example-question-${idx}`}
                    value={ex.question}
                    onChange={(e) => {
                      const next = [...guidance.examples];
                      next[idx] = { ...ex, question: e.target.value };
                      setGuidance((prev) => ({ ...prev, examples: next }));
                    }}
                    placeholder={tr('Câu hỏi khách...', 'Customer question...')}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
                  />
                  <textarea
                    rows={2}
                    data-testid={`crm-example-answer-${idx}`}
                    value={ex.answer}
                    onChange={(e) => {
                      const next = [...guidance.examples];
                      next[idx] = { ...ex, answer: e.target.value };
                      setGuidance((prev) => ({ ...prev, examples: next }));
                    }}
                    placeholder={tr('Câu trả lời mẫu...', 'Sample answer...')}
                    className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </details>
      </section>

      {/* Visual Bot Flow Editor & Live Chat Preview (collapsed by default) */}
      <details
        data-testid="crm-bot-flow-editor"
        className="group rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs"
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900">
            <Bot className="h-4 w-4 text-red-800" />
            <span>
              {tr(
                'Kịch bản trả lời tự động & Xem trước',
                'Auto-Reply Flow & Live Preview'
              )}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-stone-500">
            <span>{tr('Chỉnh sửa kịch bản', 'Edit flow')}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 transition-transform group-open:rotate-180" />
          </span>
        </summary>

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 pt-2.5">
          <button
            type="button"
            onClick={() => {
              setBotFlow(DEFAULT_BOT_FLOW);
              setPreviewStep('ROOT');
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr('Khôi phục mặc định', 'Reset Default')}</span>
          </button>
          <button
            type="button"
            disabled={savingGuidance}
            onClick={() => void handleSaveGuidance()}
            className="inline-flex items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
          >
            <Save className="h-3 w-3" />
            <span>{tr('Lưu kịch bản', 'Save Flow')}</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Editable Flow Fields */}
          <div className="min-w-0 space-y-3 lg:col-span-7">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2">
              <p className="font-bold text-stone-800">1. {tr('Lời chào mở đầu & 4 nút Menu chính', 'Welcome Message & 4 Root Buttons')}</p>
              <textarea
                rows={2}
                data-testid="crm-botflow-welcome"
                value={botFlow.welcome_message}
                onChange={(e) => setBotFlow((prev) => ({ ...prev, welcome_message: e.target.value }))}
                className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    { key: 'kids', label: tr('Nhánh trẻ em', 'Kids') },
                    { key: 'adult', label: tr('Nhánh người đi làm', 'Adults') },
                    { key: 'trial', label: tr('Nhánh học thử', 'Trial') },
                    { key: 'handoff', label: tr('Gặp tư vấn viên', 'Talk to advisor') },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key}>
                    <label className="block text-[10px] font-bold text-stone-600">{label}</label>
                    <input
                      type="text"
                      value={botFlow.root_buttons[key]}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          root_buttons: { ...prev.root_buttons, [key]: e.target.value },
                        }))
                      }
                      className="mt-0.5 w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2">
              <p className="font-bold text-stone-800">2. {tr('Nhánh Trẻ em (5–18 tuổi) & Khóa học gợi ý', 'Kids Branches (5–18) & Linked Courses')}</p>
              <input
                type="text"
                value={botFlow.kids_intro}
                onChange={(e) => setBotFlow((prev) => ({ ...prev, kids_intro: e.target.value }))}
                className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
              />
              {(['age_4_6', 'age_7_11', 'age_12_15'] as const).map((ageKey) => {
                const branch = botFlow.kids_branches[ageKey];
                return (
                  <div key={ageKey} className="space-y-1 rounded-lg border border-stone-200 bg-white p-2">
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        type="text"
                        value={branch.label}
                        onChange={(e) =>
                          setBotFlow((prev) => ({
                            ...prev,
                            kids_branches: {
                              ...prev.kids_branches,
                              [ageKey]: { ...prev.kids_branches[ageKey], label: e.target.value },
                            },
                          }))
                        }
                        className="flex-1 rounded border border-stone-200 px-2 py-1 text-xs font-semibold"
                      />
                      <select
                        value={branch.course_id || ''}
                        onChange={(e) =>
                          setBotFlow((prev) => ({
                            ...prev,
                            kids_branches: {
                              ...prev.kids_branches,
                              [ageKey]: { ...prev.kids_branches[ageKey], course_id: e.target.value || undefined },
                            },
                          }))
                        }
                        className="max-w-[220px] rounded border border-stone-200 px-2 py-1 text-[11px]"
                      >
                        <option value="">{tr('-- Không gắn khóa --', '-- No linked course --')}</option>
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={branch.reply}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          kids_branches: {
                            ...prev.kids_branches,
                            [ageKey]: { ...prev.kids_branches[ageKey], reply: e.target.value },
                          },
                        }))
                      }
                      className="w-full rounded border border-stone-200 px-2 py-1 text-[11px]"
                    />
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3 space-y-2">
              <p className="font-bold text-stone-800">3. {tr('Nhánh Người đi làm & Học thử', 'Adult & Trial Branches')}</p>
              <input
                type="text"
                value={botFlow.adult_intro}
                onChange={(e) => setBotFlow((prev) => ({ ...prev, adult_intro: e.target.value }))}
                className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
              />
              {(['office', 'trade', 'hsk'] as const).map((aKey) => {
                const branch = botFlow.adult_branches[aKey];
                return (
                  <div key={aKey} className="space-y-1 rounded-lg border border-stone-200 bg-white p-2">
                    <input
                      type="text"
                      value={branch.label}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          adult_branches: {
                            ...prev.adult_branches,
                            [aKey]: { ...prev.adult_branches[aKey], label: e.target.value },
                          },
                        }))
                      }
                      className="w-full rounded border border-stone-200 px-2 py-1 text-xs font-semibold"
                    />
                    <textarea
                      rows={2}
                      value={branch.reply}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          adult_branches: {
                            ...prev.adult_branches,
                            [aKey]: { ...prev.adult_branches[aKey], reply: e.target.value },
                          },
                        }))
                      }
                      className="w-full rounded border border-stone-200 px-2 py-1 text-[11px]"
                    />
                  </div>
                );
              })}
              <input
                type="text"
                value={botFlow.trial_intro}
                onChange={(e) => setBotFlow((prev) => ({ ...prev, trial_intro: e.target.value }))}
                className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
              />
              {(['trial_video', 'trial_live'] as const).map((tKey) => {
                const branch = botFlow[tKey];
                return (
                  <div key={tKey} className="space-y-1 rounded-lg border border-stone-200 bg-white p-2">
                    <input
                      type="text"
                      value={branch.label}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          [tKey]: { ...prev[tKey], label: e.target.value },
                        }))
                      }
                      className="w-full rounded border border-stone-200 px-2 py-1 text-xs font-semibold"
                    />
                    <textarea
                      rows={2}
                      value={branch.reply}
                      onChange={(e) =>
                        setBotFlow((prev) => ({
                          ...prev,
                          [tKey]: { ...prev[tKey], reply: e.target.value },
                        }))
                      }
                      className="w-full rounded border border-stone-200 px-2 py-1 text-[11px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Interactive Live Chat Preview */}
          <div className="min-w-0 lg:col-span-5">
            <div className="sticky top-16 overflow-hidden rounded-2xl border border-stone-300 bg-[#FAF8F5] shadow-sm">
              <div className="flex items-center justify-between bg-red-800 px-3.5 py-2.5 text-white">
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <Eye className="h-3.5 w-3.5 text-amber-300" />
                  {tr('Xem thử trải nghiệm khách', 'Interactive Live Preview')}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewStep('ROOT')}
                  className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold hover:bg-white/25"
                >
                  {tr('Về đầu', 'Restart')}
                </button>
              </div>
              <div className="min-h-[300px] space-y-2.5 p-3">
                {(() => {
                  const courseLookup = (cid?: string) => courses.find((c) => c.id === cid);
                  let botBubble = botFlow.welcome_message;
                  let buttons: Array<{ label: string; next: PreviewFlowStep }> = [
                    { label: botFlow.root_buttons.kids, next: 'KIDS' },
                    { label: botFlow.root_buttons.adult, next: 'ADULT' },
                    { label: botFlow.root_buttons.trial, next: 'TRIAL' },
                    { label: botFlow.root_buttons.handoff, next: 'HANDOFF' },
                  ];
                  let linkedCourse: KtnCourse | undefined;
                  if (previewStep === 'KIDS') {
                    botBubble = botFlow.kids_intro;
                    buttons = [
                      { label: botFlow.kids_branches.age_4_6.label, next: 'KIDS_4_6' },
                      { label: botFlow.kids_branches.age_7_11.label, next: 'KIDS_7_11' },
                      { label: botFlow.kids_branches.age_12_15.label, next: 'KIDS_12_15' },
                      { label: '← Menu chính', next: 'ROOT' },
                    ];
                  } else if (previewStep === 'KIDS_4_6' || previewStep === 'KIDS_7_11' || previewStep === 'KIDS_12_15') {
                    const key = previewStep === 'KIDS_4_6' ? 'age_4_6' : previewStep === 'KIDS_7_11' ? 'age_7_11' : 'age_12_15';
                    const b = botFlow.kids_branches[key];
                    botBubble = b.reply;
                    linkedCourse = courseLookup(b.course_id);
                    buttons = [
                      { label: 'Đăng ký & lấy mã VietQR ngay', next: 'ROOT' },
                      { label: 'Chat trực tiếp với tư vấn viên', next: 'HANDOFF' },
                      { label: '← Chọn độ tuổi khác', next: 'KIDS' },
                    ];
                  } else if (previewStep === 'ADULT') {
                    botBubble = botFlow.adult_intro;
                    buttons = [
                      { label: botFlow.adult_branches.office.label, next: 'ADULT_OFFICE' },
                      { label: botFlow.adult_branches.trade.label, next: 'ADULT_TRADE' },
                      { label: botFlow.adult_branches.hsk.label, next: 'ADULT_HSK' },
                      { label: '← Menu chính', next: 'ROOT' },
                    ];
                  } else if (previewStep === 'ADULT_OFFICE' || previewStep === 'ADULT_TRADE' || previewStep === 'ADULT_HSK') {
                    const key = previewStep === 'ADULT_OFFICE' ? 'office' : previewStep === 'ADULT_TRADE' ? 'trade' : 'hsk';
                    const b = botFlow.adult_branches[key];
                    botBubble = b.reply;
                    linkedCourse = courseLookup(b.course_id);
                    buttons = [
                      { label: 'Đăng ký & lấy mã VietQR ngay', next: 'ROOT' },
                      { label: 'Chat trực tiếp với tư vấn viên', next: 'HANDOFF' },
                      { label: '← Chọn mục tiêu khác', next: 'ADULT' },
                    ];
                  } else if (previewStep === 'TRIAL') {
                    botBubble = botFlow.trial_intro;
                    buttons = [
                      { label: botFlow.trial_video.label, next: 'TRIAL_VIDEO' },
                      { label: botFlow.trial_live.label, next: 'TRIAL_LIVE' },
                      { label: '← Menu chính', next: 'ROOT' },
                    ];
                  } else if (previewStep === 'TRIAL_VIDEO' || previewStep === 'TRIAL_LIVE') {
                    const b = previewStep === 'TRIAL_VIDEO' ? botFlow.trial_video : botFlow.trial_live;
                    botBubble = b.reply;
                    buttons = [
                      { label: 'Chat trực tiếp với tư vấn viên', next: 'HANDOFF' },
                      { label: '← Menu chính', next: 'ROOT' },
                    ];
                  } else if (previewStep === 'HANDOFF') {
                    botBubble = 'Em đã chuyển cuộc trò chuyện sang tư vấn viên KTN hỗ trợ trực tiếp trên Web cho anh/chị rồi ạ.';
                    buttons = [{ label: '← Quay lại từ đầu', next: 'ROOT' }];
                  }
                  return (
                    <>
                      <div className="rounded-2xl border border-stone-200 bg-white p-3 text-xs text-stone-900 shadow-2xs">
                        <p className="mb-1 text-[10px] font-bold text-red-800">
                          {tr('Trợ lý KTN · Xem trước', 'KTN Assistant · Preview')}
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed">{botBubble}</p>
                        {linkedCourse && (
                          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                            📚 {linkedCourse.title} · {linkedCourse.price.toLocaleString('vi-VN')}đ
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {buttons.map((btn) => (
                          <button
                            key={btn.label}
                            type="button"
                            onClick={() => setPreviewStep(btn.next)}
                            className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-50"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
};
