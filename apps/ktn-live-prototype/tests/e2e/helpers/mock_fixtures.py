"""Compliant mock R1-R3 markdown & R4 run-guide fixtures + negative mutation helpers for --mock / selfcheck."""

from __future__ import annotations

from pathlib import Path

MOCK_DOC_01 = """# 01. Chính sách TikTok Live & Khung Pháp lý Việt Nam (KTN Chuẩn)

> Tài liệu đối chiếu từ nguồn chính thức phục vụ vận hành livestream giáo dục sạch tại Việt Nam.

## 1. Chính sách TikTok Live Việt Nam (hiệu lực 2026-09-24 & Seller Academy 2026-10 / 2026-11)

- Nguyên tắc xác thực & tính toàn vẹn (AIGC, nội dung gốc, điều hướng lưu lượng): https://www.tiktok.com/safety/en/policies-and-engagement/integrity-authenticity
- Yêu cầu tài khoản đủ 18+ để phát LIVE và nhận quà tặng: https://www.tiktok.com/safety/vi-VN/policies-and-engagement/accounts-features
- An toàn thanh thiếu niên (Youth Safety): https://www.tiktok.com/safety/vi-VN/policies-and-engagement/youth-safety
- Cẩm nang an toàn LIVE (3rd-party tool liability & kiểm duyệt tương tác): https://www.tiktok.com/safety/vi-VN/tools-and-guides/live-safety-guide
- Quy định vật phẩm ảo (Virtual Items — không quy đổi tiền mặt ngoài nền tảng): https://www.tiktok.com/legal/page/global/virtual-items/en
- TikTok Seller Academy VN — Non-Interactive Content (màn hình tĩnh >50%, thiếu thoại liên tục, hiệu lực 2026-10 / 2026-11): https://seller-vn.tiktok.com/university/essay?knowledge_id=6837787798488834
- TikTok Seller Academy VN — Unoriginal Content: https://seller-vn.tiktok.com/university/essay?knowledge_id=6837791128880898
- TikTok Seller Academy VN — Redirecting Traffic (cấm đọc SĐT/Zalo, gắn mã QR dẫn ra ngoài trong phiên LIVE thương mại): https://seller-vn.tiktok.com/university/essay?knowledge_id=6837787798587138
- Lưu ý kỹ thuật truy cập: trang `support.tiktok.com` yêu cầu JS/in-app nên đối chiếu qua trang Safety & Seller Academy chính thức ở trên.

Các quy tắc cốt lõi:
1. Người phát LIVE và nhận quà tặng (Gifts) phải đủ **18+** (`18 tuổi trở lên`).
2. Chủ kênh chịu trách nhiệm toàn bộ (**3rd-party tool liability**) cho mọi phản hồi của công cụ AI/bot gắn vào phiên LIVE.
3. **Non-Interactive Content**: không phát màn hình tĩnh quá 50% diện tích hoặc im lặng quá 2–5 phút; phải có tương tác thoại liên tục.
4. **Redirecting Traffic**: không điều hướng kéo khách sang Zalo/SĐT/QR ngoài trong phiên LIVE thương mại; không kêu gọi like-for-like hoặc ép tặng quà.
5. **AIGC**: gắn nhãn AIGC khi dùng nhân vật AI mô phỏng người thật; nhân vật hoạt hình stylized hoặc giọng TTS đọc chữ cơ bản có miễn trừ nhưng vẫn phải đảm bảo tính tương tác thật.

## 2. Khung Pháp lý Việt Nam Liên quan

- **Nghị định 147/2024/NĐ-CP** (hiệu lực 25/12/2024), **Điều 23** (điểm e khoản 3 — 23.3.e): xác thực tài khoản mạng xã hội bằng SĐT/CCCD; trẻ dưới 16 tuổi (`<16`) cần người giám hộ đăng ký và quản lý tài khoản. Nguồn: https://vanban.chinhphu.vn/?pageid=27160&docid=211654 và https://vksndtc.gov.vn/tin-tuc/thong-tin-tuyen-truyen/nhung-diem-moi-dang-chu-y-cua-nghi-dinh-so-1472024nd-cp-ve-quan-ly-cung-cap-su-dung-dich-vu-internet-va-thong-tin-tren-mang-d10-t12627.html
- **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15** (hiệu lực 01/01/2026, kế thừa NĐ 13/2023): xử lý dữ liệu trẻ em từ **7 tuổi trở lên** (`>= 7`) bắt buộc có đồng thuận kép của trẻ và cha mẹ/người giám hộ. Nguồn: https://xaydungchinhsach.chinhphu.vn/toan-van-luat-bao-ve-du-lieu-ca-nhan-so-91-2025-qh15-119250725165056743.htm
- **Nghị định 15/2020/NĐ-CP (Điều 101)** & **BLHS Điều 320**: xử phạt hành chính (khung tham chiếu 5–10 triệu với cá nhân, 10–20 triệu với tổ chức hoặc 10–100 triệu ở nhóm hành vi nặng hơn tùy nghị định) và truy cứu hình sự hành vi mê tín dị đoan, cờ bạc trá hình, thông tin sai sự thật. Nguồn: https://congly.vn/livestream-co-bac-me-tin-di-doan-co-the-bi-xu-ly-hinh-su-458029.html
- **Luật Trẻ em** & **Luật An ninh mạng**: bảo vệ trẻ em trên không gian mạng. Nguồn: https://datafiles.chinhphu.vn/cpp/files/vbpq/2022/08/108-vbhn-vpqh.pdf
- **Luật Tín ngưỡng, tôn giáo (Điều 5)** & **Thông tư 29/2024/TT-BGDĐT** / **Luật Quảng cáo**: nghiêm cấm trục lợi tín ngưỡng, dạy thêm trái quy định hoặc quảng cáo cam kết 100% sai sự thật.
- Lưu ý: cổng `thuvienphapluat.vn` thường chặn bot HTTP 403 nên ưu tiên đối chiếu trực tiếp cổng Chính phủ và Viện KSND tối cao.

## 3. Phân tích Nguyên nhân Vi phạm: "Đi chùa online" & "Lớp học online"

### 3.1 Mô hình "Đi chùa online" (Vibe code)
- Nguồn thực tế: https://vietnamnet.vn/phat-hien-tai-khoan-livestream-di-chua-online-kiem-tien-ty-tren-tiktok-2571185.html và https://thanhnien.vn/tro-di-chua-online-bat-nhao-tren-mang-185261109023201827.htm
- **Nguyên nhân TikTok đánh gậy**: màn hình tĩnh lặp lại (`Non-Interactive Content`), trục lợi quà tặng tự động nâng mốc (`Gift manipulation`), nội dung thiếu tương tác thật.
- **Rủi ro pháp lý VN**: vi phạm **Điều 5 Luật Tín ngưỡng, tôn giáo** (trục lợi tâm linh), **NĐ 15/2020 Điều 101** (mê tín dị đoan, gieo quẻ), và **BLHS Điều 320** nếu biến tướng cờ bạc trá hình.

### 3.2 Mô hình "Lớp học online" tương tác tự động (Vibe code)
- Nguồn thực tế: https://dantri.com.vn/cong-nghe/xu-huong-livestream-lop-hoc-online-va-nguy-co-bay-lua-dao-20261123004218660.htm và https://livebridge.vn/nhung-sai-lam-khien-kenh-tiktok-bi-giam-tuong-tac-khi-livestream/
- **Nguyên nhân TikTok đánh gậy**: đọc bình luận độc hại qua TTS không kiểm duyệt (`3rd-party tool liability`), slide tĩnh chiếm >50% khung hình (`Non-Interactive Content`), câu tương tác like-for-like / PK ép quà, điều hướng kéo người xem sang Zalo/QR ngoài (`Redirecting Traffic`), nguy cơ phát tán link/APK lừa đảo (`phishing`).
- **Rủi ro pháp lý VN**: thu thập dữ liệu học sinh `<16` / `>=7` không xin phép người giám hộ (**NĐ 147/2024**, **Luật 91/2025/QH15**), và rủi ro **Thông tư 29/2024**.

## 4. Bảng Quy chuẩn: Điều ĐƯỢC LÀM vs Điều CẦN TRÁNH (KTN Giáo dục & AI)

| Hạng mục | Điều ĐƯỢC LÀM (Chuẩn sạch KTN) | Điều CẦN TRÁNH (Cấm tuyệt đối) |
|---|---|---|
| Danh tính người phát LIVE | Chủ kênh và giáo viên đủ 18+ xác thực CCCD theo NĐ 147/2024 | Dùng tài khoản chưa xác thực hoặc cho trẻ dưới 18 tuổi lên chủ trì LIVE |
| Tỷ lệ khung hình giáo viên | Giáo viên thật xuất hiện >50% sân khấu, nói và giảng bài liên tục | Để slide tĩnh hoặc video lặp chiếm >50% khung hình và im lặng quá 2 phút |
| Kiểm duyệt bình luận & AI | Lọc từ khóa độc hại trước khi AI/TTS phản hồi (người thật duyệt ở Bán AI) | Cho TTS tự động đọc mọi bình luận thô từ khán giả (3rd-party tool liability) |
| Minh bạch nhân vật AI | Dùng linh vật nhỏ <30% góc ở Bán AI; gắn nhãn AIGC nếu AI mô phỏng người thật | Giả danh giáo viên thật bằng deepfake không nhãn hoặc dùng vòng lặp im lặng |
| Điều hướng nhận quà/tư vấn | Mời phụ huynh xem hồ sơ/web chính thức của KTN theo luồng nền tảng | Đọc số điện thoại/Zalo hoặc giơ mã QR kéo ra ngoài (Redirecting Traffic) |
| Quà tặng & tương tác | Cảm ơn tự nhiên, tặng tài liệu học Pinyin/Bộ thủ minh bạch không ép buộc | Kêu gọi PK ép tặng quà, đặt mốc quà tăng dần tự động hoặc like-for-like |
| Bảo vệ trẻ em (<18 / <16) | Sàng lọc nhẹ nhàng khán giả nhỏ tuổi, hướng dẫn mời ba mẹ vào xem cùng | Thu thập SĐT trực tiếp của trẻ em hoặc dụ trẻ nhỏ nạp xu tặng quà |
| Cam kết học tập & học phí | Tư vấn trung thực gói học, lộ trình 7 ngày trải nghiệm + 2–3 lần chấm chữa | Hứa 100% thành thạo sau 7 ngày, bói toán/giải trí mê tín hay cài link APK lạ |
"""

MOCK_DOC_02 = """# 02. Giải pháp Kỹ thuật Live Tương tác 9:16 & AI Mã nguồn mở (0đ Bản quyền)

## 1. Các Dự án GitHub & Giải pháp Cộng đồng Trung Quốc (Đã kiểm chứng)

| Nhóm | Dự án / Repo GitHub | Giấy phép & Khả năng | Hạn chế kỹ thuật cần lưu ý |
|---|---|---|---|
| Bắt luồng TikTok | `TikTokLive` — https://github.com/isaackogan/TikTokLive | Python MIT; bắt comment, gift, join, like real-time | Phụ thuộc EulerStream free tier giới hạn **2,500 req/ngày**, cần chế độ Simulator offline dự phòng |
| Bắt luồng TikTok (JS) | `TikTok-Live-Connector` — https://github.com/zerodytrash/TikTok-Live-Connector | Node/TS MIT; phổ biến cho WebSocket relay | Cũng phụ thuộc EulerStream giới hạn 2,500 req/ngày ở gói miễn phí |
| Bắt luồng Douyin (CN) | `DouyinBarrageGrab` (cộng đồng Trung Quốc) | Bắt đạn mạc Douyin cục bộ để tham chiếu kiến trúc | Chỉ dùng cho Douyin, không thay thế TikTokLive ở VN |
| VTuber / Digital Human | `Open-LLM-VTuber` — https://github.com/Open-LLM-VTuber/Open-LLM-VTuber | Python MIT; kiến trúc WebSocket + Live2D + TTS/ASR offline | Cần bộ lọc kiểm duyệt trước khi đẩy câu nói ra loa |
| Digital Human (CN) | `Fay` — https://github.com/xszyou/Fay | Python Apache-2.0; giải pháp số hóa bán hàng/giáo dục cộng đồng TQ | Cần cấu hình lọc nội dung đầu vào chặt |
| Digital Human GPU (CN) | `LiveTalking` — https://github.com/lipku/LiveTalking | Apache-2.0; nhép môi WebRTC >=25 FPS | Đòi hỏi GPU NVIDIA RTX để chạy mượt real-time |
| Web 3D Avatar | `TalkingHead` — https://github.com/met4citizen/TalkingHead | MIT; chạy thẳng trên trình duyệt với lip-sync nhẹ | Giọng đọc tùy thuộc engine TTS kết nối |
| Lip-sync & Web 2D | `MuseTalk` (TMElyralab), `Linly-Talker`, `Duix-Avatar` / `Duix-Mobile`, `pixi-live2d-display` | Tham khảo mở rộng | `MuseTalk` khung 256x256 & cần GPU; `Duix` có điều khoản non-OSI cần kiểm tra giấy phép |
| LLM cục bộ | `Ollama` — https://github.com/ollama/ollama & `llama.cpp` — https://github.com/ggml-org/llama.cpp | MIT; tự host hoàn toàn không tốn phí API | Laptop không CUDA chạy model lớn chậm; cần bộ máy CPU nhẹ (`pypinyin` + `RapidFuzz`) |
| ASR cục bộ | `faster-whisper` — https://github.com/SYSTRAN/faster-whisper | MIT; nhận diện giọng nói tiếng Việt/Trung offline | Tốn CPU nếu chạy model large |
| TTS mã nguồn mở | `piper1-gpl` — https://github.com/OHF-Voice/piper1-gpl & `kokoro` — https://github.com/hexgrad/kokoro | GPL/Apache; tổng hợp giọng offline 0đ | `Kokoro` chưa hỗ trợ tiếng Việt tốt nên cần ghép `Piper` cho tiếng Việt và `Kokoro`/`CosyVoice`/`GPT-SoVITS` cho tiếng Trung |

### Cảnh báo loại trừ & không dùng dịch vụ trả phí
- **Không dùng** bất kỳ dịch vụ trả phí nào: loại trừ `OpenAI API`, `Claude API`, `ElevenLabs`, `HeyGen`, `D-ID`, `Synthesia`, `Azure Speech`, `Groq API`, `Gemini API`.
- **Cảnh báo `Ikaros-521/AI-Vtuber`**: có điều khoản thu **10% doanh thu thương mại** (`商用抽成10%`) — tránh dùng cho mục đích thương mại.
- **Cảnh báo `edge-tts`**: phụ thuộc đám mây Microsoft (không phải offline thuần), chỉ bật tùy chọn phụ khi có mạng và luôn giữ `Piper`/`pyttsx3`/`kokoro-onnx` làm mặc định offline.
- **Cảnh báo `fish-speech` / `Duix`**: lưu ý giấy phép không thuần OSI khi triển khai thương mại.

## 2. So sánh Bán AI (Semi-AI) vs AI 100% trên Khung hình Dọc 9:16

| Tiêu chí | Bán AI (Semi-AI — Khuyến nghị chính) | AI 100% (Demo tùy chọn) |
|---|---|---|
| Cấu trúc khung hình 9:16 | Giáo viên thật chiếm >50% sân khấu + linh vật KTN góc (<30%) | Nhân vật AI stylized hoặc MC AI làm chủ khung hình |
| Rủi ro chính sách TikTok 2026 | Thấp: giữ tương tác người thật liên tục, người duyệt câu AI trước khi phát | Cao hơn về Non-Interactive; bắt buộc gắn nhãn AIGC nếu giống người thật |
| Niềm tin phụ huynh VN | Rất cao vì thấy giáo viên thật trực tiếp dạy và chấm chữa | Trung bình, phù hợp trình diễn công nghệ hoặc khung giờ phụ |
| Yêu cầu phần cứng | Chạy tốt trên laptop CPU thường (không cần GPU CUDA) | Nhân vật 2D/Web chạy CPU; video lip-sync nặng cần RTX GPU |

## 3. Luồng Kiến trúc & Vùng An toàn 9:16 (TikTok HUD Safe Zones)
- Luồng xử lý: `TikTokLive / Simulator` -> `Bộ lọc an toàn R1 (cấm độc hại, sàng lọc <18, chống điều hướng Zalo/QR)` -> `Hàng đợi duyệt Bán AI hoặc Tự động 100% AI` -> `AI Giáo viên song ngữ (Ollama hoặc CPU offline)` -> `OSS TTS (Piper/Kokoro/pyttsx3) + lip-sync envelope` -> `Sân khấu dọc 9:16`.
- **Vùng an toàn HUD 9:16**: dải dưới màn hình dành cho khung bình luận & nút đăng ký; mép phải dành cho cụm nút tim/chia sẻ/quà. Thẻ flashcard Pinyin/Bộ thủ và bong bóng AI phải nằm ở vùng giữa phía trên dải chat và bên trái cụm nút phải để không bị che khuất.
"""

MOCK_DOC_03 = """# 03. Kế hoạch Triển khai & Phễu Thu Lead Khổng Tử Nhí (KTN)

## 1. Kế hoạch Triển khai Theo Giai đoạn & Vận hành An toàn 18+
- **Giai đoạn 1 (Tuần 1–2): Thiết lập kênh sạch & Bán AI**: chủ kênh đủ **18+** xác thực **CCCD** theo Nghị định 147/2024; giáo viên thật đứng lớp >50% khung hình; chạy song song chế độ giả lập để kiểm thử trước khi lên sóng thật.
- **Giai đoạn 2 (Tuần 3–4): Tối ưu phễu 7 ngày & Webinar**: đo lường chuyển đổi phụ huynh theo từng khung giờ tối, giữ 100% quy tắc chỉ dẫn về Web KTN.
- **Cơ chế sàng lọc trẻ em (<18)**: Khi phát hiện khán giả dưới 18 tuổi hoặc học sinh vào xem một mình xin học miễn phí, giáo viên và trợ lý AI phản hồi lịch sự, khích lệ mời ba mẹ cùng vào nghe tư vấn, tuyệt đối không thúc giục trẻ tặng quà hay tự ý để lại SĐT (tuân thủ đồng thuận kép Luật 91/2025/QH15).

## 2. Phân luồng Độ tuổi & Bảng Giá Chuẩn KTN

### Phân luồng độ tuổi học viên
- **Từ 5 tuổi trở lên (`>= 5`)**:
  - **5–6 tuổi**: lớp **MINI-01** (2.500.000đ) — làm quen Pinyin, bộ thủ trực quan.
  - **7–11 tuổi**: lớp **KIDS-01** (2.900.000đ) — nền tảng chữ Hán, giao tiếp thiếu nhi.
  - **12–18 tuổi**: lớp **HSK-MINI** (5.000.000đ / 40 buổi) hoặc khóa video lẻ.
- **Trẻ 4 tuổi**: **chưa nhận vào lớp chính khóa**, tư vấn viên và giáo viên khéo léo **hẹn phụ huynh đợi bé đủ 5 tuổi** rồi quay lại học để đảm bảo khả năng tập trung và hiệu quả.

### Bảng giá công khai chuẩn
- Khóa video Trẻ em / HSK lẻ 1 tháng (`HSK-MINI` / `YCT`): **360.000đ/tháng** (`360k`).
- Gói 3 tháng khóa video lẻ: **1.080.000đ/3 tháng** (`1.080k`).
- Combo 6 khóa YCT (`COMBO-6`): **2.990.000đ** (`2.990k`).
- Kids Zoom Live 12 buổi: `MINI-01` **2.500.000đ** (`2.500k`), `KIDS-01` **2.900.000đ** (`2.900k`).
- Người đi làm 1:1 — Giao tiếp văn phòng cơ bản: **963.000đ** (`963k`).
- Người đi làm 1:1 — Nhập hàng / Đàm phán kinh doanh: **1.500.000đ** (`1.500k`).
- Bài kiểm tra xếp lớp chuyên sâu (tùy chọn): **200.000đ**, tách biệt hoàn toàn với khóa trải nghiệm Web **7 ngày (0đ)**.
- **Cam kết phản hồi**: tư vấn viên liên hệ lại trong **5–15 phút (giờ làm việc)**. Không hứa 1 phút hoặc cam kết 100% thành thạo.

## 3. Phễu Thu Lead Web-Only KTN (Quà tặng -> Web Lead -> 7 ngày -> Webinar)
1. **Bước 1 — Tặng quà thu hút trên LIVE**: Tặng bộ thẻ Pinyin & 214 Bộ thủ trực quan cho khán giả tương tác tích cực (không ép tặng quà xu hay câu like-for-like).
2. **Bước 2 — Chuyển đổi Chỉ Web (`khongtunhi.com` / `/tu-van`)**: Mời phụ huynh/người học mở nút đăng ký ngay trên nền tảng hoặc đường dẫn `khongtunhi.com/tu-van`. Tuyệt đối không đọc số Zalo, không dùng Messenger và không giơ mã QR kéo ra ngoài nền tảng.
3. **Bước 3 — Trải nghiệm Web KTN 7 ngày**: Học thử **7 ngày** gồm **Pinyin**, **214 Bộ thủ**, **chào hỏi cơ bản**, kèm **2–3 lần giáo viên đánh giá chấm chữa trực tiếp** bài phát âm và nét chữ.
4. **Bước 4 — Gom về Webinar chung cho Phụ huynh**: Mời phụ huynh tham gia buổi **webinar** định hướng lộ trình cuối tuần để gặp trực tiếp đội ngũ chuyên môn trước khi chọn gói học phù hợp.
"""

MOCK_DOC_04 = """# 04. Bộ Kịch bản Livestream KTN (Tách biệt Phụ huynh & Người lớn)

> Lưu ý biên tập: Toàn bộ lời thoại đọc trước người xem sử dụng 100% ngôn ngữ đời thường, dễ hiểu. Không dùng từ viết tắt kỹ thuật và không kéo người xem sang Zalo hay mã QR ngoài.

---

## Kịch bản 1: Luồng Phụ huynh có con từ 5–18 tuổi (Bán AI & Tùy chọn AI 100%)

### Khởi động & Quà tặng mở màn (0–10 phút)
- **Giáo viên:** "Chào mừng ba mẹ đã vào phòng học tiếng Trung Khổng Tử Nhí! Hôm nay cô tặng ba mẹ bộ thẻ học âm Pinyin và 214 Bộ thủ màu sắc để bé làm quen chữ Hán ngay tại nhà."
- **Trợ lý AI:** "Chào ba mẹ ạ! Chỉ cần để lại bình luận độ tuổi của bé, cô sẽ gợi ý cách bé học nhẹ nhàng mà nhớ mặt chữ cực nhanh."

### Dạy mẫu Pinyin, Bộ thủ & Chào hỏi cơ bản (10–25 phút)
- **Giáo viên:** "Ba mẹ nhìn lên thẻ giữa màn hình nhé: chữ 好 gồm bộ Nữ bên trái và bộ Tử bên phải, ghép lại nghĩa là tốt đẹp, trong câu chào 你好 (nǐ hǎo). Ở trải nghiệm 7 ngày trên web Khổng Tử Nhí, bé sẽ được học đầy đủ Pinyin, 214 bộ thủ và các câu chào hỏi cơ bản như vậy."
- **Trợ lý AI:** "Đặc biệt trong 7 ngày trải nghiệm đó, bé được giáo viên chấm chữa phát âm trực tiếp 2 đến 3 lần để sửa ngọng thanh điệu ngay từ đầu ạ."

### Phễu đăng ký Web 7 ngày & Webinar Phụ huynh (25–40 phút)
- **Giáo viên:** "Với bé 5 đến 6 tuổi mình có lớp khởi đầu từ 2.500.000đ, bé 7 đến 11 tuổi có lớp nền tảng 2.900.000đ, hoặc gói video tự học chỉ từ 360.000đ/tháng, gói 3 tháng 1.080.000đ và combo 2.990.000đ. Ba mẹ bấm nút đăng ký trải nghiệm 7 ngày ngay trên màn hình để vào trang khongtunhi.com/tu-van và giữ suất tham dự buổi webinar chia sẻ lộ trình cho phụ huynh tối thứ Bảy nhé. Đội ngũ cô sẽ phản hồi trong 5 đến 15 phút giờ làm việc."

### Xử lý tình huống sàng lọc trẻ em (<18) & Bé 4 tuổi
- **Khi có trẻ <18 tuổi hỏi học miễn phí một mình — Giáo viên:** "Cô khen con rất chăm học nhé! Vì lớp học cần người lớn đồng hành để bảo vệ an toàn cho con, con nhờ ba hoặc mẹ vào xem cùng và đăng ký giúp con nha."
- **Khi phụ huynh hỏi bé 4 tuổi — Giáo viên:** "Dạ với bé 4 tuổi thì cô xin phép hẹn ba mẹ đợi bé tròn 5 tuổi rồi mình bắt đầu vào lớp chính thức để con tập trung và tiếp thu tốt nhất nhé ạ."
- **Gợi ý chế độ AI 100% (khi chạy bản trình diễn tự động):** MC AI mang nhãn AIGC mở bài bằng câu chào nhẹ nhàng, giữ tương tác hỏi đáp Pinyin/Bộ thủ mỗi 30 giây và chỉ dẫn hoàn toàn về trang web `khongtunhi.com/tu-van`.

---

## Kịch bản 2: Luồng Người lớn đi làm — Văn phòng & Nhập hàng kinh doanh

### Khởi động & Quà tặng thực chiến (0–10 phút)
- **Giáo viên:** "Chào anh chị đang đi làm văn phòng và các chủ shop nhập hàng! Tối nay cô tặng anh chị bộ mẫu câu chào hỏi, hỏi giá và tra cứu Pinyin nhanh cho người bận rộn."
- **Trợ lý AI:** "Anh chị đang cần tiếng Trung giao tiếp công sở hay đi đánh hàng, đàm phán xưởng cứ nhắn vào khung trò chuyện để cô giải đáp ngay nhé."

### Thực hành Pinyin, Bộ thủ & Tình huống công sở/nhập hàng (10–25 phút)
- **Giáo viên:** "Khi xem bảng chữ trên hóa đơn xưởng, mình chỉ cần nắm quy luật 214 bộ thủ và Pinyin chuẩn là đọc được tên hàng ngay. Trong khóa trải nghiệm 7 ngày trên web Khổng Tử Nhí, anh chị vừa ôn Pinyin, bộ thủ, chào hỏi cơ bản, vừa có 2 đến 3 lần giáo viên chấm chữa phát âm trực tiếp qua bài thu âm."

### Phễu Web-Only cho Người đi làm & Cầu nối Webinar (25–40 phút)
- **Giáo viên:** "Anh chị cần học giao tiếp văn phòng 1 kèm 1 có gói cơ bản 963.000đ; anh chị chuyên nhập hàng, đàm phán nhà cung cấp có gói chuyên sâu 1.500.000đ; hoặc gói video linh hoạt 360.000đ/tháng. Anh chị bấm nút đăng ký ngay trên màn hình để nhận lộ trình trên trang web khongtunhi.com/tu-van trong 5 đến 15 phút giờ làm việc, và nếu anh chị có con nhỏ cũng có thể tham gia buổi webinar cuối tuần của học viện nhé."

### Xử lý tình huống lạc đề / vi phạm điều hướng
- **Khi có bình luận rủ nhắn Zalo hoặc quét mã ngoài — Giáo viên:** "Dạ để bảo đảm an toàn cho mọi người theo quy định phòng học, mình chỉ trao đổi và đăng ký trực tiếp trên trang web chính thức của Khổng Tử Nhí thôi ạ."
"""

MOCK_START_PS1 = """# Mock KTN 9:16 Live Prototype Launcher (ports 8000 & 5174 only)
param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5174
)
Write-Host "[KTN-Live] Starting Backend on http://127.0.0.1:$BackendPort"
Write-Host "[KTN-Live] Starting Frontend on http://127.0.0.1:$FrontendPort"
"""

MOCK_README_MD = """# KTN 9:16 Live Prototype (Local OSS Setup & Run Guide)

## Architecture (100% Open Source & Self-Hosted — Zero Paid APIs)
- Backend: Python Starlette + Uvicorn on `http://127.0.0.1:8000`
- Frontend: Vite + React + Tailwind (`9:16` vertical stage) on `http://127.0.0.1:5174`
- Offline AI Teacher: `pypinyin` + `RapidFuzz` CPU engine (optional local `Ollama`)
- Offline OSS TTS: `kokoro-onnx` / `pyttsx3` local audio synthesis (optional `edge-tts`)

## Setup & Run Locally
1. Install Python requirements: `pip install -r requirements.txt`
2. Install Frontend dependencies: `cd frontend && npm install`
3. Launch both services locally: `.\\start.ps1` (Backend `8000`, Frontend `5174`)
4. Run E2E tests: `python apps/ktn-live-prototype/tests/e2e/run_e2e.py --tier all`
"""


def write_compliant_mock_docs(docs_dir: Path) -> Path:
    docs_dir.mkdir(parents=True, exist_ok=True)
    (docs_dir / "01-chinh-sach-tiktok-live-va-phap-ly-vn.md").write_text(MOCK_DOC_01, encoding="utf-8")
    (docs_dir / "02-giai-phap-ky-thuat-va-ai-ma-nguon-mo.md").write_text(MOCK_DOC_02, encoding="utf-8")
    (docs_dir / "03-ke-hoach-trien-khai-va-pheu-lead-ktn.md").write_text(MOCK_DOC_03, encoding="utf-8")
    (docs_dir / "04-bo-kich-ban-livestream-ktn.md").write_text(MOCK_DOC_04, encoding="utf-8")
    return docs_dir


def write_compliant_mock_prototype_meta(proto_dir: Path) -> Path:
    proto_dir.mkdir(parents=True, exist_ok=True)
    (proto_dir / "start.ps1").write_text(MOCK_START_PS1, encoding="utf-8")
    (proto_dir / "README.md").write_text(MOCK_README_MD, encoding="utf-8")
    return proto_dir


# Negative mutation helpers used by selfcheck_runner_test.py to prove tests catch real defects
def mutate_inject_jargon_in_script(docs_dir: Path) -> None:
    p = docs_dir / "04-bo-kich-ban-livestream-ktn.md"
    txt = p.read_text(encoding="utf-8")
    txt += '\n- **Giáo viên:** "Ba mẹ bấm nút CTA để đồng bộ LMS và SKU ngay nhé!"\n'
    p.write_text(txt, encoding="utf-8")


def mutate_inject_placeholder_url(docs_dir: Path) -> None:
    p = docs_dir / "01-chinh-sach-tiktok-live-va-phap-ly-vn.md"
    txt = p.read_text(encoding="utf-8")
    txt += "\n- Nguồn giả: https://e2e.example.com/fake-policy-test\n"
    p.write_text(txt, encoding="utf-8")


def mutate_inject_zalo_cta(docs_dir: Path) -> None:
    p = docs_dir / "03-ke-hoach-trien-khai-va-pheu-lead-ktn.md"
    txt = p.read_text(encoding="utf-8")
    txt += "\n- Kết nối nhanh: Nhắn Zalo 0912345678 để nhận mã giảm giá ngay!\n"
    p.write_text(txt, encoding="utf-8")


def mutate_inject_paid_api(docs_dir: Path) -> None:
    p = docs_dir / "02-giai-phap-ky-thuat-va-ai-ma-nguon-mo.md"
    txt = p.read_text(encoding="utf-8")
    txt += "\n- Khuyến nghị bắt buộc tích hợp OpenAI API và ElevenLabs để phát sóng.\n"
    p.write_text(txt, encoding="utf-8")
