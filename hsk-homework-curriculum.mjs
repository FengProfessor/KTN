/**
 * HSK 1 & HSK 2 Standardized SBT Homework Curriculum + Detailed Guides
 *
 * Portable pure-JS ESM module (0 global fetch) shared across:
 * - cloudflare-worker-sw-proxy.js (/api/ktn/courses/units)
 * - local-worker-middleware.mjs
 * - Vitest curriculum integrity suites
 */

export const HSK1_COURSE_ID = '6adadba969897b0002482ca5';
export const HSK2_COURSE_ID = '6af2d9719a8b000002ad4bc0';
export const HSK3_COURSE_ID = '6b1817bc5c4bbe2a8257d2ef';

/**
 * Exact printed-page -> PDF-page offset verified against scanned PDFs:
 * - HSK 1 SBT (150p): printed p.1..61 -> +10; printed p.62..138 -> +12 (scanned duplicate at L9 p.61).
 * - HSK 2 SBT (180p): printed p.1..170 -> +10 across entire book.
 * - HSK 3 SBT (181p): printed p.1..181 -> +0 (1:1 match across entire book).
 */
export function getHskSbtPdfOffset(courseId, printedPage = 1) {
  const cleanCid = String(courseId || '').trim().toLowerCase();
  const p = Number(printedPage) || 1;
  if (cleanCid === HSK1_COURSE_ID) {
    return p >= 62 ? 12 : 10;
  }
  if (cleanCid === HSK3_COURSE_ID) {
    return 0;
  }
  return 10;
}

export function toHskSbtPdfPage(courseId, printedPage) {
  const p = Math.max(1, Number(printedPage) || 1);
  return p + getHskSbtPdfOffset(courseId, p);
}

export function parsePrintedPageSpan(pagesStr) {
  const nums = String(pagesStr || '')
    .match(/\d+/g)
    ?.map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0) || [];
  if (nums.length === 0) return { startPage: 1, endPage: 1 };
  return {
    startPage: Math.min(...nums),
    endPage: Math.max(...nums),
  };
}

function enrichTasksWithPdfPages(courseId, tasks) {
  return tasks.map((task) => {
    const { startPage, endPage } = parsePrintedPageSpan(task.pages);
    return {
      ...task,
      startPage,
      endPage,
      pdfStartPage: toHskSbtPdfPage(courseId, startPage),
      pdfEndPage: toHskSbtPdfPage(courseId, endPage),
    };
  });
}

function makeHsk1StudyGuide({ lessonNum, hasWriting, hasFile1, hasFile2, sbtPageRange, writingPages, mockExam }) {
  const steps = [];
  if (hasWriting) {
    steps.push(
      `Bước 1 — Luyện viết chữ Hán (trang ${writingPages}): Tô theo nét mẫu từng chữ mới, chú ý quy tắc viết ngang trước sổ sau, trên trước dưới sau rồi tự viết lại 2–3 dòng.`
    );
  }
  if (hasFile1) {
    steps.push(
      `Bước ${steps.length + 1} — Mở File 1 (听读练): Nghe từng câu 2 lần; lần 1 chọn đáp án nhanh, lần 2 nghe lại và đọc đuổi theo băng để chuẩn thanh điệu.`
    );
  }
  if (hasFile2) {
    steps.push(
      `Bước ${steps.length + 1} — Mở File 2 (模拟测练): Làm liên tục như phòng thi thật, không bấm dừng giữa chừng; câu nào chưa nghe kịp đánh dấu lại để nghe kiểm tra sau.`
    );
  }
  steps.push(
    `Bước ${steps.length + 1} — Hoàn thành phần Đọc hiểu: Đọc kỹ chữ Hán kết hợp Pinyin (nếu có), gạch chân từ khóa chủ ngữ/động từ trước khi nối hoặc chọn đáp án (trang ${sbtPageRange}).`
  );
  if (mockExam) {
    steps.push(
      `Bước tổng kết — Làm Đề thi mô phỏng HSK cấp 1 (từ trang ${mockExam.startPage}) cùng file nghe ${mockExam.audioFileHint} trong 40 phút liên tục để tự đánh giá toàn khóa.`
    );
  }
  return {
    steps,
    tips: [
      'Đối với dạng bài nghe luôn mở đúng file nghe theo từng mục (File 1 听读练 trước, File 2 模拟测练 sau) trong tab Học liệu.',
      'Nếu gặp câu nghe không kịp hoặc chữ Hán dễ nhầm, bấm nút "Hỏi giáo viên bài tập này" kèm số trang để thầy/cô gửi ghi âm đọc mẫu.',
    ],
    submissionGuide:
      'Chụp ảnh rõ nét các trang SBT đã làm (hoặc thu âm đọc lại bài khóa/từ mới) rồi tải lên ở mục Nộp bài bên dưới.',
  };
}

function makeHsk2StudyGuide({ lessonNum, listenPages, readPages, writePage, mockExam }) {
  const fileNote =
    lessonNum === 15
      ? 'Mở đúng File 15 trong Học liệu (chú ý bản hướng dẫn PDF in nhầm thành "file 14", bài 15 dùng file nghe số 15).'
      : `Mở File ${lessonNum} trong mục Học liệu để làm phần Nghe hiểu (trang ${listenPages}).`;
  const steps = [
    `Bước 1 — Phần Nghe hiểu (trang ${listenPages}): ${fileNote} Nghe trọn 1 lượt để chọn đáp án, sau đó nghe lại câu sai và nhẩm theo tốc độ người bản xứ.`,
    `Bước 2 — Phần Đọc hiểu (trang ${readPages}): Tập đọc trực tiếp chữ Hán (hạn chế nhìn phiên âm nếu đề còn hỗ trợ), xác định ngữ pháp trọng tâm của Bài ${lessonNum} trước khi chọn đáp án.`,
    `Bước 3 — Phần Viết (trang ${writePage}): Sắp xếp câu / điền từ hoặc viết câu hoàn chỉnh theo đúng trật tự Thời gian – Địa điểm – Hành động / Bổ ngữ trọng tâm của bài.`,
  ];
  if (mockExam) {
    steps.push(
      `Bước tổng kết — Làm Bài thi mô phỏng HSK cấp 2 (từ trang ${mockExam.startPage}) cùng file nghe ${mockExam.audioFileHint} để kiểm tra năng lực chuẩn bị thi HSK 2.`
    );
  }
  return {
    steps,
    tips: [
      'Làm đủ 3 kỹ năng theo đúng thứ tự Nghe → Đọc → Viết trong 1 buổi học (khoảng 35–45 phút).',
      'Khi sai cấu trúc câu ở phần Viết, bấm "Hỏi" ngay tại mục đó để giáo viên phân tích lỗi trật tự từ.',
    ],
    submissionGuide:
      'Chụp ảnh các trang bài làm Nghe – Đọc – Viết rõ chữ (tối đa 5 ảnh/PDF) hoặc đính kèm thêm bản thu âm đọc câu vừa viết.',
  };
}

function makeHsk3StudyGuide({ lessonNum, vocabPages, listenPages, readPages, writePages, mockExam }) {
  const steps = [
    `Bước 1 — Chữ Hán & Từ vựng (trang ${vocabPages}): Tập viết chữ gần giống nhau, đọc các cụm từ ghép và điền từ vào chỗ trống ở phần Lớp học của Tiểu Ngữ.`,
    `Bước 2 — Luyện đọc Giáo trình SGK theo dòng & hoàn thành phần Nghe SBT (trang ${listenPages}): Nghe trọn lượt các câu 1–10 khi có file nghe SBT, hoặc đọc lời thoại trước rồi đối chiếu đáp án.`,
    `Bước 3 — Phần Đọc hiểu (trang ${readPages}): Làm các dạng nối câu hội thoại (11–15), chọn từ điền vào chỗ trống (16–20) và đọc đoạn văn chọn đáp án đúng (21–24).`,
    `Bước 4 — Phần Viết (trang ${writePages}): Nhìn Pinyin gõ/viết chữ Hán đúng (25–27) và nhìn tranh đặt câu hoàn chỉnh (28–30) rồi chụp ảnh vở gửi thầy/cô.`,
  ];
  if (mockExam) {
    steps.push(
      `Bước tổng kết — Làm Đề thi mô phỏng HSK cấp 3 (từ trang ${mockExam.startPage}) gồm 70 câu Nghe – Đọc – Viết để tự đánh giá toàn khóa.`
    );
  }
  return {
    steps,
    tips: [
      `Mở song song tab Đọc giáo trình (SGK) Bài ${lessonNum} để nghe 4 bài khoá + từ mới có dòng gạch chân chạy theo giọng đọc.`,
      'Chữ viết tay ở phần Tô chữ & Đặt câu theo tranh có thể chụp ảnh tải lên chung 1 lần khi nộp bài.',
    ],
    submissionGuide:
      'Làm trực tiếp các câu trắc nghiệm & điền chữ trên trang SBT, kèm ảnh chụp vở viết hoặc thu âm đọc bài khoá rồi bấm "Kiểm tra & Nộp bài".',
  };
}

const RAW_HSK1 = [
  {
    lessonNum: 1,
    titleZh: 'AI小语，你好！',
    titleVi: 'Xin chào AI Tiểu Ngữ!',
    grammar: 'Lời chào hỏi cơ bản, Đại từ xưng hô 你 (Bạn), 我 (Tôi), 您 (Ngài)',
    sbtStartPage: 4,
    sbtPageRange: '04',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–5',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: '听读练',
        pages: '04',
        exerciseRange: 'Bài 1–5',
        howTo: 'Mở File 1 (听读练), nghe phân biệt thanh mẫu, vận mẫu và 4 thanh điệu rồi khoanh đáp án bài 1–5.',
      },
    ],
  },
  {
    lessonNum: 2,
    titleZh: '我叫李文',
    titleVi: 'Mình tên là Lý Văn',
    grammar: 'Hỏi tên với 什么名字, Động từ 叫 (Tên là), Họ và tên tiếng Trung',
    sbtStartPage: 8,
    sbtPageRange: '08',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–4',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: '听读练',
        pages: '08',
        exerciseRange: 'Bài 1–4',
        howTo: 'Mở File 1 (听读练), nghe phân biệt âm đọc và mẫu câu hỏi tên với 叫 / 什么名字 ở trang 08.',
      },
    ],
  },
  {
    lessonNum: 3,
    titleZh: '我是中国人',
    titleVi: 'Tôi là người Trung Quốc',
    grammar: 'Động từ phán đoán 是, Câu nghi vấn 吗, Tên các quốc gia',
    sbtStartPage: 11,
    sbtPageRange: '11, 12',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–4',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: 'Phần bài tập',
        pages: '11, 12',
        exerciseRange: 'Bài 1–4',
        howTo: 'Mở File 1 (luyện nghe phần bài tập), nghe câu hỏi quốc tịch với 是 / 吗 và hoàn thành bài 1–4.',
      },
    ],
  },
  {
    lessonNum: 4,
    titleZh: '我有两个孩子',
    videoTitleZh: '这是我的一家',
    titleVi: 'Tôi có hai người con (Video: Đây là gia đình của tôi)',
    grammar: 'Đại từ chỉ thị 这 / 那, Trợ từ sở hữu 的, Thành viên gia đình & Lượng từ 口, 个, 两',
    sbtStartPage: 15,
    sbtPageRange: '15–21',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–4',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: '听读练',
        pages: '15',
        exerciseRange: 'Bài 1–4',
        howTo: 'Nghe File 1 để ôn phát âm từ mới gia đình và thanh nhẹ (爸爸, 妈妈, 孩子).',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '16–18',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Bấm File 2 (模拟测练) và làm một mạch qua các phần chọn tranh, đúng/sai trang 16–18.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '19–21',
        exerciseRange: 'Phần đọc',
        howTo: 'Ghép tranh và chọn câu trả lời đúng với 这 / 那 / 的 / 两 ở trang 19–21.',
      },
    ],
  },
  {
    lessonNum: 5,
    titleZh: '今天我休息',
    titleVi: 'Hôm nay tôi được nghỉ',
    grammar: 'Các ngày trong tuần (星期), Ngày tháng, Trạng ngữ chỉ thời gian',
    sbtStartPage: 23,
    sbtPageRange: '23–30',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–3',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: '听读练',
        pages: '23, 24',
        exerciseRange: 'Bài 1–3',
        howTo: 'Nghe File 1 nhận diện các thứ trong tuần (星期一 đến 星期日) và thanh 1/2/3/4.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '25–27',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练), chú ý mốc ngày tháng (几月几号) khi nghe hội thoại trang 25–27.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '28–30',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành phần Đọc hiểu về thứ ngày, lịch nghỉ ngơi trang 28–30.',
      },
    ],
  },
  {
    lessonNum: 6,
    titleZh: '你的手机号是多少？',
    titleVi: 'Số điện thoại của bạn là bao nhiêu?',
    grammar: 'Đọc số đếm 0–99, Số điện thoại (yāo cho số 1), Từ hỏi 多少',
    sbtStartPage: 32,
    sbtPageRange: '32–38',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 1 (听读练), làm bài tập 1–2',
        audioFileHint: 'File 1 · 听读练',
        audioMatchKey: '听读练',
        pages: '32',
        exerciseRange: 'Bài 1–2',
        howTo: 'Nghe File 1 ghi lại chính xác chữ số (nhớ số 1 trong SĐT đọc là yāo).',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '33–35',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 33–35, bắt nhanh từ khóa số đếm và 多少.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '36–38',
        exerciseRange: 'Phần đọc',
        howTo: 'Đọc câu hỏi & đối chiếu số đếm, số điện thoại trang 36–38.',
      },
    ],
  },
  {
    lessonNum: 7,
    titleZh: '我晚上六点半下班',
    titleVi: 'Tôi tan làm lúc sáu rưỡi tối',
    grammar: 'Giờ giấc (点, 分, 半), Buổi trong ngày (上午, 下午, 晚上), Lịch trình hoạt động',
    sbtStartPage: 42,
    sbtPageRange: '42–47',
    tasks: [
      {
        order: 1,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '42–44',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 42–44, ghi chú nhanh giờ (点/半) ra nháp để chọn đúng tranh.',
      },
      {
        order: 2,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '45–47',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành các bài tập Đọc hiểu thời gian biểu trang 45–47.',
      },
    ],
  },
  {
    lessonNum: 8,
    titleZh: '我爸爸也在医院工作',
    titleVi: 'Bố tôi cũng làm việc ở bệnh viện',
    grammar: 'Phó từ 也, Giới từ 在 + Địa điểm + Động từ, Các ngành nghề phổ biến',
    sbtStartPage: 50,
    sbtPageRange: '50–56',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 2–4',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '50',
        exerciseRange: 'Viết bài 2–4',
        howTo: 'Luyện viết chữ Hán đúng thứ tự nét ở bài 2–4 trang 50 (chú ý bộ thủ liên quan nghề nghiệp/địa điểm).',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '51–53',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Mở File 2 (模拟测练), nghe phân biệt nơi làm việc (医院, 学校, 商店) ở trang 51–53.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '54–56',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành phần Đọc hiểu cấu trúc 在 + Địa điểm + Động từ trang 54–56.',
      },
    ],
  },
  {
    lessonNum: 9,
    titleZh: '我明天上午在学校学习',
    titleVi: 'Sáng mai tôi học ở trường',
    grammar: 'Trật tự Thời gian – Địa điểm – Hành động, Địa điểm trong trường học',
    sbtStartPage: 58,
    sbtPageRange: '58–65',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 1–3',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '58, 59',
        exerciseRange: 'Viết bài 1–3',
        howTo: 'Viết đầy đủ bài 1–3 trang 58–59, chú ý phân biệt nét phẩy/mác và kết cấu chữ.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '60–62',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Mở File 2 (模拟测练), nghe kỹ mốc thời gian và địa điểm trang 60–62.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '63–65',
        exerciseRange: 'Phần đọc',
        howTo: 'Làm phần Đọc hiểu trang 63–65, chú ý trật tự câu Thời gian → Địa điểm → Hành động.',
      },
    ],
  },
  {
    lessonNum: 10,
    titleZh: '这儿的苹果真便宜',
    titleVi: 'Táo ở đây rẻ thật đấy!',
    grammar: 'Phó từ cảm thán 真, Mua sắm và hỏi giá (多少钱, 斤, 块)',
    sbtStartPage: 67,
    sbtPageRange: '67–74',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 1–3',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '67, 68',
        exerciseRange: 'Viết bài 1–3',
        howTo: 'Hoàn thành luyện viết chữ Hán bài 1–3 trang 67, 68.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '69–71',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 69–71, nắm nhanh giá tiền (块/毛) và tên hoa quả.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '72–74',
        exerciseRange: 'Phần đọc',
        howTo: 'Làm phần Đọc hiểu về mua bán & cảm thán với 真 trang 72–74.',
      },
    ],
  },
  {
    lessonNum: 11,
    titleZh: '我读大学呢',
    titleVi: 'Tôi đang học đại học',
    grammar: 'Trợ từ 呢 biểu thị hành động đang diễn ra, Cấp bậc học vấn',
    sbtStartPage: 76,
    sbtPageRange: '76–83',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 1–3',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '76, 77',
        exerciseRange: 'Viết bài 1–3',
        howTo: 'Luyện viết chữ Hán bài 1–3 trang 76, 77 sạch đẹp, cân đối khung ô chữ mễ.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '78–80',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 78–80 để phân biệt hoạt động đang diễn ra với 呢.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '81–83',
        exerciseRange: 'Phần đọc',
        howTo: 'Làm phần Đọc hiểu trang 81–83, chú ý chọn câu khớp ngữ cảnh hỏi–đáp.',
      },
    ],
  },
  {
    lessonNum: 12,
    titleZh: '昨天下雪了',
    titleVi: 'Hôm qua tuyết rơi rồi',
    grammar: 'Trợ từ động thái 了 (Hành động/biến đổi đã xảy ra), Thời tiết và bốn mùa',
    sbtStartPage: 85,
    sbtPageRange: '85–92',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 1–3',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '85, 86',
        exerciseRange: 'Viết bài 1–3',
        howTo: 'Luyện viết chữ Hán bài 1–3 trang 85, 86 (chữ về thời tiết, mưa tuyết, nóng lạnh).',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '87–89',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 87–89 về dự báo thời tiết hôm qua/hôm nay.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '90–92',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành phần Đọc hiểu trang 90–92, chú ý mốc thời gian hôm qua/hôm nay & chữ 了.',
      },
    ],
  },
  {
    lessonNum: 13,
    titleZh: '请给我一杯茶',
    titleVi: 'Xin cho tôi một cốc trà',
    grammar: 'Câu cầu khiến với 请, Động từ 给, Lượng từ đồ uống 杯, 瓶',
    sbtStartPage: 95,
    sbtPageRange: '95–101',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 2, 3',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '95',
        exerciseRange: 'Viết bài 2, 3',
        howTo: 'Hoàn thành luyện viết chữ Hán bài 2 và 3 trang 95.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '96–98',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 96–98 phân biệt tên đồ uống và số lượng.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '99–101',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành phần Đọc hiểu giao tiếp gọi đồ uống với 请给我... trang 99–101.',
      },
    ],
  },
  {
    lessonNum: 14,
    titleZh: '我看了一个电影',
    titleVi: 'Tôi đã xem một bộ phim',
    grammar: 'Cấu trúc Động từ + 了 + Số lượng từ + Tân ngữ, Hoạt động giải trí',
    sbtStartPage: 103,
    sbtPageRange: '103–110',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 1, 2',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '103, 104',
        exerciseRange: 'Viết bài 1, 2',
        howTo: 'Hoàn thành luyện viết chữ Hán bài 1, 2 trang 103, 104.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '105–107',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 105–107 về các hoạt động đã làm.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '108–110',
        exerciseRange: 'Phần đọc',
        howTo: 'Làm phần Đọc hiểu cấu trúc V + 了 + Tân ngữ trang 108–110.',
      },
    ],
  },
  {
    lessonNum: 15,
    titleZh: '大兴机场见',
    titleVi: 'Hẹn gặp ở sân bay Đại Hưng!',
    grammar: 'Phương tiện giao thông (飞机, 出租车), Lời hẹn gặp (见), Tổng kết HSK 1',
    sbtStartPage: 113,
    sbtPageRange: '113–119',
    tasks: [
      {
        order: 1,
        skill: 'writing',
        label: 'Luyện viết chữ Hán bài 2',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '113',
        exerciseRange: 'Viết bài 2',
        howTo: 'Luyện viết chữ Hán bài 2 trang 113.',
      },
      {
        order: 2,
        skill: 'listening',
        label: 'Nghe File 2 (模拟测练), làm bài tập nghe mô phỏng',
        audioFileHint: 'File 2 · 模拟测练',
        audioMatchKey: '模拟测练',
        pages: '114–116',
        exerciseRange: 'Nghe mô phỏng',
        howTo: 'Nghe File 2 (模拟测练) trang 114–116 về phương tiện đi lại và địa điểm hẹn gặp.',
      },
      {
        order: 3,
        skill: 'reading',
        label: 'Làm bài tập phần Đọc',
        audioFileHint: null,
        audioMatchKey: null,
        pages: '117–119',
        exerciseRange: 'Phần đọc',
        howTo: 'Hoàn thành phần Đọc hiểu trang 117–119 trước khi bước vào bài thi mô phỏng tổng kết.',
      },
    ],
    mockExam: {
      title: 'Bài thi mô phỏng HSK cấp 1',
      startPage: '122',
      audioFileHint: '模拟测试',
      note: 'Sau khi hoàn thành đủ 15 bài, làm trọn bộ Bài thi mô phỏng HSK cấp 1 từ trang 122 cùng file nghe 模拟测试 (~40 phút).',
    },
  },
];

const RAW_HSK2 = [
  { lessonNum: 1, titleZh: '她请我们吃了北京烤鸭', titleVi: 'Cô ấy mời chúng tôi ăn vịt quay Bắc Kinh', grammar: 'Động từ + 了 diễn tả sự việc đã hoàn thành, mời mọc & ăn uống', listenPages: '03–05', readPages: '06–09', writePage: '10' },
  { lessonNum: 2, titleZh: '还是打车去北大吧', titleVi: 'Hay là bắt taxi đến Đại học Bắc Kinh đi', grammar: 'Câu đề nghị với 还是……吧, so sánh lựa chọn phương tiện', listenPages: '13–15', readPages: '16–19', writePage: '20' },
  { lessonNum: 3, titleZh: '我想西安旅游', titleVi: 'Tôi muốn đi du lịch Tây An', grammar: 'Động từ năng nguyện 想 / 要, hỏi lộ trình & kế hoạch du lịch', listenPages: '23–25', readPages: '26–29', writePage: '30' },
  { lessonNum: 4, titleZh: '你穿红色的很好看', titleVi: 'Bạn mặc đồ màu đỏ rất đẹp', grammar: 'Cụm chữ 的 (màu sắc/thuộc tính), nhận xét trang phục', listenPages: '33–35', readPages: '36–39', writePage: '40' },
  { lessonNum: 5, titleZh: '第一次去中国朋友家', titleVi: 'Lần đầu tiên đến nhà bạn người Trung Quốc', grammar: 'Số thứ tự 第一 + Lượng từ, phép lịch sự khi thăm nhà', listenPages: '43–45', readPages: '46–49', writePage: '50' },
  { lessonNum: 6, titleZh: '小雪生日快乐', titleVi: 'Chúc mừng sinh nhật Tiểu Tuyết', grammar: 'Cấu trúc tặng quà với 给, chúc mừng & biểu thị mục đích', listenPages: '53–55', readPages: '56–59', writePage: '60' },
  { lessonNum: 7, titleZh: '他篮球打得很好', titleVi: 'Cậu ấy chơi bóng rổ rất giỏi', grammar: 'Bổ ngữ trạng thái Động từ + 得 + Tính từ (và lặp động từ)', listenPages: '63–65', readPages: '66–69', writePage: '70' },
  { lessonNum: 8, titleZh: '虽然你忘了，但是我记得', titleVi: 'Tuy bạn quên rồi nhưng tôi vẫn nhớ', grammar: 'Cặp liên từ nhượng bộ 虽然……，但是……', listenPages: '73–75', readPages: '76–79', writePage: '80' },
  { lessonNum: 9, titleZh: '我去买杯奶茶', titleVi: 'Tôi đi mua một cốc trà sữa', grammar: 'Câu liên động (V1 + đi/đến làm V2), mua đồ uống', listenPages: '83–85', readPages: '86–89', writePage: '90' },
  { lessonNum: 10, titleZh: '就要考试了', titleVi: 'Sắp đến kỳ thi rồi', grammar: 'Cấu trúc sắp diễn ra 快 / 要 / 就要……了', listenPages: '93–95', readPages: '96–99', writePage: '100' },
  { lessonNum: 11, titleZh: '我最喜欢吃中国菜', titleVi: 'Tôi thích ăn món Trung Quốc nhất', grammar: 'Phó từ chỉ mức độ cao nhất 最, khẩu vị món ăn', listenPages: '103–105', readPages: '106–109', writePage: '110' },
  { lessonNum: 12, titleZh: '这里比北京冷多了', titleVi: 'Ở đây lạnh hơn Bắc Kinh nhiều', grammar: 'Câu so sánh hơn với A 比 B + Tính từ + 多了 / 一点儿', listenPages: '113–115', readPages: '116–119', writePage: '120' },
  { lessonNum: 13, titleZh: '我们爱上中文课', titleVi: 'Chúng tôi thích học tiết tiếng Trung', grammar: 'Động từ kết hợp 上 (爱上, 喜欢上) & đời sống lớp học', listenPages: '123–125', readPages: '126–129', writePage: '130' },
  { lessonNum: 14, titleZh: '一个人过年多没意思啊', titleVi: 'Một mình đón Tết chán biết bao', grammar: 'Câu cảm thán 多……啊, từ vựng đón Tết & phong tục', listenPages: '133–135', readPages: '136–139', writePage: '140' },
  {
    lessonNum: 15,
    titleZh: '我想再去一次中国',
    titleVi: 'Tôi muốn đi Trung Quốc thêm một lần nữa',
    grammar: 'Phó từ 再 (lặp lại ở tương lai) + Bổ ngữ động lượng 一次, Tổng kết HSK 2',
    listenPages: '143–145',
    readPages: '146–149',
    writePage: '150',
    mockExam: {
      title: 'Bài thi mô phỏng HSK cấp 2',
      startPage: '152',
      audioFileHint: '模拟测试',
      note: 'Sau khi hoàn thành đủ 15 bài, làm trọn bộ Bài thi mô phỏng HSK cấp 2 từ trang 152 cùng file nghe 模拟测试 (~55 phút).',
    },
  },
];

export const HSK1_SBT_CURRICULUM = RAW_HSK1.map((item) => {
  const hasWriting = item.tasks.some((t) => t.skill === 'writing');
  const writingTask = item.tasks.find((t) => t.skill === 'writing');
  const hasFile1 = item.tasks.some((t) => String(t.audioFileHint || '').includes('File 1'));
  const hasFile2 = item.tasks.some((t) => String(t.audioFileHint || '').includes('File 2'));
  const enrichedTasks = enrichTasksWithPdfPages(HSK1_COURSE_ID, item.tasks);
  const { startPage: sbtStartPage, endPage: sbtEndPage } = parsePrintedPageSpan(item.sbtPageRange);
  const sbtPdfOffset = getHskSbtPdfOffset(HSK1_COURSE_ID, sbtStartPage);
  const mockExam = item.mockExam
    ? {
        ...item.mockExam,
        pdfStartPage: toHskSbtPdfPage(HSK1_COURSE_ID, Number(item.mockExam.startPage) || 122),
        pdfEndPage: 150,
      }
    : undefined;
  return {
    ...item,
    courseId: HSK1_COURSE_ID,
    sbtStartPage,
    sbtEndPage,
    sbtPdfOffset,
    sbtPdfStartPage: toHskSbtPdfPage(HSK1_COURSE_ID, sbtStartPage),
    sbtPdfEndPage: toHskSbtPdfPage(HSK1_COURSE_ID, sbtEndPage),
    tasks: enrichedTasks,
    mockExam,
    studyGuide: makeHsk1StudyGuide({
      lessonNum: item.lessonNum,
      hasWriting,
      hasFile1,
      hasFile2,
      sbtPageRange: item.sbtPageRange,
      writingPages: writingTask ? writingTask.pages : '',
      mockExam: mockExam || null,
    }),
    completionCriteria: `Hoàn thành đủ các mục SBT trang ${item.sbtPageRange}${mockExam ? ` (và Đề mô phỏng từ trang ${mockExam.startPage})` : ''}; chụp ảnh bài làm rõ nét hoặc thu âm đọc bài nộp giáo viên.`,
  };
});

export const HSK2_SBT_CURRICULUM = RAW_HSK2.map((item) => {
  const fileLabel = `File ${item.lessonNum}`;
  const isL15 = item.lessonNum === 15;
  const tasks = enrichTasksWithPdfPages(HSK2_COURSE_ID, [
    {
      order: 1,
      skill: 'listening',
      label: isL15
        ? `Nghe File 15 (tài liệu PDF ghi nhầm file 14), làm bài tập nghe`
        : `Nghe ${fileLabel}, làm bài tập nghe hiểu`,
      audioFileHint: isL15 ? 'File 15 (PDF ghi nhầm 14)' : fileLabel,
      audioMatchKey: `第${String(item.lessonNum).padStart(2, '0')}课`,
      pages: item.listenPages,
      exerciseRange: 'Phần nghe',
      howTo: isL15
        ? `Mở File 15 (bên trên trang SBT) để làm trang ${item.listenPages} (lưu ý bản hướng dẫn PDF in nhầm "file 14").`
        : `Bấm nghe ${fileLabel} ngay phía trên để làm phần Nghe hiểu trang ${item.listenPages}.`,
    },
    {
      order: 2,
      skill: 'reading',
      label: `Làm bài tập phần Đọc`,
      audioFileHint: null,
      audioMatchKey: null,
      pages: item.readPages,
      exerciseRange: 'Phần đọc',
      howTo: `Đọc kỹ ngữ cảnh và cấu trúc "${item.grammar}" để chọn đáp án phần Đọc trang ${item.readPages}.`,
    },
    {
      order: 3,
      skill: 'writing',
      label: `Làm bài tập phần Viết`,
      audioFileHint: null,
      audioMatchKey: null,
      pages: item.writePage,
      exerciseRange: 'Phần viết',
      howTo: `Vận dụng từ mới và cấu trúc "${item.grammar}" để hoàn thành phần Viết trang ${item.writePage}.`,
    },
  ]);
  const sbtStartPage = Number(item.listenPages.split(/[-–]/)[0]) || 3;
  const sbtEndPage = Number(item.writePage) || sbtStartPage;
  const sbtPageRange = `${item.listenPages.split(/[-–]/)[0]}–${item.writePage}`;
  const sbtPdfOffset = getHskSbtPdfOffset(HSK2_COURSE_ID, sbtStartPage);
  const mockExam = item.mockExam
    ? {
        ...item.mockExam,
        pdfStartPage: toHskSbtPdfPage(HSK2_COURSE_ID, Number(item.mockExam.startPage) || 152),
        pdfEndPage: 180,
      }
    : undefined;
  return {
    ...item,
    courseId: HSK2_COURSE_ID,
    sbtStartPage,
    sbtEndPage,
    sbtPdfOffset,
    sbtPdfStartPage: toHskSbtPdfPage(HSK2_COURSE_ID, sbtStartPage),
    sbtPdfEndPage: toHskSbtPdfPage(HSK2_COURSE_ID, sbtEndPage),
    sbtPageRange,
    tasks,
    mockExam,
    studyGuide: makeHsk2StudyGuide({
      lessonNum: item.lessonNum,
      listenPages: item.listenPages,
      readPages: item.readPages,
      writePage: item.writePage,
      mockExam: mockExam || null,
    }),
    completionCriteria: `Hoàn thành đủ Nghe (${item.listenPages}) · Đọc (${item.readPages}) · Viết (${item.writePage})${mockExam ? ` + Đề mô phỏng từ trang ${mockExam.startPage}` : ''} và chụp ảnh rõ nét gửi giáo viên.`,
  };
});

const RAW_HSK3 = [
  { lessonNum: 1, titleZh: '我们去机场接你们', titleVi: 'Anh chị sẽ đến sân bay đón các em', grammar: 'Cụm từ “看上去/看起来”, Đại từ nghi vấn dùng linh hoạt (1), Định ngữ đa tầng', sgkStartPage: 1, sbtStartPage: 1, sbtEndPage: 10 },
  { lessonNum: 2, titleZh: '你们想吃什么就点什么', titleVi: 'Các em muốn ăn món gì thì gọi món đó', grammar: 'Câu ghép “又……又……”, Đại từ nghi vấn dùng linh hoạt (2)(3)', sgkStartPage: 10, sbtStartPage: 11, sbtEndPage: 19 },
  { lessonNum: 3, titleZh: '这个小区挺好的', titleVi: 'Khu dân cư này khá tốt', grammar: 'Phó từ “挺”, Bổ ngữ trình độ (1), Phó từ “就” và “才”', sgkStartPage: 19, sbtStartPage: 20, sbtEndPage: 28 },
  { lessonNum: 4, titleZh: '这家宾馆跟别的都不一样', titleVi: 'Khách sạn này không giống như những khách sạn khác', grammar: 'Cấu trúc “一……也/都+不/没……”, Câu so sánh (9), “除了……（以外），……都/还/也……”', sgkStartPage: 29, sbtStartPage: 29, sbtEndPage: 37 },
  { lessonNum: 5, titleZh: '这样的照片才好看', titleVi: 'Những bức ảnh như thế này mới đẹp', grammar: 'Bổ ngữ trình độ (2), Lượng từ lặp lại, Câu tồn hiện (3), “……了……就……”', sgkStartPage: 38, sbtStartPage: 38, sbtEndPage: 46 },
  { lessonNum: 6, titleZh: '高铁上还可以点外卖', titleVi: 'Trên tàu cao tốc vẫn có thể đặt đồ ăn giao tận nơi', grammar: 'Cấu trúc “该……了”, Câu giả định “如果……，就……”, Cụm từ “越来越”', sgkStartPage: 47, sbtStartPage: 47, sbtEndPage: 56 },
  { lessonNum: 7, titleZh: '那条裙子比短裤更好看', titleVi: 'Chiếc váy đó đẹp hơn quần soóc', grammar: 'Câu liên động (2), Câu so sánh (10), Bổ ngữ trình độ (3), “不但……，而且……”', sgkStartPage: 57, sbtStartPage: 57, sbtEndPage: 65 },
  { lessonNum: 8, titleZh: '今天我出院了', titleVi: 'Hôm nay tôi xuất viện rồi', grammar: 'Bổ ngữ xu hướng mở rộng (1), Từ li hợp (2), Bổ ngữ thời lượng (2), “……以前/以后/前/后”', sgkStartPage: 67, sbtStartPage: 66, sbtEndPage: 74 },
  { lessonNum: 9, titleZh: '打不好没关系', titleVi: 'Chơi không tốt cũng không sao', grammar: 'Câu mục đích “为了……，……”, Bổ ngữ khả năng, “越 A 越 B”', sgkStartPage: 76, sbtStartPage: 75, sbtEndPage: 84 },
  { lessonNum: 10, titleZh: '你明天再把书还给我', titleVi: 'Ngày mai em trả lại sách cho cô nhé', grammar: 'Câu chữ “把” (1)(2), Cấu trúc “在……上/中/下”', sgkStartPage: 86, sbtStartPage: 85, sbtEndPage: 93 },
  { lessonNum: 11, titleZh: '看来我没办法解决这个问题', titleVi: 'Xem ra em không thể giải quyết vấn đề này', grammar: '“还是” và “或者”, Cụm từ “看来”, Câu chữ “把” (3), “对……来说”', sgkStartPage: 95, sbtStartPage: 94, sbtEndPage: 102 },
  { lessonNum: 12, titleZh: '这个季节天气变化很快', titleVi: 'Thời tiết thay đổi rất nhanh vào mùa này', grammar: 'Câu lựa chọn “或者……，或者……”, Bổ ngữ xu hướng mở rộng (2)(3), Phó từ “就”', sgkStartPage: 104, sbtStartPage: 103, sbtEndPage: 111 },
  { lessonNum: 13, titleZh: '我的新邻居来自英国', titleVi: 'Hàng xóm mới của tôi đến từ Vương quốc Anh', grammar: 'Câu giả định “……的话，就……”, Câu chữ “把” (4), “一边……，一边……”', sgkStartPage: 115, sbtStartPage: 112, sbtEndPage: 120 },
  { lessonNum: 14, titleZh: '这本书被别人借走了', titleVi: 'Quyển sách này đã bị người khác mượn rồi', grammar: 'Câu bị động (1), “先……，再/然后……”, “×什么（啊）”', sgkStartPage: 124, sbtStartPage: 121, sbtEndPage: 129 },
  { lessonNum: 15, titleZh: '我是半个南京人', titleVi: 'Em cũng là một nửa người Nam Kinh', grammar: 'Giới từ “根据”, Lượng từ lặp “数词+量词+数词+量词”, “在……看来”, “不一会儿”', sgkStartPage: 133, sbtStartPage: 130, sbtEndPage: 138 },
  { lessonNum: 16, titleZh: '我听说有的熊猫出国了', titleVi: 'Con nghe nói có một số con gấu trúc đã ra nước ngoài', grammar: '“一会儿……，一会儿……”, Giới từ “关于”, “一般来说”, Câu so sánh (11)', sgkStartPage: 144, sbtStartPage: 139, sbtEndPage: 147 },
  { lessonNum: 17, titleZh: '我要多向认真的人学习', titleVi: 'Mình sẽ học hỏi từ những người cẩn thận', grammar: 'Giới từ “向”, “不是……吗？”, “……，更……”, “只有……，才……”', sgkStartPage: 154, sbtStartPage: 148, sbtEndPage: 156 },
  {
    lessonNum: 18,
    titleZh: '我学会了包饺子',
    titleVi: 'Cháu đã học được cách gói sủi cảo',
    grammar: 'Cách diễn tả số ước lượng, “刚才” và “刚刚”, “只要……，就……”, “从……起”',
    sgkStartPage: 163,
    sbtStartPage: 157,
    sbtEndPage: 165,
    mockExam: {
      title: 'Bài thi mô phỏng HSK cấp 3',
      startPage: '167',
      audioFileHint: '模拟测试',
      note: 'Sau khi hoàn thành đủ 18 bài, làm trọn bộ Bài thi mô phỏng HSK cấp 3 từ trang 167 (70 câu, ~83 phút).',
    },
  },
];

export const HSK3_SBT_CURRICULUM = RAW_HSK3.map((item) => {
  const s = item.sbtStartPage;
  const e = item.sbtEndPage;
  const vocabPages = `${String(s).padStart(2, '0')}–${String(s + 2).padStart(2, '0')}`;
  const listenPages = `${String(s + 3).padStart(2, '0')}–${String(s + 4).padStart(2, '0')}`;
  const readPages = `${String(s + 5).padStart(2, '0')}–${String(s + 7).padStart(2, '0')}`;
  const writePages = `${String(s + 8).padStart(2, '0')}–${String(e).padStart(2, '0')}`;
  const tasks = enrichTasksWithPdfPages(HSK3_COURSE_ID, [
    {
      order: 1,
      skill: 'writing',
      label: `Luyện chữ Hán & điền từ (Tiểu Ngữ giảng đường)`,
      audioFileHint: null,
      audioMatchKey: null,
      pages: vocabPages,
      exerciseRange: 'Phần chữ & từ vựng',
      howTo: `Tô theo nét chữ Hán phân biệt hình dáng và chọn từ điền chỗ trống ở trang ${vocabPages}.`,
    },
    {
      order: 2,
      skill: 'listening',
      label: `Làm bài tập Nghe hiểu SBT (Câu 1–10)`,
      audioFileHint: `SBT Bài ${item.lessonNum}`,
      audioMatchKey: null,
      pages: listenPages,
      exerciseRange: 'Câu 1–10',
      howTo: `Hoàn thành 10 câu Nghe hiểu (chọn ảnh & đáp án A/B/C) ở trang ${listenPages}.`,
    },
    {
      order: 3,
      skill: 'reading',
      label: `Làm bài tập Đọc hiểu (Câu 11–24)`,
      audioFileHint: null,
      audioMatchKey: null,
      pages: readPages,
      exerciseRange: 'Câu 11–24',
      howTo: `Vận dụng ngữ pháp "${item.grammar}" để làm 14 câu Đọc hiểu ở trang ${readPages}.`,
    },
    {
      order: 4,
      skill: 'writing',
      label: `Làm bài tập Viết chữ & đặt câu theo tranh (Câu 25–30)`,
      audioFileHint: null,
      audioMatchKey: null,
      pages: writePages,
      exerciseRange: 'Câu 25–30',
      howTo: `Điền chữ Hán theo Pinyin (25–27) và viết câu hoàn chỉnh theo tranh (28–30) ở trang ${writePages}.`,
    },
  ]);
  const sbtPageRange = `${String(s).padStart(2, '0')}–${String(e).padStart(2, '0')}`;
  const mockExam = item.mockExam
    ? {
        ...item.mockExam,
        pdfStartPage: toHskSbtPdfPage(HSK3_COURSE_ID, Number(item.mockExam.startPage) || 167),
        pdfEndPage: 181,
      }
    : undefined;
  return {
    ...item,
    courseId: HSK3_COURSE_ID,
    sgkPdfStartPage: item.sgkStartPage + 12,
    sbtPdfOffset: 0,
    sbtPdfStartPage: s,
    sbtPdfEndPage: e,
    sbtPageRange,
    tasks,
    mockExam,
    studyGuide: makeHsk3StudyGuide({
      lessonNum: item.lessonNum,
      vocabPages,
      listenPages,
      readPages,
      writePages,
      mockExam: mockExam || null,
    }),
    completionCriteria: `Hoàn thành SBT trang ${sbtPageRange} (Tiểu Ngữ giảng đường · Nghe · Đọc · Viết) và luyện đọc theo SGK Bài ${item.lessonNum}.`,
  };
});

export function getHskLessonMeta(courseId, lessonNum) {
  const cleanCid = String(courseId || '').trim().toLowerCase();
  const num = Number(lessonNum);
  if (cleanCid === HSK1_COURSE_ID) {
    return HSK1_SBT_CURRICULUM.find((x) => x.lessonNum === num) || null;
  }
  if (cleanCid === HSK2_COURSE_ID) {
    return HSK2_SBT_CURRICULUM.find((x) => x.lessonNum === num) || null;
  }
  if (cleanCid === HSK3_COURSE_ID) {
    return HSK3_SBT_CURRICULUM.find((x) => x.lessonNum === num) || null;
  }
  return null;
}

export function formatHsk1SbtAudioLabel(lessonNum, filename) {
  const fname = String(filename || '');
  const n = Number(lessonNum) || 1;
  if (fname.includes('听读练') || fname.toLowerCase().includes('phần bài tập')) {
    return `File 1 · Nghe & Đọc SBT Bài ${n} (听读练)`;
  }
  if (fname.includes('模拟测练')) {
    return `File 2 · Luyện đề mô phỏng SBT Bài ${n} (模拟测练)`;
  }
  if (fname.includes('模拟测试')) {
    return `File đề thi mô phỏng tổng kết HSK 1 (模拟测试)`;
  }
  if (fname.includes('语音') || fname.toLowerCase().includes('luyện nghe')) {
    return `Luyện ngữ âm SBT Bài ${n} (语音)`;
  }
  return `MP3 Luyện nghe SBT Bài ${n} (${fname})`;
}

export function buildStandardHskHomeworkAssignment(courseId, lessonNum, customOverride = null) {
  const meta = getHskLessonMeta(courseId, lessonNum);
  if (!meta) return null;

  const isHsk1 = meta.courseId === HSK1_COURSE_ID;
  const isHsk3 = meta.courseId === HSK3_COURSE_ID;
  const courseTag = isHsk1 ? 'SBT HSK 1' : isHsk3 ? 'SBT HSK 3' : 'SBT HSK 2';
  const taskLines = meta.tasks.map((t) => `${t.order}. ${t.label} (trang ${t.pages})`).join('\n');
  const mockLine = meta.mockExam
    ? `\n• Sau khi xong Bài ${meta.lessonNum}: Làm ${meta.mockExam.title} từ trang ${meta.mockExam.startPage} (file nghe ${meta.mockExam.audioFileHint}).`
    : '';

  const base = {
    assigned: true,
    mandatory: true,
    title: `Bài tập Bài ${meta.lessonNum}: ${meta.titleZh} — ${meta.titleVi}`,
    instructions: `${taskLines}${mockLine}`,
    relatedPages: `${courseTag} · Trang ${meta.sbtPageRange}${meta.mockExam ? ` · Mô phỏng trang ${meta.mockExam.startPage}` : ''}`,
    sbtStartPage: meta.sbtStartPage,
    sbtEndPage: meta.sbtEndPage,
    sbtPdfOffset: meta.sbtPdfOffset,
    sbtPdfStartPage: meta.sbtPdfStartPage,
    sbtPdfEndPage: meta.sbtPdfEndPage,
    allowedTypes: ['audio', 'image', 'pdf', 'video', 'text'],
    maxFiles: 5,
    deadline: null,
    completionCriteria: meta.completionCriteria,
    structuredTasks: meta.tasks,
    studyGuide: meta.studyGuide,
    mockExam: meta.mockExam || null,
  };

  if (!customOverride || typeof customOverride !== 'object') {
    return base;
  }

  const cleanStr = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    ...base,
    ...customOverride,
    assigned: customOverride.assigned !== undefined ? Boolean(customOverride.assigned) : base.assigned,
    mandatory: customOverride.mandatory !== undefined ? Boolean(customOverride.mandatory) : base.mandatory,
    title: cleanStr(customOverride.title) || base.title,
    instructions: cleanStr(customOverride.instructions) || base.instructions,
    relatedPages: cleanStr(customOverride.relatedPages) || base.relatedPages,
    completionCriteria: cleanStr(customOverride.completionCriteria) || base.completionCriteria,
    allowedTypes:
      Array.isArray(customOverride.allowedTypes) && customOverride.allowedTypes.length > 0
        ? customOverride.allowedTypes
        : base.allowedTypes,
    maxFiles: Number(customOverride.maxFiles) > 0 ? Number(customOverride.maxFiles) : base.maxFiles,
    structuredTasks:
      Array.isArray(customOverride.structuredTasks) && customOverride.structuredTasks.length > 0
        ? customOverride.structuredTasks
        : base.structuredTasks,
    studyGuide: customOverride.studyGuide || base.studyGuide,
    mockExam: customOverride.mockExam || base.mockExam,
  };
}
