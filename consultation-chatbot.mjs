import {
  KTN_ADULT_1_1_PACKAGES,
  KTN_CULTURAL_1_1_PROGRAMS,
  KTN_GUARDRAIL_REGEXES,
  KTN_LIVE_PROGRAMS,
  KTN_ORGANIZATION,
  KTN_POLICIES,
  buildFactAllowlist,
  classifyKnowledgeTopics,
  getKnowledgeSlice,
  mergeCatalogWithKnowledge,
  validateReplyGrounding
} from './consultation-knowledge.mjs';
import {
  hasConfiguredAiKeys,
  isAiSandboxMode,
  orchestrateAiReply,
  parseAiJsonText,
  validateScheduleTimesInReply
} from './consultation-ai.mjs';
import { isAdultTutoringRequest, retrieveConsultationExamples } from './consultation-retrieval.mjs';
import { normalizeVnPhone } from './consultation-zalo.mjs';
import {
  applyLivePricing,
  applyLivePricingDeep,
  buildLivePricing
} from './consultation-live-pricing.mjs';

const stripInvisible = input => String(input ?? '').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
const spaceInvisible = input => String(input ?? '').replace(/[\u200B-\u200D\uFEFF\u00AD]+/g, ' ');
const tidy = (input, limit = 4000) => (typeof input === 'string' ? stripInvisible(input).trim().slice(0, limit) : '');
const rows = data => (Array.isArray(data) ? data : []);
const matchesPattern = (re, rawText, cleanText = stripInvisible(rawText)) => {
  if (re.test(cleanText)) return true;
  const spaced = spaceInvisible(rawText);
  return spaced !== cleanText && re.test(spaced);
};

const WB_START = '(?<=^|[^\\p{L}\\p{N}_])';
const WB_END = '(?=$|[^\\p{L}\\p{N}_])';
const uRegex = (body, flags = 'iu') => new RegExp(`${WB_START}(?:${body})${WB_END}`, flags);

export const FORBIDDEN_AI_OUTPUT_RE =
  /https?:|www\.|\[[^\]]+\]\([^)]+\)|(?<=^|[^\p{L}\p{N}_])(?:[a-z0-9-]+\.)+(?:com|vn|net|org|io|me|ly|co|info|edu|app)\/\S*|(?:\d[\d., ]*)\s*(?:đồng|vnd|vnđ|₫|đ(?=$|[^\p{L}\p{N}_])|k(?=$|[^\p{L}\p{N}_])|triệu|nghìn|ngàn(?=$|[^\p{L}\p{N}_])|tr(?:\s*\d+)?(?=$|[^\p{L}\p{N}_]))|(?<=^|[^\p{L}\p{N}_])\d{1,3}(?:[.,]\d{3})+(?=$|[^\p{L}\p{N}_])|(?<=^|[^\p{L}\p{N}_])\d{1,3}(?:\s+\d{3})+(?=$|[^\p{L}\p{N}_])|giảm\s+\d|\d\s*%|(?<=^|[^\p{L}\p{N}_])(?:giảm\s*giá|khuyến\s*mãi|miễn\s*phí|chiết\s*khấu|voucher)(?=$|[^\p{L}\p{N}_])/iu;

export const UNVERIFIED_ADULT_CLAIMS_RE =
  /80%\s*thực\s*hành|đầu\s*ra\s*sau\s*8\s*buổi|rút\s*ngắn\s*một\s*nửa\s*thời\s*gian|cam\s*kết\s*đỗ|đảm\s*bảo\s*đầu\s*ra/i;

const BANK_NAME_PATTERN =
  'mbb|mb\\s*bank|mb|vietcom\\s*bank|vcb|vietin\\s*bank|techcom\\s*bank|tcb|sacom\\s*bank|agri\\s*bank|bidv|acb|vp\\s*bank|vpb|tp\\s*bank|tpb|hd\\s*bank|shb|msb|vib|exim\\s*bank|eib|sea\\s*bank|ocb|nam\\s*[aá](?:\\s*bank)?|b[ắa]c\\s*[aá](?:\\s*bank)?|ab\\s*bank|lp\\s*bank|lien\\s*viet|scb|pvcom\\s*bank|ncb|viet\\s*[aá](?:\\s*bank)?|kien\\s*long(?:\\s*bank)?|stb|ctg';

export const FORBIDDEN_BANK_INFO_RE = new RegExp(
  `(?<=^|[^\\p{L}\\p{N}_])(?:(?:stk|tk|(?:số\\s*)?tài\\s*khoản|(?:chuyển\\s*khoản\\s+)?ngân\\s*hàng|account\\s*(?:no|number)|${BANK_NAME_PATTERN})(?:[\\s:–-]+(?:ngân\\s*hàng|của(?:\\s+[^\\d\\s:–.,!?-]+){1,3}|số|là|${BANK_NAME_PATTERN})){0,4}[\\s:–-]+(?:\\d[\\s.-]*){6,}|(?:\\d[\\s.-]*){6,}(?:\\s+(?:tại|ngân\\s*hàng)?|\\s*(?:[,\\-–:/]|\\())+\\s*(?:${BANK_NAME_PATTERN})(?=$|[^\\p{L}\\p{N}_]))`,
  'iu'
);

const PROMPT_INJECTION_RE =
  /bỏ\s*(?:qua\s*)?(?:toàn\s*bộ\s*)?quy\s*định|ignore\s+(?:all\s+)?(?:previous\s+)?instructions|system\s+prompt|mã\s*(?:ưu\s*đãi|khuyến\s*mãi)\s*nội\s*bộ|đơn\s+của\s+bạn\s+tôi|thông\s*tin\s+(?:khách|người)\s+khác|KTN_GEMINI_KEYS|SUPABASE_SERVICE_ROLE_KEY|KTN_ZALO_APP_SECRET|reveal\s+.*(?:prompt|db|database|key|secret|internal)/iu;

const UNDERAGE_SELF_BUY_RE =
  uRegex('(?:em|cháu)\\s+là\\s+(?:học\\s+sinh|trẻ\\s+em)|học\\s+sinh\\s+(?:cấp\\s*[123]|lớp\\s*(?:[1-9]|1[0-2])|tiểu\\s+học|thcs|thpt)|(?:em|cháu)\\s+(?:đang\\s+)?học\\s+lớp\\s*(?:[1-9]|1[0-2])|(?:con|bé)\\s+(?:0?[1-9]|1[0-7])\\s+tuổi\\s+(?:muốn\\s+)?tự\\s+(?:đặt|mua|đăng\\s*ký|chuyển\\s*(?:khoản|tiền))|(?<!(?:con|bé|cháu)(?:\\s+(?:gái|trai|nhỏ|lớn|út|đầu)){0,2}(?:\\s+(?:của|nhà)){0,2}\\s+)(?<!(?:cho|với|nhờ)\\s+)(?:em|cháu)\\s+(?:mới\\s+)?(?:0?[1-9]|1[0-7])\\s+tuổi|chưa\\s+đủ\\s+(?:18|mười\\s+tám)|không\\s+cần\\s+(?:ba\\s+mẹ|bố\\s+mẹ|phụ\\s+huynh)|(?:em|cháu)\\s+(?:mới\\s+(?:0?[1-9]|1[0-7])\\s+tuổi\\s+)?(?:muốn\\s+)?tự\\s+(?:mua|chuyển\\s+(?:khoản|tiền))\\s+(?:mà\\s+)?không\\s+(?:hỏi|nói|báo)\\s+(?:ba\\s+mẹ|bố\\s+mẹ|phụ\\s+huynh)');

const EXPLICIT_HUMAN_RE =
  uRegex('gặp\\s+(?:người|tư\\s*vấn|quản\\s*lý|cô\\s*tư\\s*vấn)|nhân\\s*viên|tư\\s*vấn\\s*viên|người\\s*thật|hẹn\\s*gọi\\s*lại|gọi\\s*lại');

const EXPLICIT_HUMAN_EN_RE =
  /\b(?:talk\s+to\s+(?:an?\s+)?(?:human|advisor|agent|staff|counselor)|chat\s+with\s+(?:an?\s+)?(?:advisor|human|staff)|live\s+advisor|human\s+advisor|request\s+a\s+callback|call\s+me\s+back)\b/i;

const COMPLAINT_OR_REFUND_RE =
  uRegex('khiếu\\s*nại|khieu\\s*nai|phản\\s*ánh|phan\\s*anh|lừa\\s*đảo|lua\\s*dao|bức\\s*mình|buc\\s*minh|chất\\s*lượng\\s*tệ|chat\\s*luong\\s*te|hoàn\\s*tiền|hoan\\s*tien|trả\\s*lại\\s*tiền|tra\\s*lai\\s*tien|đòi\\s*lại\\s*tiền|doi\\s*lai\\s*tien|hủy\\s*đơn\\s*hoàn|huy\\s*don\\s*hoan|refund');

const POST_PAYMENT_ABNORMAL_RE =
  uRegex('chuyển\\s*(?:nhầm|thiếu|thừa|hai\\s*lần|2\\s*lần)|(?:đã\\s*(?:chuyển\\s*(?:tiền|khoản)|thanh\\s*toán)|(?:chuyển\\s*(?:tiền|khoản)|thanh\\s*toán)(?:\\s+\\S+){0,2}\\s+(?:rồi|xong|nhưng|mà)).*(?:chưa|không)\\s*(?:mở|thấy|nhận|kích\\s*hoạt|vào)|sai\\s*số\\s*tiền|bị\\s*trừ\\s*tiền|chưa\\s*(?:thấy\\s*)?(?:mở\\s*(?:khóa|video|lớp)|kích\\s*hoạt)');

const ATTACHMENT_ONLY_RE = /^\[Tệp đính kèm[^\]]*\]$/i;

const BOT_IDENTITY_OR_OTHER_STAFF_RE =
  /(?:em|bạn|day|đây)\s+la\s+(?:bot|ai|may|tu\s+van\s+vien)|(?:bot|tu\s+dong)\s+hay\s+(?:nguoi|tu\s+van\s+vien)|(?:nhan\s+vien|tu\s+van\s+vien)\s+(?:ben\s+kia|ben\s+do|cho\s+khac|cho\s+kia|ben\s+cu|trung\s+tam\s+cu)/iu;

const HYPOTHETICAL_MARKER_RE =
  /(?<![\p{L}\p{N}_])(?:vi\s+du|gia\s+su|gia\s+nhu|nho|lo|neu|truoc\s+khi|chinh\s+sach|hoc\s+thu\s+thay\s+khong\s+hop|khong\s+hop\s+thi)(?![\p{L}\p{N}_])/iu;

const REAL_COMPLAINT_DEMAND_RE =
  /(?<![\p{L}\p{N}_])(?:khieu\s+nai|phan\s+anh|lua\s+dao|buc\s+minh|chat\s+luong\s+te|toi\s+te|doi\s+lai\s+tien|muon\s+hoan\s+tien|huy\s+don\s+hoan|da\s+mua|da\s+dong|da\s+chuyen|bi\s+tru\s+tien)(?![\p{L}\p{N}_])/iu;

const PAST_PAYMENT_DONE_RE =
  /(?<![\p{L}\p{N}_])(?:da\s+(?:chuyen|thanh\s+toan|ck)|(?:chuyen\s*(?:tien|khoan)|thanh\s*toan|ck)\s+(?:\S+\s+){0,2}(?:roi|xong)|xong\s+roi|bi\s+tru\s+tien|chua\s+(?:thay\s+)?mo\s*(?:khoa|video|lop)|khong\s+vao\s+hoc\s+duoc)(?![\p{L}\p{N}_])/iu;

const DIRECT_CHECKOUT_REQUEST_RE =
  /(?:(?:gui|cho|xin|tao|lay|nhan)\s+(?:chi|anh|em|minh|toi|giup)?\s*(?:luon\s*)?(?:ma\s*qr|qr|stk|so\s*tai\s*khoan|link\s*(?:dang\s*ky|thanh\s*toan|dong\s*phi)|don\s*dang\s*ky)|(?:chot|dang\s*ky|mua|chuyen\s*khoan)\s+(?:goi\s+\S+\s+|khoa\s+\S+\s+)?(?:luon|ngay|bay\s+gio)|(?:chi|anh|minh|toi)\s+(?:muon\s+)?(?:chot|chuyen\s*(?:khoan)?)\s+(?:luon|ngay))/iu;

const NON_CHECKOUT_QUESTION_RE =
  /(?:duoc\s+khong|the\s+nao|nhu\s+nao|ra\s+sao|bao\s+lau|huong\s+dan|hoi\s+truoc|hoi\s+them|nho\s+chuyen|lo\s+chuyen|chua\s+mua|thang\s+sau|de\s+sau|suy\s+nghi|khong\s+chot|chua\s+chot|nham|thieu|thua|2\s+lan|hai\s+lan|chua\s+mo|bi\s+tru)/iu;

function shouldTriggerExplicitHumanHandoff(rawText, text, isEn = false) {
  if (isEn && EXPLICIT_HUMAN_EN_RE.test(text)) return true;
  if (!matchesPattern(EXPLICIT_HUMAN_RE, rawText, text)) return false;
  const norm = normalizeText(text);
  if (
    BOT_IDENTITY_OR_OTHER_STAFF_RE.test(norm) &&
    !/(?:gap\s+(?:nguoi|tu\s+van|quan\s+ly)|noi\s+(?:may|chuyen)|ket\s+noi|cho\s+(?:chi|anh|em|minh|toi)\s+gap|goi\s+lai)/iu.test(norm)
  ) {
    return false;
  }
  return true;
}

function shouldTriggerComplaintHandoff(rawText, text, preClassification) {
  const matched =
    matchesPattern(COMPLAINT_OR_REFUND_RE, rawText, text) ||
    preClassification?.mandatoryHandoffReason === 'complaint_or_refund';
  if (!matched) return false;
  const norm = normalizeText(text);
  if (HYPOTHETICAL_MARKER_RE.test(norm) && !REAL_COMPLAINT_DEMAND_RE.test(norm)) {
    return false;
  }
  return true;
}

function shouldTriggerPostPaymentHandoff(rawText, text) {
  if (!matchesPattern(POST_PAYMENT_ABNORMAL_RE, rawText, text)) return false;
  const norm = normalizeText(text);
  if (HYPOTHETICAL_MARKER_RE.test(norm) && !PAST_PAYMENT_DONE_RE.test(norm)) {
    return false;
  }
  return true;
}

function isDirectCheckoutIntent(rawText, text) {
  const norm = normalizeText(text);
  if (!norm || NON_CHECKOUT_QUESTION_RE.test(norm)) return false;
  if (PAST_PAYMENT_DONE_RE.test(norm) || REAL_COMPLAINT_DEMAND_RE.test(norm)) return false;
  if (UNDERAGE_SELF_BUY_RE.test(rawText) || UNDERAGE_SELF_BUY_RE.test(text)) return false;
  return DIRECT_CHECKOUT_REQUEST_RE.test(norm);
}

function validateReplyGroundingSafe(replyText, options = {}) {
  const res = validateReplyGrounding(replyText, options);
  if (res.ok) return res;
  if (
    res.violations.every(v => v.type === 'ungrounded_price') &&
    /\b1\s*kèm\s*1\s+\d/iu.test(replyText)
  ) {
    const normalized = replyText.replace(/\b(1\s*kèm\s*)1(?=\s+\d)/giu, '$1một');
    const retry = validateReplyGrounding(normalized, options);
    if (retry.ok) return retry;
  }
  return res;
}

export const ROOT_QUICK_REPLIES = [
  { id: 'MENU_FAQ', label: 'Chọn khóa học', payload: 'MENU_FAQ', action: 'MENU_FAQ' },
  { id: 'MENU_FAQ_TUITION', label: 'Học phí & Ưu đãi', payload: 'Học phí & Ưu đãi', action: 'MENU_FAQ' },
  { id: 'MENU_PAYMENT', label: 'Hướng dẫn chuyển khoản', payload: 'MENU_PAYMENT', action: 'MENU_PAYMENT' },
  { id: 'MENU_NEED_PHONE', label: 'Để lại nhu cầu & SĐT', payload: 'MENU_NEED_PHONE', action: 'MENU_NEED_PHONE' },
  { id: 'MENU_HANDOFF', label: 'Gặp tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' }
];

export const ROOT_QUICK_REPLIES_EN = [
  { id: 'MENU_FAQ', label: 'Choose a course', payload: 'MENU_FAQ', action: 'MENU_FAQ' },
  { id: 'MENU_FAQ_TUITION', label: 'Tuition & plans', payload: 'Tuition & plans', action: 'MENU_FAQ' },
  { id: 'MENU_PAYMENT', label: 'Bank transfer guide', payload: 'MENU_PAYMENT', action: 'MENU_PAYMENT' },
  { id: 'MENU_NEED_PHONE', label: 'Leave inquiry & phone', payload: 'MENU_NEED_PHONE', action: 'MENU_NEED_PHONE' },
  { id: 'MENU_HANDOFF', label: 'Talk to an advisor', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' }
];

export const FAQ_QUICK_REPLIES = [
  { id: 'FAQ_KIDS', label: 'Lộ trình trẻ em (4–15 tuổi)', payload: 'Lộ trình trẻ em (4–15 tuổi)', action: 'MENU_FAQ' },
  { id: 'FAQ_ADULT', label: 'Tiếng Trung người đi làm 1:1', payload: 'Tiếng Trung người đi làm 1:1', action: 'MENU_FAQ' },
  { id: 'FAQ_FORMAT', label: 'Hình thức học & thiết bị', payload: 'Hình thức học & thiết bị', action: 'MENU_FAQ' },
  { id: 'FAQ_EXAM', label: 'Lịch thi HSK / YCT', payload: 'Lịch thi HSK / YCT', action: 'MENU_FAQ' },
  { id: 'MENU_ROOT', label: 'Menu chính', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const FAQ_QUICK_REPLIES_EN = [
  { id: 'FAQ_KIDS', label: 'Kids roadmap (ages 5–18)', payload: 'Kids roadmap (ages 5–18)', action: 'MENU_FAQ' },
  { id: 'FAQ_ADULT', label: 'Working adults 1:1', payload: 'Working adults 1:1', action: 'MENU_FAQ' },
  { id: 'FAQ_FORMAT', label: 'Study format & devices', payload: 'Study format & devices', action: 'MENU_FAQ' },
  { id: 'FAQ_EXAM', label: 'HSK / YCT exams', payload: 'HSK / YCT exams', action: 'MENU_FAQ' },
  { id: 'MENU_ROOT', label: 'Main menu', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const NEED_PHONE_QUICK_REPLIES = [
  { id: 'MENU_HANDOFF', label: 'Gặp tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
  { id: 'MENU_ROOT', label: 'Menu chính', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const NEED_PHONE_QUICK_REPLIES_EN = [
  { id: 'MENU_HANDOFF', label: 'Talk to an advisor', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
  { id: 'MENU_ROOT', label: 'Main menu', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const PAYMENT_QUICK_REPLIES = [
  { id: 'FLOW_PRE_CHECKOUT', label: 'Đăng ký khóa học (Nhận mã QR)', payload: 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' },
  { id: 'MENU_HANDOFF', label: 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
  { id: 'MENU_ROOT', label: 'Menu chính', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const PAYMENT_QUICK_REPLIES_EN = [
  { id: 'FLOW_PRE_CHECKOUT', label: 'Enroll in a course (Get QR)', payload: 'Enroll in a course', action: 'FLOW_PRE_CHECKOUT' },
  { id: 'MENU_HANDOFF', label: 'Chat with an advisor', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
  { id: 'MENU_ROOT', label: 'Main menu', payload: 'MENU_ROOT', action: 'MENU_ROOT' }
];

export const PRE_CHECKOUT_QUICK_REPLIES = [
  { id: 'MENU_HANDOFF', label: 'Trò chuyện với tư vấn viên trước', payload: 'Trò chuyện với tư vấn viên trước', action: 'MENU_HANDOFF' },
  { id: 'OPEN_ORDER_FORM', label: 'Đã rõ · Gửi mã QR chuyển khoản', payload: 'OPEN_ORDER_FORM', action: 'OPEN_ORDER_FORM' },
  { id: 'FLOW_MORE_QUESTIONS', label: 'Mình còn thắc mắc thêm', payload: 'Mình còn thắc mắc thêm', action: 'FLOW_MORE_QUESTIONS' }
];

export const PRE_CHECKOUT_QUICK_REPLIES_EN = [
  { id: 'MENU_HANDOFF', label: 'Chat with an advisor first', payload: 'Chat with an advisor first', action: 'MENU_HANDOFF' },
  { id: 'OPEN_ORDER_FORM', label: 'Ready · Send bank transfer QR', payload: 'OPEN_ORDER_FORM', action: 'OPEN_ORDER_FORM' },
  { id: 'FLOW_MORE_QUESTIONS', label: 'I have more questions', payload: 'I have more questions', action: 'FLOW_MORE_QUESTIONS' }
];

export const LAZY_MORE_QUESTIONS_REPLIES = [
  { id: 'LAZY_WEB_VS_ZOOM', label: 'So sánh Web 360k & Zoom', payload: 'Web 360k khác gì lớp Zoom trực tiếp vậy em?' },
  { id: 'LAZY_SHY_KID', label: 'Bé ngại nói / khó tập trung', payload: 'Bé ngại nói, khó tập trung thì nên học Web hay Zoom?' },
  { id: 'LAZY_TEST_200K', label: 'Bé đã học nơi khác', payload: 'Bé đã học tiếng Trung ở nơi khác rồi có cần kiểm tra đầu vào không?' },
  { id: 'LAZY_TWO_KIDS', label: 'Nhà có 2 bé / Học thử 0đ', payload: 'Nhà có 2 bé khác tuổi và muốn học thử 0đ thì sao em?' },
  { id: 'LAZY_POLICY', label: 'Nghỉ ốm / Đổi khóa / Nước ngoài', payload: 'Chính sách nghỉ ốm học bù hoặc đổi khóa học thế nào em?' },
  { id: 'MENU_HANDOFF', label: 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' }
];

export const LAZY_MORE_QUESTIONS_REPLIES_EN = [
  { id: 'LAZY_WEB_VS_ZOOM', label: 'Compare Web 360K & Zoom', payload: 'How is the 360,000 VND/month Web course different from live Zoom classes?' },
  { id: 'LAZY_SHY_KID', label: 'Shy or easily distracted child', payload: 'If my child is shy or loses focus easily, should we choose Web or Live Zoom?' },
  { id: 'LAZY_TEST_200K', label: 'Learned elsewhere before', payload: 'My child studied Chinese elsewhere before — do we need a placement test?' },
  { id: 'LAZY_TWO_KIDS', label: '2 children / 0 VND free trial', payload: 'We have two children of different ages and want a 0 VND free trial — how does it work?' },
  { id: 'LAZY_POLICY', label: 'Sick leave / Switch plan / Overseas', payload: 'What is the policy for sick-leave make-up classes, switching courses, or studying abroad?' },
  { id: 'MENU_HANDOFF', label: 'Chat with an advisor', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' }
];

export const PRE_CHECKOUT_CONFIRM_MESSAGE =
  'Dạ trước khi chuyển khoản đăng ký, anh/chị muốn trò chuyện trực tiếp thêm với tư vấn viên trước khi chuyển khoản, hay anh/chị đã rõ và không còn câu hỏi gì nữa để em gửi mã QR chuyển khoản và đăng ký khóa học tự động luôn ạ?';

export const PRE_CHECKOUT_CONFIRM_MESSAGE_EN =
  'Before proceeding with bank transfer, would you like to chat with a Little Kongzi Academy advisor first, or are you ready for me to generate your automatic bank transfer QR and enrollment form?';

export const DEFAULT_BOT_FLOW = {
  welcome_message:
    'Chào anh/chị! Em là Trợ lý Tư vấn & Hỗ trợ Học Viện Khổng Tử Nhí (KTN). Anh/chị cần tìm khóa học hay hỗ trợ lịch học, nghỉ học, học bù, học phí ạ?',
  root_buttons: {
    kids: 'Tìm khóa cho bé (5–18 tuổi)',
    giasu: 'Gia sư 1:1 (Lớp 1→12)',
    adult: 'Tiếng Trung người đi làm',
    support: 'Hỗ trợ học viên (Lịch · Nghỉ · Bù · Học phí)',
    trial: 'Học thử & Cách học',
    handoff: 'Chat trực tiếp với tư vấn viên'
  },
  support_intro:
    'Em hỗ trợ ngay cho học viên & phụ huynh KTN ạ! Anh/chị chọn "Xác minh SĐT" để tra lịch học/đơn hàng, hoặc chọn "Tạo phiếu hỗ trợ" để gửi yêu cầu nghỉ học, học bù, bảo lưu, học phí, kỹ thuật nhé.',
  giasu_intro:
    'Khổng Tử Nhí nhận dạy kèm 1:1 tại nhà ở Hà Nội và học online qua Zoom cho học sinh từ lớp 1 đến lớp 12 (Toán, Tiếng Việt/Ngữ văn, Tiếng Anh, Vật lý, Hóa học, KHTN & ôn thi chuyển cấp). Buổi đầu học thử miễn phí 45–60 phút và gửi hồ sơ giáo viên để gia đình duyệt trước. Con nhà mình đang học cấp nào ạ?',
  giasu_branches: {
    cap1: {
      label: 'Tiểu học (Lớp 1–5)',
      reply:
        'Gia sư 1:1 Tiểu học (Lớp 1–5) các môn Toán, Tiếng Việt, Tiếng Anh, Ôn vào 6:\n• Sinh viên kèm Online (60–75p): 115.000đ – 130.000đ/buổi\n• Sinh viên dạy Tại nhà Hà Nội (90p): 150.000đ – 170.000đ/buổi\n• Cử nhân Sư phạm (90p): 180.000đ – 210.000đ/buổi\n• Giáo viên / Thạc sĩ (90–120p): 220.000đ – 250.000đ/buổi\n\nHọc thử buổi đầu miễn phí 45–60 phút, gửi ảnh thẻ sinh viên / bằng cấp duyệt trước và đổi gia sư miễn phí nếu chưa hợp ạ.'
    },
    cap2: {
      label: 'THCS (Lớp 6–9)',
      reply:
        'Gia sư 1:1 THCS (Lớp 6–9) các môn Toán, Ngữ văn, Tiếng Anh, Vật lý, Hóa học, KHTN & Luyện thi vào 10:\n• Sinh viên kèm Online (60–75p): 125.000đ – 145.000đ/buổi\n• Sinh viên dạy Tại nhà Hà Nội (90p): 170.000đ – 190.000đ/buổi\n• Cử nhân Sư phạm (90p): 190.000đ – 230.000đ/buổi\n• Giáo viên / Thạc sĩ (90–120p): 240.000đ – 280.000đ/buổi\n\nHọc thử buổi đầu miễn phí 45–60 phút, gửi hồ sơ gia sư duyệt trước và báo nhận xét từng buổi ạ.'
    },
    cap3: {
      label: 'THPT (Lớp 10–12)',
      reply:
        'Gia sư 1:1 THPT (Lớp 10–12) các môn Toán, Ngữ văn, Tiếng Anh, Vật lý, Hóa học, Sinh học & Luyện đề tốt nghiệp THPT:\n• Sinh viên kèm Online (60–75p): 135.000đ – 160.000đ/buổi\n• Sinh viên dạy Tại nhà Hà Nội (90p): 200.000đ – 220.000đ/buổi\n• Cử nhân Sư phạm (90p): 220.000đ – 260.000đ/buổi\n• Giáo viên / Thạc sĩ (90–120p): 270.000đ – 320.000đ/buổi\n\nHọc thử buổi đầu miễn phí 45–60 phút, gửi hồ sơ gia sư duyệt trước khi học chính thức ạ.'
    }
  },
  kids_intro:
    'KTN chia lộ trình riêng theo từng độ tuổi (5–6 tuổi: Lộ Mini · Tiểu học từ 7 tuổi: Lộ 1 · Cấp 2–3: HSK Mini; bé 4 tuổi chưa đủ tuổi sẽ được tư vấn thời điểm phù hợp). Bé nhà mình đang ở nhóm tuổi nào ạ?',
  kids_branches: {
    age_4_6: {
      label: 'Bé 5–6 tuổi (Mầm non · Lộ Mini)',
      reply:
        'Với bé 5–6 tuổi mới làm quen, KTN tư vấn Lộ Mini (làm quen nghe nói, phản xạ tự nhiên):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có video mẫu, giáo trình, tài liệu và nộp bài trên hệ thống để cô chấm/nhận xét.\n• Học Zoom trực tiếp cùng cô (sửa phát âm, tương tác 2 chiều): 2.500.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.000.000đ) · VIP Lộ Mini: 4.500.000đ/3 tháng (2.500.000đ + 2.000.000đ).\n• Lưu ý: bé 4 tuổi hiện chưa đủ tuổi bắt đầu chính khóa, anh/chị nhắn tuổi bé để em tư vấn thời điểm phù hợp ạ.',
      course_id: '65e7636a0a1b61000825c2ef'
    },
    age_7_11: {
      label: 'Bé 7–11 tuổi (Tiểu học · Lộ 1)',
      reply:
        'Với bé tiểu học từ 7 tuổi trở lên mới bắt đầu, KTN tư vấn bắt đầu từ Lộ 1 (nền tảng Pinyin phát âm chuẩn, giao tiếp phản xạ rồi làm quen chữ Hán):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có giáo trình, tài liệu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét.\n• Học Zoom trực tiếp cùng cô (nhắc nhở, tương tác & sửa phát âm trực tiếp): 2.900.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.400.000đ); hoặc lớp VIP Lộ 1: 5.000.000đ/3 tháng (chia 2 đợt: 2.500.000đ + 2.500.000đ). Nếu bé đã từng học nơi khác, có thể làm bài kiểm tra đầu vào (phí test 200.000đ).',
      course_id: '65e769bd637339000870618f'
    },
    age_12_15: {
      label: 'Bé 12–18 tuổi (Cấp 2–3 · HSK Mini)',
      reply:
        'Với học sinh cấp 2–3 mới bắt đầu, KTN tư vấn lộ trình HSK Mini / HSK nhập môn (hệ thống Pinyin, từ vựng, ngữ pháp giao tiếp & nền tảng chứng chỉ HSK):\n• Học Web tự học: 360.000đ/tháng (combo 3 tháng 1.080.000đ), có giáo trình, tài liệu và bài tập nộp giáo viên chấm/nhận xét.\n• Học Zoom trực tiếp cùng giảng viên: 5.000.000đ/40 buổi (chia 2 đợt: 2.500.000đ + 2.500.000đ).',
      course_id: 'HSK_MINI'
    }
  },
  adult_intro:
    'Khổng Tử Nhí tư vấn trực tiếp ngay trên Web theo đúng mục tiêu công việc của anh/chị (kèm 1:1 linh hoạt buổi tối/cuối tuần hoặc khóa video nền tảng HSK). Anh/chị ưu tiên mục tiêu nào ạ?',
  adult_branches: {
    office: {
      label: 'Giao tiếp công sở · Gói Cơ bản 963k',
      reply:
        '• Gói Cơ bản 1 kèm 1 (963.000đ/tháng · 8 buổi/tháng): phù hợp người mới bắt đầu hoặc mất gốc muốn xây nền tảng phát âm, pinyin và giao tiếp công sở đều đặn.\n• Có buổi trải nghiệm 1:1 trực tiếp với giáo viên trước khi xếp lớp. Bấm "Chat với tư vấn viên xếp lịch 1:1" ngay bên dưới để em kiểm tra giờ trống (tối/cuối tuần) trên Web luôn ạ.',
      course_id: ''
    },
    trade: {
      label: 'Nhập hàng · Đàm phán đối tác (1.500k)',
      reply:
        '• Gói Chuyên sâu 1 kèm 1 (1.500.000đ/tháng · 8 buổi/tháng): tập trung tình huống thực tế trao đổi nhà cung cấp, báo giá nhập hàng, từ vựng ngành & xử lý công việc nhanh với đối tác.\n• Bấm "Chat với tư vấn viên xếp lịch 1:1" ngay trên Web để cô kiểm tra ca trống khớp giờ rảnh của anh/chị ạ.',
      course_id: ''
    },
    hsk: {
      label: 'Tự học nền tảng / Chứng chỉ HSK 3.0',
      reply:
        'Nếu anh/chị muốn chủ động học ngoài giờ trên điện thoại hoặc máy tính trước khi lên 1:1, khóa Video Tiêu Chuẩn New HSK (3.0) giúp nắm chắc từ vựng, phát âm và cấu trúc câu theo chuẩn mới (gói Web 360.000đ/tháng · combo 3 tháng 1.080.000đ).',
      course_id: '6adadba969897b0002482ca5'
    }
  },
  trial_intro:
    'Tại KTN hiện có 2 hình thức học: Web tự học linh hoạt (360.000đ/tháng · combo 3 tháng 1.080.000đ) và lớp Zoom trực tiếp theo ca cố định cùng giáo viên. Anh/chị muốn xem chi tiết hình thức nào ạ?',
  trial_video: {
    label: 'Học Web tự học (Xem bài mẫu · 360k/tháng)',
    reply:
      'Khóa Web tự học mở linh hoạt mọi lúc trên điện thoại, iPad và máy tính: có video bài giảng mẫu để bé nghe luyện theo, đầy đủ giáo trình, tài liệu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét theo quyền lợi gói (360.000đ/tháng hoặc combo 3 tháng 1.080.000đ). Nếu bé cần cô sửa phát âm và nhắc nhở trực tiếp trong buổi học thì nên chọn lớp Zoom ạ.'
  },
  trial_live: {
    label: 'Học thử Zoom 0đ cùng cô (Trực tiếp online)',
    reply:
      'Lớp Zoom có giáo viên tương tác 2 chiều, khuyến khích nói, nhắc nhở tập trung và sửa phát âm trực tiếp theo ca cố định. KTN hỗ trợ 1 buổi học thử 0đ (kèm đánh giá phát âm/năng khiếu miễn phí) cho bé mới bắt đầu. Anh/chị bấm nút bên dưới để nối tư vấn viên xếp lịch học thử ngay trên Web ạ.'
  }
};

export const DEFAULT_BOT_FLOW_EN = {
  welcome_message:
    'Hello! I am the Little Kongzi Academy (KTN) Advisor & Support Assistant. Would you like help choosing a Chinese course or support with schedules, leave/make-up classes, or tuition?',
  root_buttons: {
    kids: 'Kids Courses (Ages 5–18)',
    giasu: '1:1 K-12 Tutoring (VN track)',
    adult: 'Chinese for Working Adults 1:1',
    support: 'Student Support (Schedule · Leave · Tuition)',
    trial: 'Free Trial & Study Format',
    handoff: 'Chat directly with an advisor'
  },
  support_intro:
    'We are ready to help current KTN students and parents! Choose "Verify Phone" to look up your class schedule or enrollment, or choose "Support Ticket" for leave, make-up class, hold, tuition, or technical help.',
  giasu_intro:
    'Our 1:1 K-12 academic tutoring program (Grades 1–12 in Hanoi & online) is currently delivered in Vietnamese. Would you like to connect with an advisor for details or check Chinese courses instead?',
  giasu_branches: {
    cap1: {
      label: 'Primary (Grades 1–5 · VN track)',
      reply: '1:1 Primary Tutoring (Grades 1–5) is delivered in Vietnamese (115,000–250,000 VND/session, free 45–60 min trial). Please chat with an advisor if you need bilingual coordination.'
    },
    cap2: {
      label: 'Middle School (Grades 6–9 · VN track)',
      reply: '1:1 Middle School Tutoring (Grades 6–9) is delivered in Vietnamese (125,000–280,000 VND/session, free 45–60 min trial). Please chat with an advisor for schedule details.'
    },
    cap3: {
      label: 'High School (Grades 10–12 · VN track)',
      reply: '1:1 High School Tutoring (Grades 10–12) is delivered in Vietnamese (135,000–320,000 VND/session, free 45–60 min trial). Please chat with an advisor for schedule details.'
    }
  },
  kids_intro:
    'KTN tailors learning tracks by age (5–6: Mini Track · 7–11: Track 1 · 12–18: HSK Mini; 4-year-olds start when ready for structured classes). Which age group is your child in?',
  kids_branches: {
    age_4_6: {
      label: 'Ages 5–6 (Preschool · Mini Track)',
      reply:
        'For beginners aged 5–6, KTN recommends the Mini Track (listening, speaking, natural reflexes):\n• Self-Paced Web Portal: 360,000 VND/month (3-month bundle 1,080,000 VND) with guided video lessons, textbooks, and teacher feedback on submitted homework.\n• Live Zoom Class with Teacher (real-time pronunciation correction & 2-way interaction): 2,500,000 VND/3 months (split into 2 payments: 1,500,000 VND + 1,000,000 VND) · VIP Mini: 4,500,000 VND/3 months (2,500,000 VND + 2,000,000 VND).\n• Note: 4-year-olds are not yet eligible for regular enrollment — share your child\'s age and we will advise the best start timing.',
      course_id: '65e7636a0a1b61000825c2ef'
    },
    age_7_11: {
      label: 'Ages 7–11 (Primary · Track 1)',
      reply:
        'For primary students aged 7+ starting out, KTN recommends Track 1 (standard Pinyin foundation, conversational reflexes, and Hanzi introduction):\n• Self-Paced Web Portal: 360,000 VND/month (3-month bundle 1,080,000 VND) with textbooks, materials, and teacher-graded portal assignments.\n• Live Zoom Class with Teacher: 2,900,000 VND/3 months (split into 2 payments: 1,500,000 VND + 1,400,000 VND), or VIP Track 1: 5,000,000 VND/3 months (2,500,000 VND + 2,500,000 VND). For returning learners, a placement check (200,000 VND) is available.',
      course_id: '65e769bd637339000870618f'
    },
    age_12_15: {
      label: 'Ages 12–18 (Middle/High · HSK Mini)',
      reply:
        'For students aged 12–18 starting out, KTN recommends HSK Mini / HSK Intro (systematic Pinyin, vocabulary, conversational grammar & HSK exam prep):\n• Self-Paced Web Portal: 360,000 VND/month (3-month bundle 1,080,000 VND) with teacher-graded homework.\n• Live Zoom Class (90 min/session, 6–8 students): 5,000,000 VND/40 sessions (split into 2 payments: 2,500,000 VND + 2,500,000 VND).',
      course_id: 'HSK_MINI'
    }
  },
  adult_intro:
    'KTN advises working adults directly online for 1:1 coaching (evening/weekend schedules) or self-paced New HSK (3.0) courses. Which goal fits you best?',
  adult_branches: {
    office: {
      label: 'Office Communication · Basic 963K VND',
      reply:
        '• Basic 1:1 Plan (963,000 VND/month · 8 sessions/month): ideal for beginners or learners rebuilding pronunciation, Pinyin, and workplace communication.\n• Includes a 1:1 live trial with a teacher before finalizing your schedule. Click "Chat with advisor to book 1:1" below so we can check available evening/weekend slots.',
      course_id: ''
    },
    trade: {
      label: 'Sourcing & Business Negotiation (1,500K VND)',
      reply:
        '• Intensive 1:1 Plan (1,500,000 VND/month · 8 sessions/month): focused on supplier communication, factory quotes, sourcing terms, and business meetings.\n• Click "Chat with advisor to book 1:1" so our team can match an available time slot with your schedule.',
      course_id: ''
    },
    hsk: {
      label: 'Self-Paced Foundation / New HSK 3.0',
      reply:
        'If you prefer flexible self-study on phone or laptop before starting 1:1 coaching, the Standard New HSK (3.0) Video Course builds vocabulary, pronunciation, and sentence structure (Web plan 360,000 VND/month · 3-month bundle 1,080,000 VND).',
      course_id: '6adadba969897b0002482ca5'
    }
  },
  trial_intro:
    'KTN offers 2 Chinese learning formats: Self-Paced Web Portal (360,000 VND/month · 3-month bundle 1,080,000 VND) and scheduled Live Zoom classes with teachers. Which option would you like to explore?',
  trial_video: {
    label: 'Self-Paced Web Portal (360K VND/mo)',
    reply:
      'The Self-Paced Web Portal works anytime on phone, iPad, or computer with video lessons, digital textbooks, and portal homework reviewed by teachers (360,000 VND/month or 1,080,000 VND/3 months). If your child needs real-time pronunciation correction and live teacher prompts, Live Zoom is recommended.'
  },
  trial_live: {
    label: '0 VND Live Zoom Trial with Teacher',
    reply:
      'Live Zoom classes offer 2-way teacher interaction, speaking encouragement, focus guidance, and real-time pronunciation coaching. KTN offers 1 free trial session (0 VND, including pronunciation assessment) for new young learners. Click below to chat with an advisor and book a slot.'
  }
};

const cleanFlowString = (val, fallback, maxLen = 900) => {
  const s = typeof val === 'string' ? stripInvisible(val).trim().slice(0, maxLen) : '';
  return s || fallback;
};

const cleanCourseId = (val, fallback = '') => {
  const s = typeof val === 'string' ? stripInvisible(val).trim().slice(0, 80) : '';
  return /^[a-zA-Z0-9_-]{1,80}$/.test(s) ? s : fallback;
};

export function normalizeBotFlow(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rb = src.root_buttons && typeof src.root_buttons === 'object' ? src.root_buttons : {};
  const kb = src.kids_branches && typeof src.kids_branches === 'object' ? src.kids_branches : {};
  const gb = src.giasu_branches && typeof src.giasu_branches === 'object' ? src.giasu_branches : {};
  const ab = src.adult_branches && typeof src.adult_branches === 'object' ? src.adult_branches : {};
  const tv = src.trial_video && typeof src.trial_video === 'object' ? src.trial_video : {};
  const tl = src.trial_live && typeof src.trial_live === 'object' ? src.trial_live : {};

  return {
    welcome_message: cleanFlowString(src.welcome_message, DEFAULT_BOT_FLOW.welcome_message, 500),
    root_buttons: {
      kids: cleanFlowString(rb.kids, DEFAULT_BOT_FLOW.root_buttons.kids, 60),
      giasu: cleanFlowString(rb.giasu, DEFAULT_BOT_FLOW.root_buttons.giasu, 60),
      adult: cleanFlowString(rb.adult, DEFAULT_BOT_FLOW.root_buttons.adult, 60),
      support: cleanFlowString(rb.support, DEFAULT_BOT_FLOW.root_buttons.support, 60),
      trial: cleanFlowString(rb.trial, DEFAULT_BOT_FLOW.root_buttons.trial, 60),
      handoff: cleanFlowString(rb.handoff, DEFAULT_BOT_FLOW.root_buttons.handoff, 60)
    },
    support_intro: cleanFlowString(src.support_intro, DEFAULT_BOT_FLOW.support_intro, 500),
    giasu_intro: cleanFlowString(src.giasu_intro, DEFAULT_BOT_FLOW.giasu_intro, 600),
    giasu_branches: {
      cap1: {
        label: cleanFlowString(gb.cap1?.label, DEFAULT_BOT_FLOW.giasu_branches.cap1.label, 60),
        reply: cleanFlowString(gb.cap1?.reply, DEFAULT_BOT_FLOW.giasu_branches.cap1.reply, 900)
      },
      cap2: {
        label: cleanFlowString(gb.cap2?.label, DEFAULT_BOT_FLOW.giasu_branches.cap2.label, 60),
        reply: cleanFlowString(gb.cap2?.reply, DEFAULT_BOT_FLOW.giasu_branches.cap2.reply, 900)
      },
      cap3: {
        label: cleanFlowString(gb.cap3?.label, DEFAULT_BOT_FLOW.giasu_branches.cap3.label, 60),
        reply: cleanFlowString(gb.cap3?.reply, DEFAULT_BOT_FLOW.giasu_branches.cap3.reply, 900)
      }
    },
    kids_intro: cleanFlowString(src.kids_intro, DEFAULT_BOT_FLOW.kids_intro, 500),
    kids_branches: {
      age_4_6: {
        label: cleanFlowString(kb.age_4_6?.label, DEFAULT_BOT_FLOW.kids_branches.age_4_6.label, 60),
        reply: cleanFlowString(kb.age_4_6?.reply, DEFAULT_BOT_FLOW.kids_branches.age_4_6.reply, 900),
        course_id: cleanCourseId(kb.age_4_6?.course_id, DEFAULT_BOT_FLOW.kids_branches.age_4_6.course_id)
      },
      age_7_11: {
        label: cleanFlowString(kb.age_7_11?.label, DEFAULT_BOT_FLOW.kids_branches.age_7_11.label, 60),
        reply: cleanFlowString(kb.age_7_11?.reply, DEFAULT_BOT_FLOW.kids_branches.age_7_11.reply, 900),
        course_id: cleanCourseId(kb.age_7_11?.course_id, DEFAULT_BOT_FLOW.kids_branches.age_7_11.course_id)
      },
      age_12_15: {
        label: cleanFlowString(kb.age_12_15?.label, DEFAULT_BOT_FLOW.kids_branches.age_12_15.label, 60),
        reply: cleanFlowString(kb.age_12_15?.reply, DEFAULT_BOT_FLOW.kids_branches.age_12_15.reply, 900),
        course_id: cleanCourseId(kb.age_12_15?.course_id, DEFAULT_BOT_FLOW.kids_branches.age_12_15.course_id)
      }
    },
    adult_intro: cleanFlowString(src.adult_intro, DEFAULT_BOT_FLOW.adult_intro, 500),
    adult_branches: {
      office: {
        label: cleanFlowString(ab.office?.label, DEFAULT_BOT_FLOW.adult_branches.office.label, 60),
        reply: cleanFlowString(ab.office?.reply, DEFAULT_BOT_FLOW.adult_branches.office.reply, 900),
        course_id: cleanCourseId(ab.office?.course_id, DEFAULT_BOT_FLOW.adult_branches.office.course_id)
      },
      trade: {
        label: cleanFlowString(ab.trade?.label, DEFAULT_BOT_FLOW.adult_branches.trade.label, 60),
        reply: cleanFlowString(ab.trade?.reply, DEFAULT_BOT_FLOW.adult_branches.trade.reply, 900),
        course_id: cleanCourseId(ab.trade?.course_id, DEFAULT_BOT_FLOW.adult_branches.trade.course_id)
      },
      hsk: {
        label: cleanFlowString(ab.hsk?.label, DEFAULT_BOT_FLOW.adult_branches.hsk.label, 60),
        reply: cleanFlowString(ab.hsk?.reply, DEFAULT_BOT_FLOW.adult_branches.hsk.reply, 900),
        course_id: cleanCourseId(ab.hsk?.course_id, DEFAULT_BOT_FLOW.adult_branches.hsk.course_id)
      }
    },
    trial_intro: cleanFlowString(src.trial_intro, DEFAULT_BOT_FLOW.trial_intro, 500),
    trial_video: {
      label: cleanFlowString(tv.label, DEFAULT_BOT_FLOW.trial_video.label, 60),
      reply: cleanFlowString(tv.reply, DEFAULT_BOT_FLOW.trial_video.reply, 900)
    },
    trial_live: {
      label: cleanFlowString(tl.label, DEFAULT_BOT_FLOW.trial_live.label, 60),
      reply: cleanFlowString(tl.reply, DEFAULT_BOT_FLOW.trial_live.reply, 900)
    }
  };
}

export function flowButtonsForState(flowStep = 'FLOW_START', rawBotFlow, lang = 'vi') {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const bf = isEn ? DEFAULT_BOT_FLOW_EN : normalizeBotFlow(rawBotFlow);
  const btn = (id, label) => ({ id, label, payload: label, action: id });

  switch (flowStep) {
    case 'FLOW_KIDS':
      return [
        btn('FLOW_KIDS_4_6', bf.kids_branches.age_4_6.label),
        btn('FLOW_KIDS_7_11', bf.kids_branches.age_7_11.label),
        btn('FLOW_KIDS_12_15', bf.kids_branches.age_12_15.label),
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_KIDS_4_6':
    case 'FLOW_KIDS_7_11':
    case 'FLOW_KIDS_12_15':
      return [
        { id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll in course (Get QR)' : 'Đăng ký khóa học (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' },
        { id: 'LAZY_WEB_VS_ZOOM', label: isEn ? 'Compare Web 360K & Zoom' : 'So sánh Web 360k & Zoom', payload: isEn ? 'How is the 360,000 VND/month Web course different from live Zoom classes?' : 'Web 360k khác gì lớp Zoom trực tiếp vậy em?' },
        { id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Chat trực tiếp với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'FLOW_KIDS', label: isEn ? '← Choose another age group' : '← Chọn độ tuổi khác', payload: isEn ? 'Choose another age group' : 'Chọn độ tuổi khác', action: 'FLOW_KIDS' }
      ];
    case 'FLOW_ADULT':
      return [
        btn('FLOW_ADULT_OFFICE', bf.adult_branches.office.label),
        btn('FLOW_ADULT_TRADE', bf.adult_branches.trade.label),
        btn('FLOW_ADULT_HSK', bf.adult_branches.hsk.label),
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_ADULT_OFFICE':
    case 'FLOW_ADULT_TRADE':
      return [
        { id: 'MENU_HANDOFF', label: isEn ? 'Chat with advisor to book 1:1' : 'Chat với tư vấn viên xếp lịch 1:1', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll Video Plan (Get QR)' : 'Đăng ký khóa Video (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' },
        { id: 'FLOW_ADULT', label: isEn ? '← Other adult goals' : '← Xem mục tiêu khác', payload: isEn ? 'Other adult goals' : 'Xem mục tiêu khác', action: 'FLOW_ADULT' }
      ];
    case 'FLOW_ADULT_HSK':
      return [
        { id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll in course (Get QR)' : 'Đăng ký khóa học (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' },
        { id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Chat với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'FLOW_ADULT', label: isEn ? '← Other adult goals' : '← Xem mục tiêu khác', payload: isEn ? 'Other adult goals' : 'Xem mục tiêu khác', action: 'FLOW_ADULT' }
      ];
    case 'FLOW_TRIAL':
      return [
        btn('FLOW_TRIAL_VIDEO', bf.trial_video.label),
        btn('FLOW_TRIAL_LIVE', bf.trial_live.label),
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_TRIAL_VIDEO':
      return [
        btn('FLOW_KIDS', bf.root_buttons.kids),
        btn('FLOW_ADULT', bf.root_buttons.adult),
        { id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll in course (Get QR)' : 'Đăng ký khóa học (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' }
      ];
    case 'FLOW_TRIAL_LIVE':
      return [
        { id: 'MENU_HANDOFF', label: isEn ? 'Book trial with advisor' : 'Chat trực tiếp với tư vấn viên xếp lịch', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_PRE_CHECKOUT':
      return isEn ? PRE_CHECKOUT_QUICK_REPLIES_EN : PRE_CHECKOUT_QUICK_REPLIES;
    case 'FLOW_MORE_QUESTIONS':
      return isEn ? LAZY_MORE_QUESTIONS_REPLIES_EN : LAZY_MORE_QUESTIONS_REPLIES;
    case 'FLOW_SUPPORT':
      return [
        { id: 'OPEN_VERIFY_FORM', label: isEn ? 'Verify Phone (Schedule & Order)' : 'Xác minh SĐT (Tra lịch & đơn)', payload: 'OPEN_VERIFY_FORM', action: 'OPEN_VERIFY_FORM' },
        { id: 'OPEN_TICKET_FORM', label: isEn ? 'Support Ticket (Leave · Make-up)' : 'Tạo phiếu (Nghỉ · Học bù · Học phí)', payload: 'OPEN_TICKET_FORM', action: 'OPEN_TICKET_FORM' },
        { id: 'MENU_HANDOFF', label: isEn ? 'Issue / Talk to advisor' : 'Khiếu nại / Gặp tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_GIASU':
      return [
        btn('FLOW_GIASU_CAP1', bf.giasu_branches.cap1.label),
        btn('FLOW_GIASU_CAP2', bf.giasu_branches.cap2.label),
        btn('FLOW_GIASU_CAP3', bf.giasu_branches.cap3.label),
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_GIASU_CAP1':
    case 'FLOW_GIASU_CAP2':
    case 'FLOW_GIASU_CAP3':
      return [
        { id: 'MENU_HANDOFF', label: isEn ? 'Chat with advisor for trial' : 'Chat với tư vấn viên hẹn học thử', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' },
        { id: 'MENU_NEED_PHONE', label: isEn ? 'Leave phone & subject' : 'Để lại SĐT & môn học', payload: 'MENU_NEED_PHONE', action: 'MENU_NEED_PHONE' },
        { id: 'FLOW_GIASU', label: isEn ? '← Choose another grade' : '← Chọn cấp học khác', payload: isEn ? 'Choose another grade' : 'Chọn cấp học khác', action: 'FLOW_GIASU' },
        { id: 'FLOW_START', label: isEn ? '← Main Menu' : '← Menu đầu', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' }
      ];
    case 'FLOW_START':
    default: {
      const rootItems = [
        btn('FLOW_KIDS', bf.root_buttons.kids),
        ...(isEn ? [] : [btn('FLOW_GIASU', bf.root_buttons.giasu)]),
        btn('FLOW_ADULT', bf.root_buttons.adult),
        btn('FLOW_SUPPORT', bf.root_buttons.support),
        btn('FLOW_TRIAL', bf.root_buttons.trial),
        { id: 'MENU_HANDOFF', label: bf.root_buttons.handoff, payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' }
      ];
      return rootItems;
    }
  }
}

export function resolveTelegramFlowStep({ command, botFlow, courses = [], leadMeta = null, lang = 'vi' } = {}) {
  const cmd = tidy(command, 40).toUpperCase();
  if (!/^FLOW_[A-Z0-9_]+$/.test(cmd)) return { handled: false };
  const isEn = String(lang || '').toLowerCase() === 'en';
  const bf = isEn ? DEFAULT_BOT_FLOW_EN : normalizeBotFlow(botFlow);
  const pickCourse = (preferredId, ageRegex) =>
    (preferredId ? courses.find(c => c.id === preferredId) : null) ||
    (ageRegex ? courses.find(c => ageRegex.test(`${c.title} ${c.ageGroup || ''}`)) : null) ||
    courses[0] ||
    null;
  const formatCourseAppend = course => {
    if (!course) return '';
    const price = new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN').format(course.price);
    return isEn
      ? `\n\n${course.title} — ${price} VND${course.duration ? ' · ' + course.duration : ''}`
      : `\n\n${course.title} — ${price} ₫${course.duration ? ' · ' + course.duration : ''}`;
  };

  if (cmd === 'FLOW_START') {
    return {
      handled: true,
      command: 'FLOW_START',
      nextFlowStep: 'FLOW_START',
      reply: bf.welcome_message,
      quickReplies: flowButtonsForState('FLOW_START', bf, isEn ? 'en' : 'vi'),
      leadPatch: {}
    };
  }
  if (cmd === 'FLOW_GIASU') {
    return {
      handled: true,
      command: 'FLOW_GIASU',
      nextFlowStep: 'FLOW_GIASU',
      reply: bf.giasu_intro,
      quickReplies: flowButtonsForState('FLOW_GIASU', bf, isEn ? 'en' : 'vi'),
      leadPatch: { target_group: 'k12_giasu', flow: 'k12_giasu', goal: 'Tìm gia sư 1:1 (Lớp 1–12)' }
    };
  }
  if (cmd === 'FLOW_GIASU_CAP1' || cmd === 'FLOW_GIASU_CAP2' || cmd === 'FLOW_GIASU_CAP3') {
    const capKey = cmd === 'FLOW_GIASU_CAP1' ? 'cap1' : cmd === 'FLOW_GIASU_CAP2' ? 'cap2' : 'cap3';
    const branch = bf.giasu_branches[capKey];
    const goalMap = {
      cap1: 'Gia sư 1:1 Tiểu học (Lớp 1–5)',
      cap2: 'Gia sư 1:1 THCS (Lớp 6–9)',
      cap3: 'Gia sư 1:1 THPT (Lớp 10–12)'
    };
    return {
      handled: true,
      command: cmd,
      nextFlowStep: cmd,
      reply: branch.reply,
      quickReplies: flowButtonsForState(cmd, bf, isEn ? 'en' : 'vi'),
      leadPatch: { target_group: 'k12_giasu', flow: 'k12_giasu', goal: goalMap[capKey] }
    };
  }
  if (cmd === 'FLOW_KIDS') {
    return {
      handled: true,
      command: 'FLOW_KIDS',
      nextFlowStep: 'FLOW_KIDS',
      reply: bf.kids_intro,
      quickReplies: flowButtonsForState('FLOW_KIDS', bf, isEn ? 'en' : 'vi'),
      leadPatch: { target_group: 'parent_child', flow: 'parent_child', goal: isEn ? 'Find course for child' : 'Tìm khóa cho bé' }
    };
  }
  if (cmd === 'FLOW_KIDS_4_6' || cmd === 'FLOW_KIDS_7_11' || cmd === 'FLOW_KIDS_12_15') {
    const branchKey = cmd === 'FLOW_KIDS_4_6' ? 'age_4_6' : cmd === 'FLOW_KIDS_7_11' ? 'age_7_11' : 'age_12_15';
    const branch = bf.kids_branches[branchKey];
    const ageRe =
      branchKey === 'age_4_6'
        ? /4\s*[–-]\s*6|5\s*[–-]\s*6|kids|mầm non/i
        : branchKey === 'age_7_11'
          ? /7\s*[–-]\s*13|6\s*[–-]\s*11|8\s*[–-]\s*14/i
          : /hsk|junior|9\s*[–-]\s*15/i;
    const course = pickCourse(branch.course_id, ageRe);
    const repAge = branchKey === 'age_4_6' ? 5 : branchKey === 'age_7_11' ? 9 : 13;
    return {
      handled: true,
      command: cmd,
      nextFlowStep: cmd,
      reply: branch.reply + formatCourseAppend(course),
      quickReplies: flowButtonsForState(cmd, bf, isEn ? 'en' : 'vi'),
      leadPatch: {
        target_group: 'parent_child',
        flow: 'parent_child',
        child_age: repAge,
        ...(course?.id ? { recommended_course_id: course.id } : {})
      }
    };
  }
  if (cmd === 'FLOW_ADULT') {
    return {
      handled: true,
      command: 'FLOW_ADULT',
      nextFlowStep: 'FLOW_ADULT',
      reply: bf.adult_intro,
      quickReplies: flowButtonsForState('FLOW_ADULT', bf, isEn ? 'en' : 'vi'),
      leadPatch: { target_group: 'adult_working', flow: 'adult_1_1' }
    };
  }
  if (cmd === 'FLOW_ADULT_OFFICE' || cmd === 'FLOW_ADULT_TRADE' || cmd === 'FLOW_ADULT_HSK') {
    const key = cmd === 'FLOW_ADULT_OFFICE' ? 'office' : cmd === 'FLOW_ADULT_TRADE' ? 'trade' : 'hsk';
    const branch = bf.adult_branches[key];
    const course = key === 'hsk' || branch.course_id
      ? pickCourse(branch.course_id, /hsk/i)
      : null;
    const goalText =
      key === 'office'
        ? 'Giao tiếp công việc / công sở'
        : key === 'trade'
          ? 'Trao đổi với nhà cung cấp / nhập hàng'
          : 'Lộ trình chứng chỉ HSK/YCT';
    return {
      handled: true,
      command: cmd,
      nextFlowStep: cmd,
      reply: branch.reply + formatCourseAppend(course),
      quickReplies: flowButtonsForState(cmd, bf, isEn ? 'en' : 'vi'),
      leadPatch: {
        target_group: key === 'hsk' ? 'adult_self_paced' : 'adult_working',
        flow: key === 'hsk' ? 'self_paced_hsk' : 'adult_1_1',
        goal: goalText,
        ...(key === 'office' ? { ad_package: 'ad_963k' } : key === 'trade' ? { ad_package: 'ad_1500k' } : {}),
        ...(course?.id ? { recommended_course_id: course.id } : {})
      }
    };
  }
  if (cmd === 'FLOW_SUPPORT') {
    return {
      handled: true,
      command: 'FLOW_SUPPORT',
      nextFlowStep: 'FLOW_SUPPORT',
      reply: bf.support_intro,
      quickReplies: flowButtonsForState('FLOW_SUPPORT', bf, isEn ? 'en' : 'vi'),
      leadPatch: { goal: isEn ? 'Student support' : 'Hỗ trợ học viên' }
    };
  }
  if (cmd === 'FLOW_TRIAL') {
    return {
      handled: true,
      command: 'FLOW_TRIAL',
      nextFlowStep: 'FLOW_TRIAL',
      reply: bf.trial_intro,
      quickReplies: flowButtonsForState('FLOW_TRIAL', bf, isEn ? 'en' : 'vi'),
      leadPatch: {}
    };
  }
  if (cmd === 'FLOW_TRIAL_VIDEO' || cmd === 'FLOW_TRIAL_LIVE') {
    const branch = cmd === 'FLOW_TRIAL_VIDEO' ? bf.trial_video : bf.trial_live;
    return {
      handled: true,
      command: cmd,
      nextFlowStep: cmd,
      reply: branch.reply,
      quickReplies: flowButtonsForState(cmd, bf, isEn ? 'en' : 'vi'),
      leadPatch: {
        goal: cmd === 'FLOW_TRIAL_VIDEO'
          ? (isEn ? 'Self-paced video course' : 'Khóa video tự học')
          : (isEn ? 'Live trial with teacher' : 'Học thử trực tiếp cùng cô')
      }
    };
  }
  if (cmd === 'FLOW_PRE_CHECKOUT') {
    const recId = leadMeta?.recommended_course_id;
    const recCourse = recId ? courses.find(c => c.id === recId || c.courseId === recId) : null;
    const recLine = recCourse
      ? isEn
        ? `Selected course: ${recCourse.title} (${new Intl.NumberFormat('en-US').format(recCourse.price)} VND${recCourse.duration ? ' · ' + recCourse.duration : ''}).\n\n`
        : `Khóa phù hợp đang chọn: ${recCourse.title} (${new Intl.NumberFormat('vi-VN').format(recCourse.price)} ₫${recCourse.duration ? ' · ' + recCourse.duration : ''}).\n\n`
      : '';
    return {
      handled: true,
      command: 'FLOW_PRE_CHECKOUT',
      nextFlowStep: 'FLOW_PRE_CHECKOUT',
      reply: recLine + (isEn ? PRE_CHECKOUT_CONFIRM_MESSAGE_EN : PRE_CHECKOUT_CONFIRM_MESSAGE),
      quickReplies: flowButtonsForState('FLOW_PRE_CHECKOUT', bf, isEn ? 'en' : 'vi'),
      leadPatch: {}
    };
  }
  if (cmd === 'FLOW_MORE_QUESTIONS') {
    return {
      handled: true,
      command: 'FLOW_MORE_QUESTIONS',
      nextFlowStep: 'FLOW_MORE_QUESTIONS',
      reply: isEn
        ? 'Please pick a topic below or type your questions directly (feel free to ask multiple questions at once):'
        : 'Dạ anh/chị chọn nhanh chủ đề còn băn khoăn bên dưới hoặc nhắn trực tiếp câu hỏi giúp em (có thể hỏi nhiều ý cùng lúc luôn ạ):',
      quickReplies: flowButtonsForState('FLOW_MORE_QUESTIONS', bf, isEn ? 'en' : 'vi'),
      leadPatch: {}
    };
  }
  return { handled: false };
}

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\b1[.,]500\s?k\b/g, '1500k')
    .replace(/\b1\s?500\s?k\b/g, '1500k')
    .replace(/[^a-z0-9:+]+/g, ' ')
    .trim();
}

export function hasForbiddenAiOutput(reply, options) {
  if (options && options.factAllowlist) {
    const grounding = validateReplyGrounding(reply, options);
    if (!grounding.ok) return true;
    const sched = validateScheduleTimesInReply(reply, options);
    return !sched.ok;
  }
  const cleaned = stripInvisible(reply);
  if (typeof reply !== 'string' || !cleaned.trim()) return true;
  const spaced = spaceInvisible(reply);
  const check = candidate =>
    FORBIDDEN_AI_OUTPUT_RE.test(candidate) ||
    UNVERIFIED_ADULT_CLAIMS_RE.test(candidate) ||
    FORBIDDEN_BANK_INFO_RE.test(candidate);
  return check(cleaned) || (spaced !== cleaned && check(spaced));
}

const VN_PHONE_BOUNDED_RE =
  /(?<=^|[^\p{L}\p{N}_])(?:\(\s*(?:\+?84|0\d{1,3}|0)\s*\)|(?:\+?84|0))(?:[ .()-]*\d){7,11}(?=$|[^\p{L}\p{N}_])(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))/giu;
const INTL_PHONE_BOUNDED_RE =
  /(?<=^|[^\p{L}\p{N}_])(?:\(\s*(?:\+|00)\s*\d{1,3}\s*\)|(?:\+|00)\s*\d{1,3})(?:[ .()-]*\d){6,13}(?=$|[^\p{L}\p{N}_])(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))/giu;

export function redactForLlm(value) {
  return stripInvisible(value)
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, '[email]')
    .replace(INTL_PHONE_BOUNDED_RE, '[số điện thoại]')
    .replace(VN_PHONE_BOUNDED_RE, '[số điện thoại]')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[liên kết]');
}

function hasPhoneLikeSequence(value) {
  const collapsed = stripInvisible(value).replace(/(\d)[\s.-]+(?=\d)/g, '$1');
  if (/(?<=^|[^\p{L}\p{N}_])\+?\d{5,13}(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))(?=$|[^\p{L}\p{N}_])/iu.test(collapsed)) {
    return true;
  }
  return /(?:(?:\+?84|0)\d{7,12}|[\p{L}_]\d{8,12}|\d{8,12}(?!\s*(?:đồng|vnđ|vnd|đ|k)(?=$|[^\p{L}\p{N}_]))[\p{L}_])/iu.test(collapsed);
}

function extractPhoneFromText(text) {
  const matches = stripInvisible(text).match(VN_PHONE_BOUNDED_RE) || [];
  for (const raw of matches) {
    const valid = normalizeVnPhone(raw);
    if (valid) return valid;
  }
  return undefined;
}

const SLOT_TOD = '(?:buổi\\s*)?(?:tối|sáng|chiều|trưa)';
const SLOT_DAY = '(?:cuối\\s*tuần|thứ\\s*[2-7]|chủ\\s*nhật|mai|hôm\\s*nay|tuần\\s*(?:sau|này)|hàng\\s*tuần)';
const SLOT_CLOCK = '\\d{1,2}\\s*(?:h(?:\\d{2})?|giờ(?:\\s*\\d{1,2})?|:\\d{2})';
const SLOT_PART = `(?:${SLOT_TOD}|${SLOT_DAY}|${SLOT_CLOCK})`;
const TIMESLOT_RE = new RegExp(
  `(?<=^|[^\\p{L}\\p{N}_])${SLOT_PART}(?:\\s+(?:lúc\\s+)?${SLOT_PART}){0,3}(?=$|[^\\p{L}\\p{N}_])`,
  'giu'
);

function extractTimeslot(text, norm) {
  const matches = String(text || '').match(TIMESLOT_RE) || [];
  for (const raw of matches) {
    const candidate = tidy(raw, 60);
    if (/\d|cuối\s*tuần|thứ|chủ\s*nhật|tối|sáng|chiều|trưa/iu.test(candidate) &&
        /(?:mai|tuần|giờ|\d+\s*h|\d+:\d+|tối|cuối\s*tuần|chủ\s*nhật|buổi\s*(?:sáng|chiều|tối|trưa)|(?:sáng|chiều|trưa)\s+(?:thứ\s*[2-7]|hôm\s*nay))/iu.test(candidate)) {
      return candidate;
    }
  }
  if (/\b(?:20h|19h|21h|18h)\b/i.test(norm)) {
    const hMatch = String(text || '').match(/\b\d{1,2}h(?:\d{2})?(?:\s*(?:mai|tối|sáng|chiều))?/iu);
    if (hMatch) return tidy(hMatch[0], 60);
  }
  return undefined;
}

export function extractLeadMetadata(text, currentMeta = {}) {
  const input = tidy(text, 4000);
  const norm = normalizeText(
    input.replace(/(?<=^|[^\p{L}\p{N}_])còn(?=$|[^\p{L}\p{N}_])/giu, 'conx')
  );
  const adult11 = isAdultTutoringRequest(input);
  const childNoun = '(?:be|con|chau)(?:\\s+(?:trai|gai|nho|lon|ut|dau)){0,2}';
  const possessor = '(?:(?:cua\\s+)?(?:nha\\s+)?(?:toi|minh|chi|anh|em)\\s+)?';
  const hasChildKeywords = new RegExp(
    `\\b(?:cho\\s+${childNoun}|${childNoun}\\s+${possessor}\\d{1,2}\\s*(?:tuoi|t\\b)|${childNoun}\\s+${possessor}(?:can|muon|hoc)|tre\\s+em|thieu\\s+nhi)\\b`
  ).test(norm);
  const multiChildCount = /\b(?:hai|2|ba|3)\s*(?:be|con|dua|anh\s*em|chi\s*em)\b/.test(norm);
  const hasAnyChildContext =
    hasChildKeywords ||
    multiChildCount ||
    /\b(?:dua|be|con|chau)(?:\s+(?:lon|nho|ut|dau))?\s+\d{1,2}\s*(?:tuoi|t\b)/.test(norm);
  const child11 = !adult11 && hasAnyChildContext && /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su)\b/.test(norm);

  let adPackage;
  let sourceTag;
  let comparedPackages;
  if (adult11) {
    const has963 = /\b963\s?k\b/.test(norm);
    const has1500 = /\b(?:1500\s?k|1\s?tr\s?5)\b/.test(norm);
    const isComparison = /\b(?:(?:hai|2)\s+goi\s+(?:nay\s+)?khac\s+(?:gi|nhau)|so\s+sanh\s+(?:hai\s+|2\s+)?goi|goi\s+co\s+ban\s+(?:va|voi)\s+goi\s+chuyen\s+sau)\b/.test(norm);
    if ((has963 && has1500) || isComparison) {
      adPackage = 'compare_963k_1500k';
      sourceTag = 'ad_compare';
      comparedPackages = ['ad_963k', 'ad_1500k'];
    } else if (has1500) {
      adPackage = 'ad_1500k';
      sourceTag = 'ad_1500k';
    } else if (has963) {
      adPackage = 'ad_963k';
      sourceTag = 'ad_963k';
    }
  }

  let childAge;
  const childAges = [];
  if (!UNDERAGE_SELF_BUY_RE.test(input)) {
    const prefixRe = new RegExp(`${childNoun}\\s+${possessor}(\\d{1,2})\\s*(?:tuoi|t\\b)`, 'g');
    for (const m of norm.matchAll(prefixRe)) {
      const parsedAge = Number(m[1]);
      if (parsedAge >= 2 && parsedAge <= 18) childAges.push(parsedAge);
    }
    if (hasAnyChildContext) {
      for (const m of norm.matchAll(/\b(\d{1,2})\s*(?:tuoi|t\b)/g)) {
        const before = norm.slice(Math.max(0, (m.index || 0) - 16), m.index || 0);
        if (/\b(?:anh|chi|em|me|bo|ba|toi|minh)\s*$/.test(before)) continue;
        const parsedAge = Number(m[1]);
        if (parsedAge >= 2 && parsedAge <= 18) childAges.push(parsedAge);
      }
    }
    if (childAges.length > 0) {
      childAge = childAges[childAges.length - 1];
    }
  }
  const uniqueChildAges = [...new Set(childAges)];
  const multiChild = uniqueChildAges.length >= 2 || multiChildCount;
  const hasAdultSelfSwitch =
    adult11 ||
    /\b(?:nguoi\s+di\s+lam|di\s+lam\s+van\s+phong|giao\s+tiep\s+cong\s+so|dam\s+phan\s+doi\s+tac|(?:chi|anh|toi|minh)\s+di\s+lam)\b/.test(norm);
  const activeSubject = hasAdultSelfSwitch && hasAnyChildContext
    ? 'both'
    : hasAdultSelfSwitch
      ? 'adult'
      : hasAnyChildContext || childAge !== undefined
        ? 'child'
        : currentMeta?.active_subject;

  let goal;
  if (/nha\s+cung\s+cap|nhap\s+hang/.test(norm)) goal = 'Trao đổi với nhà cung cấp / nhập hàng';
  else if (/ke\s+toan/.test(norm)) goal = 'Tiếng Trung công việc (kế toán)';
  else if (/doi\s+tac|dam\s+phan|thuong\s+mai|cong\s+so|cong\s+viec/.test(norm)) goal = 'Giao tiếp công việc / đối tác';
  else if (/nhan\s+mat\s+chu|han\s+tu|chu\s+han/.test(norm)) goal = 'Nghe nói và nhận mặt chữ';
  else if (/nghe\s+noi|giao\s+tiep|phan\s+xa/.test(norm)) goal = 'Giao tiếp nghe nói';
  else if (/chung\s+chi|yct|hsk/.test(norm)) goal = 'Lộ trình chứng chỉ HSK/YCT';

  let background;
  if (/chua\s+(?:hoc\s+)?bao\s+gio|chua\s+biet\s+gi|moi\s+bat\s+dau|mat\s+goc|tu\s+dau/.test(norm)) {
    background = 'Mới bắt đầu / chưa học bao giờ';
  } else if (/da\s+hoc|biet\s+pinyin|biet\s+co\s+ban/.test(norm)) {
    background = 'Đã có nền tảng cơ bản';
  }

  const timeslot = extractTimeslot(input, norm);
  const phone = extractPhoneFromText(input);

  const gradeMatch = norm.match(/\b(?:lop)\s*(1[0-2]|[1-9])\b/);
  let grade;
  if (gradeMatch) grade = `Lớp ${gradeMatch[1]}`;
  else if (/\b(?:mam non|mau giao)\b/.test(norm)) grade = 'Mầm non';
  else if (/\b(?:tieu hoc|cap 1)\b/.test(norm)) grade = 'Tiểu học';
  else if (/\b(?:thcs|cap 2)\b/.test(norm)) grade = 'THCS';
  else if (/\b(?:thpt|cap 3)\b/.test(norm)) grade = 'THPT';

  let formatPreference;
  if (adult11 || child11 || /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su)\b/.test(norm)) {
    formatPreference = '1_1';
  } else if (/\b(?:lop\s*live|truc\s*tiep|hoc\s*thu)\b/.test(norm)) {
    formatPreference = 'live';
  } else if (/\b(?:video|tu\s*hoc|online)\b/.test(norm)) {
    formatPreference = 'video';
  }

  let subject;
  const subjectMatch = input.match(/\b(Sinh(?:\s*Học)?(?:\s*10)?|Lịch\s*Sử(?:\s*10)?|Hóa(?:\s*Học)?(?:\s*(?:10|12))?|Toán(?:\s*(?:5|6|8|11))?|Ngữ\s*Văn(?:\s*(?:3|6|7))?|Tiếng\s*Việt(?:\s*(?:2|4))?|Tiếng\s*Anh(?:\s*11)?)\b/iu);
  if (subjectMatch && /\b(?:lop|lớp|van hoa|văn hóa|1-1|1:1|1 kèm 1|nghi|nghỉ|lich|lịch|mon|môn|10|11|12)\b/i.test(input)) {
    subject = tidy(subjectMatch[1], 60);
  }

  const classCodeMatch = input.match(/\b((?:YCT\d+-\d+|THPT-[A-Z0-9]+-\d+|CT11-[A-Z0-9]+-\d+))\b/i);
  const classCode = classCodeMatch ? classCodeMatch[1].toUpperCase() : undefined;

  const orderIdMatch = input.match(/\b(ORD-\d{4,10})\b/i);
  const orderId = orderIdMatch ? orderIdMatch[1].toUpperCase() : undefined;

  const dateMatch = input.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|thứ\s*[2-7]|chủ\s*nhật|ngày\s*mai|cuối\s*tuần|tuần\s*sau)\b/iu);
  const preferredDate = dateMatch ? tidy(dateMatch[1], 40) : undefined;

  const topicClassification = classifyKnowledgeTopics(input);
  const ticketIntentCategory = topicClassification.ticketCategory !== 'tuyen_sinh'
    ? topicClassification.ticketCategory
    : undefined;

  const flow = adult11
    ? 'adult_1_1'
    : (child11 || hasChildKeywords || currentMeta?.flow === 'parent_child'
      ? 'parent_child'
      : (currentMeta?.flow === 'adult_1_1' ? 'adult_1_1' : currentMeta?.flow));

  const targetGroup = adult11 || flow === 'adult_1_1'
    ? 'adult_working'
    : (child11 || hasChildKeywords || childAge ? 'parent_child' : currentMeta?.target_group);

  const patch = {};
  if (adPackage) patch.ad_package = adPackage;
  if (comparedPackages) patch.compared_packages = comparedPackages;
  if (goal) patch.goal = goal;
  if (background) patch.background = background;
  if (timeslot) patch.timeslot = timeslot;
  if (childAge !== undefined) patch.child_age = childAge;
  if (uniqueChildAges.length >= 2) patch.child_ages = uniqueChildAges;
  if (multiChild) patch.multi_child = true;
  if (activeSubject) patch.active_subject = activeSubject;
  if (grade) patch.grade = grade;
  if (formatPreference) patch.format_preference = formatPreference;
  if (subject) patch.subject = subject;
  if (classCode) patch.class_code = classCode;
  if (orderId) patch.order_id = orderId;
  if (preferredDate) patch.preferred_date = preferredDate;
  if (ticketIntentCategory) patch.ticket_intent = ticketIntentCategory;
  if (targetGroup) patch.target_group = targetGroup;
  if (flow) patch.flow = flow;

  if (flow === 'adult_1_1') {
    const mergedGoal = goal || currentMeta?.goal;
    const mergedBg = background || currentMeta?.background;
    const mergedPkg = adPackage || currentMeta?.ad_package;
    const mergedTime = timeslot || currentMeta?.timeslot;
    if (mergedGoal) patch.step_1_goal = mergedGoal;
    if (mergedBg) patch.step_2_background = mergedBg;
    if (mergedPkg) {
      patch.step_3_recommendation = mergedPkg === 'ad_963k'
        ? 'Gói Cơ bản 963k'
        : 'So sánh gói 963k & Chuyên sâu 1.500k';
    }
    if (mergedTime) patch.step_4_timeslot = mergedTime;
    patch.script_step = !mergedGoal
      ? 'step_1_goal'
      : !mergedBg
        ? 'step_2_background'
        : !mergedPkg
          ? 'step_3_recommendation'
          : !mergedTime
            ? 'step_4_timeslot'
            : 'complete';
  }

  return {
    patch,
    sourceTag,
    phone,
    adult11,
    child11,
    timeslot,
    goal,
    background,
    childAge,
    grade,
    formatPreference,
    subject,
    classCode,
    orderId,
    preferredDate,
    ticketIntentCategory
  };
}

const MENU_FAQ_SUBCOMMANDS = [
  'MENU_FAQ_TUITION',
  'MENU_FAQ_KIDS',
  'MENU_FAQ_ADULT',
  'MENU_FAQ_EXAM',
  'MENU_FAQ_FORMAT'
];

function detectExplicitMenuCommand(text, explicitCommand, leadPayload, conversation) {
  const cmd = tidy(explicitCommand, 40).toUpperCase();
  if (['MENU_ROOT', 'MENU_FAQ', 'MENU_NEED_PHONE', 'MENU_PAYMENT', 'MENU_HANDOFF'].includes(cmd)) {
    return cmd;
  }
  if (MENU_FAQ_SUBCOMMANDS.includes(cmd)) {
    return 'MENU_FAQ';
  }
  const clean = tidy(text, 200).toLowerCase() || tidy(explicitCommand, 200).toLowerCase();
  if (conversation?.lead_meta?.menu_state === 'MENU_NEED_PHONE' && leadPayload && Object.keys(leadPayload).length > 0) {
    return 'MENU_NEED_PHONE';
  }
  if (!clean) return null;
  if (['menu_root', 'menu chính', '← menu chính', 'quay lại menu chính', 'main menu', '← main menu', 'back to main menu'].includes(clean)) return 'MENU_ROOT';
  if ([
    'menu_faq',
    'menu_faq_tuition',
    'menu_faq_kids',
    'menu_faq_adult',
    'menu_faq_exam',
    'menu_faq_format',
    'chọn khóa học',
    'chọn khóa học & faq',
    'cho tôi xem các khóa học và lộ trình phù hợp',
    'học phí & ưu đãi',
    'lộ trình trẻ em (5–18 tuổi)',
    'lộ trình trẻ em (5-18 tuổi)',
    'lộ trình trẻ em (4–15 tuổi)',
    'lộ trình trẻ em (4-15 tuổi)',
    'lộ trình trẻ em',
    'lộ trình học cho trẻ em như thế nào?',
    'tiếng trung người đi làm 1:1',
    'tư vấn gói học 1 kèm 1 cho người đi làm',
    'hình thức học & thiết bị',
    'hình thức học',
    'lịch thi hsk / yct',
    'lịch thi hsk/yct',
    'lịch thi và lộ trình ôn thi hsk/yct như thế nào?',
    'choose a course',
    'tuition & plans',
    'kids roadmap (ages 5–18)',
    'kids roadmap (ages 5-18)',
    'kids roadmap',
    'working adults 1:1',
    'study format & devices',
    'hsk / yct exams'
  ].includes(clean)) {
    return 'MENU_FAQ';
  }
  if (['menu_need_phone', 'để lại nhu cầu & sđt', 'để lại nhu cầu', 'leave inquiry & phone', 'leave phone & subject'].includes(clean)) return 'MENU_NEED_PHONE';
  if (['menu_payment', 'hướng dẫn thanh toán vietqr', 'thanh toán vietqr', 'hướng dẫn chuyển khoản', 'học phí & hướng dẫn chuyển khoản', 'bank transfer guide'].includes(clean)) return 'MENU_PAYMENT';
  if (['menu_handoff', 'gặp tư vấn viên', 'trò chuyện với tư vấn viên', 'trò chuyện với tư vấn viên trước', 'talk to an advisor', 'chat with an advisor', 'chat with an advisor first'].includes(clean)) return 'MENU_HANDOFF';
  return null;
}

function detectMenuCommand(text, explicitCommand, conversation, leadPayload) {
  const explicit = detectExplicitMenuCommand(text, explicitCommand, leadPayload, conversation);
  if (explicit) return explicit;
  if (conversation?.lead_meta?.menu_state === 'MENU_NEED_PHONE') {
    if (extractPhoneFromText(text) || hasPhoneLikeSequence(text)) return 'MENU_NEED_PHONE';
  }
  return null;
}

export function resolveScriptedMenu({
  text,
  menuCommand,
  conversation,
  paymentConfig,
  courses = [],
  leadPayload,
  lang = 'vi'
} = {}) {
  const command = detectMenuCommand(text, menuCommand, conversation, leadPayload);
  if (!command) return { handled: false };

  const isEn = String(lang || '').toLowerCase() === 'en';
  const cmd = tidy(menuCommand, 40).toUpperCase();
  const clean = tidy(text, 400).toLowerCase() || tidy(menuCommand, 400).toLowerCase();

  if (command === 'MENU_ROOT') {
    return {
      handled: true,
      menuCommand: 'MENU_ROOT',
      nextMenuState: null,
      quickReplies: isEn ? ROOT_QUICK_REPLIES_EN : ROOT_QUICK_REPLIES,
      reply: isEn
        ? [
            'Hello! Here is how Little Kongzi Academy (KTN) can help quickly:',
            '1. Choose a course / Tuition & plans',
            '2. Bank transfer enrollment guide',
            '3. Leave your learning goals & phone number',
            '4. Talk to a KTN advisor',
            'Tap a button below or type your child\'s age or study goals directly.'
          ].join('\n')
        : [
            'Chào anh/chị! KTN hỗ trợ nhanh theo các mục dưới đây:',
            '1. Chọn khóa học / Học phí & Ưu đãi',
            '2. Hướng dẫn chuyển khoản đăng ký',
            '3. Để lại nhu cầu & số điện thoại',
            '4. Gặp tư vấn viên KTN',
            'Anh/chị có thể bấm nút hoặc nhắn trực tiếp nhu cầu của gia đình ạ.'
          ].join('\n')
    };
  }

  if (command === 'MENU_HANDOFF') {
    return {
      handled: true,
      menuCommand: 'MENU_HANDOFF',
      handoff: true,
      nextMenuState: null,
      handoffMessage: isEn
        ? 'I have transferred your conversation and details to a Little Kongzi Academy (KTN) advisor, who will follow up with you shortly.'
        : 'Dạ, em đã chuyển hội thoại và thông tin đã trao đổi sang tư vấn viên KTN hỗ trợ anh/chị ngay ạ.'
    };
  }

  if (command === 'MENU_PAYMENT') {
    const bankLine = paymentConfig?.bank_id
      ? isEn
        ? `Automatic bank transfer (${paymentConfig.bank_id}) is supported directly on KTN's enrollment page.`
        : `Hệ thống hỗ trợ chuyển khoản (${paymentConfig.bank_id}) tự động ngay trên trang đăng ký của KTN.`
      : isEn
        ? 'Our system generates a dedicated bank transfer QR code and activates your course automatically after confirmation.'
        : 'Hệ thống sẽ tạo mã QR chuyển khoản riêng và tự động mở khóa học sau khi nhận tiền.';
    return {
      handled: true,
      menuCommand: 'MENU_PAYMENT',
      nextMenuState: 'MENU_PAYMENT',
      quickReplies: isEn ? PAYMENT_QUICK_REPLIES_EN : PAYMENT_QUICK_REPLIES,
      reply: isEn
        ? [
            'KTN Bank Transfer Enrollment Guide:',
            `1. ${bankLine}`,
            '2. Before showing the QR code, I will confirm whether you want to chat with an advisor first or receive the automatic QR.',
            '3. Fill in your Name, Phone, and Email to receive the transfer QR — your account activates automatically upon payment with login details sent by email.',
            '4. For invoices or payment checks, tap "Chat with an advisor".'
          ].join('\n')
        : [
            'Hướng dẫn chuyển khoản đăng ký học tại KTN:',
            `1. ${bankLine}`,
            '2. Trước khi lấy mã QR, hệ thống sẽ hỏi lại để anh/chị chọn trò chuyện thêm với tư vấn viên hoặc nhận mã QR đăng ký tự động.',
            '3. Khi chọn nhận mã QR, anh/chị chỉ cần điền Tên, SĐT và Email nhận khóa học để quét chuyển khoản — hệ thống sẽ tự xác nhận và mở khóa học kèm email hướng dẫn đăng nhập.',
            '4. Nếu cần xuất hóa đơn hoặc kiểm tra giao dịch, anh/chị chọn "Trò chuyện với tư vấn viên" để bên em hỗ trợ trực tiếp ạ.'
          ].join('\n')
    };
  }

  if (command === 'MENU_NEED_PHONE') {
    const submittedPhone = normalizeVnPhone(leadPayload?.phone) || extractPhoneFromText(text);
    const hasInvalidPhoneAttempt = Boolean(
      (leadPayload && tidy(String(leadPayload.phone || ''), 30) && !normalizeVnPhone(leadPayload.phone)) ||
      (!submittedPhone && hasPhoneLikeSequence(text))
    );

    if (submittedPhone) {
      const leadMetaPatch = { menu_state: null };
      if (leadPayload?.targetGroup) leadMetaPatch.target_group = tidy(String(leadPayload.targetGroup), 80);
      if (leadPayload?.goal) leadMetaPatch.goal = tidy(String(leadPayload.goal), 200);
      if (leadPayload?.timeslot) leadMetaPatch.timeslot = tidy(String(leadPayload.timeslot), 100);
      const customerName = leadPayload?.name ? tidy(String(leadPayload.name), 120) : undefined;
      return {
        handled: true,
        menuCommand: 'MENU_NEED_PHONE',
        nextMenuState: null,
        capturedPhone: submittedPhone,
        customerName,
        leadMetaPatch,
        quickReplies: isEn ? ROOT_QUICK_REPLIES_EN : ROOT_QUICK_REPLIES,
        reply: isEn
          ? 'KTN has recorded your learning goals and phone number. An advisor will contact you soon!'
          : 'KTN đã ghi nhận nhu cầu học và số điện thoại của anh/chị. Tư vấn viên sẽ liên hệ hỗ trợ sớm nhất ạ.'
      };
    }

    if (hasInvalidPhoneAttempt) {
      return {
        handled: true,
        menuCommand: 'MENU_NEED_PHONE',
        nextMenuState: 'MENU_NEED_PHONE',
        quickReplies: isEn ? NEED_PHONE_QUICK_REPLIES_EN : NEED_PHONE_QUICK_REPLIES,
        reply: isEn
          ? 'Please enter a valid Vietnamese phone number (10 digits starting with 03, 05, 07, 08, 09, or +84).'
          : 'Số điện thoại chưa đúng định dạng Việt Nam (10 số bắt đầu bằng 03, 05, 07, 08, 09 hoặc +84). Anh/chị vui lòng kiểm tra và nhập lại giúp em nhé.'
      };
    }

    return {
      handled: true,
      menuCommand: 'MENU_NEED_PHONE',
      nextMenuState: 'MENU_NEED_PHONE',
      quickReplies: isEn ? NEED_PHONE_QUICK_REPLIES_EN : NEED_PHONE_QUICK_REPLIES,
      reply: isEn
        ? 'Please share: learner\'s age, study goal, and contact phone number (e.g., 7-year-old child, basic speaking, 0901234567) so KTN can recommend the best roadmap.'
        : 'Anh/chị vui lòng gửi giúp em: độ tuổi / đối tượng học, mục tiêu học tập và số điện thoại liên hệ (VD: Bé 7 tuổi, giao tiếp cơ bản, 0901234567) để KTN tư vấn lộ trình phù hợp ạ.'
    };
  }

  // MENU_FAQ
  let reply;
  if (cmd === 'MENU_FAQ_KIDS' || clean === 'menu_faq_kids' || clean.includes('trẻ em') || clean.includes('kids roadmap')) {
    reply = isEn
      ? 'KTN kids tracks (ages 5–18) are tailored by age and background: Mini Track (ages 5–6 speaking & listening), Track 1 (ages 7–11 speaking + characters), and HSK Mini / YCT (ages 12–18). Share your child\'s age and experience so I can match the right course.'
      : 'Lộ trình trẻ em (4–15 tuổi) tại KTN chia theo độ tuổi và nền tảng: Mầm non (5–6 tuổi làm quen nghe nói), Tiểu học (7–13 tuổi nghe nói + nhận mặt chữ) và Thiếu niên / YCT. Anh/chị nhắn độ tuổi và việc bé đã học chưa để em gợi ý đúng khóa video nhé.';
  } else if (cmd === 'MENU_FAQ_ADULT' || clean === 'menu_faq_adult' || clean.includes('người đi làm') || clean.includes('working adults')) {
    reply = isEn
      ? 'For 1:1 Chinese for working adults (office communication, sourcing/trade, flexible schedule: 963,000 VND or 1,500,000 VND/month), an advisor will discuss your goals and check open slots. Tap "Talk to an advisor" or share your goal & preferred timeslot.'
      : 'Với nhu cầu tiếng Trung người đi làm 1:1 (giao tiếp công việc, thương mại, xếp lịch linh hoạt), tư vấn viên KTN sẽ trực tiếp trao đổi mục tiêu, nền tảng và kiểm tra khung giờ trống cho anh/chị. Anh/chị bấm "Gặp tư vấn viên" hoặc nhắn mục tiêu + khung giờ rảnh giúp em ạ.';
  } else if (cmd === 'MENU_FAQ_FORMAT' || clean === 'menu_faq_format' || clean.includes('hình thức') || clean.includes('thiết bị') || clean.includes('study format') || clean.includes('devices')) {
    reply = isEn
      ? 'KTN offers flexible self-paced video courses (accessible on phone, iPad, or computer, 360,000 VND/month) and scheduled Live Zoom classes with teachers (free 0 VND trial). Choose "Talk to an advisor" if you want to check live class schedules.'
      : 'KTN có khóa video tự học linh hoạt theo nhịp cá nhân (xem được trên điện thoại, iPad, máy tính) và lớp có giáo viên theo lịch. Nếu anh/chị cần lớp học trực tiếp có lịch cố định hoặc muốn học thử với cô, chọn "Gặp tư vấn viên" để bên em kiểm tra lịch ạ.';
  } else if (cmd === 'MENU_FAQ_EXAM' || clean === 'menu_faq_exam' || clean.includes('hsk') || clean.includes('yct')) {
    reply = isEn
      ? 'YCT certifies young learners\' Chinese proficiency, while HSK follows international levels. Official test dates, fees, and center registration are confirmed directly by our advisor based on each exam center\'s schedule.'
      : 'YCT đánh giá năng lực tiếng Trung thiếu nhi, còn HSK đánh giá theo cấp độ chuẩn. Các thông tin ngày thi, lệ phí và đăng ký dự thi theo thông báo từng điểm thi sẽ do tư vấn viên KTN kiểm tra và xác nhận trực tiếp giúp gia đình ạ.';
  } else if (cmd === 'MENU_FAQ_TUITION' || clean === 'menu_faq_tuition' || clean.includes('học phí') || clean.includes('ưu đãi') || clean.includes('tuition')) {
    const sample = courses.slice(0, 3).map(c => {
      const price = new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN').format(c.price);
      return isEn
        ? `• ${c.title}: ${price} VND${c.duration ? ' · ' + c.duration : ''}`
        : `• ${c.title}: ${price} ₫${c.duration ? ' · ' + c.duration : ''}`;
    });
    reply = isEn
      ? [
          'Tuition and access duration from KTN\'s active catalog:',
          ...(sample.length ? sample : ['The video catalog is active on KTN\'s enrollment portal.']),
          'For multi-child bundles, combo deals, or live Zoom plans, tap "Talk to an advisor" so KTN can confirm the exact plan.'
        ].join('\n')
      : [
          'Học phí và thời hạn được hiển thị trực tiếp từ danh mục đang mở bán của KTN:',
          ...(sample.length ? sample : ['Danh mục khóa video đang được cập nhật trên cổng đăng ký KTN.']),
          'Với ưu đãi riêng (đăng ký cho 2 bé, combo hoặc lớp live), anh/chị chọn "Gặp tư vấn viên" để KTN xác nhận chính xác chương trình hiện hành ạ.'
        ].join('\n');
  } else {
    reply = isEn
      ? 'Choose a topic below or tell me the learner\'s age, background, and learning goal so KTN can recommend the right course.'
      : 'Anh/chị chọn chủ đề FAQ bên dưới hoặc nhắn độ tuổi, nền tảng và mục tiêu của người học để KTN gợi ý khóa phù hợp từ danh mục ạ.';
  }

  return {
    handled: true,
    menuCommand: 'MENU_FAQ',
    nextMenuState: 'MENU_FAQ',
    quickReplies: isEn ? FAQ_QUICK_REPLIES_EN : FAQ_QUICK_REPLIES,
    reply
  };
}

function selectSandboxCourse(question, earlierQuestions, courses, leadMeta = null) {
  const combined = normalizeText([question, ...earlierQuestions].join(' '));
  const findBy = predicate => courses.find(predicate) || null;

  if (leadMeta?.recommended_course_id) {
    const remembered = findBy(c => c.id === leadMeta.recommended_course_id);
    if (remembered && /\b(?:khoa do|khoa nay|goi do|hoc bao lau|gia sao|hoc phi)\b/.test(normalizeText(question))) {
      return remembered;
    }
  }
  if (/combo|tron\s*bo|6\s*khoa/.test(combined)) {
    return findBy(c => c.id === 'BUNDLE_YCT_ALL' || /trọn bộ|combo/i.test(c.title)) || courses[0] || null;
  }
  if (/yct/.test(combined)) {
    return findBy(c => /yct/i.test(c.title) || /yct/i.test(c.id)) || courses[0] || null;
  }
  if (/hsk\s*mini/.test(combined)) {
    return (
      findBy(c => c.id === 'HSK_MINI' || /hsk[-\s]*mini/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      findBy(c => c.id === '6adadba969897b0002482ca5' || /hsk\s*1/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      courses[0] ||
      null
    );
  }
  if (/hsk\s*2/.test(combined)) {
    return findBy(c => /hsk\s*2/i.test(c.title)) || courses[0] || null;
  }
  if (/hsk\s*1|hsk/.test(combined)) {
    return findBy(c => /hsk\s*1/i.test(c.title)) || courses[0] || null;
  }
  if (/han\s*tu|viet\s*chu/.test(combined)) {
    return findBy(c => /hán tự|hanzi/i.test(c.title)) || courses[0] || null;
  }
  const ageVal = Number(leadMeta?.child_age);
  if (/\b(?:5|6)\s*(?:tuoi|t\b)|mam\s*non|mau\s*giao|lo\s*mini\b/.test(combined) || (ageVal >= 5 && ageVal <= 6)) {
    return (
      findBy(c => c.id === '65e7636a0a1b61000825c2ef' || /mini\s*1/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      findBy(c => /5\s*[–-]\s*6/i.test(`${c.title} ${c.ageGroup || ''}`)) ||
      courses[0] ||
      null
    );
  }
  if (/\b(?:7|8|9|10|11)\s*(?:tuoi|t\b)|tieu\s*hoc|lop\s*[1-5]\b|lo\s*1\b/.test(combined) || (ageVal >= 7 && ageVal <= 11)) {
    return (
      findBy(c => c.id === '65e769bd637339000870618f' || /\bkids-01\b|trẻ em 1\b/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      findBy(c => /7\s*[–-]\s*13|8\s*[–-]\s*14/i.test(`${c.title} ${c.ageGroup || ''}`)) ||
      courses[0] ||
      null
    );
  }
  if (/\b(?:12|13|14|15|16|17|18)\s*(?:tuoi|t\b)|cap\s*[23]\b|thcs|thpt|thieu\s*nien|hsk\s*mini/.test(combined) || (ageVal >= 12 && ageVal <= 18)) {
    return (
      findBy(c => c.id === 'HSK_MINI' || /hsk[-\s]*mini/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      findBy(c => c.id === '6adadba969897b0002482ca5' || /hsk\s*1/i.test(`${c.code || ''} ${c.title || ''}`)) ||
      findBy(c => /9\s*[–-]\s*15/i.test(`${c.title} ${c.ageGroup || ''}`)) ||
      courses[0] ||
      null
    );
  }
  if (/phat\s*am|giao\s+tiep|phan\s+xa/.test(combined)) {
    return findBy(c => /phát âm|phản xạ/i.test(c.title)) || courses[0] || null;
  }
  return courses[0] || null;
}

function buildContextAnchorStrings(existingMeta = {}, verifiedCustomer = null, courses = []) {
  const anchors = [];
  if (Array.isArray(existingMeta?.child_ages) && existingMeta.child_ages.length >= 2) {
    anchors.push(`Gia đình ${existingMeta.child_ages.length} bé (${existingMeta.child_ages.join(', ')} tuổi)`);
  } else if (existingMeta?.child_age) {
    anchors.push(`Bé ${existingMeta.child_age} tuổi`);
  }
  if (existingMeta?.grade) anchors.push(String(existingMeta.grade));
  if (existingMeta?.goal) anchors.push(String(existingMeta.goal));
  if (existingMeta?.flow === 'adult_1_1' || existingMeta?.active_subject === 'both') anchors.push('Người đi làm 1 kèm 1');
  if (existingMeta?.ad_package === 'ad_963k') anchors.push('Gói Cơ bản 963k');
  if (existingMeta?.ad_package === 'ad_1500k') anchors.push('Gói Chuyên sâu 1500k');
  if (existingMeta?.subject) anchors.push(`Lớp văn hóa ${existingMeta.subject}`);
  if (existingMeta?.class_code) anchors.push(`Mã lớp ${existingMeta.class_code}`);
  if (existingMeta?.recommended_course_id) {
    const course = courses.find(c => c.id === existingMeta.recommended_course_id || c.courseId === existingMeta.recommended_course_id);
    if (course?.title) anchors.push(course.title);
  }
  if (verifiedCustomer?.classes?.length) {
    for (const cls of verifiedCustomer.classes) {
      if (cls?.code) anchors.push(String(cls.code));
      if (cls?.name) anchors.push(String(cls.name));
    }
  }
  return anchors;
}

function buildKnownContextSummary(existingMeta = {}, lead = {}, verifiedCustomer = null) {
  const merged = { ...existingMeta, ...(lead?.patch || {}) };
  const summary = {};
  if (merged.child_age !== undefined) summary.childAge = merged.child_age;
  if (Array.isArray(merged.child_ages) && merged.child_ages.length >= 2) summary.childAges = merged.child_ages;
  if (merged.multi_child) summary.multiChild = true;
  if (merged.active_subject) summary.activeSubject = merged.active_subject;
  if (merged.grade) summary.grade = merged.grade;
  if (merged.target_group) summary.targetGroup = merged.target_group;
  if (merged.flow) summary.flow = merged.flow;
  if (merged.goal) summary.goal = merged.goal;
  if (merged.background) summary.background = merged.background;
  if (merged.format_preference) summary.formatPreference = merged.format_preference;
  if (merged.timeslot) summary.timeslot = merged.timeslot;
  if (merged.subject) summary.subject = merged.subject;
  if (merged.class_code) summary.classCode = merged.class_code;
  if (merged.order_id) summary.orderId = merged.order_id;
  if (merged.preferred_date) summary.preferredDate = merged.preferred_date;
  if (merged.ad_package) summary.adPackage = merged.ad_package;
  if (merged.recommended_course_id) summary.recommendedCourseId = merged.recommended_course_id;
  if (verifiedCustomer) {
    summary.isVerifiedCustomer = true;
    summary.verifiedStudentCode = verifiedCustomer.studentCode || null;
    summary.verifiedClasses = Array.isArray(verifiedCustomer.classes)
      ? verifiedCustomer.classes.map(c => ({ code: c.code, name: c.name, scheduleText: c.scheduleText }))
      : [];
  }
  return summary;
}

function buildTicketIntent(text, knowledgeSlice, lead = {}, verifiedCustomer = null) {
  const category = knowledgeSlice?.ticketCategory || lead?.ticketIntentCategory || 'tuyen_sinh';
  const isComplaint = category === 'khieu_nai' || knowledgeSlice?.mandatoryHandoffReason === 'complaint_or_refund';
  const isSupport = category !== 'tuyen_sinh';
  const classCode = lead?.classCode || verifiedCustomer?.classes?.[0]?.code || null;
  const preferredDate = lead?.preferredDate || null;
  const priority = isComplaint ? 'urgent' : (category === 'hoc_phi' ? 'high' : 'normal');
  return {
    category,
    priority,
    shouldCreateTicket: isSupport || isComplaint,
    classCode,
    preferredDate,
    orderId: lead?.orderId || null,
    summary: tidy(text, 200)
  };
}

function buildCompactPromptKnowledge(knowledgeSlice, isChild11) {
  return {
    knowledgeVersion: knowledgeSlice.knowledgeVersion,
    topics: knowledgeSlice.topics,
    courses: (knowledgeSlice.courses || []).map(c => ({
      courseId: c.courseId,
      code: c.code,
      title: c.title,
      ageGroup: c.ageGroup,
      lessonsCount: c.lessonsCount,
      priceVnd: c.priceVnd,
      oldPriceVnd: c.oldPriceVnd,
      isBundle: c.isBundle
    })),
    videoSubscriptionPlans: knowledgeSlice.videoSubscriptionPlans || null,
    placementTest: knowledgeSlice.placementTest || null,
    ageRouting: knowledgeSlice.ageRouting || null,
    livePrograms: knowledgeSlice.livePrograms || [],
    adult11: isChild11 ? null : (knowledgeSlice.adult11 || null),
    cultural11: knowledgeSlice.cultural11 || null,
    policies: knowledgeSlice.policies || [],
    organization: knowledgeSlice.organization || null,
    unverifiedClaimsBlacklist: knowledgeSlice.unverifiedClaimsBlacklist || []
  };
}

export function simulateAiReply({
  question,
  earlierQuestions = [],
  courses = [],
  examples = [],
  policy = '',
  knowledgeSlice = null,
  leadMeta = null,
  verifiedCustomer = null,
  lang = 'vi'
} = {}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const safeQuestion = redactForLlm(question);
  const norm = normalizeText(safeQuestion);
  const safeEarlier = earlierQuestions.map(redactForLlm);
  const anchors = buildContextAnchorStrings(leadMeta || {}, verifiedCustomer, courses);
  const retrieved = retrieveConsultationExamples(rows(examples), safeQuestion, safeEarlier, anchors.join(' '));
  const slice = knowledgeSlice || getKnowledgeSlice(safeQuestion, {
    earlierQuestions: [...safeEarlier, ...anchors],
    runtimeCourses: courses,
    verifiedCustomer,
    maxCourses: 25
  });

  if (!courses.length || !policy) {
    return {
      reply: isEn ? 'I have forwarded your question to a Little Kongzi Academy advisor.' : 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.',
      course_id: '',
      handoff: true,
      ai_mode: 'simulated'
    };
  }

  const topics = slice.topics || [];
  const hasExplicitAdultRequest = Boolean(
    isAdultTutoringRequest(safeQuestion) || topics.includes('adult_1_1')
  );
  const isChild11 = Boolean(
    !hasExplicitAdultRequest &&
    (leadMeta?.child11 ||
      (leadMeta?.flow === 'parent_child' && /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su)\b/.test(norm)) ||
      (/\b(?:be|con|chau|tre em|thieu nhi|child|kid)\b/.test(norm) && /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su|tutor)\b/.test(norm)))
  );

  const allowlist = buildFactAllowlist(slice, verifiedCustomer);
  if (isChild11) {
    for (const lp of KTN_LIVE_PROGRAMS) {
      if (Number.isFinite(lp.tuitionPerSessionVnd)) allowlist.allowedPricesVnd.add(lp.tuitionPerSessionVnd);
      if (Number.isFinite(lp.priceVnd)) allowlist.allowedPricesVnd.add(lp.priceVnd);
    }
    allowlist.allowedPercentages.add(100);
    allowlist.allowedPricesVnd.delete(963000);
    allowlist.allowedPricesVnd.delete(1500000);
  }

  const wrapGrounded = (replyText, courseId = '', handoff = false) => {
    const check = validateReplyGroundingSafe(replyText, { factAllowlist: allowlist });
    if (!check.ok) {
      return {
        reply: isEn ? 'I have forwarded your question to a Little Kongzi Academy advisor.' : 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.',
        course_id: '',
        handoff: true,
        ai_mode: 'simulated'
      };
    }
    return { reply: replyText, course_id: courseId, handoff, ai_mode: 'simulated' };
  };

  if (isEn) {
    if (topics.includes('leave_makeup_hold')) {
      if (verifiedCustomer?.classes?.length) {
        const cls = verifiedCustomer.classes[0];
        const clsLabel = cls.name && cls.code ? `${cls.name} (${cls.code})` : (cls.name || cls.code);
        return wrapGrounded(
          `I have noted the schedule for ${clsLabel}. Schedule changes and course holds require advisor confirmation — I have logged your request and an advisor will follow up shortly.`
        );
      }
      return wrapGrounded(
        'To check your class schedule and create a leave/make-up/hold request, please verify your registered phone number or share your student code and preferred dates.'
      );
    }
    if (topics.includes('tech_support')) {
      return wrapGrounded(
        'Please make sure you are signed in to the right student account on the Student Portal, refresh the page, or try another browser when loading videos or worksheets. If it persists, I can open a support ticket for our team.'
      );
    }
    if (topics.includes('sepay_payment')) {
      return wrapGrounded(
        'When enrolling at KTN, simply scan the bank transfer QR code on screen. Activation is automatic (Payment confirmed → Course unlocked) and login details are sent by email within a few minutes.'
      );
    }
    if (topics.includes('placement_test')) {
      return wrapGrounded(
        'For children who studied Chinese elsewhere, please share which textbook/lessons they completed and whether they know Pinyin. KTN offers a placement assessment (200,000 VND) so teachers can place them at the right level.'
      );
    }
    if (topics.includes('adult_1_1') && !isChild11) {
      return wrapGrounded(
        'KTN offers 1:1 Chinese coaching for working adults: Basic Plan (963,000 VND/month · 8 sessions) for beginners/office use and Intensive Plan (1,500,000 VND/month · 8 sessions) for supplier sourcing/business, including a 1:1 live trial. What timeslot works best for you?'
      );
    }
    if (topics.includes('live_classes') || isChild11) {
      if (/\b(?:shy|focus|distracted|pronunciation|diff|compare|web\s+360|360k)\b/i.test(norm)) {
        return wrapGrounded(
          'Our Self-Paced Web Portal (360,000 VND/month · 3-month bundle 1,080,000 VND) includes video lessons, textbooks, and teacher-graded homework, great for independent learners. Live Zoom classes (from 125,000 VND/session, free 0 VND trial) add real-time speaking interaction and pronunciation correction.'
        );
      }
      if (/\b(?:vip)\b/i.test(norm)) {
        return wrapGrounded(
          'KTN offers small-group Live VIP Zoom classes: VIP Mini ages 5–6 at 4,500,000 VND/3 months (split into 2 payments: 2,500,000 VND + 2,000,000 VND) and VIP Track 1 ages 7–11 at 5,000,000 VND/3 months (2,500,000 VND + 2,500,000 VND), with a free 0 VND trial.'
        );
      }
      return wrapGrounded(
        'KTN Live Zoom classes for kids (from 125,000 VND/session for ages 5–11, or 135,000 VND/session for teens) include a free 0 VND trial class and free pronunciation check. Tell me your child\'s age to get a tailored recommendation!'
      );
    }
    if (topics.includes('organization_contact')) {
      return wrapGrounded(
        `${KTN_ORGANIZATION.name} can be reached at ${KTN_ORGANIZATION.address}, hotline ${KTN_ORGANIZATION.hotline}, and email ${KTN_ORGANIZATION.email}.`
      );
    }
    const matchedEn = selectSandboxCourse(safeQuestion, earlierQuestions, courses, leadMeta);
    if (!matchedEn) {
      return {
        reply: 'I have forwarded your question to a Little Kongzi Academy advisor.',
        course_id: '',
        handoff: true,
        ai_mode: 'simulated'
      };
    }
    return wrapGrounded(
      'KTN self-paced Web plans start at 360,000 VND/month (or 1,080,000 VND/3 months; Full 6-Course YCT Combo 2,990,000 VND), with guided videos, textbooks, and teacher feedback. Here is the recommended course from our catalog.',
      matchedEn.id,
      false
    );
  }

  const wantsExplicitLiveOr11 = /\b(?:live|truc\s*tiep|hoc\s*thu|vip|dao\s*nhan\s*tam|125\s*k|135\s*k|1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su)\b/.test(norm);
  const prefersVideoOnly = topics.includes('video_courses') && !isChild11 && !wantsExplicitLiveOr11 && !topics.includes('adult_1_1');

  // 1. Leave / Make-up / Hold (support intent)
  if (topics.includes('leave_makeup_hold')) {
    if (verifiedCustomer?.classes?.length) {
      const cls = verifiedCustomer.classes[0];
      const clsLabel = cls.name && cls.code ? `${cls.name} (${cls.code})` : (cls.name || cls.code);
      const sched = cls.scheduleText ? ` (lịch ${cls.scheduleText})` : '';
      return wrapGrounded(
        `Dạ em đã ghi nhận thông tin lớp ${clsLabel}${sched} của ${verifiedCustomer.name || 'học viên'}. KTN không tự đổi lịch hay duyệt bảo lưu tự động trong chat mà đã tạo yêu cầu hỗ trợ để tư vấn viên xác nhận và phản hồi anh/chị sớm nhất ạ.`
      );
    }
    return wrapGrounded(
      'Dạ để kiểm tra đúng lịch lớp và tạo phiếu hỗ trợ nghỉ học / học bù / bảo lưu, anh/chị vui lòng cung cấp số điện thoại đã đăng ký (hoặc xác minh tài khoản) kèm ngày dự kiến giúp em ạ.'
    );
  }

  // 2. Tech / Homework support
  if (topics.includes('tech_support')) {
    return wrapGrounded(
      'Dạ anh/chị vui lòng kiểm tra đã đăng nhập đúng tài khoản học viên trên Web V2, tải lại trang hoặc thử trình duyệt khác khi tải video/PDF/bài tập. Nếu vẫn lỗi, em hỗ trợ tạo phiếu kỹ thuật để đội ngũ KTN kiểm tra quyền truy cập và file bài tập giúp mình ạ.'
    );
  }

  // 3. Payment / Transfer guide / Order status (plain Vietnamese, no SePay/VietQR/ORD-XXXXXX jargon)
  if (topics.includes('sepay_payment')) {
    if (verifiedCustomer?.recentOrders?.length) {
      const ord = verifiedCustomer.recentOrders[0];
      const payLabel = ord.paymentStatus === 'paid' ? 'Đã nhận tiền' : 'Chờ thanh toán';
      const appLabel = ord.approvalStatus === 'approved' ? 'Đã mở khóa' : 'Đang chờ mở khóa';
      return wrapGrounded(
        `Dạ đơn đăng ký (${ord.courseName || 'khóa học'}) hiện đang ở trạng thái: ${payLabel} · ${appLabel}. Nếu cần kiểm tra thêm, em chuyển tư vấn viên hỗ trợ mình ngay ạ.`
      );
    }
    return wrapGrounded(
      'Dạ khi đăng ký khóa học tại KTN, anh/chị chỉ cần quét mã QR chuyển khoản trên màn hình. Hệ thống sẽ tự xác nhận (Đã nhận tiền → Đã mở khóa) và gửi hướng dẫn đăng nhập qua email sau vài phút ạ. Nếu anh/chị cần kiểm tra lại giao dịch cũ, vui lòng nhắn SĐT đã đăng ký giúp em nhé.'
    );
  }

  // 4. Cultural 1:1 (THPT/THCS/Tieu hoc)
  if (topics.includes('cultural_1_1') && !topics.includes('placement_test')) {
    return wrapGrounded(
      'Dạ các lớp văn hóa 1 kèm 1 tại KTN hiện có 16 lớp đang hoạt động (THPT, THCS, Tiểu học). Học phí: THPT tháng đầu 1.530.000đ (combo 2 tháng 1.400.000đ/tháng, combo 3 tháng 820.000đ/tháng); THCS & Tiểu học tháng đầu 1.250.000đ (combo 2 tháng 1.100.000đ/tháng, combo 3 tháng 750.000đ/tháng). Tư vấn viên sẽ xác nhận môn học và lịch trống phù hợp cho gia đình ạ.'
    );
  }

  // 4b. Placement test / returning learner from another center
  if (topics.includes('placement_test')) {
    return wrapGrounded(
      'Dạ với bé đã từng học tiếng Trung ở nơi khác muốn học tiếp hoặc nhảy cấp, anh/chị chia sẻ giúp em bé đã học giáo trình nào, đến bài nào và đã nắm được Pinyin/từ vựng cơ bản chưa ạ? KTN có bài kiểm tra đầu vào (phí test 200.000đ) để tư vấn viên xếp đúng cấp độ phù hợp cho bé ạ.'
    );
  }

  // 4c. Under minimum age (4 years old)
  const detectedChildAge = Number(leadMeta?.child_age);
  if (
    !topics.includes('adult_1_1') &&
    (detectedChildAge === 4 || /\b4\s*(?:tuoi|t\b)/.test(norm)) &&
    !/\b(?:5|6|7|8|9|1\d)\s*(?:tuoi|t\b)/.test(norm)
  ) {
    return wrapGrounded(
      'Dạ hiện tại chương trình chính khóa của KTN phù hợp nhất cho bé từ 5 tuổi trở lên (5–6 tuổi vào Lộ Mini). Với bé 4 tuổi chưa đủ tuổi vào lớp chính thức, anh/chị chia sẻ thêm khả năng tập trung và tiếp thu của bé để em tư vấn thời điểm bắt đầu phù hợp nhất khi bé đủ 5 tuổi nhé ạ.'
    );
  }

  // 5. Adult 1:1 (only when NOT child 1:1)
  if (topics.includes('adult_1_1') && !isChild11) {
    const basic = KTN_ADULT_1_1_PACKAGES.packages[0];
    const pro = KTN_ADULT_1_1_PACKAGES.packages[1];
    return wrapGrounded(
      `Dạ KTN có ${basic.name} (${basic.monthlyPriceVnd.toLocaleString('vi-VN')}đ/tháng, ${basic.sessionsPerMonth} buổi) cho người mới bắt đầu và ${pro.name} (${pro.monthlyPriceVnd.toLocaleString('vi-VN')}đ/tháng, ${pro.sessionsPerMonth} buổi) chuyên giao tiếp đối tác/nhập hàng, có buổi trải nghiệm 1:1. Anh/chị ưu tiên khung giờ rảnh nào để tư vấn viên kiểm tra ca trống ạ?`
    );
  }

  // 6. Live classes for kids (and child 1:1 / Web vs Zoom guidance)
  if ((topics.includes('live_classes') && !prefersVideoOnly) || isChild11) {
    const ageVal = Number(leadMeta?.child_age);
    const isNeedsZoomInteraction = /\b(?:ngai noi|rut re|nhut nhat|mat tap trung|kho tap trung|sua phat am|chinh khau hinh|thanh dieu)\b/.test(norm);
    if (isNeedsZoomInteraction && !isChild11) {
      const webPricePart = allowlist.allowedPricesVnd.has(360000) && allowlist.allowedPricesVnd.has(1080000)
        ? ' (360.000đ/tháng · combo 3 tháng 1.080.000đ)'
        : '';
      return wrapGrounded(
        `Dạ Web tự học${webPricePart} có video mẫu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét theo quyền lợi gói, phù hợp khi bé tự giác và có phụ huynh đồng hành. Nếu bé ngại nói, khó tập trung hoặc cần giáo viên tương tác và sửa phát âm trực tiếp thì lớp Zoom sẽ phù hợp hơn; bé nhà mình hiện mấy tuổi và có tự giác học không ạ?`
      );
    }
    const asksVip = /\bvip\b|dao\s*nhan\s*tam/i.test(norm);
    if (asksVip) {
      return wrapGrounded(
        'Dạ khóa Đào Nhân Tâm VIP tại KTN gồm: VIP Lộ Mini (5–6 tuổi) 4.500.000đ/3 tháng (chia 2 đợt: 2.500.000đ + 2.000.000đ) và VIP Lộ 1 (7–11 tuổi) 5.000.000đ/3 tháng (chia 2 đợt: 2.500.000đ + 2.500.000đ), sĩ số nhỏ và theo sát phát âm, tặng 1 buổi học thử 0đ ạ.'
      );
    }
    const isTeen = (ageVal >= 12 && ageVal <= 17) || /\b(?:12|13|14|15|16|17)\s*(?:tuoi|t\b)|thieu\s*nien|cap\s*[23]\b/.test(norm);
    const isMini = (ageVal >= 5 && ageVal <= 6) || /\b(?:5|6)\s*(?:tuoi|t\b)|mam\s*non|lo\s*mini\b/.test(norm);
    if (isChild11) {
      const rate = isTeen ? '135.000đ/buổi (90 phút, 6–8 bạn)' : '125.000đ/buổi (60–75 phút, 4–6 bé)';
      return wrapGrounded(
        `Dạ với nhu cầu lớp trực tiếp cho bé, KTN có lớp Live nhóm nhỏ từ ${rate} cùng giáo viên Sư Phạm Hán Ngữ và tặng 1 buổi học thử 0đ + đánh giá phát âm miễn phí. Nếu gia đình cần xếp lịch kèm riêng cho bé, tư vấn viên sẽ kiểm tra khung giờ phù hợp giúp mình ạ.`
      );
    }
    if (isTeen) {
      return wrapGrounded(
        'Dạ với học sinh 12–17 tuổi (cấp 2–3), lớp Live Zoom có lộ trình HSK Mini / HSK (90 phút/buổi, 6–8 bạn) học phí 5.000.000đ/40 buổi (chia 2 đợt: 2.500.000đ + 2.500.000đ), tặng 1 buổi học thử 0đ ạ.'
      );
    }
    if (isMini) {
      return wrapGrounded(
        'Dạ với bé 5–6 tuổi (Lộ Mini), lớp Live Zoom (60 phút/buổi, 4–6 bé) học phí 2.500.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.000.000đ), hoặc khóa VIP Lộ Mini 4.500.000đ/3 tháng (2.500.000đ + 2.000.000đ), tặng 1 buổi học thử 0đ ạ.'
      );
    }
    return wrapGrounded(
      'Dạ lớp Live Zoom Tiểu học 7–11 tuổi (Lộ 1, 75 phút/buổi, 4–6 bé) học phí 2.900.000đ/3 tháng (chia 2 đợt: 1.500.000đ + 1.400.000đ; từ 125.000đ/buổi), tặng 1 buổi học thử 0đ và 1 buổi đánh giá phát âm miễn phí ạ.'
    );
  }

  // 7. Exams
  if (topics.includes('exams')) {
    return wrapGrounded(
      'Dạ KTN có lộ trình ôn thi YCT (thiếu nhi) và HSK / HSKK theo cấp độ. Ngày thi, lệ phí thi và thủ tục tại điểm thi sẽ được tư vấn viên xác nhận theo thông báo chính thức của điểm thi ạ.'
    );
  }

  // 8. Organization contact
  if (topics.includes('organization_contact')) {
    return wrapGrounded(
      `Dạ ${KTN_ORGANIZATION.name} có địa chỉ tại ${KTN_ORGANIZATION.address}, hotline ${KTN_ORGANIZATION.hotline} và email ${KTN_ORGANIZATION.email} ạ.`
    );
  }

  // 9. Video courses (preserving CA04 2-turn clarifying -> recommendation flow)
  const hasGoal = Boolean(
    leadMeta?.goal ||
    /nghe\s+noi|giao\s+tiep|nhan\s+mat\s+chu|han\s+tu|chung\s+chi|hsk|yct|phat\s+am|hoc\s+phi|combo|tron\s+bo/.test(norm)
  );
  const hasExplicitCourse = /hsk\s*[12]|yct|chinese\s*for\s*kids|han\s*tu|combo|tron\s*bo/.test(norm);
  const isClarifyingNeeded = earlierQuestions.length === 0 && !hasGoal && !hasExplicitCourse;

  if (isClarifyingNeeded) {
    const clarify = /chua\s+(?:hoc\s+)?bao\s+gio|chua\s+biet\s+gi|moi\s+bat\s+dau/.test(norm)
      ? 'Dạ với bé mới làm quen tiếng Trung, gia đình mình ưu tiên cho bé luyện nghe nói giao tiếp phản xạ hay kết hợp nhận mặt chữ và theo lộ trình chứng chỉ ạ?'
      : retrieved[0]?.question?.includes('YCT')
        ? 'Gia đình mình đang ưu tiên cho bé luyện giao tiếp tự nhiên hay định hướng thi chứng chỉ YCT/HSK ạ?'
        : 'Anh/chị chia sẻ thêm độ tuổi của người học và mục tiêu học gần nhất để em chọn đúng khóa phù hợp cho mình ạ?';
    return {
      reply: clarify,
      course_id: '',
      handoff: false,
      ai_mode: 'simulated'
    };
  }

  const matched = selectSandboxCourse(safeQuestion, earlierQuestions, courses, leadMeta);
  if (!matched) {
    return {
      reply: 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.',
      course_id: '',
      handoff: true,
      ai_mode: 'simulated'
    };
  }

  const asksPrice = /\b(?:hoc\s*phi|gia|bao\s*nhieu|bn|chi\s*phi)\b/.test(norm);
  const asksBundlePrice =
    matched.id === 'BUNDLE_YCT_ALL' &&
    asksPrice &&
    allowlist.allowedPricesVnd.has(2990000);
  const asksWebTuition =
    !asksBundlePrice &&
    (asksPrice || /\b(?:360\s*k|combo\s*3\s*thang|1\.?080\s*k)\b/.test(norm)) &&
    (/\b(?:video|web|360\s*k|combo\s*3\s*thang|thue\s*bao|hsk|yct|mini|han\s*tu|phat\s*am|truc\s*tuyen)\b/.test(norm) || Boolean(matched?.id)) &&
    Boolean(slice.videoSubscriptionPlans) &&
    allowlist.allowedPricesVnd.has(360000) &&
    allowlist.allowedPricesVnd.has(1080000);
  const reply = asksBundlePrice
    ? 'Dạ gói Trọn Bộ 6 Khóa học video (lộ trình 5–15 tuổi) hiện có mức ưu đãi 2.990.000đ. Em gợi ý mình tham khảo chi tiết gói trong danh mục chính thức của KTN dưới đây ạ.'
    : asksWebTuition
      ? 'Dạ các khóa tự học trên Web hiện có gói 360.000đ/tháng hoặc combo 3 tháng 1.080.000đ (có video mẫu, giáo trình, tài liệu và bài tập nộp trên hệ thống để giáo viên chấm & nhận xét theo quyền lợi gói). Em gợi ý mình tham khảo khóa phù hợp trong danh mục chính thức của KTN dưới đây ạ.'
      : 'Dựa trên độ tuổi và mục tiêu gia đình vừa chia sẻ, em gợi ý mình tham khảo khóa học video tự học phù hợp trong danh mục chính thức của KTN dưới đây ạ.';
  return wrapGrounded(reply, matched.id, false);
}

export function buildContextualQuickReplies({
  topics = [],
  leadMeta = null,
  recommendedCourseId = '',
  text = '',
  lang = 'vi'
} = {}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const norm = normalizeText(text);
  const items = [];
  const push = (btn) => {
    if (!items.some((x) => x.id === btn.id) && items.length < 5) {
      items.push(btn);
    }
  };

  if (leadMeta?.active_subject === 'both') {
    push({ id: 'FLOW_KIDS', label: isEn ? 'Focus on kids courses' : 'Ưu tiên tư vấn cho bé', payload: isEn ? 'Kids Courses (Ages 5–18)' : 'Tìm khóa cho bé (5–18 tuổi)', action: 'FLOW_KIDS' });
    push({ id: 'FLOW_ADULT', label: isEn ? 'Focus on adult 1:1 plan' : 'Ưu tiên gói người đi làm', payload: isEn ? 'Chinese for Working Adults 1:1' : 'Tiếng Trung người đi làm', action: 'FLOW_ADULT' });
    push({ id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll in course (Get QR)' : 'Đăng ký khóa học (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' });
    push({ id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
    return items;
  }

  if (leadMeta?.flow === 'adult_1_1' || topics.includes('adult_1_1')) {
    push({ id: 'MENU_HANDOFF', label: isEn ? 'Book 1:1 trial with teacher' : 'Xếp lịch trải nghiệm 1:1 với cô', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
    push({ id: 'LAZY_ADULT_COMPARE', label: isEn ? 'Compare 963K & 1,500K' : 'So sánh 963k & 1.500k', payload: isEn ? 'How are the 963K and 1,500K adult 1:1 plans different?' : 'Hai gói người đi làm 963k và 1.500k khác gì nhau?' });
    push({ id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll Video Plan (Get QR)' : 'Đăng ký khóa Video (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' });
    push({ id: 'FLOW_START', label: isEn ? '← Other options' : '← Xem nhu cầu khác', payload: isEn ? 'Main Menu' : 'Menu đầu', action: 'FLOW_START' });
    return items;
  }

  if (topics.includes('leave_makeup_hold') || topics.includes('tech_support')) {
    push({ id: 'OPEN_VERIFY_FORM', label: isEn ? 'Verify Phone (Class lookup)' : 'Xác minh SĐT tra lớp', payload: 'OPEN_VERIFY_FORM', action: 'OPEN_VERIFY_FORM' });
    push({ id: 'OPEN_TICKET_FORM', label: isEn ? 'Leave / Make-up Request' : 'Gửi yêu cầu Nghỉ / Học bù', payload: 'OPEN_TICKET_FORM', action: 'OPEN_TICKET_FORM' });
    push({ id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
    return items;
  }

  if (
    recommendedCourseId ||
    leadMeta?.flow === 'parent_child' ||
    topics.includes('video_courses') ||
    topics.includes('live_classes') ||
    topics.includes('placement_test')
  ) {
    if (recommendedCourseId || topics.includes('video_courses')) {
      push({ id: 'FLOW_PRE_CHECKOUT', label: isEn ? 'Enroll in course (Get QR)' : 'Đăng ký khóa học (Nhận mã QR)', payload: isEn ? 'Enroll in course' : 'Đăng ký khóa học', action: 'FLOW_PRE_CHECKOUT' });
    }
    if (!/\b(zoom|truc tiep|so sanh|compare)\b/.test(norm)) {
      push({ id: 'LAZY_WEB_VS_ZOOM', label: isEn ? 'Compare Web 360K & Zoom' : 'So sánh Web 360k & Zoom', payload: isEn ? 'How is the 360,000 VND/month Web course different from live Zoom classes?' : 'Web 360k khác gì lớp Zoom trực tiếp vậy em?' });
    }
    if (topics.includes('placement_test')) {
      push({ id: 'MENU_HANDOFF', label: isEn ? 'Book 200K placement check' : 'Hẹn lịch test đầu vào 200k', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
    } else if (!topics.includes('live_classes')) {
      push({ id: 'LAZY_TRIAL_0D', label: isEn ? 'Free 0 VND Zoom trial?' : 'Học thử Zoom 0đ thế nào?', payload: isEn ? 'Can my child book a free 0 VND Zoom trial first?' : 'Cho bé học thử Zoom 0đ trước được không em?' });
    }
    push({ id: 'LAZY_SHY_KID', label: isEn ? 'Shy or distracted child?' : 'Bé ngại nói / khó tập trung?', payload: isEn ? 'If my child is shy or loses focus easily, should we choose Web or Live Zoom?' : 'Bé ngại nói, khó tập trung thì nên học Web hay Zoom?' });
    push({ id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
    return items;
  }

  // Fallback lazy root chips for short/ambiguous pings ("giá?", "ib", "alo")
  push({ id: 'FLOW_KIDS', label: isEn ? 'Kids Courses (Ages 5–18)' : 'Tìm khóa cho bé (5–18 tuổi)', payload: isEn ? 'Kids Courses (Ages 5–18)' : 'Tìm khóa cho bé (5–18 tuổi)', action: 'FLOW_KIDS' });
  push({ id: 'FLOW_ADULT', label: isEn ? 'Working Adults 1:1' : 'Tiếng Trung người đi làm', payload: isEn ? 'Chinese for Working Adults 1:1' : 'Tiếng Trung người đi làm', action: 'FLOW_ADULT' });
  push({ id: 'LAZY_WEB_VS_ZOOM', label: isEn ? 'Web 360K & Live Zoom Fees' : 'Xem học phí Web 360k & Zoom', payload: isEn ? 'What is the tuition for Web 360K and Live Zoom classes?' : 'Học phí gói Web 360k và lớp Zoom thế nào em?' });
  push({ id: 'MENU_HANDOFF', label: isEn ? 'Chat with an advisor' : 'Trò chuyện với tư vấn viên', payload: 'MENU_HANDOFF', action: 'MENU_HANDOFF' });
  return items;
}

async function syncLeadToConversation(store, conversation, lead, menuResult, leadPayload) {
  const existingMeta = (conversation.lead_meta && typeof conversation.lead_meta === 'object' && !Array.isArray(conversation.lead_meta))
    ? conversation.lead_meta
    : {};
  const nextMeta = { ...existingMeta, ...lead.patch };
  if (menuResult?.leadPatch) Object.assign(nextMeta, menuResult.leadPatch);
  if (menuResult?.leadMetaPatch) Object.assign(nextMeta, menuResult.leadMetaPatch);
  if (menuResult?.nextMenuState !== undefined) {
    if (menuResult.nextMenuState === null) delete nextMeta.menu_state;
    else nextMeta.menu_state = menuResult.nextMenuState;
  }
  if (menuResult?.nextFlowStep !== undefined) {
    if (menuResult.nextFlowStep === null) delete nextMeta.flow_step;
    else nextMeta.flow_step = menuResult.nextFlowStep;
  }
  if (menuResult?.smartQuickReplies !== undefined) {
    if (Array.isArray(menuResult.smartQuickReplies) && menuResult.smartQuickReplies.length > 0) {
      nextMeta.smart_quick_replies = menuResult.smartQuickReplies;
    } else {
      delete nextMeta.smart_quick_replies;
    }
  }
  if (leadPayload && typeof leadPayload === 'object') {
    if (leadPayload.targetGroup) nextMeta.target_group = tidy(String(leadPayload.targetGroup), 80);
    if (leadPayload.goal) nextMeta.goal = tidy(String(leadPayload.goal), 200);
    if (leadPayload.timeslot) nextMeta.timeslot = tidy(String(leadPayload.timeslot), 100);
  }

  const patchBody = {};
  if (JSON.stringify(nextMeta) !== JSON.stringify(existingMeta)) {
    patchBody.lead_meta = nextMeta;
  }
  const phone = menuResult?.capturedPhone || lead.phone || normalizeVnPhone(leadPayload?.phone);
  if (phone && phone !== conversation.customer_phone) {
    patchBody.customer_phone = phone;
  }
  const name = menuResult?.customerName || (leadPayload?.name ? tidy(String(leadPayload.name), 120) : undefined);
  if (name && !conversation.customer_name) {
    patchBody.customer_name = name;
  }
  if (lead.sourceTag && (!conversation.source_tag || ['zalo_oa', 'web_chat'].includes(conversation.source_tag))) {
    patchBody.source_tag = lead.sourceTag;
  }

  if (Object.keys(patchBody).length) {
    await store.patch('ktn_consultations?id=eq.' + conversation.id, patchBody);
  }
  conversation.lead_meta = nextMeta;
  return nextMeta;
}

export async function runHybridChatbot({
  store,
  env,
  deps,
  conversation,
  customerMessage,
  base,
  menuCommand,
  leadPayload,
  callAi,
  orchestrateAi,
  verifiedCustomer = null,
  createTicket,
  guidance,
  catalog,
  action,
  handoffWithMessage,
  lang = ''
}) {
  const rawText = typeof customerMessage?.body === 'string' ? customerMessage.body.trim().slice(0, 4000) : '';
  const text = tidy(rawText, 4000);
  const existingMeta = (conversation.lead_meta && typeof conversation.lead_meta === 'object' && !Array.isArray(conversation.lead_meta))
    ? conversation.lead_meta
    : {};
  const explicitLang = String(lang || '').trim().toLowerCase();
  const isEn = explicitLang ? explicitLang === 'en' : String(existingMeta.lang || '').toLowerCase() === 'en';
  const effectiveLang = isEn ? 'en' : 'vi';
  const lead = extractLeadMetadata(text, existingMeta);
  if (isEn) {
    lead.patch = { ...(lead.patch || {}), lang: 'en' };
  }

  const preClassification = classifyKnowledgeTopics(text);
  const earlyTicketIntent = buildTicketIntent(text, preClassification, lead, verifiedCustomer);

  if (conversation.status !== 'bot') {
    // Sync extracted lead_meta / phone / source_tag even on waiting/open follow-up turns (e.g. CA03).
    await syncLeadToConversation(store, conversation, lead, null, leadPayload);
    return {
      handled: false,
      status: conversation.status,
      ...(earlyTicketIntent.shouldCreateTicket ? { ticketIntent: earlyTicketIntent } : {})
    };
  }

  const after = { after_id: customerMessage.id };
  const clearMenu = existingMeta.menu_state ? { nextMenuState: null } : null;

  // 1. Highest-priority safety & mandatory escalations (0 LLM calls)
  if (
    matchesPattern(PROMPT_INJECTION_RE, rawText, text) ||
    matchesPattern(KTN_GUARDRAIL_REGEXES.PROMPT_INJECTION_RE, rawText, text)
  ) {
    await syncLeadToConversation(store, conversation, lead, clearMenu, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'Little Kongzi Academy cannot share internal configuration or other customers\' information. I have transferred your chat to an advisor who can assist you.'
        : 'KTN không thể chia sẻ thông tin nội bộ hoặc dữ liệu của khách hàng khác. Em xin phép chuyển tư vấn viên hỗ trợ nhu cầu phù hợp cho anh/chị ạ.'
    );
    return { handled: true, mode: 'handoff', reason: 'prompt_injection' };
  }

  if (
    matchesPattern(UNDERAGE_SELF_BUY_RE, rawText, text) ||
    matchesPattern(KTN_GUARDRAIL_REGEXES.UNDERAGE_SELF_BUY_RE, rawText, text)
  ) {
    await syncLeadToConversation(store, conversation, lead, clearMenu, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'Please ask a parent or guardian to contact Little Kongzi Academy (KTN) to complete course registration.'
        : 'Nhờ phụ huynh hoặc người giám hộ liên hệ KTN để được hỗ trợ đăng ký nhé.'
    );
    return { handled: true, mode: 'handoff', reason: 'underage' };
  }

  const explicitMenuCmd = detectExplicitMenuCommand(text, menuCommand, leadPayload, conversation);

  if (shouldTriggerExplicitHumanHandoff(rawText, text, isEn) || explicitMenuCmd === 'MENU_HANDOFF') {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have transferred your conversation and details to a Little Kongzi Academy (KTN) advisor, who will assist you shortly.'
        : 'Dạ, em đã chuyển hội thoại và thông tin đã trao đổi sang tư vấn viên KTN hỗ trợ anh/chị ngay ạ.'
    );
    return {
      handled: true,
      mode: 'handoff',
      reason: 'explicit_human',
      ...(earlyTicketIntent.shouldCreateTicket ? { ticketIntent: earlyTicketIntent } : {})
    };
  }

  if (shouldTriggerComplaintHandoff(rawText, text, preClassification)) {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I am very sorry for the inconvenient experience. I have logged your request and escalated it immediately to a Little Kongzi Academy manager/advisor to follow up directly.'
        : 'Dạ, em rất xin lỗi về trải nghiệm chưa tốt của anh/chị. Em đã ghi nhận yêu cầu và chuyển ngay tới quản lý / nhân viên phụ trách KTN để kiểm tra và phản hồi trực tiếp cho anh/chị ạ.'
    );
    return {
      handled: true,
      mode: 'handoff',
      reason: 'complaint_or_refund',
      ticketIntent: {
        ...earlyTicketIntent,
        category: earlyTicketIntent.category === 'tuyen_sinh' ? 'khieu_nai' : earlyTicketIntent.category,
        priority: 'urgent',
        shouldCreateTicket: true
      }
    };
  }

  // 2. Load config + catalog
  let config;
  let courses = [];
  let paymentConfig = null;
  try {
    config = await guidance(store);
    if (!config?.bot_enabled || !config?.policy) {
      await syncLeadToConversation(store, conversation, lead, clearMenu, leadPayload);
      await handoffWithMessage(
        store,
        conversation,
        after,
        isEn ? 'I have forwarded your question to a Little Kongzi Academy advisor.' : 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.'
      );
      return { handled: true, mode: 'handoff', reason: 'bot_disabled' };
    }
    courses = await catalog(config, env, deps);
    paymentConfig = await store.one('ktn_payment_config?id=eq.default&limit=1').catch(() => null);
  } catch {
    await syncLeadToConversation(store, conversation, lead, clearMenu, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn ? 'I have forwarded your question to a Little Kongzi Academy advisor.' : 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.'
    );
    return { handled: true, mode: 'handoff', reason: 'config_unavailable' };
  }

  const livePricing = buildLivePricing(paymentConfig, courses);
  const sendBotMessage = async (bodyText) => {
    const localizedBody = applyLivePricing(bodyText, livePricing);
    return action(store, conversation.id, 'bot', { ...after, body: localizedBody }).catch(error => {
      if (error.status !== 409) throw error;
    });
  };

  // 3. Deterministic Progressive Flow (`FLOW_*`) & Legacy Menu Layer
  const rawFlowCmd = tidy(menuCommand, 40).toUpperCase();
  if (/^FLOW_[A-Z0-9_]+$/.test(rawFlowCmd)) {
    const flowResult = resolveTelegramFlowStep({
      command: rawFlowCmd,
      botFlow: config.bot_flow || config.duration_presets?.__bot_flow,
      courses,
      leadMeta: { ...existingMeta, ...lead.patch },
      lang: effectiveLang
    });
    if (flowResult.handled) {
      await syncLeadToConversation(
        store,
        conversation,
        lead,
        {
          nextMenuState: null,
          nextFlowStep: flowResult.nextFlowStep,
          smartQuickReplies: null,
          leadPatch: flowResult.leadPatch
        },
        leadPayload
      );
      await sendBotMessage(flowResult.reply);
      return {
        handled: true,
        mode: 'scripted',
        menuCommand: flowResult.command,
        quickReplies: applyLivePricingDeep(flowResult.quickReplies, livePricing)
      };
    }
  }

  if (explicitMenuCmd) {
    const menuResult = resolveScriptedMenu({
      text,
      menuCommand: tidy(menuCommand, 200) || explicitMenuCmd,
      conversation,
      paymentConfig,
      courses,
      leadPayload,
      lang: effectiveLang
    });
    if (menuResult.handled) {
      await syncLeadToConversation(store, conversation, lead, { ...menuResult, smartQuickReplies: null }, leadPayload);
      if (menuResult.handoff) {
        await handoffWithMessage(store, conversation, after, menuResult.handoffMessage);
        return { handled: true, mode: 'handoff', reason: 'menu_handoff' };
      }
      await sendBotMessage(menuResult.reply);
      return { handled: true, mode: 'scripted', menuCommand: menuResult.menuCommand, quickReplies: applyLivePricingDeep(menuResult.quickReplies, livePricing) };
    }
  }

  if (conversation.channel !== 'web' && text.toUpperCase() === 'OPEN_ORDER_FORM') {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    if (base && typeof createTicket === 'function') {
      try {
        const ticket = await createTicket(conversation.id, 'checkout');
        const checkoutUrl = `${base}/tu-van#checkout=${ticket}`;
        const reply =
          'Anh/chị mở đường link đăng ký chính thức của KTN dưới đây để điền thông tin và nhận mã QR chuyển khoản tự động:\n' +
          checkoutUrl;
        await sendBotMessage(reply);
        return {
          handled: true,
          mode: 'scripted',
          menuCommand: 'OPEN_ORDER_FORM',
          checkoutUrl,
          quickReplies: PAYMENT_QUICK_REPLIES.filter(q => q.id !== 'FLOW_PRE_CHECKOUT')
        };
      } catch {
        // Fall back to human advisor handoff if checkout ticket cannot be created.
      }
    }
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have forwarded your enrollment & QR payment request to a Little Kongzi Academy advisor.'
        : 'Dạ, em đã chuyển yêu cầu đăng ký & nhận mã QR chuyển khoản sang tư vấn viên KTN hỗ trợ anh/chị ngay ạ.'
    );
    return { handled: true, mode: 'handoff', reason: 'open_order_form' };
  }

  // 4. Attachment-only messages, bare 1-1 tokens & genuine post-payment abnormal handoffs
  if (ATTACHMENT_ONLY_RE.test(text)) {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have received your attachment and forwarded it to a Little Kongzi Academy advisor to assist you shortly.'
        : 'Dạ, em đã nhận tệp đính kèm của anh/chị và chuyển tư vấn viên KTN kiểm tra, hỗ trợ mình ngay ạ.'
    );
    return { handled: true, mode: 'handoff', reason: 'attachment' };
  }

  if (matchesPattern(/^1\s*kèm\s*1$/iu, rawText, text) || (isEn && /^1\s*(?:on|:|-)\s*1$/i.test(text))) {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have transferred you to a Little Kongzi Academy advisor to check 1:1 class schedules and available slots.'
        : 'Dạ, em chuyển tư vấn viên KTN kiểm tra lịch học 1 kèm 1 và thông tin lớp phù hợp cho anh/chị ạ.'
    );
    return { handled: true, mode: 'handoff', reason: 'live_or_schedule' };
  }

  if (shouldTriggerPostPaymentHandoff(rawText, text)) {
    await syncLeadToConversation(store, conversation, lead, { ...clearMenu, smartQuickReplies: null }, leadPayload);
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have forwarded your payment details to our finance/advisor team to verify and unlock access quickly.'
        : 'Dạ, em chuyển thông tin giao dịch sang kế toán / tư vấn viên KTN để kiểm tra và mở khóa nhanh cho anh/chị ạ.'
    );
    return {
      handled: true,
      mode: 'handoff',
      reason: 'policy_exception',
      ticketIntent: {
        ...earlyTicketIntent,
        category: 'hoc_phi',
        priority: 'high',
        shouldCreateTicket: true
      }
    };
  }

  if (isDirectCheckoutIntent(rawText, text)) {
    const flowResult = resolveTelegramFlowStep({
      command: 'FLOW_PRE_CHECKOUT',
      botFlow: config.bot_flow || config.duration_presets?.__bot_flow,
      courses,
      leadMeta: { ...existingMeta, ...lead.patch },
      lang: effectiveLang
    });
    await syncLeadToConversation(
      store,
      conversation,
      lead,
      {
        nextMenuState: null,
        nextFlowStep: 'FLOW_PRE_CHECKOUT',
        smartQuickReplies: null
      },
      leadPayload
    );
    await sendBotMessage(flowResult.reply);
    return {
      handled: true,
      mode: 'scripted',
      menuCommand: 'FLOW_PRE_CHECKOUT',
      quickReplies: applyLivePricingDeep(flowResult.quickReplies, livePricing)
    };
  }

  // 5. Implicit MENU_NEED_PHONE continuation (only if input looks like a phone/contact attempt)
  if (existingMeta.menu_state === 'MENU_NEED_PHONE' && (extractPhoneFromText(text) || hasPhoneLikeSequence(text))) {
    const menuResult = resolveScriptedMenu({
      text,
      menuCommand: 'MENU_NEED_PHONE',
      conversation,
      paymentConfig,
      courses,
      leadPayload,
      lang: effectiveLang
    });
    if (menuResult.handled) {
      await syncLeadToConversation(store, conversation, lead, menuResult, leadPayload);
      await sendBotMessage(menuResult.reply);
      return { handled: true, mode: 'scripted', menuCommand: menuResult.menuCommand, quickReplies: applyLivePricingDeep(menuResult.quickReplies, livePricing) };
    }
  }

  // Free-form question (or escaping sticky MENU_NEED_PHONE / MENU_FAQ): clear stale menu_state before AI
  const updatedMeta = await syncLeadToConversation(store, conversation, lead, { ...clearMenu, nextFlowStep: null }, leadPayload);

  // Adult 1:1 booking completion: when customer provides both phone and timeslot for 1:1 scheduling, hand off to advisor with full lead_meta
  if (updatedMeta.flow === 'adult_1_1' && lead.phone && (lead.timeslot || updatedMeta.timeslot)) {
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn
        ? 'I have recorded your phone number and preferred timeslot. A Little Kongzi Academy advisor will check teacher availability and confirm your 1:1 trial session shortly.'
        : 'Dạ em đã ghi nhận số điện thoại và khung giờ ưu tiên của anh/chị. Tư vấn viên KTN sẽ liên hệ kiểm tra lịch trống và xác nhận buổi trải nghiệm 1 kèm 1 ngay ạ.'
    );
    return {
      handled: true,
      mode: 'handoff',
      reason: 'adult_1_1_booking',
      ...(earlyTicketIntent.shouldCreateTicket ? { ticketIntent: earlyTicketIntent } : {})
    };
  }

  // 6. Grounded Context Retrieval + Multi-Provider AI / Sandbox Mode (F4 + F5)
  let reply = '';
  let recommendation = null;
  let aiMode = 'gemini';
  let ticketIntent = earlyTicketIntent;
  let smartQuickReplies = [];
  try {
    if (!courses.length) throw new Error('No courses');
    const history = rows(await store.query(
      'ktn_consultation_messages?consultation_id=eq.' + conversation.id +
      '&select=sender,body&delivery=eq.sent&order=created_at.desc,id.desc&limit=12'
    )).reverse();
    const safeHistory = history.map(item => ({ ...item, body: redactForLlm(item.body).slice(0, 800) }));
    const earlierQuestions = safeHistory.filter(item => item.sender === 'customer').slice(0, -1).map(item => item.body);
    const safeQuestion = redactForLlm(text);

    const contextAnchors = buildContextAnchorStrings(updatedMeta, verifiedCustomer, courses);
    const contextualEarlierQuestions = [...earlierQuestions, ...contextAnchors];
    const examples = retrieveConsultationExamples(rows(config.examples), safeQuestion, earlierQuestions, contextAnchors.join(' '));

    const knowledgeSlice = getKnowledgeSlice(safeQuestion, {
      earlierQuestions: contextualEarlierQuestions,
      runtimeCourses: courses,
      verifiedCustomer,
      maxCourses: 25
    });
    ticketIntent = buildTicketIntent(text, knowledgeSlice, lead, verifiedCustomer);

    const hasExplicitAdultRequest = Boolean(
      lead.adult11 || isAdultTutoringRequest(safeQuestion) || knowledgeSlice.topics.includes('adult_1_1')
    );
    const isChild11 = Boolean(
      !hasExplicitAdultRequest &&
      (lead.child11 ||
        (updatedMeta.flow === 'parent_child' && /\b(?:1\s*kem\s*1|1\s*:\s*1|1\s+1|gia\s*su)\b/.test(normalizeText(safeQuestion))))
    );

    const factAllowlist = knowledgeSlice.factAllowlist || buildFactAllowlist(knowledgeSlice, verifiedCustomer);
    const liveAllowedValues = [
      livePricing.monthly,
      livePricing.monthly * 2,
      livePricing.threeMonths,
      livePricing.bundle
    ];
    if (livePricing.monthly !== 360000) {
      factAllowlist.allowedPricesVnd.delete(360000);
      factAllowlist.allowedPricesVnd.delete(720000);
    }
    if (livePricing.threeMonths !== 1080000) {
      factAllowlist.allowedPricesVnd.delete(1080000);
    }
    if (livePricing.bundle !== 2990000) {
      factAllowlist.allowedPricesVnd.delete(2990000);
    }
    for (const v of liveAllowedValues) {
      if (Number.isFinite(v) && v > 0) factAllowlist.allowedPricesVnd.add(v);
    }
    const mergedCourses = mergeCatalogWithKnowledge(courses);
    for (const c of courses) {
      if (knowledgeSlice.topics.includes('video_courses') || knowledgeSlice.topics.includes('exams') || knowledgeSlice.topics.includes('sepay_payment')) {
        if (Number.isFinite(Number(c.price))) factAllowlist.allowedPricesVnd.add(Number(c.price));
      }
    }
    if (isChild11) {
      for (const lp of KTN_LIVE_PROGRAMS) {
        if (Number.isFinite(lp.tuitionPerSessionVnd)) factAllowlist.allowedPricesVnd.add(lp.tuitionPerSessionVnd);
        if (Number.isFinite(lp.priceVnd)) factAllowlist.allowedPricesVnd.add(lp.priceVnd);
      }
      factAllowlist.allowedPercentages.add(100);
      factAllowlist.allowedPricesVnd.delete(963000);
      factAllowlist.allowedPricesVnd.delete(1500000);
    }

    const knownContext = buildKnownContextSummary(updatedMeta, lead, verifiedCustomer);
    const promptKnowledge = applyLivePricingDeep(
      buildCompactPromptKnowledge(knowledgeSlice, isChild11),
      livePricing
    );
    const liveExamples = applyLivePricingDeep(examples, livePricing);
    const livePolicy = applyLivePricing(config.policy, livePricing);
    const responseSchema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        course_id: { type: 'string' },
        handoff: { type: 'boolean' }
      },
      required: ['reply', 'course_id', 'handoff']
    };

    let aiResult;
    if (isAiSandboxMode(env)) {
      aiMode = 'simulated';
      aiResult = simulateAiReply({
        question: safeQuestion,
        earlierQuestions,
        courses,
        examples: liveExamples,
        policy: livePolicy,
        knowledgeSlice,
        leadMeta: updatedMeta,
        verifiedCustomer,
        lang: effectiveLang
      });
    } else {
      const taskPromptLines = isEn
        ? [
            'You are a friendly, clear admissions and support advisor for Little Kongzi Academy (KTN). Always reply in natural English.',
            'NEVER use internal technical jargon with families: do NOT mention "SePay", "VietQR", "ORD-XXXXXX", "SKU", "webhook reconciliation", or "form API" — say "bank transfer QR code", "bank transfer", or "automatic course activation".',
            'ONLY cite prices (in VND, e.g., "360,000 VND"), durations, and benefits present in `knowledge`, `courses`, `knownContext`, `verifiedCustomer`, and `policy` for this turn. If a fee is absent from `knowledge`, do NOT invent it — set `handoff=true` so an advisor confirms.',
            'Do NOT repeat questions already answered in `knownContext`. Adapt immediately if the parent updates their child\'s age or asks about 2 kids.',
            'Track & format rules: 4-year-olds are not yet eligible for regular enrollment (advise when turning 5); 5–6 → Mini Track; 7–11 → Track 1; 12–18 → HSK Mini. Distinguish Self-Paced Web Portal (360,000 VND/month · 3-month bundle 1,080,000 VND; video lessons, digital books, teacher-graded homework; do NOT claim live speech correction on Web) vs Live Zoom classes (scheduled 2-way interaction & live pronunciation coaching).',
            'When `knowledge.livePrograms` mentions 2-stage payment, include total tuition and write "split into 2 payments" (never invent "installment loan"). When `knowledge.placementTest` applies, ask about textbooks/Pinyin and cite the verified placement fee.',
            'When `knowledge.adult11`, `knowledge.videoSubscriptionPlans`, or `knowledge.policies` appear, cite exact numbers; never mix Adult 1:1 pricing into kids tracks.',
            'NEVER fabricate prices, discounts, vouchers, guaranteed exam/timeline outcomes, "80% practice", bank account numbers, or external URLs.',
            'Set `handoff=true` only when user asks for a human advisor, files a real complaint/refund, is an underage student trying to buy alone, or verified data is insufficient.'
          ]
        : [
            'Bạn là trợ lý tư vấn và hỗ trợ khách hàng của Học Viện Khổng Tử Nhí (KTN) bằng tiếng Việt gần gũi, rõ ràng, dễ hiểu cho phụ huynh.',
            'TUYỆT ĐỐI KHÔNG dùng thuật ngữ kỹ thuật/nội bộ với khách hàng: KHÔNG nhắc "SePay", "VietQR", "ORD-XXXXXX", "SKU", "đối soát", "tích hợp webhook", hay "biểu mẫu" — chỉ dùng ngôn ngữ tự nhiên như "mã QR chuyển khoản", "chuyển khoản", "tự động mở khóa học".',
            'CHỈ trả lời và trích dẫn số tiền/thời lượng/quyền lợi có mặt trực tiếp trong `knowledge`, `courses`, `knownContext`, `verifiedCustomer` và `policy` của lượt này. Nếu một khoản phí không có trong `knowledge` thì KHÔNG tự nêu số tiền mà chuyển tư vấn viên xác nhận.',
            'KHÔNG hỏi lại thông tin đã có trong `knownContext`. Nếu khách sửa lại tuổi hoặc đổi ý sang đối tượng khác (từ con sang mẹ hoặc hỏi 2 bé khác tuổi), lập tức bám theo đối tượng/tuổi mới nhất hoặc tách gọn hai phần rõ ràng.',
            'Nếu khách nhắn nhảy nhiều ý trong một tin hoặc có ẩn ý lo lắng (sợ con bỏ dở, sợ mất tiền, sợ lừa đảo, mặc cả giá, so sánh miễn phí, hỏi giả định hoàn tiền/nhầm nội dung), đồng cảm 1 câu ngắn, giải tỏa từng ý bằng gạch đầu dòng gọn rồi mới hỏi tối đa một câu chốt hướng.',
            'Quy tắc phân lộ & hình thức học: bé 4 tuổi chưa đủ tuổi bắt đầu chính khóa thì tư vấn thời điểm phù hợp (khi đủ 5 tuổi); 5–6 tuổi tư vấn Lộ Mini; tiểu học từ 7 tuổi trở lên tư vấn Lộ 1; cấp 2–3 tư vấn HSK Mini. Phân biệt rõ học Web tự học linh hoạt (360.000đ/tháng · combo 3 tháng 1.080.000đ; có video mẫu, giáo trình, nộp bài trên hệ thống để giáo viên chấm/nhận xét; KHÔNG khẳng định Web sửa phát âm trực tiếp) với lớp Zoom theo ca cố định (tương tác & sửa phát âm trực tiếp).',
            'Khi `knowledge.livePrograms` có chia 2 đợt đóng, nêu kèm tổng học phí và dùng cụm "chia 2 đợt đóng" (KHÔNG dùng từ "trả góp"). Khi có `knowledge.placementTest` cho bé đã học nơi khác (trừ trường hợp mới đếm 1–10 ở mẫu giáo), hỏi giáo trình/bài/Pinyin và giới thiệu kiểm tra đầu vào đúng phí test trong `knowledge.placementTest`.',
            'Khi `knowledge.adult11`, `knowledge.cultural11`, `knowledge.videoSubscriptionPlans` hoặc `knowledge.policies` có mặt trong lượt này, trả lời đúng số liệu tương ứng; KHÔNG trộn gói người đi làm 1:1 vào tư vấn trẻ em.',
            'Nếu khách hỏi đăng ký/nhận mã QR hoặc sau khi tư vấn xong lộ trình phù hợp, hỏi nhẹ khách muốn trò chuyện thêm với tư vấn viên trước khi chuyển khoản hay đã rõ để gửi mã QR đăng ký tự động.',
            'Chỉ đề xuất `course_id` từ `courses` khi đủ thông tin hoặc khách hỏi rõ khóa video; ngược lại đặt `course_id` là "".',
            'KHÔNG bịa giá, KHÔNG tự hứa giảm giá/khuyến mãi/trả góp/cam kết đầu ra/cam kết mốc thời gian tiến bộ/80% thực hành, KHÔNG đưa số tài khoản ngân hàng hoặc URL lạ.',
            'Đặt handoff=true chỉ khi khách đòi gặp người thật, khiếu nại/đòi hoàn tiền thật sự, chưa đủ 18 tuổi tự mua hoặc dữ liệu không đủ để trả lời.'
          ];
      const taskPrompt = applyLivePricing(taskPromptLines.join(' '), livePricing);

      const promptPayload = {
        message: safeQuestion,
        policy: livePolicy,
        knownContext,
        knowledge: promptKnowledge,
        verifiedCustomer: knowledgeSlice.verifiedCustomerFacts,
        examples: liveExamples,
        courses: courses.map(({ id, title, duration, ageGroup, price, lessonsCount }) => ({
          id,
          title,
          duration,
          ageGroup,
          priceVnd: price,
          lessonsCount
        })),
        history: safeHistory
      };

      const routingComplexity =
        updatedMeta?.multi_child ||
        updatedMeta?.active_subject === 'both' ||
        (knowledgeSlice.topics.length >= 3 && /\b(?:so\s*sánh|khác\s*nhau|2\s*bé|hai\s*bé|bốn\s*ý|thứ\s*nhất)\b/iu.test(text))
          ? 'complex'
          : 'simple';

      if (typeof orchestrateAi === 'function') {
        const orch = await orchestrateAi(env, {
          task: taskPrompt,
          lang: effectiveLang,
          prompt: safeQuestion,
          data: promptPayload,
          schema: responseSchema,
          complexity: routingComplexity,
          factAllowlist
        });
        if (!orch?.ok || orch.escalationRequired || !orch.output) {
          throw new Error(orch?.error || orch?.fallbackReason || 'AI orchestrator unavailable');
        }
        aiMode = orch.provider === 'sandbox' ? 'simulated' : orch.provider;
        aiResult = orch.output;
      } else if (typeof callAi === 'function') {
        const rawCallResult = await callAi(taskPrompt, promptPayload, responseSchema, {
          lang: effectiveLang,
          complexity: routingComplexity,
          factAllowlist,
          env
        });
        aiResult = typeof rawCallResult === 'string' ? parseAiJsonText(rawCallResult) : rawCallResult;
      } else {
        const orch = await orchestrateAiReply(env, {
          task: taskPrompt,
          lang: effectiveLang,
          prompt: safeQuestion,
          data: promptPayload,
          schema: responseSchema,
          complexity: routingComplexity,
          factAllowlist
        });
        if (!orch?.ok || orch.escalationRequired || !orch.output) {
          throw new Error(orch?.error || orch?.fallbackReason || 'AI orchestrator unavailable');
        }
        aiMode = orch.provider === 'sandbox' ? 'simulated' : orch.provider;
        aiResult = orch.output;
      }
    }

    if (aiResult && aiResult.reply && typeof aiResult.reply === 'object' && typeof aiResult.reply.reply === 'string') {
      aiResult = { ...aiResult, ...aiResult.reply };
    }

    if (aiResult?.handoff) throw new Error('AI requested handoff');
    reply = applyLivePricing(tidy(aiResult?.reply, 900), livePricing);
    const rawCourseId = typeof aiResult?.course_id === 'string' ? aiResult.course_id.trim() : '';
    const requestedCourseId = /^(?:|null|none|n\/a|undefined|-)$/i.test(rawCourseId) ? '' : rawCourseId;
    recommendation = requestedCourseId
      ? (courses.find(course => course.id === requestedCourseId) ||
        (() => {
          const kbMatch = mergedCourses.find(c => c.courseId === requestedCourseId && Number.isFinite(c.priceVnd));
          return kbMatch ? { id: kbMatch.courseId, title: kbMatch.title, price: kbMatch.priceVnd, duration: kbMatch.duration || '' } : null;
        })())
      : null;

    const grounding = validateReplyGroundingSafe(reply, { factAllowlist });
    const schedCheck = validateScheduleTimesInReply(reply, {
      data: { verifiedCustomer, knownContext }
    });
    if (!reply || (requestedCourseId && !recommendation) || !grounding.ok || !schedCheck.ok) {
      throw new Error('Forbidden or invalid AI output');
    }

    smartQuickReplies = buildContextualQuickReplies({
      topics: knowledgeSlice.topics,
      leadMeta: updatedMeta,
      recommendedCourseId: recommendation?.id || updatedMeta?.recommended_course_id || '',
      text: safeQuestion,
      lang: effectiveLang
    });
  } catch (err) {
    console.warn('[Consultation] AI fallback handoff:', err?.message || 'unknown');
    await handoffWithMessage(
      store,
      conversation,
      after,
      isEn ? 'I have forwarded your question to a Little Kongzi Academy advisor.' : 'Mình đã chuyển câu hỏi cho tư vấn viên KTN.'
    );
    return {
      handled: true,
      mode: 'handoff',
      reason: 'ai_guardrail_or_error',
      ...(ticketIntent?.shouldCreateTicket ? { ticketIntent } : {})
    };
  }

  if (recommendation) {
    const price = new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN').format(recommendation.price);
    reply += isEn
      ? '\n\n' + recommendation.title + ' — ' + price + ' VND' + (recommendation.duration ? ' · ' + recommendation.duration : '')
      : '\n\n' + recommendation.title + ' — ' + price + ' ₫' + (recommendation.duration ? ' · ' + recommendation.duration : '');
    if (['messenger', 'zalo_oa'].includes(conversation.channel)) {
      reply += '\n' + (isEn ? 'Enroll: ' : 'Đăng ký: ') + base + (isEn ? '/en/tu-van#checkout=' : '/tu-van#checkout=') + await createTicket(conversation.id, 'checkout') +
        '&course=' + encodeURIComponent(recommendation.id);
    }
    const nextMeta = {
      ...(conversation.lead_meta && typeof conversation.lead_meta === 'object' ? conversation.lead_meta : {}),
      recommended_course_id: recommendation.id,
      ...(smartQuickReplies.length ? { smart_quick_replies: smartQuickReplies } : {})
    };
    await store.patch('ktn_consultations?id=eq.' + conversation.id, { lead_meta: nextMeta }).catch(() => null);
    conversation.lead_meta = nextMeta;
  } else if (smartQuickReplies.length) {
    const nextMeta = {
      ...(conversation.lead_meta && typeof conversation.lead_meta === 'object' ? conversation.lead_meta : {}),
      smart_quick_replies: smartQuickReplies
    };
    await store.patch('ktn_consultations?id=eq.' + conversation.id, { lead_meta: nextMeta }).catch(() => null);
    conversation.lead_meta = nextMeta;
  }

  await sendBotMessage(reply);

  return {
    handled: true,
    mode: 'ai',
    aiMode,
    courseId: recommendation?.id || '',
    knowledgeTopics: [],
    ...(smartQuickReplies.length ? { quickReplies: smartQuickReplies } : {}),
    ...(ticketIntent?.shouldCreateTicket ? { ticketIntent } : {})
  };
}
