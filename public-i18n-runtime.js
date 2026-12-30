/**
 * Little Kongzi Academy (Học Viện Khổng Tử Nhí) — Public Web i18n Runtime & Dictionary
 * Single Source of Truth for VI <-> EN across:
 *   - Homepage (/ <-> /en) & prepared_section_html.json
 *   - Home Demo Modal, Video Library, Free Library
 *   - izTeach native bridge (/course-online, /book-list)
 * Syncs with Student Portal V2 via localStorage['ktn_app_lang'] + cookie 'ktn_lang'.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'ktn_app_lang';
  var COOKIE_NAME = 'ktn_lang';
  var BANNER_RE =
    /(banner_(?:wide|mobile)_[1-4]|banner_remake_2_tam_nhin_su_menh|banner_remake_3_gia_tri_cot_loi|banner_mobile_tam_nhin|banner_mobile_gia_tri|course_mam_non|course_tieu_hoc|course_vip_dao_nhan_tam|course_thieu_nien|1793019372729-hsk1_gemini_thumb|1796777912856-hsk3_gemini_thumb|4769ee75ae34-mini-1-bai-1)(?:_en)?(\.(?:jpg|png))(?=$|[?#])/i;

  var store = (window.__KTN_I18N_STORE__ = window.__KTN_I18N_STORE__ || {
    text: typeof WeakMap === 'function' ? new WeakMap() : null,
    html: typeof WeakMap === 'function' ? new WeakMap() : null,
    attr: typeof WeakMap === 'function' ? new WeakMap() : null,
  });
  var origTextMap = store.text;
  var origHtmlMap = store.html;
  var origAttrMap = store.attr;
  var ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'alt', 'aria-label'];
  var PHRASING_INLINE_TAGS = { SPAN: 1, B: 1, STRONG: 1, EM: 1, BR: 1, SMALL: 1, U: 1, MARK: 1 };

  var currentScriptSrc = '';
  try {
    currentScriptSrc = (document.currentScript && document.currentScript.src) || '';
  } catch (e) {}
  var isIzTeachBridge = currentScriptSrc.indexOf('bridge=izteach') !== -1;

  function normText(s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function readCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) {
      return '';
    }
  }

  function writeCookie(lang) {
    try {
      document.cookie = COOKIE_NAME + '=' + lang + '; path=/; max-age=31536000; SameSite=Lax';
    } catch (e) {}
  }

  function persistLang(lang) {
    var clean = lang === 'en' ? 'en' : 'vi';
    try {
      if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, clean);
    } catch (e) {}
    writeCookie(clean);
    if (document.documentElement) {
      document.documentElement.lang = clean;
    }
    return clean;
  }

  function resolveInitialLang() {
    var path = (window.location && window.location.pathname) || '/';
    if (/^\/en(?:\/|$)/i.test(path)) {
      return persistLang('en');
    }
    try {
      var sp = new URLSearchParams(window.location.search || '');
      var qLang = (sp.get('lang') || '').toLowerCase();
      if (qLang === 'en' || qLang === 'vi') {
        return persistLang(qLang);
      }
    } catch (e) {}
    if (window.__KTN_INITIAL_LANG__ === 'en' || window.__KTN_INITIAL_LANG__ === 'vi') {
      return persistLang(window.__KTN_INITIAL_LANG__);
    }
    if (document.documentElement) {
      document.documentElement.lang = 'vi';
    }
    return 'vi';
  }

  // Exact normalized dictionary: Vietnamese -> English
  var DICT = {
    // Document & Brand & Header
    'Học Viện Khổng Tử Nhí - Tiếng Trung Cho Trẻ Em 4–18 Tuổi':
      'Little Kongzi Academy — Chinese for Kids Ages 4–18 & Character Education',
    'Học Viện Khổng Tử Nhí - Tiếng Trung Cho Trẻ Em 5-17 Tuổi':
      'Little Kongzi Academy — Chinese for Kids Ages 4–18 & Character Education',
    'Học Viện Khổng Tử Nhí': 'Little Kongzi Academy',
    '- Tiếng Trung Cho Trẻ Em 4–18 Tuổi Chuẩn Sư Phạm Hà Đông Hà Nội':
      '— Chinese for Kids Ages 4–18 · Confucian Character Education',
    'Logo Học Viện Khổng Tử Nhí - Tiếng Trung Cho Trẻ Em':
      'Little Kongzi Academy Logo — Chinese for Kids',
    'Khóa Tiếng Trung': 'Chinese Courses',
    'Gia sư 1:1 (Lớp 1→12)': '1:1 Tutoring (Grades 1–12)',
    'Video Bài Giảng': 'Video Lessons',
    'Tài Liệu 0Đ': 'Free Library',
    'Tài liệu miễn phí': 'Free Resources',
    'Cẩm Nang': 'Study Blog',
    '📒 Sổ Liên Lạc': '📒 Student Portal',
    'Sổ Liên Lạc': 'Student Portal',
    'HỌC THỬ 0Đ': 'FREE TRIAL',
    'Tư vấn trực tuyến': 'Live Support',
    'Đăng nhập Cổng Học Viên & Xem Video Bài Giảng':
      'Sign in to Student Portal & Watch Video Lessons',
    'Khóa Tiếng Trung (4–18 tuổi)': 'Chinese Courses (Ages 4–18)',
    'Tiểu học · THCS · THPT · Toán, Văn, Anh, Lý, Hóa':
      'Primary · Middle · High School · Math, Literature, English, Physics, Chemistry (VN)',
    'Kho Video Bài Giảng': 'Video Lesson Library',
    'Kho Sách & Tài Liệu 0Đ': 'Free Books & Worksheets',
    'Gọi Hotline': 'Call Hotline',
    'ĐĂNG KÝ HỌC THỬ 0Đ (TẶNG 1 BUỔI)': 'BOOK FREE TRIAL (1 FREE LIVE SESSION)',
    'Ươm Mầm Hán Ngữ — Rèn Dũa Nhân Cách Cho Bé 4–18 Tuổi':
      'Nurture Chinese · Cultivate Character for Kids Ages 4–18',
    'Giáo Dục Không Chỉ Dạy Chữ — Mà Dạy Cách Làm Người':
      'Education Beyond Characters — Teaching How to Live with Virtue',
    'Cam Kết Chuẩn Đầu Ra YCT 1–4 & HSK 1–4 Quốc Tế':
      'Guaranteed International YCT 1–4 & HSK 1–4 Outcomes',
    'Tặng Bộ Giáo Trình Bản Quyền & 1 Buổi Học Thử 0Đ':
      'Complimentary Official Curriculum & 1 Free Trial Session',

    // Demo strip & Demo Modal
    'Xem Demo Góc Học Tập': 'Preview Student Study Hub',
    'Xem trước trải nghiệm học thực tế của con:': "Preview your child's real learning experience:",
    'Xem Demo Lớp Zoom': 'Watch Live Zoom Demo',
    'Xem Demo Khóa Web': 'Watch Web Course Demo',
    'Xem Demo Trải Nghiệm': 'Experience Demo Preview',
    'Xem Demo · Khóa Web': 'Demo Preview · Web Course',
    'Xem Demo · Lớp Zoom': 'Demo Preview · Live Zoom Class',
    'Lớp Zoom': 'Zoom Class',
    'Khóa Web': 'Web Course',
    'Máy tính': 'Desktop',
    'Điện thoại': 'Mobile',
    '① Lớp Zoom & Sổ liên lạc': '① Live Zoom & Portal',
    '① Bài giảng & Cô kèm': '① Video Lessons & Teacher Feedback',
    '② Tự luyện & Trò chơi': '② Practice & Games',
    '🎁 Đăng ký học thử 0đ': '🎁 Book a Free Trial',
    '💬 Nhắn tư vấn chọn gói': '💬 Chat with an Advisor',
    'Đóng hộp xem thử': 'Close demo preview',
    'Chọn hình thức học': 'Choose learning format',
    'Chọn giao diện xem': 'Choose device view',
    'Chọn ngôn ngữ video': 'Choose video language',
    'Nhảy nhanh theo phần': 'Jump to chapter',

    // Spotlight & Reels
    'Học Viên Khổng Tử Nhí': 'Little Kongzi Students',
    'Tự Tin Nói Tiếng Trung': 'Speaking Chinese with Confidence',
    'Video trước': 'Previous video',
    'Video tiếp theo': 'Next video',
    'Song Ngữ': 'Bilingual',
    'Phản xạ song ngữ': 'Bilingual fluency',
    'Đạo Nho & Giao tiếp': 'Confucian Etiquette & Speaking',
    'Phát âm chuẩn': 'Native-like pronunciation',
    'Phong thái Cổ phong': 'Classical Poise',
    'Lớp trực tuyến 1:4': '1:4 Live Class',
    'Khóa Thiếu Niên': 'Teen Track',
    'Cảm nhận phụ huynh': 'Parent Testimonial',
    'Bé Đắc Hanh': 'Dac Hanh',
    'Thuyết trình song ngữ tự tin': 'Confident bilingual presentation',
    'Thuyết trình song ngữ Trung – Việt tự nhiên': 'Natural bilingual Chinese presentation',
    'Bé Đắc Hanh thuyết trình tiếng Trung': 'Dac Hanh presenting in Chinese',
    'Bé Lê Hoàng Ngân': 'Le Hoang Ngan',
    'Bái lễ Đạo Nho & Giao tiếp tự tin': 'Confucian greeting ritual & confident speaking',
    'Bái lễ Đạo Nho & giao tiếp tiếng Trung tự tin': 'Confucian etiquette & confident Chinese speaking',
    'Bé Lê Hoàng Ngân — Bái Lễ Đạo Nho & Tự Tin Nói Tiếng Trung':
      'Le Hoang Ngan — Confucian Greeting & Confident Chinese Speaking',
    'Video học viên nhí Lê Hoàng Ngân': 'Student video: Le Hoang Ngan',
    'Bé An Mẫn': 'An Man',
    'Phản xạ tiếng Trung lưu loát': 'Fluent Chinese speaking reflexes',
    'Tự tin phát âm tiếng Trung chuẩn bản ngữ 1:4': 'Confident Beijing pronunciation in 1:4 class',
    'Bé An Mẫn tự tin nói tiếng Trung': 'An Man speaking Chinese confidently',
    'Cổ Phong': 'Classical Style',
    'Bé Thanh Như': 'Thanh Nhu',
    'Ngữ điệu chuẩn âm điệu Bắc Kinh': 'Authentic Beijing tones & rhythm',
    'Thuyết trình tiếng Trung phong cách cổ phong': 'Classical-style Chinese speech',
    'Bé Thanh Như học viên Khổng Tử Nhí': 'Student Thanh Nhu at Little Kongzi Academy',
    'Lớp Live 1:4': 'Live 1:4 Class',
    'Bé Bảo Châu': 'Bao Chau',
    'Giờ học trực tuyến 1:4 cùng cô': 'Live 1:4 interactive lesson with teacher',
    'Giờ học trực tuyến 1:4 tương tác cùng cô giáo': 'Live 1:4 interactive class with teacher',
    'Bé Bảo Châu trong giờ học trực tuyến 1:4 tại Khổng Tử Nhí':
      'Bao Chau in her 1:4 live online class at Little Kongzi Academy',
    'Thiếu Niên': 'Juniors / Teens',
    'Bạn Phương Uyên': 'Phuong Uyen',
    'Thuyết trình ước mơ làm bác sĩ': 'Speech on dreaming of becoming a doctor',
    'Thuyết trình tiếng Trung về ước mơ làm bác sĩ': 'Chinese presentation about becoming a doctor',
    'Học viên Phương Uyên thuyết trình tiếng Trung ước mơ làm bác sĩ':
      'Student Phuong Uyen presenting her dream of becoming a doctor in Chinese',
    'Mẹ & Bé Nhã Uyên': 'Nha Uyen & Mom',
    'Chia sẻ thực tế về phương pháp dạy tại học viện':
      'Real parent reflections on our teaching approach',
    '10 tuổi · Bắc Ninh': 'Age 10 · Bac Ninh',
    '8 tuổi': 'Age 8',
    '6 tuổi': 'Age 6',
    '9 tuổi': 'Age 9',
    '13 tuổi': 'Age 13',
    'Phụ huynh': 'Parent',
    'Hoàng Ngân · 3.8K views': 'Hoang Ngan · 3.8K views',
    'Kho Video Reels': 'Reels Video Library',
    'Xem thêm phần trình bày của các bạn khác': 'Watch more real student presentations',
    'Kho 60+ clip thực tế các bé 4–18 tuổi': '60+ real clips of students ages 4–18',
    'Khám phá ngay': 'Explore Now',
    '60+ Video Facebook Reels': '60+ Real Student Clips',
    'Thư Viện Thực Tế (7 Video)': 'Real Student Showcase (7 Videos)',
    'Video Học Viên Nói Tiếng Trung': 'Students Speaking Chinese',
    'Đang phát': 'Now Playing',
    'Cam kết phản xạ sau 12 buổi kèm 1:4': 'Speaking confidence after 12 small-group sessions',
    'Đăng Ký Học Thử 0đ Cho Bé': 'Book a Free Trial for Your Child',
    'Trình duyệt không hỗ trợ phát file video này.': 'Your browser does not support playing this video.',
    'Trước': 'Prev',
    'Tiếp': 'Next',
    'Đóng': 'Close',
    'Đóng popup': 'Close popup',

    // Stats strip
    '+ Năm': '+ Years',
    'Đào tạo chuyên sâu': 'Specialized Teaching',
    'Học viên thiếu nhi': 'Young Learners',
    'Phụ huynh theo dõi': 'Parent Community',
    'Từ': 'From',
    'k/buổi': 'k VND/session',
    'Tặng 1 buổi học thử 0đ': 'Includes 1 Free Trial Class',

    // 4 Featured Courses + Real Live Class Showcase
    '4 Khóa Học Tiêu Biểu Cho Bé': '4 Signature Programs for Kids & Teens',
    'Học trực tiếp cùng Thạc sĩ Sư phạm · Kèm sát khẩu hình 1-1 ·':
      'Taught live by Masters of Pedagogy · 1-on-1 pronunciation coaching ·',
    'Cam kết chuẩn đầu ra YCT & HSK': 'Guaranteed YCT & HSK outcomes',
    '5–6t': 'Ages 5–6',
    'Pinyin & Phản Xạ': 'Pinyin & Speaking',
    'Từ 125k': 'From 125k VND',
    '/b': '/session',
    'Khóa Mầm Non (5–6 Tuổi)': 'Preschool Program (Ages 5–6)',
    'Khóa Học Tiếng Trung Mầm Non 5-6 Tuổi': 'Preschool Chinese Course (Ages 5–6)',
    'Đồng dao, thẻ tranh Pinyin & phản xạ nghe nói tự nhiên':
      'Chinese rhymes, Pinyin picture cards & natural listening-speaking',
    'Tặng 1b học thử': '1 Free Trial Class',
    'Xem Lộ Trình': 'View Roadmap',
    '7–11t': 'Ages 7–11',
    'Chuẩn YCT 1–4': 'YCT 1–4 Track',
    'Khóa Tiểu Học (7–11 Tuổi)': 'Primary Program (Ages 7–11)',
    'Khóa Học Tiếng Trung Tiểu Học 7-11 Tuổi': 'Primary Chinese Course (Ages 7–11)',
    'Chiết tự chữ Hán, phản xạ tự nhiên chuẩn Bắc Kinh':
      'Pictographic Hanzi decoding & natural Beijing-accent fluency',
    '👑 HOT VIP': '👑 VIP TRACK',
    '25 Buổi': '25 Sessions',
    '100% Bản Xứ & Đạo Nho': '100% Native + Confucian Ethics',
    'Gói Đạo Nhân Tâm VIP (25B)': 'Virtuous Heart VIP (25S)',
    'Gói Đạo Nhân Tâm VIP 25 Buổi': 'Virtuous Heart VIP Package (25 Sessions)',
    'Bồi đắp nhân cách & đạo hiếu Khổng Tử':
      'Cultivating Confucian character, filial piety & native fluency',
    'Chỉ 3 lớp/tháng': '3 classes/mo',
    'Xem Lộ Trình VIP': 'VIP Roadmap',
    '12–17t': 'Ages 12–17',
    'Chuẩn HSK 3–4': 'HSK 3–4 Track',
    'Từ 135k': 'From 135k VND',
    'Khóa Thiếu Niên (12–17 Tuổi)': 'Junior & Teen (Ages 12–17)',
    'Khóa Học Tiếng Trung Thiếu Niên 12-17 Tuổi': 'Junior & Teen Chinese Course (Ages 12–17)',
    'Ngữ pháp học thuật, luyện đề thi thử HSK':
      'Academic grammar, essay writing & official HSK mock exams',
    'Trực tuyến qua Zoom': 'Live via Zoom',
    'Từ 125k/buổi': '125k VND/class',
    'Độ tuổi 5–6': 'Ages 5–6',
    'Phản xạ nghe nói qua đồng dao, thẻ tranh Pinyin & trò chơi tương tác vui nhộn.':
      'Natural listening and speaking through rhymes, Pinyin picture cards & playful games.',
    'Tặng 1 buổi học thử': '1 Free Trial Class',
    'Độ tuổi 7–11': 'Ages 7–11',
    'Nhớ chữ qua chiết tự tượng hình & phản xạ tự nhiên chuẩn Bắc Kinh.':
      'Remember Hanzi effortlessly through pictographic stories & Beijing-standard pronunciation.',
    '100% Bản Xứ + Trợ Giảng': '100% Native + TA',
    '25 Buổi Tinh Hoa': '25 VIP Sessions',
    'Gói VIP Đặc Quyền': 'Exclusive VIP',
    'Sĩ Số 6–8 Bé': '6–8 Kids/Class',
    'Thầy cô bản xứ Bắc Kinh & Đạo Nho, bồi đắp nhân cách và đạo hiếu.':
      'Native Beijing teachers & Confucian character coaching to build virtue and confidence.',
    'Từ 135k/buổi': '135k VND/class',
    'Độ tuổi 12–17': 'Ages 12–17',
    'Ngữ pháp học thuật, kỹ năng viết luận & luyện đề thi thử HSK máy tính.':
      'Academic grammar, structured essay writing & computer-based HSK mock tests.',

    // K12 brief band (kept concise, links to Vietnamese K12 page)
    'Gia sư 1:1 (Lớp 1→12):': '1:1 Academic Tutoring (Grades 1–12):',
    'Tiểu học · THCS · THPT · Toán, Văn, Anh, Lý, Hóa · Từ':
      'Primary · Middle · High School (Vietnamese curriculum) · From',
    '115k/buổi': '115k VND/session',
    '· Học thử 0đ': '· Free Trial',
    'Tiểu học (1–5)': 'Primary (1–5)',
    'THCS (6–9)': 'Middle (6–9)',
    'THPT (10–12)': 'High School (10–12)',
    'Xem chi tiết': 'Learn More',

    // Live Class Showcase
    'Lớp Trực Tuyến Thật': 'Real Live Classes',
    '🎯 Sửa khẩu hình trực tiếp': '🎯 Live pronunciation coaching',
    '📚 Ngữ âm toàn diện': '📚 Complete phonetics review',
    '🏠 Học tại nhà tiện lợi': '🏠 Convenient study from home',
    'Khẩu hình 1-1': '1-on-1 Coaching',
    'Tổng kết bài': 'Lesson Summary',
    'Góc học tập': 'Study Space',
    'Lớp học tương tác sửa khẩu hình': 'Interactive pronunciation coaching class',
    'Tổng kết thanh mẫu vận mẫu': 'Initials & finals phonetics summary',
    'Bé học tại nhà qua laptop': 'Young learner studying at home on laptop',
    'TRỰC TUYẾN 2 CHIỀU QUA ZOOM / VOOV': '2-WAY INTERACTIVE LIVE VIA ZOOM / VOOV',
    'Dạy Trực Tiếp Thật 100%': '100% Real Live Teaching',
    'Không Dùng Video Thu Sẵn': 'Never Pre-Recorded in Live Classes',
    'Mỗi buổi học là một phiên tương tác hai chiều liên tục. Thạc sĩ Sư phạm theo sát từng giây, quan sát và nắn chỉnh răng – môi – lưỡi để bé phát âm chuẩn bản xứ ngay từ buổi đầu.':
      'Every live session is continuous two-way interaction. Our Masters of Pedagogy observe and coach mouth, lip, and tongue posture in real time for authentic pronunciation from Day 1.',
    'Nắn chỉnh khẩu hình:': 'Pronunciation coaching:',
    'Sửa trực tiếp từng âm khó b, p, d, t, zh, ch, sh.':
      'Real-time correction for tricky sounds like b, p, d, t, zh, ch, sh.',
    'Cam kết chuẩn đầu ra:': 'Outcome guarantee:',
    'Bảo chứng bằng hợp đồng đào tạo YCT & HSK.':
      'Backed by an official YCT & HSK training commitment.',
    'ĐĂNG KÝ HỌC THỬ 1 BUỔI 0Đ & TEST KHẨU HÌNH':
      'BOOK 1 FREE LIVE TRIAL & PRONUNCIATION CHECK',
    'Miễn phí 100% · Nhận kết quả đánh giá trong ngày':
      'Free trial session · Same-day pronunciation assessment',

    // Video Demo Section & Modals
    'Trải nghiệm học tập thực tế': 'Real Self-Paced Learning Experience',
    'Kho bài giảng Demo & Đăng ký Khóa học': 'Demo Video Lessons & Course Enrollment',
    'Khám phá video bài giảng học thử thực tế của từng khóa học. Chọn khóa học phù hợp, đăng ký để lại số điện thoại — thầy/cô Học Viện Khổng Tử Nhí sẽ liên hệ tư vấn và kích hoạt tài khoản học tập cho con ngay.':
      'Explore 90-second previews from our real video courses. Pick the right program and leave your contact details — our academic team will follow up within 5–15 minutes (business hours) to activate access.',
    'Xem Demo trải nghiệm Khóa Web': 'Watch Web Course Demo',
    'Xem Demo trải nghiệm Lớp Zoom': 'Watch Live Zoom Class Demo',
    'Tầm Nhìn & Sứ Mệnh Giáo Dục': 'Educational Vision & Mission',
    'Hán ngữ chuẩn YCT/HSK quốc tế kết hợp Đạo Nho tinh hoa rèn người.':
      'International YCT/HSK Chinese integrated with Confucian character education.',
    '5 Giá Trị Cốt Lõi Khổng Tử Nhí': 'Little Kongzi 5 Core Values',
    'Đạo Đức · Tự Tin · Sáng Tạo · Kiên Trì · Tri Thức vững bền.':
      'Virtue · Confidence · Creativity · Perseverance · Lasting Knowledge.',
    'Đã là học viên của Học Viện Khổng Tử Nhí?': 'Already a Little Kongzi Academy student?',
    'Đăng Nhập Học Viên': 'Student Sign In',
    'Kích hoạt mã': 'Activate Code',
    'HSK · Khởi đầu toàn diện': 'HSK · Complete Foundation',
    'Mọi lứa tuổi (Học sinh & Người lớn)': 'All Ages (Teens & Adults)',
    'Khóa học Tiêu Chuẩn New HSK 1 (3.0)': 'Standard New HSK 1 (3.0) Course',
    '15 bài giảng chuẩn New HSK 3.0, phát âm chuẩn Pinyin, trọn bộ 5 sách PDF & 127 file nghe chất lượng cao.':
      '15 structured New HSK 3.0 video lessons, clear Pinyin phonetics, 5 PDF books & 127 high-quality audio tracks.',
    'Xem Demo': 'Watch Demo',
    'Xem video demo học thử': 'Watch 90s lesson preview',
    '⚡ Đăng ký học': '⚡ Enroll Now',
    'Tiếng Trung vỡ lòng': 'Beginner Chinese for Kids',
    'Dành cho bé 4 – 6 tuổi': 'For Kids Ages 4–6 (Best from Age 5)',
    'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 4 – 6 tuổi)':
      'Little Kids Chinese Mini 1 (Ages 4–6)',
    'Làm quen tiếng Trung vỡ lòng qua hình ảnh trực quan, bài đồng dao và từ vựng chủ đề gần gũi.':
      'Playful first steps into Mandarin with colorful visuals, rhymes, and everyday kids vocabulary.',
    'Xem Video Demo Bài Giảng (Học thử 90s)': 'Lesson Video Demo (90s Preview)',
    'Đã hết thời gian học thử': '90-second preview ended',
    'Đã hết thời gian học thử 1 phút 30 giây. Đăng ký khóa học để mở khóa toàn bộ bài giảng!':
      'Your 90-second preview has ended. Enroll in the course to unlock all lessons!',
    '⚡ Đăng ký khóa học ngay': '⚡ Enroll Now',
    '💡 Đang xem bản học thử 90 giây của bài giảng thực tế. Đăng ký để mở khóa trọn bộ khóa học, tài liệu PDF và bài tập về nhà!':
      '💡 You are watching a 90-second preview of a real lesson. Enroll to unlock the full video course, PDF textbooks, and teacher-graded homework!',
    '⚡ Đăng ký khóa này ngay': '⚡ Enroll in This Course',
    'Đăng ký Khóa học & Kích hoạt Tài khoản': 'Course Enrollment & Account Activation',
    'Thầy/cô sẽ liên hệ qua Số điện thoại để tư vấn và gửi tài khoản học cho bé':
      'Our advisors will contact you within 5–15 minutes (business hours) to consult and activate access.',
    'Họ và tên học viên (bé)': "Student's Full Name",
    'VD: Bé Nguyễn Minh Khang': 'e.g. Minh Khang Nguyen',
    'Họ và tên phụ huynh': "Parent's Full Name",
    'VD: Mẹ Thu Hà / Bố Minh Đức': 'e.g. Thu Ha / Minh Duc',
    'Số điện thoại / Zalo phụ huynh': 'Parent Phone Number',
    'VD: 0912345678 (Dùng để xác nhận và kích hoạt)': 'e.g. 0912345678 (For confirmation & activation)',
    'Email nhận tài khoản học tập': 'Email for Study Account',
    'Khóa học đăng ký': 'Selected Course',
    'Độ tuổi của con hoặc lời nhắn cho giáo viên': "Child's age or notes for the teacher",
    'VD: Bé 7 tuổi chưa từng học tiếng Trung...': 'e.g. 7 years old, complete beginner...',
    'Gửi Đăng Ký & Nhận Tư Vấn Ngay': 'Submit Enrollment & Get Advice',
    'Đăng ký thành công!': 'Enrollment Submitted!',
    'Hoàn tất': 'Done',

    // Philosophy section
    'Tầm Nhìn & Sứ Mệnh - Học Viện Khổng Tử Nhí': 'Vision & Mission — Little Kongzi Academy',
    '5 Giá Trị Cốt Lõi - Học Viện Khổng Tử Nhí': '5 Core Values — Little Kongzi Academy',
    'Banner trước': 'Previous banner',
    'Banner kế tiếp': 'Next banner',

    // Teachers section
    '100% Cử Nhân & Thạc Sĩ Sư Phạm Hán Ngữ': '100% B.A. & M.A. Graduates in Chinese Pedagogy',
    'Đội Ngũ Giảng Viên': 'Teaching Faculty',
    'Tâm Huyết & Chuẩn Mực': 'Dedicated & Certified',
    'Thấu hiểu tâm lý trẻ thơ · Phát âm chuẩn Bắc Kinh · Dạy chữ Hán đi đôi với rèn nhân cách Đạo Nho':
      'Child-centered pedagogy · Authentic Beijing accent · Teaching Hanzi alongside Confucian values',
    'Giám Đốc Đào Tạo': 'Academic Director',
    'ThS. Vũ Thị Ngọc Huyền': 'M.A. Vu Thi Ngoc Huyen',
    'ThS. ĐH Giáo dục – ĐH Quốc gia Hà Nội': 'M.A., University of Education — VNU Hanoi',
    '10+ Năm': '10+ Years',
    'nghiên cứu Hán ngữ & tâm lý trẻ nhỏ': 'in Chinese pedagogy & child psychology',
    'Tác giả giáo trình:': 'Curriculum Author:',
    'Mẹ và Bé Vui Học Tiếng Trung': 'Mom & Child Fun Chinese Learning',
    'Chủ nhiệm & cố vấn': 'Head Advisor for',
    'Gói VIP Đạo Nhân Tâm': 'Virtuous Heart VIP Track',
    '“Mỗi buổi học là một hạt mầm lễ nghĩa. Học tiếng Trung để mở rộng tương lai, học Đạo Nho để con tự giác và hiếu thuận.”':
      '"Every lesson plants a seed of courtesy and respect. Learn Chinese to open doors to the future, and learn Confucian values to grow independent and filial."',
    'Gói VIP 1:1 & Cố vấn': 'VIP 1:1 & Academic Advisor',
    '100% Tin chọn': '100% Trusted',
    'Chuyên Gia Ngữ Âm': 'Phonetics Specialist',
    'Cô Kim Ngân': 'Ms. Kim Ngan',
    'Cử nhân Sư phạm · ĐH Ngoại Ngữ ĐHQGHN': 'B.A. in Pedagogy · ULIS — VNU Hanoi',
    'HSK 6 Cao Cấp (278/300)': 'HSK 6 Advanced (278/300)',
    '5+ Năm KN': '5+ Years Exp.',
    'Phát âm chuẩn giọng phát thanh viên Bắc Kinh': 'Broadcast-standard Beijing pronunciation',
    'Phương pháp vui nhộn, uốn nắn khẩu hình 1:4': 'Playful 1:4 mouth-shape pronunciation coaching',
    '“Kiên nhẫn và đồng hành cùng cảm xúc của trẻ. Khi con yêu thích giờ học, việc ghi nhớ Hán tự sẽ đến một cách tự nhiên nhất.”':
      '"Patience and emotional connection come first. When children love class time, remembering Chinese characters happens naturally."',
    'Khóa Tiểu Học (7–11t)': 'Primary Track (Ages 7–11)',
    'Chuẩn âm YCT': 'YCT Pronunciation Standard',
    'Luyện Thi YCT & HSK': 'YCT & HSK Exam Coach',
    'Cô Tố Như': 'Ms. To Nhu',
    'Cử nhân Sư phạm Hán Ngữ chính quy': 'B.A. in Chinese Language Education',
    'HSK 6 Xuất Sắc (285/300)': 'HSK 6 Distinction (285/300)',
    '6+ Năm KN': '6+ Years Exp.',
    '98% học sinh đỗ HSK 3–4 điểm cao ngay lần 1': '98% of exam students pass HSK 3–4 with high scores',
    'Định hướng du học & thi chuyên ngoại ngữ': 'Scholarship & specialized language exam mentoring',
    '“Kỷ luật tạo nên bản lĩnh. Thầy cô trao cho các con phương pháp tư duy ngữ pháp sắc bén để tự tin chinh phục mọi kỳ thi quốc tế.”':
      '"Discipline builds confidence. We equip teens with clear grammar frameworks to conquer international proficiency exams."',
    'Khóa Thiếu Niên (12–17t)': 'Teen Track (Ages 12–17)',
    'Cam kết đầu ra': 'Outcome Commitment',
    // Mobile teacher cards
    'ThS. Huyền': 'M.A. Huyen',
    'Giám Đốc': 'Director',
    'Tiểu Học': 'Primary',
    'HSK Thiếu Niên': 'Teen HSK',
    '10+ Năm KN': '10+ Yrs Exp',
    'Gói VIP 1:1': 'VIP 1:1 Track',
    'Nhà Sáng Lập & Giám Đốc': 'Founder & Academic Director',
    'ThS. ĐH Giáo dục – ĐH Quốc gia HN': 'M.A., University of Education — VNU Hanoi',
    'Cố vấn chuyên môn toàn diện cho Học viện': 'Chief academic advisor across all programs',
    '“Dạy tiếng Trung mở rộng tương lai, rèn Đạo Nho để con tự giác & hiếu thuận.”':
      '"Teach Chinese to expand horizons, cultivate Confucian virtue for independence & respect."',
    'HSK 6 (278đ)': 'HSK 6 (278/300)',
    'Tiểu Học 7–11t': 'Primary 7–11',
    'Chuyên Gia Ngữ Âm Thiếu Nhi': 'Kids Phonetics Specialist',
    'Cử nhân Sư phạm · ĐH Ngoại Ngữ': 'B.A. in Pedagogy · ULIS VNU',
    'Phát âm chuẩn phát thanh viên': 'Broadcast-standard Beijing accent',
    'Sửa khẩu hình 1:4 kiên nhẫn, gần gũi với trẻ': 'Patient 1:4 mouth-shape coaching for kids',
    '“Khi con hào hứng trong giờ học, việc ghi nhớ chữ Hán sẽ đến tự nhiên.”':
      '"When kids feel excited in class, Hanzi retention flows naturally."',
    '“Khi con hào hứng trong giờ học, việc ghi nhớ chữ Hán sẽ đến tự nhiên nhất.”':
      '"When children enjoy class, remembering Hanzi comes naturally."',
    'HSK 6 (285đ)': 'HSK 6 (285/300)',
    'Thiếu Niên 12–17t': 'Teens 12–17',
    'Chuyên Gia Luyện Thi YCT/HSK': 'YCT & HSK Exam Specialist',
    '98% học sinh đạt điểm YCT/HSK xuất sắc': '98% achieve top YCT/HSK scores',
    'Chiến thuật ngữ pháp sắc bén, săn học bổng': 'Sharp grammar strategy & scholarship prep',
    '“Kỷ luật tạo nên bản lĩnh. Giúp các con tự tin bứt phá mọi kỳ thi.”':
      '"Discipline builds mastery — helping teens excel in every exam."',
    '“Kỷ luật tạo nên bản lĩnh. Giúp các con tự tin bứt phá mọi kỳ thi quốc tế.”':
      '"Discipline builds mastery — helping teens excel in international exams."',
    'Bắc Kinh': 'Beijing',
    'Xem chi tiết →': 'Learn More →',
    'Xem tất cả cẩm nang →': 'Browse all study guides →',
    'Xem toàn bộ thư viện ↗': 'View Full Library ↗',
    'Xem tài liệu ↗': 'View Resource ↗',
    'Xem thêm tài liệu ↓': 'Show More Resources ↓',
    'Đăng Nhập Học Viên →': 'Student Sign In →',
    'Gửi Đăng Ký & Nhận Tư Vấn Ngay →': 'Submit Enrollment & Get Advice →',
    'Đọc câu chuyện ↗': 'Read the story ↗',
    'Tìm hiểu lớp học tại Khổng Tử Nhí ↗': 'Explore classes at Little Kongzi Academy ↗',
    'Tư vấn lộ trình cho con →': 'Get Roadmap Advice →',
    '100% Sư Phạm': '100% Certified',
    'Không thuê SV dạy kèm': 'No untrained student tutors',
    'Kèm Sát 1:4': '1:4 Small Groups',
    'Sửa chuẩn từng khẩu hình': 'Individual pronunciation care',
    'Báo Cáo Video': 'Progress Updates',
    'Theo sát sau mỗi buổi': 'Follow-up after every class',

    // Testimonials
    'Đồng Hành & Tin Yêu': 'Trusted by Families',
    'Tiếng Lòng Phụ Huynh': 'What Parents Say',
    'Lắng nghe chia sẻ thực tế từ các bố mẹ đã tin tưởng gửi gắm con tại Khổng Tử Nhí':
      'Hear real stories from parents whose children learn at Little Kongzi Academy',
    '❤️ VIDEO CHIA SẺ THỰC TẾ': '❤️ REAL PARENT STORY',
    'Mẹ & Bé Nhã Uyên': 'Nha Uyen & Mom',
    '“Con tự tin nói tiếng Trung và ngoan hơn rất nhiều”':
      '"My daughter speaks Chinese confidently and has become much more polite"',
    'Bấm vào để xem video chia sẻ của mẹ': 'Click to watch her mother’s video story',
    'Mẹ Thu Lan (Hà Nội · Bé 6 tuổi)': 'Ms. Thu Lan (Hanoi · Child age 6)',
    '“Bé học 3 tháng phát âm chuẩn, biết chào hỏi lễ phép bằng tiếng Trung khi gặp khách đến nhà. Phương pháp dạy rất sinh động, con không bị áp lực mà tự giác mở sách học.”':
      '"After 3 months, my child pronounces tones accurately and greets guests politely in Chinese. The lessons are lively with zero pressure—she opens her book on her own."',
    'Mẹ Bích Phương (Đà Nẵng · Bé 9 tuổi)': 'Ms. Bich Phuong (Da Nang · Child age 9)',
    '“Học online nhưng cô kèm sát từng khẩu hình phát âm, sửa từng thanh điệu. Học phí từ 125k/buổi rất hợp lý so với chất lượng giảng viên Thạc sĩ Sư phạm trực tiếp dạy.”':
      '"Even online, the teacher watches mouth posture closely and corrects every tone. Starting at 125k VND/session is great value for live Master-level instruction."',
    'Bố Minh Đức (Bắc Ninh · Bé 10 tuổi)': 'Mr. Minh Duc (Bac Ninh · Child age 10)',
    '“Con học rất hào hứng, tiến bộ thấy rõ từng tuần. Thích nhất là triết lý dạy chữ đi đôi với dạy làm người của học viện, con biết kính trên nhường dưới hơn.”':
      '"My son looks forward to every class and improves week by week. What I love most is pairing language learning with Confucian courtesy at home."',
    '4.9 / 5.0 Điểm hài lòng': '4.9 / 5.0 Parent Satisfaction',
    '(3.000+ phụ huynh)': '(3,000+ families)',
    'Đăng ký học thử 0đ': 'Book Free Trial',

    // Parent Guide / Expert Corner
    'Góc phụ huynh · Cùng con học tiếng Trung': 'Parent Corner · Learning Chinese Together',
    'Hiểu cách con học.': 'Understand how children learn.',
    'Chọn đúng lộ trình.': 'Choose the right path.',
    'Từ những âm đầu tiên đến mục tiêu YCT, HSK. Những điều ba mẹ cần biết để đồng hành cùng con, ở mỗi độ tuổi.':
      'From first Pinyin sounds to YCT and HSK goals — practical guidance for parents at every age.',
    'Góc nhìn từ người dạy': "Educator's Perspective",
    'Học ngôn ngữ, ươm mầm nhân cách.': 'Learn a language, nurture character.',
    'Khám phá giáo trình “Mẹ và Bé Vui Học Tiếng Trung” và triết lý dạy chữ đi cùng dạy người.':
      'Explore the "Mom & Child Fun Chinese" textbook and our philosophy of pairing literacy with character.',
    'Chia sẻ từ': 'Written by',
    'Đọc câu chuyện': 'Read the story',
    'Bắt đầu từ độ tuổi của con': "Start from your child's age",
    'TUỔI': 'AGES',
    'Làm quen nhẹ nhàng, yêu thích tự nhiên': 'Gentle start, natural joy',
    'Pinyin, đồng dao và những phản xạ tiếng Trung đầu tiên.':
      'Pinyin, rhymes, and first Mandarin speaking reflexes.',
    'Nhớ chữ Hán qua những câu chuyện': 'Remember Hanzi through stories',
    'Học chiết tự, xây nền tảng và tìm hiểu lộ trình YCT 1–4.':
      'Pictographic character decoding, solid basics, and the YCT 1–4 roadmap.',
    'Có mục tiêu, có lộ trình tiến bước': 'Clear goals, structured progress',
    'Định hướng học HSK 3–4 và chuẩn bị cho chặng đường tiếp theo.':
      'HSK 3–4 preparation and academic milestones ahead.',
    'Tìm hiểu lớp học tại Khổng Tử Nhí': 'Explore classes at Little Kongzi Academy',
    'Xem tất cả cẩm nang': 'Browse all study guides',
    'Ba mẹ chưa biết nên bắt đầu từ đâu?': 'Not sure where to start?',
    'Chia sẻ độ tuổi và mục tiêu của con để được tư vấn lộ trình phù hợp.':
      "Share your child's age and learning goals for a tailored roadmap.",
    'Tư vấn lộ trình cho con': 'Get Roadmap Advice',

    // Free Library (#kho-tai-lieu)
    'Thư viện Khổng Tử Nhí': 'Little Kongzi Library',
    'Kho sách tiếng Trung miễn phí': 'Free Chinese Books & Worksheets',
    'Giáo trình, vở tập viết và tài liệu ôn thi. Chọn nhóm tài liệu bạn đang cần.':
      'Textbooks, Hanzi writing sheets, and exam prep packs. Pick the category you need.',
    'Xem toàn bộ thư viện': 'View Full Library',
    '34 tài liệu · Xem và tải miễn phí': '34 free resources · Read & download',
    'Tìm tên sách, YCT, HSK…': 'Search title, YCT, HSK…',
    'Tìm tài liệu miễn phí': 'Search free resources',
    'Nhóm tài liệu': 'Resource categories',
    'Tất cả': 'All',
    'Cho trẻ em': 'For Kids',
    'Tập viết': 'Writing',
    'HSK': 'HSK',
    'Giao tiếp': 'Speaking',
    'Du học': 'Study Abroad',
    'Giáo trình cho trẻ em': 'Kids Textbooks',
    'Trung – Việt Mini 1': 'Kids Mini 1 Textbook',
    'Làm quen tiếng Trung · 5–6 tuổi': 'First Chinese steps · Ages 5–6',
    'Miễn phí': 'Free',
    'Xem tài liệu': 'View Resource',
    'YCT · Giáo trình': 'YCT · Textbook',
    'Giáo trình YCT 1–3': 'YCT 1–3 Textbooks',
    'Sách giáo khoa bản màu': 'Full-color student books',
    'Tập viết · PDF': 'Writing · PDF',
    'Vở tập viết chữ Hán': 'Hanzi Tracing Workbook',
    'Luyện nét chữ trên giấy ô ly': 'Practice stroke order on grid sheets',
    'HSK · Từ vựng': 'HSK · Vocabulary',
    'Từ vựng HSK sơ cấp': 'Beginner HSK Vocabulary',
    'Sách tốc ký từ vựng · Quyển thượng': 'Fast-track HSK vocabulary · Vol. 1',
    'HSK 1 · Tự học': 'HSK 1 · Self-Study',
    'Tự học HSK 1': 'HSK 1 Self-Study Pack',
    'Giáo trình, bài tập và file nghe': 'Textbook, workbook & audio',
    'Trung – Việt Lộ trình 1': 'Kids Track 1 Textbook',
    'Dành cho trẻ 7–13 tuổi': 'For ages 7–13',
    'YCT · Từ vựng': 'YCT · Vocabulary',
    'Flashcard YCT 1–4': 'YCT 1–4 Flashcards',
    'Thẻ học và bảng từ vựng': 'Study cards & word lists',
    'YCT · Tập viết': 'YCT · Writing',
    'Phiếu tập viết YCT 1': 'YCT 1 Writing Sheets',
    'Luyện viết theo từng bài học': 'Lesson-by-lesson stroke practice',
    'YCT · Ôn tập': 'YCT · Exam Prep',
    'Đề luyện thi YCT 1–4': 'YCT 1–4 Practice Tests',
    'Đề thi, khẩu ngữ và file nghe': 'Mock exams, speaking & audio',
    'Bộ vở tập viết chữ Hán': 'Hanzi Stroke & Radicals Pack',
    'Nét cơ bản, bộ thủ và chữ Hán': 'Basic strokes, radicals & characters',
    'HSK 3 · Ôn tập': 'HSK 3 · Review',
    'Ôn tập HSK 3': 'HSK 3 Review Pack',
    'Từ vựng, ngữ pháp và giao tiếp': 'Vocabulary, grammar & speaking',
    'HSK 4 · Ôn tập': 'HSK 4 · Review',
    'Tự học HSK 4': 'HSK 4 Self-Study Pack',
    'Giáo trình và đề luyện thi': 'Textbook & practice tests',
    'Du học · Biểu mẫu': 'Study Abroad · Templates',
    'Biểu mẫu hồ sơ du học': 'Scholarship Application Kit',
    'Study Plan, CV và thư giới thiệu': 'Study Plan, CV & recommendation templates',
    'Giao tiếp · PDF': 'Speaking · PDF',
    'Giao tiếp theo chủ đề': 'Topic-Based Conversation',
    'Mẫu câu dùng trong sinh hoạt hằng ngày': 'Everyday Mandarin sentence patterns',
    'Mẫu CV / Resume Học Thuật & Mẫu Thư Giới Thiệu Giáo Sư':
      'Academic CV / Resume & Professor Recommendation Templates',
    'Tài liệu trong kho học viện': 'Academy Resource Library',
    'Tài liệu học tiếng Trung cho trẻ em': 'Chinese learning resource for kids',
    'Giáo Trình Song Ngữ Trẻ Em: Chinese – English Lộ Trình 1 (7–13 Tuổi)':
      'Bilingual Kids Textbook: Chinese – English Track 1 (Ages 7–13)',
    'Giáo Trình Song Ngữ Trẻ Em: Chinese – English Mini 1 (5–6 Tuổi)':
      'Bilingual Kids Textbook: Chinese – English Mini 1 (Ages 5–6)',
    'Giáo Trình Song Ngữ Trẻ Em: Chinese – English Mini 2 (5–6 Tuổi)':
      'Bilingual Kids Textbook: Chinese – English Mini 2 (Ages 5–6)',
    'Giáo Trình Tiếng Trung Trẻ Em: Trung – Việt Lộ Trình 2 (7–13 Tuổi)':
      'Kids Chinese Textbook: Track 2 (Ages 7–13)',
    'Giáo Trình Song Ngữ Trẻ Em: Chinese – English Lộ Trình 2 (7–13 Tuổi)':
      'Bilingual Kids Textbook: Chinese – English Track 2 (Ages 7–13)',
    '900 Câu Giao Tiếp Trọng Tâm Ôn Thi Chứng Chỉ HSK':
      '900 Essential Conversation Sentences for HSK Prep',
    'Từ Điển Chuyên Đề: 1 Triệu Từ Vựng Tiếng Trung Đa Ngành Nghề':
      'Multi-Industry Chinese Thematic Dictionary',
    'Giáo Trình Ngữ Pháp Tiếng Trung Toàn Diện Từ Cơ Bản Đến Nâng Cao':
      'Comprehensive Chinese Grammar (Beginner to Advanced)',
    '1000 Đoạn Hội Thoại Song Ngữ Trung – Anh Thông Dụng Nhất':
      '1,000 Practical Chinese–English Dialogues',
    'Cẩm Nang Cách Ghép Câu & Cấu Trúc Câu Trong Tiếng Trung':
      'Handbook of Chinese Sentence Building & Patterns',
    'Sách Tốc Ký Từ Vựng HSK Trung Cấp – Quyển 1 (HSK单词速记速练 中级篇 上)':
      'HSK Intermediate Fast Vocabulary & Practice – Vol. 1',
    'Tập Viết 560 Nét Và Chữ Hán Thông Dụng Theo Chuẩn Bút Thuận Quốc Tế':
      '560 Essential Hanzi Strokes & Characters (Standard Stroke Order)',
    'Vở Luyện Cầm Bút, Tập Viết Nét Cơ Bản & 64 Bộ Thủ Chữ Hán Cho Người Mới Bắt Đầu':
      'Beginner Pen Grip, Basic Strokes & 64 Essential Radicals Workbook',
    'Giáo Trình Luyện Thi Cao Cấp, Audio Sách Bài Tập & 11 Bộ Đề Thi Thật HSK 6 Có Đáp Án':
      'HSK 6 Advanced Coursebook, Workbook Audio & 11 Official Mock Exams',
    'Giáo Trình Luyện Thi Cấp Tốc 新HSK速成强化教程 & 15 Bộ Đề Thi Thật HSK 5 Kèm Đáp Án':
      'HSK 5 Intensive Prep Coursebook & 15 Official Mock Exams with Keys',
    'Giáo Trình Ôn Luyện HSK 2 & Bộ Đề Thi Thật HSK Cấp 2 Kèm File Nghe MP3':
      'HSK 2 Complete Review & Official Practice Tests with MP3 Audio',
    'Kho 343 File Audio MP3 Chuẩn Giọng Bắc Kinh Cho Giáo Trình YCT (Tiếng Trung Kids 4.0)':
      '343 Native Beijing MP3 Audio Tracks for YCT Kids Curriculum',
    'Trọn Bộ 43 Video Hoạt Hình Tương Tác Dạy Tiếng Trung Trẻ Em YCT 1–4 (Tiếng Trung Kids 4.0 MP4)':
      '43 Animated Interactive YCT 1–4 Chinese Video Lessons for Kids',
    'Activity Book YCT (YCT 活动手册) – Trọn Bộ 5 Quyển Sách Bài Tập Tương Tác Cho Bé':
      'YCT Activity Book Set — Complete 5-Volume Interactive Workbooks for Kids',
    'Chưa tìm thấy tài liệu phù hợp. Thử tên khác hoặc chọn lại nhóm.':
      'No matching resources found. Try another keyword or reset the category.',
    'Xem tất cả tài liệu': 'Show All Resources',
    'Xem thêm tài liệu': 'Show More Resources',
    'Không có tài liệu phù hợp': 'No matching resources',

    // izTeach /book-list?lang=en Chinese Books & Modal UI
    'Mẫu CV và thư giới thiệu du học': 'Study Abroad CV & Recommendation Templates',
    'Bộ mẫu hồ sơ du học Trung Quốc': 'China Scholarship Application Templates',
    'Tài liệu ôn tập HSK 3': 'HSK 3 Review Pack',
    'Trung – Việt: Lộ trình 1': 'Kids Chinese Track 1 (CN–VN)',
    'Trung – Việt: Lộ trình 2': 'Kids Chinese Track 2 (CN–VN)',
    'Trung – Việt: Mini 1': 'Kids Chinese Mini 1 (CN–VN)',
    'Trung – Việt: Mini 2': 'Kids Chinese Mini 2 (CN–VN)',
    'Chinese – English: Lộ trình 1': 'Chinese – English: Track 1',
    'Chinese – English: Lộ trình 2': 'Chinese – English: Track 2',
    '900 câu giao tiếp ôn thi HSK': '900 Essential HSK Conversation Sentences',
    'Từ vựng tiếng Trung theo ngành nghề': 'Chinese Vocabulary by Industry',
    'Từ vựng HSK sơ cấp — Quyển thượng': 'Beginner HSK Vocabulary — Vol. 1',
    'Giáo trình ngữ pháp tiếng Trung': 'Comprehensive Chinese Grammar Textbook',
    '3000 câu giao tiếp tiếng Trung': '3,000 Everyday Chinese Sentences',
    '1000 hội thoại Trung – Anh': '1,000 Chinese–English Dialogues',
    'Ghép câu và cấu trúc tiếng Trung': 'Chinese Sentence Building & Structures',
    'Từ vựng HSK trung cấp — Quyển 1': 'Intermediate HSK Vocabulary — Vol. 1',
    'Từ vựng HSK trung cấp — Quyển 2': 'Intermediate HSK Vocabulary — Vol. 2',
    'Tập viết chữ Hán cho người mới': 'Beginner Hanzi Writing Workbook',
    'Vở luyện nét và chữ Hán': 'Hanzi Strokes & Characters Workbook',
    'Tài liệu tự học HSK 1': 'HSK 1 Self-Study Pack',
    'Tài liệu tự học HSK 2': 'HSK 2 Self-Study Pack',
    'Tài liệu tự học HSK 4 và HSKK': 'HSK 4 & HSKK Self-Study Pack',
    'Tài liệu tự học HSK 5': 'HSK 5 Self-Study Pack',
    'Tài liệu tự học HSK 6': 'HSK 6 Self-Study Pack',
    'Video học YCT 1–4': 'YCT 1–4 Animated Video Lessons',
    'Đề ôn tập YCT 1–4': 'YCT 1–4 Practice Exam Pack',
    'Flashcard và từ vựng YCT 1–4': 'YCT 1–4 Flashcards & Word Lists',
    'Sách bài tập YCT': 'YCT Activity Workbooks',
    'Giáo trình YCT 1, 2, 3 PDF màu (Standard Course YCT)': 'Standard Course YCT 1–3 Color PDFs',
    'Ebook 857 từ vựng tiếng Trung Công ty': '857 Workplace Chinese Vocabulary Ebook',
    'Hiện mật khẩu': 'Show password',
    'Học Liệu Miễn Phí Cho Phụ Huynh & Học Sinh': 'Free Study Resources for Parents & Students',
    'Học viện Khổng Tử Nhí hỗ trợ học sinh lớp 1–12 học chắc kiến thức qua hình thức gia sư kèm 1:1 tại Hà Nội và online. Ngoài tài liệu học tập, gia đình có thể đăng ký một buổi học thử để tìm người dạy phù hợp cho con.':
      'Little Kongzi Academy also offers 1-on-1 academic tutoring for Grades 1–12 (Vietnamese curriculum) in Hanoi and online. Families can book a free trial session to find the right tutor.',
    '📖 Đầu sách đang mở:': '📖 Selected Resource:',
    'Tài liệu học tập': 'Study Resource',
    'Tiếp Tục Tải Tài Liệu 📥': 'Continue to Download 📥',
    'Tìm Hiểu Dịch Vụ Gia Sư 1:1 ↗': 'Explore 1:1 Tutoring (Grades 1–12) ↗',
    'Không hiển thị lại trong phiên này': "Don't show again this session",

    // Bottom Lead Form (#dang-ky) & Footer
    'Đăng Ký Học Thử 0đ': 'Book a Free Trial Class',
    'Tặng 1 buổi học thử + Test phát âm.': 'Includes 1 free live trial + pronunciation check.',
    'Học phí từ 125k/buổi.': 'Tuition from 125k VND/session.',
    'Tặng 1 buổi học thử + Test phát âm. Học phí từ 125k/buổi.':
      'Includes 1 free live trial + pronunciation check. Tuition from 125k VND/session.',
    'Đăng Ký Giữ Chỗ Thành Công!': 'Trial Booking Confirmed!',
    'Cảm ơn phụ huynh': 'Thank you,',
    '! Khổng Tử Nhí sẽ liên hệ số': '! Little Kongzi Academy will reach out via',
    'trong 5–15 phút (giờ làm việc).': 'within 5–15 minutes (business hours).',
    'Tư vấn lịch học': 'Schedule Trial in Chat',
    'Đăng ký thêm bé / Sửa SĐT': 'Add Another Child / Edit Phone',
    'Họ tên *': 'Full Name *',
    'Ví dụ: Nguyễn Thu Lan': 'e.g. Thu Lan Nguyen',
    'Số điện thoại *': 'Phone Number *',
    'Ví dụ: 0988 974 685': 'e.g. 0988 974 685',
    'Khóa học quan tâm / Độ tuổi học viên': 'Program / Student Age Group',
    'Mầm non (5–6t)': 'Preschool (Ages 5–6)',
    'Tiểu học (7–11t)': 'Primary (Ages 7–11)',
    'Thiếu niên (12–17t)': 'Junior / Teen (Ages 12–17)',
    'Người đi làm (1 kèm 1 · Từ 963k/tháng)': 'Working Adults (1:1 · From 963k VND/month)',
    '👑 Gói Đạo Nhân Tâm VIP (25 buổi - 100% Bản Ngữ)':
      '👑 Virtuous Heart VIP (25 Sessions · 100% Native)',
    'ĐĂNG KÝ HỌC THỬ 0Đ': 'BOOK FREE TRIAL NOW',
    'Học Viện Khổng Tử Nhí — Đào Tạo Tiếng Trung Trẻ Em (4–18 Tuổi) & Giáo Dục Đạo Nho':
      'Little Kongzi Academy — Chinese for Kids (Ages 4–18) & Confucian Character Education',
    'Số 7B Ao Sen, Mộ Lao, Hà Đông · Hotline: 098 897 46 85 · MST: 0110875283':
      '7B Ao Sen, Mo Lao, Ha Dong, Hanoi · Hotline: 098 897 46 85 · Tax ID: 0110875283',
    '🏮 4 Khóa Tiếng Trung 4–18 Tuổi': '🏮 4 Chinese Tracks (Ages 4–18)',
    '🎬 Kho Video Bài Giảng Hán Ngữ': '🎬 Video Course Library',
    'Cẩm Nang Tiếng Trung & Đạo Nho': 'Chinese & Character Blog',
    '📚 Kho Tài Liệu 0Đ': '📚 Free Study Library',
    'Đăng ký học thử 0đ (Tặng 1 buổi Live)': 'Book Free Trial (1 Live Session)',
    'Về đầu trang': 'Back to top',

    // Course Roadmap Modal (all 4 tracks)
    'Lộ Trình Đào Tạo & Chuẩn Đầu Ra': 'Curriculum Roadmap & Outcomes',
    '01. Mầm Non': '01. Preschool',
    '(5–6t)': '(Ages 5–6)',
    '02. Tiểu Học': '02. Primary',
    '(7–11t)': '(Ages 7–11)',
    'Gói VIP (25B)': 'VIP Track (25S)',
    '03. Thiếu Niên': '03. Teens',
    '(12–17t)': '(Ages 12–17)',
    '5–6 TUỔI': 'AGES 5–6',
    '⏱ 60p/buổi': '⏱ 60 min/session',
    '👥 Sĩ số 4–6 bé': '👥 4–6 kids/class',
    '👩‍🏫 Cô Giáo Mầm Non Hán Ngữ': '👩‍🏫 Early-Childhood Chinese Teacher',
    'Học phí từ 125.000đ': 'Tuition from 125,000 VND',
    '/buổi': '/session',
    'LỘ TRÌNH 4 CHẶNG KHƠI MỞ NGÔN NGỮ': '4-STAGE PLAYFUL LANGUAGE ROADMAP',
    'CHẶNG 1 · THÁNG 1–2': 'STAGE 1 · MONTHS 1–2',
    'Cảm Thụ Âm Thanh': 'Sound & Tone Discovery',
    'Nghe Hát Đồng Dao & Trò Chơi Vận Động': 'Chinese Rhymes & Movement Games',
    'Làm quen ngữ điệu 4 thanh tiếng Trung qua bài hát, vận động TPR và thẻ tranh đa giác quan.':
      'Absorb the 4 Mandarin tones naturally through songs, TPR movement, and multisensory picture cards.',
    '🎯 Đạt: Bé yêu thích đến lớp, bắt chước âm chuẩn tự nhiên.':
      '🎯 Outcome: Child loves class and mimics authentic tones naturally.',
    'CHẶNG 2 · THÁNG 3–4': 'STAGE 2 · MONTHS 3–4',
    'Từ Vựng Sắc Màu': 'Colorful Vocabulary',
    '100+ Từ Vựng Quanh Bé & Chữ Hán Tranh Vẽ': '100+ Everyday Words & Picture Hanzi',
    'Nhận diện màu sắc, con vật, hoa quả, gia đình và 30 chữ Hán tượng hình sinh động.':
      'Recognize colors, animals, fruits, family words, and 30 vivid pictographic characters.',
    '🎯 Đạt: Gọi tên đồ vật quanh nhà bằng tiếng Trung tức thì.':
      '🎯 Outcome: Name household objects in Chinese effortlessly.',
    'CHẶNG 3 · THÁNG 5–6': 'STAGE 3 · MONTHS 5–6',
    'Lễ Nghĩa & Giao Tiếp': 'Courtesy & Greeting',
    'Phản Xạ Chào Hỏi, Cảm Ơn & Lễ Phép': 'Polite Greetings, Thanks & Respect',
    'Lồng ghép câu chuyện Đệ Tử Quy mầm non: biết khoanh tay chào hỏi, cảm ơn, xin lỗi lễ phép.':
      'Weave in Confucian stories for little ones: bowing to greet elders, saying thank you, and apologizing politely.',
    '🎯 Đạt: Giao tiếp mẫu câu ngắn 3–5 từ với thầy cô, ông bà.':
      '🎯 Outcome: Speak short 3–5 word sentences with teachers and grandparents.',
    'CHẶNG 4 · THÁNG 7–9': 'STAGE 4 · MONTHS 7–9',
    'Tự Tin Tỏa Sáng': 'Confident Storytelling',
    'Kể Chuyện Tranh & Hành Trang Lên Lớp 1': 'Picture Storytelling & Primary Readiness',
    'Bé tự tin hát, kể chuyện ngắn bằng tiếng Trung và sẵn sàng bước vào lộ trình YCT 1.':
      'Sing songs, tell short picture stories in Chinese, and step smoothly into YCT 1.',
    '🎯 Đạt: Đạt chuẩn đầu ra YCT Starter, phát âm trong trẻo chuẩn xác.':
      '🎯 Outcome: YCT Starter readiness with clear, accurate tones.',
    'Tặng bộ Flashcard Tranh Tượng Hình & Video đồng dao luyện nghe cùng bố mẹ.':
      'Includes Illustrated Flashcards & rhyme videos to practice at home with parents.',
    '🛡️ Học thử 1 buổi 0đ': '🛡️ 1 Free Trial Session',

    '7–11 TUỔI': 'AGES 7–11',
    '⏱ 75p/buổi': '⏱ 75 min/session',
    '👨‍🏫 100% Sư Phạm Hán Ngữ': '👨‍🏫 100% Chinese Pedagogy',
    'LỘ TRÌNH 4 CHẶNG CHINH PHỤC': '4-STAGE MASTERY ROADMAP',
    'CHẶNG 1 · THÁNG 1–3': 'STAGE 1 · MONTHS 1–3',
    'Chiết Tự Tượng Hình': 'Pictographic Decoding',
    'Giải Mã Chữ Hán Cổ & Bút Thuận Ô Ly': 'Character Roots & Grid Stroke Order',
    'Học 100+ chữ Hán cốt lõi qua câu chuyện tượng hình, viết chữ nắn nót vuông vắn.':
      'Master 100+ core characters through visual stories and neat grid handwriting.',
    '🎯 Đạt: Không sợ chữ Hán, nắm vững quy tắc nét bút.':
      '🎯 Outcome: Zero fear of Hanzi and solid stroke-order habits.',
    'CHẶNG 2 · THÁNG 4–6': 'STAGE 2 · MONTHS 4–6',
    'Bứt Phá Từ Vựng': 'Vocabulary Expansion',
    'Mở Rộng 300+ Từ & Mẫu Câu Giao Tiếp': '300+ Words & Practical Sentence Patterns',
    'Luyện đọc hiểu đoạn văn ngắn về gia đình, trường lớp, rèn phản xạ bắt từ khóa.':
      'Read short passages about family and school while building quick keyword comprehension.',
    '🎯 Đạt: Tự ghép câu độc lập, giao tiếp tự tin 5–7 câu.':
      '🎯 Outcome: Build original sentences and hold 5–7 turn conversations.',
    'CHẶNG 3 · THÁNG 7–9': 'STAGE 3 · MONTHS 7–9',
    'Phản Xạ Tự Nhiên': 'Natural Fluency',
    'Hội Thoại Đời Thường & Thuyết Trình Ngắn': 'Everyday Dialogues & Mini Speeches',
    'Thực hành hỏi đường, mua sắm, diễn kịch nhập vai 1:1 trực tiếp cùng Thạc sĩ Sư phạm.':
      'Role-play shopping, directions, and short speeches live with Master-level teachers.',
    '🎯 Đạt: Nghe hiểu phản xạ tự nhiên, phát âm chuẩn Bắc Kinh.':
      '🎯 Outcome: Natural listening reflexes and crisp Beijing pronunciation.',
    'CHẶNG 4 · THÁNG 10–12': 'STAGE 4 · MONTHS 10–12',
    'Chinh Phục YCT': 'YCT Certification',
    'Luyện Bộ Đề Thực Chiến Quốc Tế': 'Official International YCT Practice',
    'Làm quen cấu trúc đề thi YCT, kỹ năng làm bài thi trắc nghiệm nghe hiểu & nhận mặt chữ.':
      'Master YCT exam structure, listening strategies, and character recognition.',
    '🎯 Đạt: Cam kết đỗ chứng chỉ YCT 2–3 điểm cao.':
      '🎯 Outcome: Prepared for top scores on official YCT 2–3 exams.',
    'Tặng trọn bộ Flashcard Pinyin & Tài khoản App luyện nghe truyện tranh tại nhà.':
      'Includes full Pinyin Flashcards & interactive home practice access.',

    'VIP ĐẶC QUYỀN': 'EXCLUSIVE VIP',
    '⏱ 75–90p/buổi': '⏱ 75–90 min/session',
    '👥 Sĩ số VIP 6–8 bé': '👥 VIP 6–8 students',
    '👑 100% Giảng Viên Bản Xứ & Đạo Nho': '👑 100% Native Beijing Teachers & Confucian Ethics',
    '25 Buổi Tinh Hoa ·': '25 Signature Sessions ·',
    'LỘ TRÌNH 25 BUỔI: NGÔN NGỮ BẢN XỨ & NHÂN CÁCH ĐẠO NHO':
      '25-SESSION ROADMAP: NATIVE FLUENCY & CONFUCIAN CHARACTER',
    'CHẶNG 1 · BUỔI 1–6': 'STAGE 1 · SESSIONS 1–6',
    'Khẩu Hình Bản Xứ': 'Native Articulation',
    'Chuẩn Hóa Âm Vị & Ngữ Điệu Bắc Kinh': 'Beijing Phonetics & Natural Intonation',
    'Giáo viên bản xứ trực tiếp kèm sát 1-1, uốn nắn khẩu hình âm cuộn lưỡi, không lo ngọng.':
      'Native teachers coach retroflex sounds and mouth posture one-on-one from day one.',
    '🎯 Đạt: Phát âm tròn vành rõ chữ, ngữ điệu tự nhiên như người bản xứ.':
      '🎯 Outcome: Crisp, natural Beijing intonation.',
    'CHẶNG 2 · BUỔI 7–13': 'STAGE 2 · SESSIONS 7–13',
    'Đạo Nho & Nhân Cách': 'Confucian Virtue',
    'Điển Tích Khổng Tử, Hiếu Nghĩa & Lễ Phép': 'Confucian Classics, Filial Piety & Etiquette',
    'Lồng ghép câu chuyện đạo hiếu, bái lễ, kính trọng cha mẹ, rèn nếp sống tự giác lễ nghĩa.':
      'Stories of respect for parents, formal greeting rituals, and mindful self-discipline.',
    '🎯 Đạt: Biết vòng tay bái lễ, hiểu sâu ý nghĩa Nhân - Lễ - Nghĩa - Trí - Tín.':
      '🎯 Outcome: Practice respectful etiquette and understand the 5 Confucian virtues.',
    'CHẶNG 3 · BUỔI 14–20': 'STAGE 3 · SESSIONS 14–20',
    'Phản Xạ 1:1 Tương Tác': '1:1 Live Fluency',
    'Hội Thoại Sâu & Tranh Luận Tình Huống': 'Deep Conversation & Role-Play',
    'Tương tác liên tục 2 chiều với thầy cô bản xứ, đóng kịch, bày tỏ quan điểm độc lập.':
      'Continuous two-way interaction with native teachers through role-play and discussion.',
    '🎯 Đạt: Xóa bỏ rụt rè, phản xạ nghe - nói tức thì không cần dịch qua tiếng Việt.':
      '🎯 Outcome: Overcome shyness and think directly in Chinese.',
    'CHẶNG 4 · BUỔI 21–25': 'STAGE 4 · SESSIONS 21–25',
    'Thuyết Trình Bản Lĩnh': 'Confident Graduation',
    'Báo Cáo Tốt Nghiệp & Chứng Nhận VIP': 'Final Video Showcase & VIP Certificate',
    'Tự tin quay video thuyết trình tiếng Trung 3–5 phút về chủ đề gia đình, nhận chứng chỉ VIP.':
      'Deliver a 3–5 minute Chinese presentation on family and earn the VIP graduation certificate.',
    '🎯 Đạt: Tự tin nói trước đám đông, nền tảng nhân cách và ngôn ngữ vượt trội.':
      '🎯 Outcome: Stage confidence with strong character and language foundations.',
    'Giới hạn 24 bé/tháng · Kèm sát 1-1 qua nhóm lớp hàng ngày cùng Thạc sĩ.':
      'Limited to 24 students/month · Daily teacher feedback in class portal.',
    'Giới hạn 24 bé/tháng · Kèm sát 1-1 qua nhóm Zalo sửa bài hàng ngày cùng Thạc sĩ.':
      'Limited to 24 students/month · Daily 1-on-1 feedback from our Master-level advisors.',
    '👑 Đặc Quyền VIP': '👑 VIP Privileges',

    '12–17 TUỔI': 'AGES 12–17',
    '⏱ 90p/buổi': '⏱ 90 min/session',
    '👥 Sĩ số 6–8 bạn': '👥 6–8 teens/class',
    '👨‍🏫 Giảng Viên ĐH Ngoại Ngữ': '👨‍🏫 University Language Lecturers',
    'Học phí từ 135.000đ': 'Tuition from 135,000 VND',
    'Ngữ Pháp Học Thuật': 'Academic Grammar',
    'Hệ Thống 600 Từ Vựng & Cấu Trúc HSK': '600 HSK Words & Core Structures',
    'Nắm chắc cấu trúc câu phức, câu chữ 把, 被, so sánh, ngữ pháp học thuật HSK căn bản.':
      'Master complex clauses, 把/被 constructions, comparatives, and HSK academic grammar.',
    '🎯 Đạt: Đọc hiểu văn bản 200–300 chữ không cần tra từ điển.':
      '🎯 Outcome: Read 200–300 character passages smoothly without a dictionary.',
    'Đọc Hiểu & Nghe Bẫy': 'Listening & Reading Tactics',
    'Kỹ Thuật Nghe Hiểu Tốc Độ & Bắt Key': 'Speed Listening & Keyword Capture',
    'Chiến thuật nhận diện bẫy đề thi nghe HSK, luyện nghe đoạn hội thoại dài và tin tức ngắn.':
      'Spot common HSK listening distractors and master longer dialogues & news clips.',
    '🎯 Đạt: Đạt 85%+ điểm phần thi Nghe & Đọc hiểu trong các bài thi thử.':
      '🎯 Outcome: Target 85%+ accuracy across mock Listening & Reading sections.',
    'Viết Luận & Đánh Máy': 'Essay & Pinyin Typing',
    'Kỹ Năng Viết Luận & Luyện Đề Máy Tính': 'Structured Writing & Computer Test Prep',
    'Luyện viết đoạn văn 80–100 chữ mạch lạc, rèn kỹ năng gõ bàn phím Pinyin tốc độ cao.':
      'Write coherent 80–100 character paragraphs and build fast Pinyin keyboard speed.',
    '🎯 Đạt: Viết luận chuẩn văn phong, hoàn thành bài thi máy tính đúng giờ.':
      '🎯 Outcome: Write natural essays and finish computer-based tests on time.',
    'Tổng Ôn & Thi Thật': 'Full Exam Simulation',
    'Giải Đề Thi Thật Các Năm & Canh Giờ': 'Timed Official Past Papers',
    'Thực hành 15+ bộ đề thi chính thức, chữa chi tiết từng lỗi sai, củng cố tâm lý phòng thi.':
      'Complete 15+ past HSK papers with detailed error review and exam-day pacing.',
    '🎯 Đạt: Tự tin thi đỗ chứng chỉ HSK 3–4 với số điểm xuất sắc.':
      '🎯 Outcome: Confidently pass HSK 3–4 with standout scores.',
    'Tặng kho 30+ đề thi thử HSK có lời giải chi tiết & Phần mềm luyện gõ Hán tự.':
      'Includes 30+ HSK mock tests with explanations & Hanzi typing practice.',
    '🛡️ Cam kết đầu ra': '🛡️ Outcome Guarantee',
    'Tặng 1 buổi học thử 0đ & Test khẩu hình 1-1': '1 Free Trial Class & 1-on-1 Assessment',
    'ĐĂNG KÝ HỌC THỬ 0Đ CHO KHÓA NÀY': 'BOOK FREE TRIAL FOR THIS TRACK',
    'Hotline 24/7: 098 897 46 85': 'Hotline: 098 897 46 85',

    // izTeach bridge nav (/course-online, /book-list)
    'Trang chủ': 'Home',
    'Khóa học video': 'Video Courses',
    'Gia sư lớp 1–12': '1:1 Tutoring (VN)',
    'Kho tài liệu 0đ': 'Free Library',
    'Cẩm nang': 'Study Blog',
    'Khóa học trực tuyến': 'Online Courses',
    'Đăng nhập': 'Sign In',
    'Đăng ký': 'Sign Up',
    'Vào học': 'Start Learning',
    // Missing homepage strings, modal strings, attributes, and izTeach bridge strings
    'Khổng Tử Nhí': 'Little Kongzi Academy',
    'Chuyển sang Tiếng Việt': 'Switch to Vietnamese (Tiếng Việt)',
    'Ươm Mầm Hán Ngữ — Rèn Dũa Nhân Cách Cho Bé 5–17 Tuổi':
      'Nurture Chinese · Cultivate Character for Kids Ages 5–17',
    'Lớp học trực tuyến: Cô giáo hướng dẫn sửa khẩu hình âm đầu lưỡi và tương tác cùng học sinh':
      'Live online class: Teacher coaching tongue-tip pronunciation and interacting closely with students',
    'VD: Bé Minh Khang, Mẹ Thu Hà...': 'e.g. Minh Khang, Parent Thu Ha...',
    'Họ và tên của bé / phụ huynh': 'Parent or Student Full Name',
    'Khóa học quan tâm / Độ tuổi của con': 'Program / Child Age Group',
    'Tắt tiếng': 'Mute',
    'Bật tiếng': 'Unmute',
    'ThS. Vũ Thị Ngọc Huyền - Founder kiêm Giám đốc đào tạo Học Viện Khổng Tử Nhí':
      'M.A. Vu Thi Ngoc Huyen — Founder & Academic Director at Little Kongzi Academy',
    'Cô Kim Ngân - Giảng viên tiếng Trung tiểu học chuẩn phát âm Bắc Kinh':
      'Ms. Kim Ngan — Primary Chinese Teacher with Standard Beijing Pronunciation',
    'Cô Tố Như - Chuyên gia luyện thi HSK 3-4 và YCT điểm cao':
      'Ms. To Nhu — Senior YCT & HSK 3–4 Exam Prep Specialist',
    'Cảm nhận chân thực của phụ huynh bé Nhã Uyên về chất lượng dạy tiếng Trung tại Khổng Tử Nhí':
      "Genuine parent review from Nha Uyen's mom on Chinese teaching quality at Little Kongzi Academy",
    'ThS. Vũ Thị Ngọc Huyền, tác giả giáo trình Mẹ và Bé Vui Học Tiếng Trung':
      'M.A. Vu Thi Ngoc Huyen, author of Mom & Child Fun Chinese Textbook',
    'Kho 60+ clip thực tế các bé 5-17 tuổi': '60+ real clips of students ages 5–17',
    'Sửa trực tiếp từng âm khó b, p, d, t, zh,':
      'Real-time correction for tricky sounds b, p, d, t, zh,',
    'ch, sh.': 'ch, sh.',
    'Bảo chứng bằng hợp đồng đào tạo': 'Backed by an official training contract',
    'HSK · Giao tiếp trung cấp nền tảng': 'HSK · Intermediate Conversation Core',
    'Khóa học Tiêu Chuẩn New HSK 2 (3.0)': 'Standard New HSK 2 (3.0) Course',
    '15 bài (30 phần) chuẩn New HSK 2 (3.0), nâng cao từ vựng, ngữ pháp và phản xạ giao tiếp.':
      '15 structured lessons (30 parts) for New HSK 2 (3.0), expanding vocabulary, grammar, and fluency.',
    'HSK · Chinh phục giao tiếp & thi cử': 'HSK · Exam & Communication Mastery',
    'Khóa học Tiêu Chuẩn New HSK 3 (3.0)': 'Standard New HSK 3 (3.0) Course',
    '18 bài chuẩn New HSK 3 (3.0) kèm video bài giảng (Bài 1–4 cập nhật mới), Giáo trình in màu, Sách bài tập & 163 file nghe.':
      '18 structured New HSK 3 (3.0) lessons with video lectures (Lessons 1–4 updated), full-color textbook, workbook & 163 audio tracks.',
    'MĐ': 'MD',
    '10+ Năm nghiên cứu Hán ngữ & tâm lý trẻ nhỏ': '10+ Years researching Chinese pedagogy & child psychology',
    'Tác giả giáo trình: Mẹ và Bé Vui Học Tiếng Trung': 'Author of Mom & Child Fun Chinese Textbook',
    'Chủ nhiệm & cố vấn Gói VIP Đạo Nhân Tâm': 'Head Advisor for Virtuous Heart VIP Track',
    'Gói VIP 1:1 & Cố vấn 100% Tin chọn': 'VIP 1:1 & Advisory · 100% Parent-Trusted',
    'Khóa Tiểu Học (7–11t) Chuẩn âm YCT': 'Primary Track (Ages 7–11) · YCT Standard',
    'Khóa Thiếu Niên (12–17t) Cam kết đầu ra': 'Teen Track (Ages 12–17) · Outcome Guarantee',
    'ThS. Huyền Giám Đốc': 'M.A. Huyen · Director',
    'Cô Kim Ngân Tiểu Học': 'Ms. Kim Ngan · Primary',
    'Cô Tố Như HSK Thiếu Niên': 'Ms. To Nhu · Teen HSK',
    'Chia sẻ từThS. Vũ Thị Ngọc Huyền': 'Written by M.A. Vu Thi Ngoc Huyen',
    'Chia sẻ từ ThS. Vũ Thị Ngọc Huyền': 'Written by M.A. Vu Thi Ngoc Huyen',
    'Tặng 1b học thử Xem Lộ Trình': '1 Free Trial Class · View Roadmap',
    'Chỉ 3 lớp/tháng Xem Lộ Trình VIP': 'Only 3 classes/month · View VIP Roadmap',
    'Tặng 1 buổi học thử Xem Lộ Trình': 'Includes 1 Free Trial Class · View Roadmap',
    'Chat Zalo cùng ThS. Ngọc Huyền': 'Chat with M.A. Ngoc Huyen',
    'Chat Zalo Nhận Lịch Học Ngay': 'Chat to Schedule Trial Now',
    'trong 1 phút.': 'within 5–15 minutes (business hours).',
    '0đ': 'FREE',
    'NHÂN CÁCH ĐẠO NHO': 'CONFUCIAN CHARACTER',
    'Học phí từ 125.000đ /buổi': 'Tuition from 125,000 VND/session',
    'Học phí từ 125.000đ/buổi': 'Tuition from 125,000 VND/session',
    'Học phí từ 135.000đ /buổi': 'Tuition from 135,000 VND/session',
    'Học phí từ 135.000đ/buổi': 'Tuition from 135,000 VND/session',
    '25 Buổi Tinh Hoa · Chỉ 3 lớp/tháng': '25 Signature Sessions · Only 3 classes/month',
    'Học Viện Khổng Tử Nhí — Đào Tạo Tiếng Trung Trẻ Em (5–17 Tuổi) & Giáo Dục Đạo Nho':
      'Little Kongzi Academy — Chinese for Kids (Ages 5–17) & Confucian Character Education',
    '🏮 4 Khóa Tiếng Trung 5–17 Tuổi': '🏮 4 Chinese Tracks (Ages 5–17)',
    '© 2026 Học Viện Khổng Tử Nhí. All rights reserved.':
      '© 2026 Little Kongzi Academy. All rights reserved.',
    '⭐ 4.9 / 5.0 Điểm hài lòng (3.000+ phụ huynh)':
      '⭐ 4.9 / 5.0 Parent Satisfaction (3,000+ families)',
    // izTeach bridge pages (/course-online, /book-list)
    '← Trang Chủ Tiếng Trung': '← Chinese Home',
    '← Quay Lại Trang Chủ Tiếng Trung': '← Back to Chinese Homepage',
    '📚 Thư Viện Sách & SGK': '📚 Books & Resources',
    '🎬 Video Tiếng Trung': '🎬 Chinese Videos',
    '📰 Cẩm Nang Tiếng Trung': '📰 Study Guides',
    '🏮 Kho Video Bài Giảng Tiếng Trung Trẻ Em (5–17 Tuổi) & Đạo Nho':
      '🏮 Kids Chinese Video Lesson Library (Ages 5–17) & Confucian Values',
    'Hệ thống bài giảng bổ trợ phát âm Pinyin, chữ Hán chiết tự, giao tiếp YCT/HSK và rèn luyện Lễ Nghi Đạo Nho chuẩn mực.':
      'Structured video lessons reinforcing Pinyin phonetics, pictographic Hanzi, YCT/HSK speaking, and Confucian etiquette.',
    '🎁 Đăng Ký Học Thử 0đ': '🎁 Book Free Trial',
    'Khóa học': 'Courses',
    'Mới': 'New',
    'Giảng viên chuyên môn': 'Lead Pedagogy Faculty',
    'bài': 'lessons',
    '0 đ': 'Free',
    'Giáo viên Khổng Tử Nhí, giáo viên test': 'Little Kongzi Academy Faculty',
    'Giáo viên Khổng Tử Nhí': 'Little Kongzi Academy Faculty',
    'Danh sách': 'Catalog',
    'Chủ đề': 'Categories',
    '5 - 6 tuổi': 'Ages 5–6',
    '7 - 13 tuổi': 'Ages 7–13',
    'View thêm': 'View More',
    'Học liệu': 'Learning Hub',
    'Kho Video Tiếng Trung': 'Chinese Video Library',
    'Khóa học Offline': 'In-Person Classes',
    'Sự kiện': 'Events',
    'Thư Viện Sách': 'Book Library',
    'Kích hoạt khóa học': 'Activate Course Code',
    'Thông tin': 'Information',
    'Cơ sở': 'Campuses',
    'Cẩm Nang Tiếng Trung': 'Chinese Study Blog',
    'Về chúng tôi': 'About Us',
    'Chính sách bảo mật': 'Privacy Policy',
    'Liên hệ': 'Contact',
    'MSDN: 0110875283 — Số 7B, ngõ 6 phố Ao Sen, Phường Mộ Lao, Quận Hà Đông, Thành phố Hà Nội':
      'Tax ID: 0110875283 — 7B Lane 6 Ao Sen, Mo Lao, Ha Dong, Hanoi',
    'Khác': 'More',
    '© 2026 Học Viện Khổng Tử Nhí. Bản quyền thuộc về Công ty TNHH Đầu tư và Phát triển Giáo dục Khổng Tử Nhí (MSDN: 0110875283).':
      '© 2026 Little Kongzi Academy (Tax ID: 0110875283). All rights reserved.',
    '📚 Thư Viện SGK & Sách Tiếng Trung': '📚 Chinese Books & Study Library',
    'Thư viện': 'Library',
    'Sách': 'Books',
    'Tìm kiếm': 'Search',
    'Danh mục': 'Categories',
    'Khoá học trực tuyến tại trung tâm': 'Academy Online Video Courses',
    'Cùng khám phá những khoá học trực tuyến mới nhất. Học 24/7 - Học mọi lúc mọi nơi - 100% không gián đoạn bài giảng.':
      'Explore our latest structured video courses. Study 24/7 anywhere with uninterrupted HD lessons.',
    'Nổi bật': 'Featured',
    'Gv. Khổng Tử Nhí': 'Little Kongzi Faculty',
    'Liên Hệ': 'Contact',
    'Gv. Khổng Tử Nhí, Giáo viên Khổng Tử Nhí': 'Little Kongzi Academy Faculty',
    'Tìm hiểu tất cả khoá học trực tuyến tại trung tâm': 'Browse All Academy Video Courses',
    'Bạn không tìm thấy khoá học phù hợp theo đúng nhu cầu? Hãy thử xem ngay tất cả khoá học trực tuyến dưới đây.':
      'Looking for the right Chinese video course? Explore our full catalog below.',
    'Bạn chưa có tài khoản?': "Don't have an account yet?",
    'Quên mật khẩu': 'Forgot password?',
    'Tìm kiếm khoá học ngay': 'Search video courses...',
    'Email, số điện thoại': 'Email or phone number',
    'Mật khẩu': 'Password',
    'Tìm tên sách, môn học, khối lớp, YCT, HSK...': 'Search book title, YCT, HSK...',
    'Chuyên mục:': 'Category:',
    'Tất cả tiếng Trung': 'All Chinese Books',
    '🧒 Tiếng Trung YCT': '🧒 Kids Chinese YCT',
    '🏆 Tiếng Trung HSK': '🏆 HSK Exam Prep',
    '✍️ Tập Viết Chữ Hán': '✍️ Hanzi Writing Practice',
    '🎓 Du Học & Học Bổng': '🎓 Study Abroad & Scholarships',
    'Tìm kiếm sách': 'Search Books',
    'Dưới đây là danh mục những cuốn sách trong Thư viện điện tử. Hãy tìm kiếm theo đầu sách bạn đang quan tâm nhé.':
      'Browse our digital Chinese study library and filter by textbook, workbook, or YCT/HSK guide.',
  };

  var NAME_ROMANIZE = {
    'Bé Đắc Hanh': 'Dac Hanh',
    'Bé Lê Hoàng Ngân': 'Le Hoang Ngan',
    'Bé An Mẫn': 'An Man',
    'Bé Thanh Như': 'Thanh Nhu',
    'Bé Bảo Châu': 'Bao Chau',
    'Bạn Phương Uyên': 'Phuong Uyen',
    'Mẹ & Bé Nhã Uyên': 'Nha Uyen & Mom',
  };

  var PATTERNS = [
    {
      re: /^Chuyển đến banner\s+(\d+)$/i,
      fn: function (_, n) {
        return 'Go to banner ' + n;
      },
    },
    {
      re: /^((?:Bé|Bạn)\s+[^·(]+?)\s*[·(]\s*(\d+)\s*tuổi\)?$/i,
      fn: function (_, rawName, age) {
        var clean = normText(rawName);
        var rom = NAME_ROMANIZE[clean] || clean.replace(/^(?:Bé|Bạn)\s+/i, '');
        return rom + ' · Age ' + age;
      },
    },
    {
      re: /^Hiển thị\s+(\d+)\s*\/\s*(\d+)\s*đầu sách\s*\(Sách Tiếng Trung\)$/,
      fn: function (_, a, b) {
        return 'Showing ' + a + ' / ' + b + ' books (Chinese Library)';
      },
    },
    {
      re: /^Cảm ơn phụ huynh\s*(.*?)\s*!\s*Khổng Tử Nhí sẽ liên hệ số\s*(.*?)\s*trong\s*(?:1 phút|ít phút)\.?$/i,
      fn: function (_, name, phone) {
        return (
          'Thank you' +
          (name ? ', ' + name : '') +
          '! Little Kongzi Academy will reach out' +
          (phone ? ' at ' + phone : '') +
          ' within 5–15 minutes (business hours).'
        );
      },
    },
    {
      re: /^🏮\s*Sách Tiếng Trung\s*\((\d+)\)$/,
      fn: function (_, n) {
        return '🏮 Chinese Books (' + n + ')';
      },
    },
    {
      re: /^🎒\s*Sách Giáo Khoa\s*\((\d+)\)$/,
      fn: function (_, n) {
        return '🎒 VN Textbooks (' + n + ')';
      },
    },
    {
      re: /^📚\s*Tất Cả Sách\s*\((\d+)\)$/,
      fn: function (_, n) {
        return '📚 All Books (' + n + ')';
      },
    },
    {
      re: /^Hiển thị\s+(\d+)\s*\/\s*(\d+)\s*đầu sách$/,
      fn: function (_, a, b) {
        return 'Showing ' + a + ' / ' + b + ' books';
      },
    },
    {
      re: /^Tiếng Trung Trẻ Em\s*(\d+)(?:\s*\((.+)\))?$/i,
      fn: function (_, n, rest) {
        return 'Kids Chinese Level ' + n + (rest ? ' (' + rest + ')' : '');
      },
    },
    {
      re: /^Đang xem (\d+)\s*\/\s*(\d+) tài liệu$/,
      fn: function (_, a, b) {
        return 'Showing ' + a + ' / ' + b + ' resources';
      },
    },
    {
      re: /^Demo bài giảng \(Học thử 90s\):\s*(.+)$/,
      fn: function (_, title) {
        return 'Lesson Demo (90s Preview): ' + (DICT[normText(title)] || title);
      },
    },
    {
      re: /^Xem\s+(.+)$/,
      fn: function (_, rest) {
        var r = normText(rest);
        return 'View ' + (DICT[r] || r);
      },
    },
    {
      re: /^Trang đầu tài liệu\s+(.+)$/,
      fn: function (_, rest) {
        var r = normText(rest);
        return 'Preview cover of ' + (DICT[r] || r);
      },
    },
    {
      re: /^(\d+)\s+tuổi(?:\s*·\s*(.+))?$/,
      fn: function (_, age, place) {
        return place ? 'Age ' + age + ' · ' + place : 'Age ' + age;
      },
    },
    {
      re: /^(\d+)\s*buổi$/,
      fn: function (_, n) {
        return n + ' sessions';
      },
    },
  ];

  function translateString(raw) {
    if (!raw) return raw;
    var leading = raw.match(/^\s*/)[0] || '';
    var trailing = raw.match(/\s*$/)[0] || '';
    var core = normText(raw);
    if (!core) return raw;
    if (Object.prototype.hasOwnProperty.call(DICT, core)) {
      return leading + DICT[core] + trailing;
    }
    for (var i = 0; i < PATTERNS.length; i++) {
      var p = PATTERNS[i];
      var m = core.match(p.re);
      if (m) {
        return leading + p.fn.apply(null, m) + trailing;
      }
    }
    return null;
  }

  function swapBannerUrl(url, lang) {
    if (!url || !BANNER_RE.test(url)) return url;
    return url.replace(BANNER_RE, function (_, base, ext) {
      return base + (lang === 'en' ? '_en' : '') + ext;
    });
  }

  function updateBannerMedia(root, lang) {
    var imgs = root.querySelectorAll('img, source');
    for (var i = 0; i < imgs.length; i++) {
      var el = imgs[i];
      ['src', 'srcset', 'data-src'].forEach(function (attr) {
        var val = el.getAttribute(attr);
        if (!val || !BANNER_RE.test(val)) return;
        var next = swapBannerUrl(val, lang);
        if (next !== val) el.setAttribute(attr, next);
      });
    }
  }

  function updateLocalizedLinks(root, lang) {
    var anchors = root.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      if (a.getAttribute('data-ktn-lang-link') === '1') continue;
      var href = a.getAttribute('href') || '';
      if (!href || href.indexOf('#') === 0 || href.indexOf('tel:') === 0 || href.indexOf('mailto:') === 0) continue;
      if (href.indexOf('/gia-su') === 0 || href.indexOf('/giao-vien') === 0) continue;

      if (lang === 'en') {
        if (href === '/blog' || href.indexOf('/blog?') === 0 || href.indexOf('/blog/') === 0) {
          a.setAttribute('href', '/en' + href);
        } else if (href === '/tu-van' || href.indexOf('/tu-van?') === 0 || href.indexOf('/tu-van#') === 0) {
          a.setAttribute('href', '/en' + href);
        } else if (href === '/flashcards' || href.indexOf('/flashcards/') === 0) {
          a.setAttribute('href', '/en' + href);
        } else if (href === '/course-online' || href === '/book-list') {
          a.setAttribute('href', href + '?lang=en');
        } else if (href.indexOf('/course-online?') === 0 || href.indexOf('/book-list?') === 0) {
          if (!/[?&]lang=/i.test(href)) {
            a.setAttribute('href', href + '&lang=en');
          }
        } else if (href === '/custom-page/so-lien-lac-test' || href === '/custom-page/so-lien-lac-test?lang=vi') {
          a.setAttribute('href', '/custom-page/so-lien-lac-test?lang=en');
        }
      } else {
        if (href.indexOf('/en/blog') === 0 || href.indexOf('/en/tu-van') === 0 || href.indexOf('/en/flashcards') === 0) {
          a.setAttribute('href', href.slice(3));
        } else if (href === '/course-online?lang=en' || href === '/book-list?lang=en') {
          a.setAttribute('href', href.replace('?lang=en', ''));
        } else if (href.indexOf('/course-online?') === 0 || href.indexOf('/book-list?') === 0) {
          a.setAttribute('href', href.replace(/([?&])lang=en(&|$)/i, function (_, p1, p2) {
            return p1 === '?' && p2 ? '?' : p2 ? p1 : '';
          }));
        } else if (href === '/custom-page/so-lien-lac-test?lang=en') {
          a.setAttribute('href', '/custom-page/so-lien-lac-test?lang=vi');
        }
      }
    }
  }

  function translateTextNode(node, lang) {
    if (!node || !node.nodeValue) return;
    var p = node.parentNode;
    if (!p || p.nodeType !== 1) return;
    var tag = p.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') return;
    if (p.closest && p.closest('[data-ktn-no-i18n="1"]')) return;

    if (lang === 'en') {
      var cur = node.nodeValue;
      var mapped = translateString(cur);
      if (mapped !== null && mapped !== cur) {
        if (origTextMap && !origTextMap.has(node)) {
          origTextMap.set(node, cur);
        }
        node.nodeValue = mapped;
      }
    } else if (origTextMap && origTextMap.has(node)) {
      var orig = origTextMap.get(node);
      if (node.nodeValue !== orig) {
        node.nodeValue = orig;
      }
    }
  }

  function translateElementAttrs(el, lang) {
    if (!el || el.nodeType !== 1) return;
    if (el.closest && el.closest('[data-ktn-no-i18n="1"]')) return;
    var store = origAttrMap ? origAttrMap.get(el) || {} : null;

    for (var i = 0; i < ATTRS_TO_TRANSLATE.length; i++) {
      var attr = ATTRS_TO_TRANSLATE[i];
      var val = el.getAttribute(attr);
      if (!val) continue;
      if (lang === 'en') {
        var mapped = translateString(val);
        if (mapped !== null && mapped !== val) {
          if (store && !Object.prototype.hasOwnProperty.call(store, attr)) {
            store[attr] = val;
            origAttrMap.set(el, store);
          }
          el.setAttribute(attr, mapped);
        }
      } else if (store && Object.prototype.hasOwnProperty.call(store, attr)) {
        if (val !== store[attr]) {
          el.setAttribute(attr, store[attr]);
        }
      }
    }
  }

  var isApplying = false;

  function isSimplePhrasingElement(el) {
    if (!el || !el.children || el.children.length === 0) return false;
    if (el.closest && el.closest('[data-ktn-no-i18n="1"]')) return false;
    if (
      el.hasAttribute('x-text') ||
      el.hasAttribute('x-html') ||
      el.hasAttribute('x-show') ||
      el.hasAttribute('data-ktn-lang-toggle')
    ) {
      return false;
    }
    var desc = el.getElementsByTagName('*');
    for (var i = 0; i < desc.length; i++) {
      var d = desc[i];
      if (!PHRASING_INLINE_TAGS[d.tagName]) return false;
      if (
        d.hasAttribute('x-text') ||
        d.hasAttribute('x-html') ||
        d.hasAttribute('x-show') ||
        d.hasAttribute('x-model') ||
        d.hasAttribute('data-ktn-lang-toggle') ||
        d.hasAttribute('data-ktn-no-i18n')
      ) {
        return false;
      }
    }
    return true;
  }

  function extractElementText(el) {
    var parts = [];
    function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          parts.push(c.nodeValue || '');
        } else if (c.nodeType === 1) {
          if (c.tagName === 'BR') parts.push(' ');
          else walk(c);
        }
      }
    }
    walk(el);
    return normText(parts.join(''));
  }

  function translatePhrasingElements(walkRoot, lang) {
    if (!walkRoot) return;
    if (lang !== 'en') {
      var translated = walkRoot.querySelectorAll('[data-ktn-i18n-el="1"]');
      for (var i = 0; i < translated.length; i++) {
        var el = translated[i];
        if (origHtmlMap && origHtmlMap.has(el)) {
          el.innerHTML = origHtmlMap.get(el);
        }
        el.removeAttribute('data-ktn-i18n-el');
      }
      return;
    }
    var candidates = walkRoot.querySelectorAll(
      'p, h1, h2, h3, h4, h5, h6, li, label, blockquote, figcaption, div, span, a, button'
    );
    for (var j = 0; j < candidates.length; j++) {
      var cand = candidates[j];
      if (cand.hasAttribute('data-ktn-i18n-el')) continue;
      if (cand.parentElement && cand.parentElement.closest && cand.parentElement.closest('[data-ktn-i18n-el="1"]')) {
        continue;
      }
      if (!isSimplePhrasingElement(cand)) continue;
      var full = extractElementText(cand);
      if (!full) continue;
      var mapped = translateString(full);
      if (mapped !== null && mapped !== full) {
        if (origHtmlMap && !origHtmlMap.has(cand)) {
          origHtmlMap.set(cand, cand.innerHTML);
        }
        cand.setAttribute('data-ktn-i18n-el', '1');
        cand.textContent = mapped;
      }
    }
  }

  function applyDomLanguage(lang) {
    if (isApplying) return;
    isApplying = true;
    try {
      if (isHomepagePath && document.documentElement) {
        document.documentElement.setAttribute('data-ktn-homepage', '1');
        document.documentElement.classList.remove('ktn-lms-page');
      }
      var root =
        (isIzTeachBridge ? document.querySelector('#ktn-lms-nav-links')?.parentElement?.parentElement : null) ||
        document.getElementById('ktn-sofl-root') ||
        document.body;
      if (!root) return;

      if (!isIzTeachBridge) {
        var docTitle = lang === 'en'
          ? 'Little Kongzi Academy — Chinese for Kids Ages 4–18 & Character Education'
          : 'Học Viện Khổng Tử Nhí - Tiếng Trung Cho Trẻ Em 4–18 Tuổi';
        if (document.title !== docTitle) document.title = docTitle;
      } else if (lang === 'en') {
        if (/^\/course-online/i.test((window.location && window.location.pathname) || '')) {
          document.title = 'Chinese Video Courses — Little Kongzi Academy';
        } else if (/^\/book-list/i.test((window.location && window.location.pathname) || '')) {
          document.title = 'Chinese Books & Free Study Library — Little Kongzi Academy';
        }
      }

      var walkRoots = isIzTeachBridge ? [document.body] : [root];
      if (!isIzTeachBridge) {
        var demoModal = document.getElementById('ktn-home-demo-modal');
        if (demoModal && (!root || !root.contains(demoModal))) {
          walkRoots.push(demoModal);
        }
      }
      if (isIzTeachBridge && lang === 'en' && !window.__ktnEnBookTabPicked && /^\/book-list/i.test((window.location && window.location.pathname) || '')) {
        var tabBtns = document.querySelectorAll('button');
        for (var tb = 0; tb < tabBtns.length; tb++) {
          var tbTxt = normText(tabBtns[tb].textContent || '');
          if (tbTxt.indexOf('Sách Tiếng Trung') !== -1 || tbTxt.indexOf('Chinese Books') !== -1) {
            window.__ktnEnBookTabPicked = true;
            tabBtns[tb].click();
            break;
          }
        }
      }

      for (var r = 0; r < walkRoots.length; r++) {
        var walkRoot = walkRoots[r];
        if (!walkRoot) continue;
        translatePhrasingElements(walkRoot, lang);

        var walker = document.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT, null);
        var n;
        while ((n = walker.nextNode())) {
          translateTextNode(n, lang);
        }

        var els = walkRoot.querySelectorAll('[placeholder], [title], [alt], [aria-label]');
        for (var i = 0; i < els.length; i++) {
          translateElementAttrs(els[i], lang);
        }

        if (!isIzTeachBridge) {
          updateBannerMedia(walkRoot, lang);
        }
        updateLocalizedLinks(walkRoot, lang);
      }

      syncToggleButtons(lang);
      if (document.documentElement) {
        document.documentElement.removeAttribute('data-ktn-lang-pending');
      }
    } finally {
      isApplying = false;
    }
  }

  function syncToggleButtons(lang) {
    var btns = document.querySelectorAll('[data-ktn-lang-toggle]');
    var label = lang === 'en' ? 'Switch to Vietnamese (Tiếng Việt)' : 'Switch to English';
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute('data-active-lang', lang);
      b.setAttribute('aria-label', label);
      b.setAttribute('title', label);
      var viSpan = b.querySelector('[data-lang-pill="vi"]');
      var enSpan = b.querySelector('[data-lang-pill="en"]');
      if (viSpan && enSpan) {
        viSpan.classList.toggle('is-active', lang === 'vi');
        enSpan.classList.toggle('is-active', lang === 'en');
      }
      var compact = b.querySelector('[data-lang-compact]');
      if (compact) {
        compact.textContent = lang === 'en' ? 'VI' : 'EN';
      }
    }
  }

  function mountIzTeachBridgeToggle() {
    if (!isIzTeachBridge || document.getElementById('ktn-bridge-lang-toggle') || document.querySelector('[data-ktn-lang-toggle]')) return;
    var nav = document.getElementById('ktn-lms-nav-links');
    var btn = document.createElement('button');
    btn.id = 'ktn-bridge-lang-toggle';
    btn.type = 'button';
    btn.setAttribute('data-ktn-lang-toggle', '1');
    btn.setAttribute('data-ktn-no-i18n', '1');
    btn.setAttribute('aria-label', 'Switch language (VI / EN)');
    btn.style.cssText =
      'display:inline-flex;align-items:center;border:1px solid #d6d3d1;background:#fafaf9;border-radius:999px;padding:2px;font-size:11px;font-weight:800;cursor:pointer;gap:2px;margin-left:6px;flex-shrink:0;';
    btn.innerHTML =
      '<span data-lang-pill="vi" style="padding:3px 7px;border-radius:999px;">VI</span>' +
      '<span data-lang-pill="en" style="padding:3px 7px;border-radius:999px;">EN</span>';
    btn.addEventListener('click', function () {
      api.toggleLang();
    });
    if (nav) {
      nav.appendChild(btn);
    } else if (document.body) {
      btn.style.position = 'fixed';
      btn.style.bottom = '18px';
      btn.style.left = '16px';
      btn.style.zIndex = '2147482000';
      btn.style.boxShadow = '0 4px 14px rgba(0,0,0,.12)';
      document.body.appendChild(btn);
    }
    var styleId = 'ktn-bridge-lang-style';
    if (!document.getElementById(styleId)) {
      var st = document.createElement('style');
      st.id = styleId;
      st.textContent =
        '#ktn-bridge-lang-toggle [data-lang-pill]{color:#57534e;transition:all .15s}' +
        '#ktn-bridge-lang-toggle [data-lang-pill].is-active{background:#991b1b;color:#fff}';
      document.head.appendChild(st);
    }
    syncToggleButtons(currentLang);
  }

  var currentLang = resolveInitialLang();
  var isHomepagePath =
    !isIzTeachBridge &&
    /^\/(?:en\/?|home\/?|homepage\/?)?$/i.test((window.location && window.location.pathname) || '/');
  if (isHomepagePath && document.documentElement) {
    document.documentElement.setAttribute('data-ktn-homepage', '1');
    document.documentElement.classList.remove('ktn-lms-page');
  }

  var pendingTimer = null;
  function scheduleApply() {
    if (pendingTimer) return;
    pendingTimer = window.setTimeout(function () {
      pendingTimer = null;
      applyDomLanguage(currentLang);
    }, 30);
  }

  if (window.__KTN_I18N_BOOTED__) {
    return;
  }
  window.__KTN_I18N_BOOTED__ = true;

  var api = {
    getLang: function () {
      return currentLang;
    },
    t: function (vi, en) {
      return currentLang === 'en' ? en : vi;
    },
    apply: function (lang) {
      var target = lang === 'en' || lang === 'vi' ? lang : currentLang;
      applyDomLanguage(target);
    },
    setLang: function (next, opts) {
      var target = next === 'en' ? 'en' : 'vi';
      var shouldNav = !opts || opts.navigate !== false;
      currentLang = persistLang(target);

      if (shouldNav && !isIzTeachBridge && window.location && window.location.protocol !== 'file:') {
        var path = window.location.pathname || '/';
        var cleanSearch = '';
        try {
          var spNav = new URLSearchParams(window.location.search || '');
          spNav.delete('lang');
          var qStr = spNav.toString();
          cleanSearch = qStr ? '?' + qStr : '';
        } catch (e) {
          cleanSearch = window.location.search || '';
        }
        var hash = window.location.hash || '';
        var host = (window.location.hostname || '').toLowerCase();
        var supportsEnRoutes =
          host === 'khongtunhi.com' ||
          host.endsWith('.khongtunhi.com') ||
          Boolean(window.__KTN_SUPPORTS_EN_ROUTES__) ||
          /^\/en(?:\/|$)/i.test(path);

        if (supportsEnRoutes) {
          if (target === 'en' && (path === '/' || path === '/home' || path === '/homepage')) {
            window.location.assign('/en' + cleanSearch + hash);
            return currentLang;
          }
          if (target === 'vi' && (path === '/en' || path === '/en/')) {
            window.location.assign('/' + cleanSearch + hash);
            return currentLang;
          }
        }
      }

      applyDomLanguage(currentLang);
      try {
        window.dispatchEvent(new CustomEvent('ktn-lang-change', { detail: { lang: currentLang } }));
      } catch (e) {}
      return currentLang;
    },
    toggleLang: function (opts) {
      return api.setLang(currentLang === 'en' ? 'vi' : 'en', opts);
    },
  };

  window.KTN_I18N = api;

  function boot() {
    if (isHomepagePath && document.documentElement) {
      document.documentElement.setAttribute('data-ktn-homepage', '1');
      document.documentElement.classList.remove('ktn-lms-page');
    }
    if (isIzTeachBridge) mountIzTeachBridgeToggle();
    applyDomLanguage(currentLang);
    if (typeof MutationObserver === 'function' && document.body) {
      var mo = new MutationObserver(function () {
        if (isApplying) return;
        if (currentLang === 'en') scheduleApply();
      });
      mo.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['src', 'srcset', 'alt', 'title', 'placeholder'],
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
