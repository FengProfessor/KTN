import type { KtnBlogCategoryId, KtnBlogCtaPreset, KtnBlogFaqItem } from '@/types/ktn.types';

export interface BlogCategoryOption {
  id: KtnBlogCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  defaultCta: KtnBlogCtaPreset;
}

export const BLOG_CATEGORY_OPTIONS: BlogCategoryOption[] = [
  {
    id: 'tieng-trung-tre-em',
    label: 'Tiếng Trung trẻ em (4–18 tuổi)',
    shortLabel: 'Tiếng Trung trẻ em',
    description: 'Lộ trình & phương pháp cho bé làm quen tự nhiên, yêu thích chữ Hán.',
    defaultCta: 'kids_chinese',
  },
  {
    id: 'tai-lieu-mien-phi',
    label: 'Tặng file & Tài liệu 0đ',
    shortLabel: 'Tặng file 0đ',
    description: 'Chia sẻ giáo trình YCT, HSK, vở tập viết và học liệu tải miễn phí.',
    defaultCta: 'free_library',
  },
  {
    id: 'lo-trinh-yct-hsk',
    label: 'Lộ trình & Ôn thi YCT / HSK',
    shortLabel: 'Lộ trình YCT / HSK',
    description: 'Chiết tự 214 bộ thủ, cấu trúc bài thi và bí quyết đạt chứng chỉ.',
    defaultCta: 'kids_chinese',
  },
  {
    id: 'tieng-trung-nguoi-di-lam',
    label: 'Tiếng Trung người đi làm 1:1',
    shortLabel: 'Người đi làm 1:1',
    description: 'Giao tiếp công sở, đàm phán thương mại & nhập hàng thực chiến.',
    defaultCta: 'adult_chinese',
  },
  {
    id: 'gia-su-k12',
    label: 'Gia sư & Học tập lớp 1–12',
    shortLabel: 'Gia sư lớp 1–12',
    description: 'Bí quyết kèm Toán, Văn, Anh, Lý, Hóa bám sát sách Kết nối tri thức.',
    defaultCta: 'k12_tutor',
  },
  {
    id: 'goc-phu-huynh',
    label: 'Góc phụ huynh & Tài liệu miễn phí',
    shortLabel: 'Góc phụ huynh',
    description: 'Kinh nghiệm đồng hành cùng con & tổng hợp giáo trình, vở tập viết.',
    defaultCta: 'free_library',
  },
];

export const BLOG_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  BLOG_CATEGORY_OPTIONS.map((c) => [c.id, c.shortLabel])
);

export const BLOG_CTA_OPTIONS: Array<{
  id: KtnBlogCtaPreset;
  label: string;
  summary: string;
  previewHeadline: string;
  previewButtonLabel: string;
}> = [
  {
    id: 'kids_chinese',
    label: 'Tư vấn Tiếng Trung trẻ em (từ 360.000đ/tháng)',
    summary: 'Mời ba mẹ đặt lịch kiểm tra trình độ & xem khóa học video',
    previewHeadline: 'Đặt lịch kiểm tra trình độ & tư vấn lộ trình Tiếng Trung miễn phí cho bé',
    previewButtonLabel: 'Nhắn cô tư vấn lộ trình cho bé',
  },
  {
    id: 'adult_chinese',
    label: 'Tư vấn Người đi làm 1:1 (963.000đ – 1.500.000đ)',
    summary: 'Mời học viên chọn gói Giao tiếp công sở hoặc Nhập hàng/Đàm phán',
    previewHeadline: 'Nhận lộ trình kèm 1:1 Tiếng Trung giao tiếp hoặc nhập hàng thực chiến',
    previewButtonLabel: 'Nhắn cô tư vấn gói 1:1 phù hợp',
  },
  {
    id: 'k12_tutor',
    label: 'Chọn lớp & môn Gia sư 1:1 lớp 1–12',
    summary: 'Dẫn về trang Gia sư K12 với bảng màu riêng của mảng Gia sư',
    previewHeadline: 'Tìm gia sư sư phạm kèm 1:1 lớp 1–12 bám sát sách giáo khoa mới cho con',
    previewButtonLabel: 'Chọn lớp & môn học cần kèm',
  },
  {
    id: 'free_library',
    label: 'Mở Kho tài liệu & Sách miễn phí 0đ',
    summary: 'Mời phụ huynh tải trọn bộ giáo trình YCT, HSK & SGK Kết nối tri thức',
    previewHeadline: 'Mở kho 34 đầu sách giáo trình YCT, HSK và vở tập viết miễn phí 0đ',
    previewButtonLabel: 'Mở kho tài liệu miễn phí',
  },
  {
    id: 'none',
    label: 'Không gắn khối mời tư vấn cuối bài',
    summary: 'Chỉ hiển thị phần bài viết và bài liên quan',
    previewHeadline: '',
    previewButtonLabel: '',
  },
];

export const BLOG_STATUS_META: Record<
  string,
  { label: string; bg: string; text: string; border: string }
> = {
  published: {
    label: 'Đã đăng trên web',
    bg: 'bg-gray-100',
    text: 'text-gray-900',
    border: 'border-gray-200',
  },
  pending_review: {
    label: 'Chờ quản lý duyệt',
    bg: 'bg-white',
    text: 'text-gray-700',
    border: 'border-gray-300',
  },
  needs_revision: {
    label: 'Cần sửa lại',
    bg: 'bg-gray-50',
    text: 'text-red-700',
    border: 'border-gray-300',
  },
  scheduled: {
    label: 'Đã hẹn giờ đăng',
    bg: 'bg-gray-100',
    text: 'text-gray-800',
    border: 'border-gray-300',
  },
  draft: {
    label: 'Bản nháp',
    bg: 'bg-white',
    text: 'text-gray-500',
    border: 'border-gray-200',
  },
  archived: {
    label: 'Đã ẩn khỏi web',
    bg: 'bg-gray-50',
    text: 'text-gray-500',
    border: 'border-gray-200',
  },
};

export interface BlogArticleTemplate {
  id: string;
  name: string;
  description: string;
  category: KtnBlogCategoryId;
  ctaPreset: KtnBlogCtaPreset;
  suggestedTitle: string;
  suggestedKeyword: string;
  suggestedTldr?: string;
  suggestedGiftFile?: {
    title: string;
    url: string;
    description: string;
    formatLabel: string;
    buttonLabel: string;
  };
  contentHtml: string;
  faqs: KtnBlogFaqItem[];
}

export interface KtnReadyGiftItem {
  id: string;
  title: string;
  url: string;
  formatLabel: string;
  description: string;
}

export const KTN_READY_GIFT_LIBRARY: KtnReadyGiftItem[] = [
  {
    id: 'yct-pack',
    title: 'Trọn bộ giáo trình YCT 1–4 & File nghe cho trẻ em',
    url: '/book-list?topic=6ad954b6266c5a0002abc66e',
    formatLabel: 'PDF + Audio · Miễn phí 0đ',
    description: 'Sách học, sách bài tập YCT 1–4 kèm file nghe luyện phát âm tại nhà.',
  },
  {
    id: 'mini-1',
    title: 'Giáo trình Tiếng Trung Trẻ Em: Lộ trình Trung – Việt Mini 1 (5–6 tuổi)',
    url: '/ebook-detail/65efccd408ac23000826ccab',
    formatLabel: 'PDF · Bé 5–6 tuổi',
    description: 'Cuốn làm quen vỡ lòng kèm hình ảnh sinh động cho bé mới bắt đầu.',
  },
  {
    id: 'writing-pack',
    title: 'Bộ vở tập viết chữ Hán ô chữ Mễ theo 214 bộ thủ',
    url: '/book-list?topic=6ad954b7266c5a0002abc672',
    formatLabel: 'PDF in A4 · Tập viết',
    description: 'Bảng ô chữ Mễ phóng to hướng dẫn thứ tự nét chuẩn cho bé tiểu học.',
  },
  {
    id: 'hsk-pack',
    title: 'Trọn bộ giáo trình & đề luyện thi HSK 1–6 kèm file nghe',
    url: '/book-list?topic=6986e7649e0a270002a57ec2',
    formatLabel: 'PDF + Audio · HSK 1–6',
    description: 'Tài liệu ôn luyện thi chứng chỉ HSK đầy đủ các cấp độ.',
  },
  {
    id: '3000-conv',
    title: '3000 câu giao tiếp tiếng Trung hàng ngày theo chủ đề',
    url: '/ebook-detail/6986ef0d4502fa0002dc3bd0',
    formatLabel: 'PDF · Giao tiếp thực chiến',
    description: 'Mẫu câu công sở, đi chợ, hỏi thăm và trao đổi công việc hàng ngày.',
  },
  {
    id: 'all-library',
    title: 'Kho 34 sách & học liệu Tiếng Trung miễn phí Học Viện Khổng Tử Nhí',
    url: '/book-list',
    formatLabel: 'Thư viện 0đ',
    description: 'Toàn bộ sách giáo trình, tập viết và tài liệu du học hoàn toàn miễn phí.',
  },
];

export const BLOG_ARTICLE_TEMPLATES: BlogArticleTemplate[] = [
  {
    id: 'gift_resource',
    name: 'Bài Tặng file & Tài liệu 0đ',
    description: 'Mẫu chuẩn tâm lý để phụ huynh tải file dùng ngay và nhắn tư vấn lộ trình.',
    category: 'tai-lieu-mien-phi',
    ctaPreset: 'free_library',
    suggestedTitle: 'Tặng trọn bộ [Tên tài liệu] miễn phí cho [Đối tượng] kèm hướng dẫn dùng',
    suggestedKeyword: 'tải giáo trình tiếng trung trẻ em miễn phí',
    suggestedTldr:
      'Ba mẹ tải miễn phí 0đ trọn bộ tài liệu PDF kèm hướng dẫn con ôn nhẹ nhàng 15 phút mỗi ngày ngay trong bài — không cần đăng ký thẻ, phù hợp cho bé từ con số 0.',
    suggestedGiftFile: {
      title: 'Trọn bộ giáo trình YCT 1–4 & Vở tập viết chữ Hán',
      url: '/book-list?topic=6ad954b6266c5a0002abc66e',
      description: 'Gồm sách bài học, file nghe luyện phát âm và mẫu vở ô chữ Mễ tải trực tiếp.',
      formatLabel: 'PDF + Audio · Miễn phí 0đ',
      buttonLabel: 'Tải / Mở file miễn phí ngay',
    },
    contentHtml: `<p>Nhiều ba mẹ tải hàng chục bộ tài liệu về máy rồi để đó vì không biết bộ nào hợp tuổi của con và bắt đầu đọc từ trang nào.</p>
<h2>1. Bên trong bộ tài liệu tặng kèm này gồm những gì?</h2>
<ul><li>File sách học minh họa màu dễ nhìn, chia rõ theo từng chủ đề quen thuộc.</li><li>File nghe giọng chuẩn bản ngữ để con nghe tắm ngôn ngữ mỗi tối.</li><li>Phiếu luyện viết ô chữ Mễ hướng dẫn đúng thứ tự nét.</li></ul>
<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Đừng in cả tập dày khiến bé ngợp chữ. Mỗi tuần ba mẹ chỉ cần in 4–6 trang tương ứng 5 từ vựng mới để con hoàn thành trong 10–15 phút mỗi tối.</p></div>
<h2>2. Cách dùng tài liệu hiệu quả 15 phút mỗi ngày cùng con</h2>
<table><thead><tr><th>Thời gian</th><th>Hoạt động gợi ý</th><th>Mục tiêu</th></tr></thead><tbody><tr><td>5 phút đầu</td><td>Bật file nghe và cùng con đọc nhẩm theo</td><td>Quen 4 thanh điệu tự nhiên</td></tr><tr><td>10 phút sau</td><td>Chơi ghép bộ thủ hoặc tô 1 dòng chữ Hán</td><td>Nhớ mặt chữ qua câu chuyện</td></tr></tbody></table>
<h2>3. Muốn giáo viên kiểm tra phát âm &amp; xếp lộ trình cho con?</h2>
<p>Ba mẹ có thể xem thêm tại <a href="/book-list">Kho 34 tài liệu miễn phí</a> hoặc <a href="/tu-van">nhắn cô hướng dẫn cách dùng file theo đúng độ tuổi của bé</a>.</p>`,
    faqs: [
      {
        question: 'Tải tài liệu tại Học Viện Khổng Tử Nhí có mất phí không?',
        answer: 'Hoàn toàn miễn phí 0đ. Ba mẹ chỉ cần bấm vào nút Tải ở đầu hoặc cuối bài.',
      },
      {
        question: 'Bé chưa biết chút tiếng Trung nào có dùng được bộ tài liệu này không?',
        answer: 'Có. Ba mẹ có thể chọn phần làm quen nghe – nói và vở tô nét cơ bản trước.',
      },
    ],
  },
  {
    id: 'roadmap_kids',
    name: 'Lộ trình Tiếng Trung trẻ em',
    description: 'Khung chuẩn gồm vấn đề ba mẹ gặp, lộ trình theo độ tuổi, bảng so sánh và lời khuyên.',
    category: 'tieng-trung-tre-em',
    ctaPreset: 'kids_chinese',
    suggestedTitle: 'Lộ trình học tiếng Trung cho bé [độ tuổi]: Bắt đầu đúng để con thích học',
    suggestedKeyword: 'lộ trình học tiếng trung cho bé',
    contentHtml: `<p>Nhiều ba mẹ muốn cho con làm quen tiếng Trung từ sớm nhưng băn khoăn không biết bắt đầu từ Pinyin, nghe nói hay viết chữ trước để con không bị quá tải.</p>
<h2>1. Độ tuổi này con tiếp thu tiếng Trung như thế nào?</h2>
<p>Viết 2–3 đoạn ngắn mô tả đặc điểm tâm lý và khả năng ghi nhớ âm thanh, hình ảnh của bé ở độ tuổi này.</p>
<h2>2. Lộ trình 3 giai đoạn nhẹ nhàng tại nhà & cùng giáo viên</h2>
<table><thead><tr><th>Giai đoạn</th><th>Trọng tâm học</th><th>Thời lượng gợi ý</th></tr></thead><tbody><tr><td>Giai đoạn 1</td><td>Nghe phản xạ, Pinyin &amp; 4 thanh điệu qua bài hát</td><td>15 phút mỗi ngày</td></tr><tr><td>Giai đoạn 2</td><td>Nhớ mặt chữ Hán qua 214 bộ thủ &amp; câu chuyện</td><td>2 buổi mỗi tuần</td></tr><tr><td>Giai đoạn 3</td><td>Ghép câu giao tiếp thực tế &amp; hướng tới YCT</td><td>Ôn tập đều đặn</td></tr></tbody></table>
<div data-ktn-callout="tip" class="ktn-callout ktn-callout-tip"><p><strong>Mẹo đồng hành cùng con:</strong> Ba mẹ có thể cùng con lật 5 thẻ từ vựng mỗi tối và khen ngợi ngay khi con đọc đúng thanh điệu.</p></div>
<h2>3. Những sai lầm khiến trẻ dễ chán khi mới học</h2>
<ul><li>Ép con chép chữ Hán quá sớm khi chưa hiểu ý nghĩa bộ thủ.</li><li>Đổi giáo trình liên tục khiến con mất mạch làm quen.</li></ul>
<h2>4. Ba mẹ nên chọn hình thức học nào cho con?</h2>
<p>Gợi ý rõ khi nào nên học khóa video tự học (từ 360.000đ/tháng) và khi nào nên xếp lớp tương tác cùng giáo viên. Tham khảo thêm tại <a href="/course-online">danh sách khóa học tiếng Trung</a> hoặc <a href="/tu-van">nhắn tư vấn lộ trình</a>.</p>`,
    faqs: [
      {
        question: 'Bé chưa biết tiếng Trung chút nào có theo kịp lớp không?',
        answer: 'Có. Chương trình chia đúng theo từng độ tuổi và có bước làm quen âm điệu từ con số 0.',
      },
      {
        question: 'Mỗi tuần bé cần dành bao nhiêu thời gian ôn bài?',
        answer: 'Chỉ cần 10–15 phút mỗi ngày xem video hoặc chơi trò chơi ghép chữ là đủ giữ nhịp nhớ tự nhiên.',
      },
    ],
  },
  {
    id: 'vocab_knowledge',
    name: 'Từ vựng & Kiến thức (YCT / HSK)',
    description: 'Mẫu bài chia sẻ kiến thức có bảng chữ Hán – Pinyin – Nghĩa và mẹo ghi nhớ.',
    category: 'lo-trinh-yct-hsk',
    ctaPreset: 'kids_chinese',
    suggestedTitle: 'Tổng hợp [chủ đề] tiếng Trung kèm Pinyin, nghĩa và mẹo nhớ nhanh',
    suggestedKeyword: 'học tiếng trung yct',
    contentHtml: `<p>Giới thiệu ngắn gọn chủ đề từ vựng hoặc điểm ngữ pháp này xuất hiện ở cấp độ YCT / HSK nào và ứng dụng trong giao tiếp hàng ngày.</p>
<h2>1. Bảng từ vựng cốt lõi dễ nhớ nhất</h2>
<table><thead><tr><th>Chữ Hán</th><th>Phiên âm Pinyin</th><th>Nghĩa tiếng Việt</th><th>Mẹo nhớ nhanh</th></tr></thead><tbody><tr><td>你好</td><td>nǐ hǎo</td><td>Xin chào</td><td>Dùng khi gặp thầy cô, bạn bè</td></tr><tr><td>谢谢</td><td>xiè xie</td><td>Cảm ơn</td><td>Lặp lại hai âm nhẹ nhàng</td></tr></tbody></table>
<h2>2. Mẫu câu giao tiếp áp dụng ngay</h2>
<ul><li>Câu mẫu 1 + phiên âm + dịch nghĩa.</li><li>Câu mẫu 2 + ngữ cảnh sử dụng thực tế.</li></ul>
<div data-ktn-callout="note" class="ktn-callout ktn-callout-note"><p><strong>Lưu ý phát âm:</strong> Nhắc lỗi học viên Việt hay mắc phải và cách sửa đơn giản.</p></div>
<h2>3. Cách ôn tập để nhớ lâu không cần học vẹt</h2>
<p>Hướng dẫn sử dụng bộ thẻ từ vựng và kho tài liệu tại <a href="/book-list">Kho sách &amp; học liệu miễn phí</a>.</p>`,
    faqs: [
      {
        question: 'Học thuộc bảng từ vựng này mất bao lâu?',
        answer: 'Mỗi ngày chỉ cần ôn 5–7 từ kèm ví dụ thực tế, sau 1 tuần là ghi nhớ tự nhiên.',
      },
    ],
  },
  {
    id: 'k12_tutor',
    name: 'Gia sư & Học tập lớp 1–12',
    description: 'Khung bài tư vấn phụ huynh chọn gia sư môn văn hóa K12 bám sát SGK mới.',
    category: 'gia-su-k12',
    ctaPreset: 'k12_tutor',
    suggestedTitle: 'Gia sư kèm 1:1 lớp [cấp học] môn [môn học]: Giúp con vững gốc &amp; tự tin',
    suggestedKeyword: 'gia sư kèm 1:1 lớp 1-12',
    contentHtml: `<p>Nêu rõ băn khoăn thường gặp của phụ huynh khi con chuyển cấp, mất gốc hoặc cần bám sát chương trình sách Kết nối tri thức.</p>
<h2>1. Dấu hiệu cho thấy con cần người kèm 1:1 kịp thời</h2>
<ul><li>Con ngại hỏi thầy cô trên lớp khi chưa hiểu bài.</li><li>Điểm kiểm tra giữa kỳ tụt hoặc làm bài thiếu chắc chắn.</li></ul>
<h2>2. Phương pháp kèm 1:1 tại Học Viện Khổng Tử Nhí</h2>
<p>Mô tả quy trình kiểm tra đầu vào, giáo án cá nhân hóa theo học lực và báo cáo sau từng buổi học để phụ huynh nắm rõ tiến bộ của con.</p>
<div data-ktn-callout="tip" class="ktn-callout ktn-callout-tip"><p><strong>Minh bạch từng buổi học:</strong> Phụ huynh có thể chọn học trực tiếp tại nhà (khu vực Hà Nội) hoặc học trực tuyến qua Zoom với học phí từ 115.000đ/buổi.</p></div>
<h2>3. Cách chọn lớp &amp; môn phù hợp cho con</h2>
<p>Ba mẹ có thể xem nhanh bảng môn học và đăng ký học thử tại <a href="/giao-vien/gia-su">trang Gia sư lớp 1–12</a> hoặc <a href="/tu-van">nhắn tư vấn viên</a>.</p>`,
    faqs: [
      {
        question: 'Phụ huynh có được theo dõi tình hình từng buổi học không?',
        answer: 'Có. Sau mỗi buổi học, gia sư gửi nhận xét ngắn gọn về bài đã học và phần con cần luyện thêm.',
      },
    ],
  },
  {
    id: 'news_story',
    name: 'Chia sẻ & Câu chuyện học viên',
    description: 'Mẫu bài kể câu chuyện thật của giáo viên, phụ huynh hoặc tin hoạt động học viện.',
    category: 'goc-phu-huynh',
    ctaPreset: 'free_library',
    suggestedTitle: 'Câu chuyện đồng hành cùng con: [Thông điệp chính]',
    suggestedKeyword: 'đồng hành cùng con học tiếng trung',
    contentHtml: `<p>Mở đầu bằng một tình huống thực tế gần gũi của ba mẹ hoặc cô giáo trong lớp học Khổng Tử Nhí.</p>
<h2>Điều gì tạo nên sự thay đổi của con?</h2>
<p>Kể lại quá trình con từ rụt rè sang chủ động mở lời chào hỏi và yêu thích từng buổi học.</p>
<blockquote>“Dạy chữ luôn đi cùng dạy người — khi trẻ thấy được lắng nghe và khích lệ đúng lúc, việc học ngoại ngữ trở thành niềm vui mỗi ngày.”</blockquote>
<h2>3 gợi ý nhỏ ba mẹ có thể áp dụng ngay tối nay</h2>
<ul><li>Gợi ý 1...</li><li>Gợi ý 2...</li><li>Gợi ý 3...</li></ul>`,
    faqs: [],
  },
  {
    id: 'blank',
    name: 'Trang trắng tự do',
    description: 'Bắt đầu từ trang trắng hoặc dán thẳng bài bạn đã soạn sẵn từ Word / Google Docs / AI.',
    category: 'tieng-trung-tre-em',
    ctaPreset: 'kids_chinese',
    suggestedTitle: '',
    suggestedKeyword: '',
    contentHtml: `<p></p>`,
    faqs: [],
  },
];

export const KTN_INTERNAL_LINKS = [
  { label: 'Trang chủ Học Viện Khổng Tử Nhí', href: '/' },
  { label: 'Trang Tư vấn lộ trình trực tuyến', href: '/tu-van' },
  { label: 'Kho khóa học Video Tiếng Trung (từ 360k/tháng)', href: '/course-online' },
  { label: 'Trang Gia sư Sư phạm Lớp 1–12', href: '/giao-vien/gia-su' },
  { label: 'Kho Sách SGK & Tài liệu Tiếng Trung 0đ', href: '/book-list' },
  { label: 'Trang danh sách Cẩm nang', href: '/blog' },
];

export interface AiPromptTemplate {
  id: string;
  title: string;
  subtitle: string;
  buildPrompt: (vars: {
    topic: string;
    keyword: string;
    audience: string;
    notes?: string;
  }) => string;
}

const KTN_PROMPT_FACT_SHEET = `Thông tin chuẩn xác của Học Viện Khổng Tử Nhí (chỉ dùng đúng số liệu này, tuyệt đối không tự bịa):
- Địa chỉ: 7B Ao Sen, Hà Đông, Hà Nội. Hotline / Zalo: 098 897 46 85. Chuyên viên phản hồi trong 5–15 phút giờ làm việc.
- Học phí chuẩn:
  + Khóa học Video Tiếng Trung (Trẻ em / HSK1–2 / HSK Mini): 360.000đ/tháng (gói 3 tháng: 1.080.000đ).
  + Combo 6 khóa YCT (tiểu học & THCS): 2.990.000đ.
  + Lớp Tiếng Trung người đi làm 1:1: Giao tiếp cơ bản 963.000đ; Nhập hàng / Đàm phán thương mại 1.500.000đ.
  + Gia sư Sư phạm lớp 1–12 (kèm Toán, Văn, Anh, Lý, Hóa bám sát 3 bộ sách mới Kết nối tri thức, Chân trời sáng tạo, Cánh diều): từ 115.000đ/buổi.
  + Kho 34 bộ giáo trình, file nghe và vở tập viết miễn phí 0đ: /book-list
- Đường dẫn nội bộ chuẩn dùng trong bài (chèn tự nhiên 1–2 đường dẫn dạng [Chữ hiển thị](/duong-dan)):
  + Đặt lịch kiểm tra & tư vấn 0đ: /tu-van
  + Khóa học Video cho bé: /course-online
  + Gia sư lớp 1–12: /giao-vien/gia-su
  + Kho tài liệu miễn phí 0đ: /book-list
- Ranh giới viết bài: ấm áp, thực tế, dễ đọc trên điện thoại; không hứa "100% giỏi ngay", không dùng câu sáo rỗng ("nâng tầm trải nghiệm", "giải pháp toàn diện"); chỗ nào thiếu trải nghiệm thật hãy ghi rõ [CẦN BỔ SUNG: ...].`;

const KTN_ONE_CLICK_OUTPUT_HEADER = `Định dạng xuất ở đầu bài viết (giữ nguyên đúng từng tên dòng để hệ thống tự điền 1 chạm vào các ô):
# [Tiêu đề bài viết dài 50–65 ký tự, chứa từ khóa chính]
Từ khóa chính: [ghi lại chính xác từ khóa chính]
Tiêu đề Google: [dài 50–65 ký tự, chứa từ khóa chính]
Mô tả Google: [dài 125–155 ký tự, chứa từ khóa chính và lời mời đọc tự nhiên]
Thẻ chủ đề: [3–4 cụm từ ngắn cách nhau bởi dấu phẩy]
Mô tả ảnh bìa: [1 câu ngắn mô tả ảnh thật của lớp học hoặc bộ tài liệu]
Tóm tắt nhanh: [2–3 câu trả lời thẳng câu hỏi trọng tâm dưới 55 chữ]`;

export const AI_PROMPT_TEMPLATES: AiPromptTemplate[] = [
  {
    id: 'outline',
    title: '1. Lập dàn ý chuẩn tìm kiếm Google & AI',
    subtitle: 'Dùng khi mới có chủ đề, muốn AI gợi ý sườn bài rõ ràng trước khi viết.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Bạn là biên tập viên giáo dục tại Học Viện Khổng Tử Nhí (phong cách ấm áp, chuẩn sư phạm, ngôn ngữ gần gũi với phụ huynh Việt Nam).
Hãy lập dàn ý chi tiết cho bài viết chia sẻ kiến thức:
- Chủ đề: ${topic || '[Nhập chủ đề bài viết]'}
- Từ khóa chính: ${keyword || '[Nhập từ khóa chính]'}
- Đối tượng đọc: ${audience || 'Phụ huynh có con 5–15 tuổi'}${notes?.trim() ? `\n- Ghi chú thực tế / câu chuyện lớp học muốn lồng vào: ${notes.trim()}` : ''}

Yêu cầu:
1. Gợi ý 3 tiêu đề bài viết thu hút (50–65 ký tự, chứa từ khóa chính) + 1 dòng Mô tả Google (125–155 ký tự) + 3–4 Thẻ chủ đề.
2. Viết mục "Tóm tắt nhanh:" dài 2–3 câu trả lời thẳng câu hỏi trọng tâm (rất quan trọng để Google và trợ lý AI trích dẫn).
3. Chia 4–5 đề mục lớn dạng câu hỏi tự nhiên (dùng ##), có 1 bảng so sánh và 1 trích dẫn nhận định mở đầu bằng "> **Góc chuyên gia Khổng Tử Nhí:** ...".
4. Chốt lời khuyên trước mục FAQ, cuối cùng gợi ý 3 câu Hỏi – Đáp ngắn (dạng ## Câu hỏi thường gặp).

${KTN_PROMPT_FACT_SHEET}`,
  },
  {
    id: 'full_article',
    title: '2. Viết bài hoàn chỉnh chuẩn giọng Khổng Tử Nhí (1 chạm tự điền)',
    subtitle: 'Xuất đúng khuôn chuẩn để copy dán 1 lần là tự điền sạch Tiêu đề, Mô tả Google, Từ khóa, Hộp chuyên gia & FAQ.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Hãy đóng vai chuyên gia giáo dục của Học Viện Khổng Tử Nhí, viết một bài cẩm nang hoàn chỉnh, dễ đọc cho phụ huynh bận rộn:
- Chủ đề: ${topic || '[Nhập chủ đề bài viết]'}
- Từ khóa chính: ${keyword || '[Nhập từ khóa chính]'}
- Đối tượng đọc: ${audience || 'Phụ huynh tìm lộ trình cho con'}${notes?.trim() ? `\n- Câu chuyện / kinh nghiệm thật của giáo viên bắt buộc đưa vào bài: ${notes.trim()}` : ''}

${KTN_ONE_CLICK_OUTPUT_HEADER}

Cấu trúc thân bài (~900–1.200 từ, đoạn văn ngắn 2–4 câu dễ đọc trên điện thoại, KHÔNG viết lời chào mở đầu kiểu "Dưới đây là bài viết..."):
- 4–5 đề mục lớn dùng ## (đặt theo câu hỏi phụ huynh hay tìm, có từ khóa chính tự nhiên).
- Có 1 bảng so sánh hoặc bảng lộ trình dạng Markdown rõ ràng.
- Có 1 nhận định thực tế của giáo viên viết đúng định dạng:
> **Góc chuyên gia Khổng Tử Nhí:** [Lời khuyên chuyên môn gần gũi, sát thực tế giảng dạy]
- Chèn tự nhiên 1–2 đường dẫn nội bộ của KTN (VD: [đặt lịch kiểm tra phát âm miễn phí](/tu-van)).
- Có 1 đoạn Kết bài ngắn mời phụ huynh trao đổi cùng cô giáo ĐẶT TRƯỚC mục Hỏi – Đáp.
- Cuối cùng là mục:
## Câu hỏi thường gặp
1. [Câu hỏi thực tế của phụ huynh]?
Trả lời: [2–3 câu súc tích]
(Viết 3 cặp Hỏi – Đáp).

${KTN_PROMPT_FACT_SHEET}`,
  },
  {
    id: 'gift_article',
    title: '3. Viết bài Tặng file tài liệu kéo phụ huynh về tư vấn',
    subtitle: 'Xuất đủ khuôn để dán 1 chạm giúp bài tặng PDF/sách 0đ chuyển đổi thành phụ huynh hỏi lộ trình.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Hãy đóng vai giáo viên chủ nhiệm tại Học Viện Khổng Tử Nhí, viết 1 bài giới thiệu và tặng miễn phí bộ tài liệu cho phụ huynh:
- Tên bộ tài liệu tặng: ${topic || '[VD: Trọn bộ giáo trình YCT 1–4 & Vở tập viết chữ Hán]'}
- Từ khóa chính: ${keyword || '[VD: tải giáo trình tiếng trung trẻ em miễn phí]'}
- Đối tượng: ${audience || 'Phụ huynh có con 5–14 tuổi'}${notes?.trim() ? `\n- Chi tiết thật về file / cách lớp học đang dùng: ${notes.trim()}` : ''}

${KTN_ONE_CLICK_OUTPUT_HEADER}

Cấu trúc thân bài (viết thẳng từ dòng # đầu tiên, không thêm lời chào đầu):
- ## Bên trong bộ tài liệu gồm những gì? (liệt kê cụ thể số cuốn/phần bằng gạch đầu dòng).
- ## Hướng dẫn ba mẹ dùng cùng con 15 phút mỗi ngày (kèm 1 bảng chia bước học nhẹ nhàng và 1 khối trích dẫn đúng mẫu \`> **Góc chuyên gia Khổng Tử Nhí:** ...\`).
- Chèn 1 lời mời nhẹ nhàng: [nhắn cô kiểm tra trình độ 0đ cho bé](/tu-van) hoặc [xem thêm khóa video cho bé](/course-online).
- Đoạn kết nhỏ khích lệ ba mẹ lưu file về dùng ngay, đặt TRƯỚC mục Hỏi – Đáp.
- Cuối bài là ## Câu hỏi thường gặp (3 câu hỏi: tải có mất phí không, con chưa biết gì học từ phần nào, in giấy A4 thế nào).

${KTN_PROMPT_FACT_SHEET}`,
  },
  {
    id: 'rewrite_fb',
    title: '4. Chuyển bài Facebook / ghi chú giáo viên thành bài web',
    subtitle: 'Biến bài đăng ngắn hoặc ghi chú rời rạc của thầy cô thành bài chuẩn chỉnh dán 1 chạm.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Dưới đây là ghi chú / bài đăng Facebook thô của giáo viên Học Viện Khổng Tử Nhí. Hãy biên tập lại thành bài cẩm nang hoàn chỉnh đăng website:
- Chủ đề trọng tâm: ${topic || '[Nhập chủ đề]'}
- Từ khóa chính cần chèn tự nhiên: ${keyword || '[Nhập từ khóa chính]'}
- Đối tượng đọc: ${audience || 'Phụ huynh & học viên'}

${KTN_ONE_CLICK_OUTPUT_HEADER}

Yêu cầu biên tập:
1. Giữ nguyên câu chuyện thật và tình cảm chân thành của giáo viên, bỏ từ viết tắt hoặc biểu tượng cảm xúc thừa.
2. Sắp xếp lại thành 3–4 đề mục ## rõ ràng, có 1 khối \`> **Góc chuyên gia Khổng Tử Nhí:** ...\`, chèn 1 liên kết nội bộ tới [trang tư vấn Học Viện Khổng Tử Nhí](/tu-van), chốt bài trước mục ## Câu hỏi thường gặp (2 cặp Hỏi – Đáp).

${KTN_PROMPT_FACT_SHEET}

Nội dung gốc cần biên tập:
"""
${notes?.trim() || '[DÁN BÀI ĐĂNG FACEBOOK HOẶC GHI CHÚ CỦA THẦY CÔ VÀO ĐÂY]'}
"""`,
  },
  {
    id: 'faq_meta',
    title: '5. Tạo 5 câu Hỏi – Đáp & Tóm tắt nhanh tối ưu tìm kiếm',
    subtitle: 'Dùng khi đã viết xong thân bài và muốn tăng khả năng lên đề xuất Google & AI.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Tôi đã viết xong bài về chủ đề "${topic || '[Nhập chủ đề]'}" với từ khóa chính "${keyword || '[Nhập từ khóa]'}" cho "${audience || 'phụ huynh Việt Nam'}"${notes?.trim() ? ` (ghi chú thêm: ${notes.trim()})` : ''}.
Hãy viết bổ sung theo đúng định dạng dưới đây để tôi dán nhanh vào bài viết:
Từ khóa chính: ${keyword || '[Từ khóa chính]'}
Tiêu đề Google: [50–65 ký tự chứa từ khóa chính]
Mô tả Google: [125–155 ký tự chứa từ khóa chính]
Thẻ chủ đề: [3–4 thẻ cách nhau bởi dấu phẩy]
Tóm tắt nhanh: [2–3 câu trả lời thẳng vào câu hỏi chính dưới 50 chữ]

## Câu hỏi thường gặp
1. [Câu hỏi 1 đúng kiểu phụ huynh hay hỏi ChatGPT/Google]?
Trả lời: [2–3 câu súc tích]
(Viết đủ 5 cặp Hỏi – Đáp, không hứa 100% giỏi ngay, không viết quá đà).`,
  },
  {
    id: 'scoped_html_design',
    title: '6. Tạo file .html trình bày đẹp (tự tương thích KTN)',
    subtitle: 'Để ChatGPT / Claude xuất bài HTML có bảng biểu, hộp nổi bật đẹp mà không lỗi khi đẩy lên KTN.',
    buildPrompt: ({ topic, keyword, audience, notes }) =>
      `Hãy tạo 1 tệp HTML hoàn chỉnh (.html) trình bày bài viết chuyên nghiệp cho Học Viện Khổng Tử Nhí:
- Chủ đề: ${topic || '[VD: Bảng học phí & Lộ trình Tiếng Trung trẻ em 2026]'}
- Từ khóa chính: ${keyword || '[VD: học phí tiếng trung trẻ em]'}
- Đối tượng đọc: ${audience || 'Phụ huynh có con 4–18 tuổi'}${notes?.trim() ? `\n- Nội dung đặc biệt cần đưa vào: ${notes.trim()}` : ''}

QUY TẮC KỸ THUẬT BẮT BUỘC (để tương thích 100% với website khongtunhi.com):
1. Toàn bộ CSS viết trong 1 thẻ <style> ở <head>, chỉ dùng class riêng bắt đầu bằng \`.bai-\` (KHÔNG dùng Tailwind CDN, KHÔNG chèn Bootstrap, KHÔNG chèn thẻ <script> trừ JSON-LD FAQPage).
2. Giao diện nền trắng tinh gọn (#FFFFFF / #F9FAFB), viền mảnh (#E5E7EB), chữ đen xám (#111827), tối đa 1 màu nhấn đỏ (#B91C1C). Thiết kế Mobile-first: bảng luôn bọc trong \`<div style="overflow-x:auto">\` và ảnh có \`max-width:100%;height:auto\` để không tràn màn hình điện thoại 390px.
3. Khai báo đủ \`<title>\`, \`<meta name="description" ...>\`, \`<meta name="keywords" ...>\` và đúng 1 thẻ \`<h1>\` làm tiêu đề bài, các mục chính dùng \`<h2>\` và \`<h3>\`.
4. Bao toàn bộ phần thân bài bên trong cặp thẻ \`<article>...</article>\`, có chèn link dẫn về \`/tu-van\` và \`/course-online\`. Không dùng \`position: fixed\`.

${KTN_PROMPT_FACT_SHEET}`,
  },
];
