# Kế hoạch Triển khai Livestream TikTok & Phễu Thu Lead KTN (R3)

> **Áp dụng cho:** Chiến dịch tuyển sinh và trải nghiệm học tiếng Trung qua TikTok LIVE của **Học Viện Khổng Tử Nhí (KTN)** — Pháp nhân: **Công ty TNHH Đầu tư và Giáo dục Khổng Tử Nhí** (MST `0110875283`, trụ sở `Số 7B Ao Sen, Phường Mộ Lao, Quận Hà Đông, Hà Nội`, nhà sáng lập `ThS. Vũ Thị Ngọc Huyền`).
> **Cơ sở tham chiếu:** Tuân thủ tuyệt đối rào chắn chính sách & pháp lý tại `01-chinh-sach-tiktok-live-va-phap-ly-vn.md` (R1), kiến trúc kỹ thuật 9:16 tại `02-giai-phap-ky-thuat-va-ai-ma-nguon-mo.md` (R2), và nguồn sự thật tri thức KTN (`consultation-knowledge.mjs` v`2026-11-23.2`, `consultation-chatbot.mjs`, `consultation-worker.mjs`, `index.html`, `cloudflare-worker-sw-proxy.js`, `AGENTS.md`).
> **Quy tắc tách lớp ngôn ngữ:** Tài liệu này tách rạch ròi **`[NỘI BỘ VẬN HÀNH]`** (hướng dẫn đội kỹ thuật, tư vấn, giáo viên) và **`[MẪU HIỂN THỊ NGƯỜI XEM]`** (mọi câu thoại, nút bấm, nhãn giao diện trích dẫn cho khán giả phải đạt **0% thuật ngữ kỹ thuật**, **0%** từ cấm và **0%** điều hướng ngoài luồng Web).

---

## 1. Mục tiêu Tổng thể & Kiến trúc Vận hành (Tóm tắt Điều hành)

| Trụ cột | Chuẩn áp dụng cho KTN | Căn cứ xác minh |
|---|---|---|
| **Chế độ dẫn sóng chủ lực** | **Bán AI (Semi-AI)**: Giáo viên thật đủ `18+` đã xác thực CCCD dẫn lớp trực tiếp chiếm `>50%` khung hình (nền video `100%`, vùng mặt thoáng `12%–45%`), kết hợp linh vật **"Tiểu Khổng Tử"** góc dưới-trái (`15% < 25%`) qua hàng đợi kiểm duyệt `Human-in-the-Loop`. | R1 §1, §5.2; R2 §3, §4.1 |
| **Hai luồng khán giả độc lập** | Tách hoàn toàn **Luồng Phụ huynh** (người quyết định & chi trả cho con `5–17/18 tuổi`) và **Luồng Người lớn tự học** (văn phòng `963.000đ/tháng`, nhập hàng/đàm phán `1.500.000đ/tháng`, nền tảng Web `360.000đ/tháng`). | R3; `consultation-knowledge.mjs:54-89, 718-745` |
| **Sàng lọc trẻ em học miễn phí** | **4 lớp rào chắn**: kiểm soát đối tượng `18+`, cổng tuổi chính khóa `>= 5 tuổi` & chặn `<18` tự mua, không thưởng tương tác cho bình luận trẻ em lặp/xin tài liệu (`kids_screened`), và khóa quyền trải nghiệm qua tài khoản/SĐT phụ huynh. | `Luật 91/2025/QH15 Điều 24.2`; `UNDERAGE_SELF_BUY_RE` |
| **Phễu chuyển đổi Web-only** | Móc câu bài giảng thật + Quà tặng tri thức → Thu lead chỉ qua Web (`/tu-van` & `#dang-ky` → `POST /api/ktn/leads`) → **Gói Trải nghiệm Web KTN 7 ngày** *(Pinyin + 214 Bộ thủ + Chào hỏi cơ bản `HSK1-30 Bài 1` + **2–3 lần giáo viên đánh giá chấm chữa trực tiếp**)* → **Webinar Chung Phụ Huynh** → Chốt gói lõi qua bước đệm xác nhận. | R3; `KTN_CONSULTATION_MODE = "web"`; `KTN_VIDEO_SUBSCRIPTION_PLANS:35-38` |
| **SLA & Minh bạch thương mại** | Phản hồi đúng chuẩn **`5–15 phút (giờ làm việc)`**; luôn bật khóa chuyển thông báo nội dung thương mại khi giới thiệu gói có phí; báo đúng bảng giá niêm yết duy nhất. | `index.html:3720`; `Luật Quảng cáo 75/2025 Điều 15a` |

---

## 2. Thiết lập Kênh, Lộ trình Triển khai 3 Giai đoạn & Kiểm duyệt Vận hành

### 2.1. Thiết lập Kênh & Định danh Pháp lý (`[NỘI BỘ VẬN HÀNH]`)

1. **Định danh tài khoản & Host `18+`:**
   - Tài khoản phát LIVE chính thức đứng tên nhân sự đại diện / giáo viên KTN **đủ 18 tuổi trở lên và đã xác thực số định danh cá nhân (CCCD)** theo **Nghị định 147/2024/NĐ-CP (Điều 23 khoản 3 điểm e & Điều 27 khoản 3 điểm b)** và chính sách **TikTok LIVE `18+`** (`Accounts and Features`, hiệu lực `24/09/2026`).
   - Tuyệt đối không dùng tài khoản phụ chưa xác thực CCCD hoặc để học sinh `<18` đứng tên/xuất hiện dẫn sóng.
2. **Hồ sơ kênh (Bio & Nhận diện tổ chức người lớn):**
   - Tuân thủ **Youth Safety (`24/09/2026`)**: Bio, ảnh đại diện (logo KTN) và tên tài khoản phải thể hiện rõ do **tổ chức giáo dục người lớn (`Công ty TNHH Đầu tư và Giáo dục Khổng Tử Nhí`, MST `0110875283`)** quản lý, gắn đường dẫn trang Web chính thức `https://khongtunhi.com` theo đúng cấu hình hồ sơ doanh nghiệp đã xác minh của nền tảng.
   - **[MẪU HIỂN THỊ NGƯỜI XEM — Bio gợi ý trên hồ sơ kênh]:**
     > `Học Viện Khổng Tử Nhí — Kênh chính thức do đội ngũ giáo viên & người lớn quản lý.`
     > `Tiếng Trung cho bé 5–17 tuổi & Người đi làm · Nhận suất trải nghiệm 7 ngày tại trang chủ bên dưới.`
3. **Khóa chuyển Thông báo Nội dung Thương mại (`Commercial Content Disclosure`):**
   - Theo **TikTok Accounts and Features (`24/09/2026`)** và **Điều 15a Luật Quảng cáo 75/2025/QH15** (hiệu lực `01/01/2026`), mọi phiên LIVE có giới thiệu gói trải nghiệm dẫn về dịch vụ có phí hoặc báo giá khóa học **bắt buộc bật khóa chuyển `Commercial Content Disclosure`** và có lời thông báo minh bạch ngay đầu phiên lẫn trước phân đoạn giới thiệu gói học.

### 2.2. Kế hoạch Triển khai 3 Giai đoạn (Phased Rollout)

| Giai đoạn | Thời gian | Trọng tâm & Cấu hình Mô hình | Tiêu chí Hoàn thành (Gate sang bước sau) |
|---|---|---|---|
| **Giai đoạn 1: Thiết lập, KYC, Cổng An toàn R1 & Vá Vận hành Production** | Tuần 1 – 2 | - Hoàn tất định danh CCCD `18+` cho tài khoản kênh và toàn bộ giáo viên đứng sóng.<br>- Thiết lập bộ lọc từ khóa R1 (chặn từ tục, bói toán/mê tín, SĐT, link ngoài, từ khóa nhắn tin ngoài luồng, bình luận nghi trẻ em `<18`).<br>- Hoàn tất **Khắc phục Vận hành Production** (Mục 2.5 bên dưới) để loại trừ và không dùng luồng Zalo/Messenger tại điểm đón lead TikTok (tránh vi phạm Redirecting Traffic), đồng thời mở luồng `/tu-van` Web-only trơn tru.<br>- Chạy diễn tập nội bộ trên **Simulator 9:16** (không cần phát sóng thật) để kiểm thử hàng đợi duyệt và bố cục safe zone. | - 100% checklist R1 §6.1 & R1 §6.2 đạt.<br>- `KTN_CONSULTATION_MODE = "web"` hoạt động ổn định cùng `web/order` & SePay.<br>- 0 lỗi đè mặt giáo viên trên khung `9:16` (`1080×1920` / `390×844`). |
| **Giai đoạn 2: Pilot Bán AI Có Kiểm Soát (Semi-AI)** | Tuần 3 – 6 | - Chạy **100% mô hình Bán AI**: Giáo viên thật `18+` xuất hiện toàn khung nền `100%` (vùng mặt/khẩu hình `12%–45%` luôn thoáng `>85%` diện tích không bị thẻ che, vượt xa chuẩn `>50%` của TikTok), giảng bài và tương tác giọng thật liên tục.<br>- Linh vật **"Tiểu Khổng Tử"** (2D/3D cách điệu — miễn nhãn AIGC theo `Integrity & Authenticity` `24/09/2026`) + thẻ chữ Hán/Pinyin/Bộ thủ nằm góc dưới-trái (`45%–65% H × 0%–75% W = 15% < 25%`, tối đa 3 lớp thẻ).<br>- Mọi câu trả lời của Tiểu Khổng Tử **bắt buộc qua Hàng đợi Duyệt (`moderation_pending` → `approve`/`reject`)** trước khi phát âm thanh TTS (`piper1-gpl` / `kokoro-onnx` hoặc `edge-tts`).<br>- Khởi chạy 4 phiên/tuần tách riêng Phụ huynh vs Người lớn. | - Không phát sinh gậy `Non-Interactive Content`, `Third-Party Tool Liability`, hoặc `Redirecting Traffic`.<br>- Tỷ lệ giữ chân & tỷ lệ phụ huynh hoàn thành **2–3 lần nộp bài chấm chữa** trong gói 7 ngày đạt mục tiêu vận hành.<br>- Tỷ lệ phản hồi `/api/ktn/leads` giữ vững **`5–15 phút (giờ làm việc)`**. |
| **Giai đoạn 3: Mở rộng Quy mô & Chế độ 100% AI Tùy chọn Giờ Phụ Trợ** | Từ Tuần 7+ | - Nhân rộng lịch Bán AI ở các khung giờ vàng có tỷ lệ đăng ký gói 7 ngày & Webinar cao nhất.<br>- **Thử nghiệm có kiểm soát chế độ 100% AI** (chỉ mở ở khung giờ thấp điểm/ngoài giờ cao điểm cho Người lớn tự học luyện Pinyin & từ vựng, **TUYỆT ĐỐI KHÔNG dùng 100% AI cho phiên chốt Phụ huynh** vì phụ huynh chi `2.500.000đ–5.000.000đ` cần niềm tin vào giáo viên thật):<br>  1. Nếu dùng avatar siêu thực (`LiveTalking`/`MuseTalk` trên GPU), **bắt buộc bật nhãn AIGC** của TikTok.<br>  2. Nếu dùng nhân vật cách điệu 2D/3D (`Open-LLM-VTuber` / `TalkingHead`), vẫn phải giữ kịch bản tương tác động.<br>  3. **Bắt buộc** có **1 nhân sự trực điều phối thời gian thực**, bật **cảnh báo im lặng `>120 giây`** và **bộ đếm chống lặp câu** để sẵn sàng can thiệp hoặc bấm PAUSE nếu luồng tương tác chững lại. | - Duy trì 0 vi phạm `Non-Interactive Content` / `Unoriginal Content`.<br>- Phễu Phụ huynh vẫn do giáo viên thật 18+ chủ trì 100%, chuyển đổi đều sang Webinar Chung Phụ Huynh & các gói lõi KTN. |

### 2.3. Quy trình Kiểm duyệt 3 Lớp Thời gian thực (Moderation SOP)

1. **Lớp 1 — Tiền kiểm tự động R1 trước AI/TTS (`Automated Pre-Filter`):**
   - Toàn bộ bình luận từ người xem phải đi qua bộ lọc R1 **trước khi** chuyển sang mô-đun AI hoặc phát loa TTS (tuân thủ nguyên tắc **Trách nhiệm công cụ bên thứ 3** trong `Accounts and Features` `24/09/2026`).
   - **Tự động chặn (`blocked`):** từ ngữ tục tĩu, thù ghét, phân biệt vùng miền, bói quẻ/mê tín dị đoan (`NĐ 15/2020 Điều 101`, `BLHS Điều 320`); số điện thoại, link `http/https`, tên ứng dụng/tài khoản ngoài nền tảng (`zalo`, `fb`, `facebook`, `telegram`, `messenger`) để chặn tuyệt đối nguy cơ `Redirecting Traffic`.
   - **Tự động gắn cờ (`kids_screened`):** bình luận có dấu hiệu trẻ vị thành niên `<18` tự xin học miễn phí, xin gửi xu/quà hoặc đòi nhắn riêng.
2. **Lớp 2 — Hàng đợi duyệt Bán AI (`Human-in-the-Loop Approval Queue`):**
   - Phân công `1–2` trợ giảng/điều phối viên (nằm trong danh sách tối đa `30` người kiểm duyệt của TikTok LIVE) trực khung chat và bảng duyệt.
   - Mọi câu trả lời do trợ lý AI đề xuất đều ở trạng thái chờ (`moderation_pending`). Chỉ sau khi giáo viên hoặc điều phối viên bấm **`Duyệt (Approve)`**, Tiểu Khổng Tử mới được phép bật thẻ Pinyin/Bộ thủ và phát giọng đọc TTS.
   - Với bình luận xấu đã lọt nhẹ vào khung chat TikTok, điều phối viên thực hiện ẩn/chặn ngay trên công cụ kiểm duyệt LIVE; giáo viên không đọc lại nội dung xấu lên sóng.
3. **Lớp 3 — Kỷ luật Trực tiếp & Tạm nghỉ An toàn (`PAUSE` & Chống phát lại):**
   - Tuân thủ quy định cứng của `Non-Interactive Content` (`20/11/2026`): giáo viên nói liên tục, không để màn hình trống/đen hoặc im lặng kéo dài.
   - Nếu cần rời vị trí ngắn (uống nước, chỉnh tài liệu), **bắt buộc bấm nút `PAUSE` chính chủ** của TikTok LIVE: **tối đa `5 phút/lần`, tối đa `3 lần/phiên`**, và phải báo trước bằng lời với người xem.
   - Tuân thủ `Unoriginal Content` (`22/09/2026`): **cấm tuyệt đối** phát lại video đã quay sẵn (từ `apps/ktn-video-studio/` hay kho bài giảng `apps/ktn-web-v2/`) giả làm buổi dạy trực tiếp hoặc ghép khung kẹp (*Sandwich Frames*).

### 2.4. Lịch Phát Sóng Tách Luồng Đề Xuất (Giờ Việt Nam)

| Luồng khán giả | Khung giờ (Giờ VN) | Tần suất | Mô hình vận hành | Mục tiêu phễu chính |
|---|---|---|---|---|
| **Luồng 1: Phụ huynh** *(Con `5–17/18 tuổi`)* | **20:00 – 21:15** *(Thứ 3, Thứ 5, Thứ 7)* & **09:30 – 10:45** *(Chủ Nhật)* | 3–4 buổi/tuần | **100% Bán AI** *(Giáo viên 18+ chủ trì)* | Mở suất **Trải nghiệm Web 7 ngày** *(2–3 lần chấm chữa)* → gom vào **Webinar Chung Phụ Huynh** cuối tuần. |
| **Luồng 2: Người lớn tự học** *(Văn phòng & Nhập hàng/Đàm phán)* | **12:00 – 13:00** *(Thứ 2, Thứ 4)* & **21:30 – 22:30** *(Thứ 4, Thứ 6)* | 3–4 buổi/tuần | **Bán AI** *(chính)*; có thể thử **100% AI** ở khung phụ trưa/khuya từ Giai đoạn 3 | Đăng ký **Trải nghiệm Web 7 ngày** hoặc đặt lịch tư vấn **1:1 (`963k` / `1.500k`)** & **HSK 3.0 Web (`360k`)**; mời chéo phụ huynh đi làm sang Webinar Chung. |
| **Webinar Chung Phụ Huynh** *(Ngoài TikTok Public — phòng Zoom/Web riêng cho lead đã đăng ký)* | **20:00 – 21:15** *(Chủ Nhật)* hoặc **09:30 – 10:45** *(Sáng Chủ Nhật xen kẽ)* | 1 buổi tổng lực/tuần | Giảng viên chủ chốt + Cố vấn KTN | Tổng kết bài chấm 7 ngày, phân luồng Web (`360k/1.080k/2.990k`) vs Zoom (`2.500k/2.900k/5.000k`, VIP `4.500k/5.000k`, Học thử `0đ`, Test `200k`). |

### 2.5. Ghi chú Khắc phục Vận hành Production (`[NỘI BỘ VẬN HÀNH]`)

> ⚠️ **Cảnh báo quan trọng trước khi đẩy lưu lượng LIVE thật về hệ thống Production:** Toàn bộ file mã nguồn production (`wrangler.toml`, `consultation-*.mjs`, `index.html`, `cloudflare-worker-sw-proxy.js`, `apps/ktn-web-v2/`) là **vùng bảo vệ, không sửa trong tác vụ M2**. Đội kỹ thuật vận hành phải xử lý xong **5 hạng mục dưới đây** trước khi bật lưu lượng TikTok LIVE chính thức:

1. **Khắc phục lệch cấu hình `KTN_CONSULTATION_MODE` (`wrangler.toml:18`):**
   - Thực tế hiện tại: `wrangler.toml:18` đang để `KTN_CONSULTATION_MODE = "full"`, trái với chuẩn `KTN_CONSULTATION_MODE = "web"` tại `AGENTS.md:32`, `.env.example:23` và `du-an-ktn/SKILL.md:17`.
   - **Lý do KHÔNG được đảo mù quáng sang `"web"`:** Trong `consultation-worker.mjs:63, 2186-2191`, hàm `fullMode(env)` (`env.KTN_CONSULTATION_MODE === 'full'`) đang khóa điều kiện `sepayPilotBlocked = !fullMode(env) && !isSepaySandbox(env) && ['sepay', 'sepay/sandbox', 'web/order', 'web/status'].includes(suffix)`, đồng thời `consultation-page.mjs:577` chặn `checkout()` và nạp `botFlow` nếu không ở `full`. Nếu chỉ sửa `wrangler.toml:18` thành `"web"` mà chưa tách logic, cổng tạo đơn `/tu-van` (`web/order`, `web/status`, `sepay`, `checkout()`) sẽ trả lỗi `404` và ngắt luôn luồng đặt gói học trên Web.
   - **Hướng xử lý bắt buộc:** Tách quyền mở `web/order`, `web/status`, `sepay`, `botFlow` và `checkout()` ra khỏi `fullMode(env)` (cho phép chạy bình thường ở chế độ `"web"`), sau đó mới chuyển `wrangler.toml:18` từ `"full"` sang `"web"` (giữ nguyên `KTN_SEPAY_SANDBOX = "false"` ở `wrangler.toml:24` và `KTN_ZALO_SANDBOX = "false"` ở dòng `25`).
2. **Kiểm soát và loại trừ rò rỉ đường dẫn nhắn tin ngoài, hotline cũ & Câu cam kết cấm:**
   - `consultation-knowledge.mjs:99, 104` vẫn còn khai báo `hotline` cũ và đường dẫn nhắn tin ngoài (`zaloUrl`) — cần loại trừ, không dùng trên luồng LIVE vì vi phạm chính sách điều hướng ngoài (`Redirecting Traffic`).
   - `index.html` đang chứa các điểm rò rỉ cần loại trừ tại 6 vị trí: `index.html:104` (JSON-LD `sameAs` trỏ đường dẫn nhắn tin ngoài), `index.html:858, 904, 4447` (nút gọi hotline cũ `tel:`), `index.html:4296` (Tab VIP ghi *"Kèm sát 1-1 qua nhóm..."* nhắc ứng dụng nhắn tin ngoài — vi phạm chính sách điều hướng ngoài `Redirecting Traffic`), và `index.html:4195` (Tab Tiểu học ghi *"Cam kết đỗ chứng chỉ YCT 2–3 điểm cao."* — trùng cụm bị chặn trong `UNVERIFIED_CLAIMS_BLACKLIST` tại `consultation-knowledge.mjs:882`).
   - **Hành động:** Với mọi điểm hạ cánh hoặc thẻ trả lời phục vụ chiến dịch TikTok LIVE, cần tắt/ẩn và tuyệt đối không dùng `zaloUrl`, cụm *"nhóm Zalo"*, nút hotline cũ và cụm *"Cam kết đỗ"* để tránh vi phạm `Redirecting Traffic` và `Điều 19.1 / 15a Luật Quảng cáo`.
3. **Đính chính đường dẫn script `consultation-*.mjs` trong tài liệu vận hành:**
   - `AGENTS.md:15, 42` và `du-an-ktn/SKILL.md:17` đang ghi `scripts/consultation-*.mjs`, nhưng trên thực tế các file `consultation-knowledge.mjs`, `consultation-chatbot.mjs`, `consultation-worker.mjs`, `consultation-page.mjs`, `consultation-sepay.mjs` đều nằm tại **thư mục gốc** `d:\Vibe\khongtunhi_sofl_style\consultation-*.mjs`. Đội vận hành cần lưu ý đúng đường dẫn gốc khi triển khai bản vá.
4. **Kiểm tra Migration DB bảng giá & Đồng bộ tri thức:**
   - Xác minh file migration `supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql` đã được chạy trên Supabase production (`du-an-ktn/SKILL.md:68`) và bộ `72 Q&A + Bot Flow` khớp bảng giá `360k / 1.080k / 2.990k / 2.500k / 2.900k / 5.000k / 963k / 1.500k` đã đồng bộ trước khi nhận lead LIVE.
5. **Cô lập quyền Tư vấn viên (`advisor`):**
   - Cấp tài khoản vai trò `advisor` trên `apps/ktn-web-v2` (`/advisor/*`, cô lập phạm vi `403` ngoài ca phụ trách), bảo đảm trực hàng đợi `ktn_consultations` (`status: 'waiting'`, `channel: 'web'`) để đáp ứng đúng cam kết **`5–15 phút (giờ làm việc)`**.

---

## 3. Tách Luồng Khán Giả & Cơ Chế 4 Lớp Sàng Lọc Trẻ Em Học Miễn Phí

### 3.1. Ma trận Tách biệt Hai Tệp Khán Giả

| Tiêu chí | Luồng 1: Phụ huynh *(Người chi trả cho con `5–17/18 tuổi`)* | Luồng 2: Người lớn tự học *(Người đi làm / Kinh doanh)* |
|---|---|---|
| **Người xem mục tiêu** | Bố, mẹ, người giám hộ có con ở 3 nhóm tuổi: `5–6 tuổi` (`MINI-01`), `7–11 tuổi` (`KIDS-01`), `12–17/18 tuổi` (`HSK-MINI`). *(Thống nhất ghi `12–17 tuổi, tối đa 18 tuổi` để khớp cả `index.html:3754` & `KTN_AGE_ROUTING_POLICY:79`).* | Nhân viên văn phòng, người mất gốc muốn học giao tiếp công sở (`963.000đ/tháng`), chủ shop/nhân sự nhập hàng – đàm phán đối tác (`1.500.000đ/tháng`), hoặc người tự học nền tảng HSK 3.0 (`360.000đ/tháng`). |
| **Cách xưng hô bắt buộc** | *"Cô/Thầy — Bố mẹ / Ba mẹ"* | *"Em/Mình — Anh/Chị"* |
| **Nỗi đau trọng tâm** | Sợ con học vẹt theo mẹo âm tiếng Việt, loạn mặt chữ Hán, ngại nói, mất tập trung, thiếu người thật kèm cặp nếp học Đạo Nho. | Bận tăng ca, mất gốc Pinyin, nghe nói với nhà cung cấp Trung Quốc bị hớ giá, không đọc được bảng báo giá/tin nhắn đặt hàng. |
| **Nội dung minh họa trên sóng** | Pinyin cơ bản (`你好`, `您`, `谢谢`) + Chiết tự Bộ thủ gia đình (`好`, `休`, `明`, `安`, `字`). | Phát âm công sở (`您好`, `工作`, `对不起`, `下班`, `请给我一杯茶`) + Bộ thủ tiền/hàng hóa (`贝 → 货, 贵, 购`, `钅 → 钱`, `问`, `多少钱`, `便宜`). |
| **Chính sách tách luồng** | Không đưa từ vựng tăng ca/đàm phán nhập hàng vào phòng Phụ huynh. | Không dùng giọng *"các bé ơi"* hay ví dụ mầm non; chỉ **mời chéo nhẹ ở cuối giờ** cho anh/chị đang có con `5–18 tuổi` biết đến **Webinar Chung Phụ Huynh**. |

### 3.2. Cơ chế 4 Lớp Sàng lọc & Ngăn chặn Trẻ em "Học Chùa Không Chuyển Đổi" (`Kid Free-Rider Screening`)

Vì trẻ em lướt TikTok thường vào bình luận spam (*"cháu học ké free với"*, *"em lớp 5 đọc tên em đi cô"*, *"em gửi hoa hồng mở khóa bài nhé"*), nếu chiều theo nhóm này sẽ gây **3 hệ lụy**: (1) tụt tỷ lệ chuyển đổi lead phụ huynh, (2) vi phạm **TikTok Youth Safety / Virtual Items Policy** (cấm `<18` gửi quà/nhắn DM `16+`), và (3) vi phạm **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 Điều 24 khoản 2** (công bố thông tin riêng tư của trẻ từ đủ `07 tuổi` trở lên phải có đồng ý kép của cả trẻ và cha/mẹ). KTN áp dụng **4 lớp khóa chặn**:

| Lớp sàng lọc | Cơ chế thực thi kỹ thuật & Sư phạm | Quy định bảo chứng |
|---|---|---|
| **Lớp 1: Kiểm soát khán giả `18+` & Định khung Người lớn** | Bật chế độ **Kiểm soát đối tượng khán giả (`18+`)** trên cài đặt TikTok LIVE cho các phiên tư vấn lộ trình/học phí và toàn bộ phiên Người đi làm. Mọi tiêu đề, thẻ ghim và lời mở màn đều gọi thẳng **Bố mẹ / Anh chị**, tuyệt đối không tổ chức trò chơi trẻ con kiểu đếm số nhận xu hay PK thi đua. | TikTok `LIVE Safety Guide`; `Youth Safety` (`24/09/2026`) |
| **Lớp 2: Cổng tuổi `>= 5 tuổi` & Chặn `<18` tự mua** | - Bé **4 tuổi**: thực hiện đúng `KTN_AGE_ROUTING_POLICY:55-57`, từ chối khéo vào lớp chính khóa để tránh quá tải, hẹn bố mẹ trao đổi qua trang Tư vấn để chuẩn bị lộ trình khi bé tròn **5 tuổi**.<br>- Nick học sinh `<18` hỏi tự đăng ký/chuyển tiền: áp dụng quy tắc **`UNDERAGE_SELF_BUY_RE`** (`consultation-chatbot.mjs:55, 1642-1654`), dừng hoàn toàn hướng dẫn thanh toán/quà tặng và yêu cầu nhờ bố mẹ/người giám hộ thực hiện. Không nhận xu/quà từ tài khoản nghi `<18`. | `consultation-knowledge.mjs:55-57`; `consultation-chatbot.mjs:1642-1654`; `NĐ 147/2024` (`<16` phải có giám hộ) |
| **Lớp 3: Bộ lọc `kids_screened` & Không thưởng tương tác spam** | Bộ lọc R1 gắn nhãn **`kids_screened`** cho các bình luận dạng học sinh xin đọc tên, xin tài liệu riêng, xin vào học miễn phí không có ngữ cảnh phụ huynh. **Quy tắc xử lý:** (1) Không đẩy lên TTS đọc thành tiếng; (2) Không gọi tên thật, tên trường, lớp hay thông tin cá nhân của trẻ lên sóng; (3) Không trao thưởng/ghim bình luận để tránh kéo thêm đám đông trẻ nhỏ vào spam khung chat. | `Luật BVDLCN 91/2025/QH15 Điều 24.2`; `Luật Trẻ em 102/2016 Điều 54` |
| **Lớp 4: Cổng kiểm định bằng Tài khoản & SĐT Phụ huynh** | Toàn bộ quyền lợi **Gói Trải nghiệm Web 7 ngày**, tài liệu số và **2–3 lần giáo viên chấm chữa bài** chỉ mở khóa sau khi **Phụ huynh / Người lớn** hoàn tất điền tên + số điện thoại hợp lệ trên trang Web KTN (`/tu-van` hoặc `#dang-ky` → `/api/ktn/leads`) và nộp bài qua tài khoản học viên do phụ huynh quản lý. Trẻ em xem lướt không thể tự kích hoạt tài khoản hoặc chiếm dụng thời lượng chấm bài của giáo viên. | `cloudflare-worker-sw-proxy.js:24272-24414`; `KTN_VIDEO_SUBSCRIPTION_PLANS:35` |

---

## 4. Phễu Thu Lead Khép Kín KTN (End-to-End 5 Chặng)

```text
[Chặng 1] BÀI GIẢNG THẬT + QUÀ TRI THỨC SẠCH (không ép xu, không dùng SĐT/Zalo/QR trên LIVE)
    │  (Người xem 18+: Phụ huynh 5–18t / Người lớn đi làm mở trang Web tại hồ sơ kênh)
    ▼
[Chặng 2] CỔNG WEB-ONLY KTN (/tu-van & #dang-ky → POST /api/ktn/leads)
    │  (Validate SĐT VN, chống trùng 5 phút → CRM advisor → SLA 5–15 phút giờ làm việc)
    ▼
[Chặng 3] GÓI TRẢI NGHIỆM WEB KTN 7 NGÀY (Chính sách phễu riêng chiến dịch LIVE)
    │  • Pinyin chuẩn + 214 Bộ thủ ghép chữ + Chào hỏi cơ bản (HSK1-30 Bài 1)
    │  • Nộp bài thu âm/chữ viết → 2–3 LẦN GIÁO VIÊN ĐÁNH GIÁ CHẤM CHỮA TRỰC TIẾP
    ▼
[Chặng 4] WEBINAR CHUNG PHỤ HUYNH (Cuối tuần — gom lead 7 ngày + mời chéo Người lớn có con)
    │  (Tổng kết bài chấm + Tư vấn chọn Web tự học vs Zoom tương tác theo webVsZoomRule)
    ▼
[Chặng 5] CHỐT GÓI LÕI KTN QUA BƯỚC ĐỆM XÁC NHẬN (FLOW_PRE_CHECKOUT trên /tu-van)
       • Web: 360k/tháng · 1.080k/3 tháng · COMBO-6 2.990k
       • Zoom chia 2 đợt: MINI-01 2.500k · KIDS-01 2.900k · HSK-MINI 5.000k · VIP 4.500k/5.000k
       • Học thử Zoom 0đ · Test đầu vào 200.000đ · Người đi làm 1:1 (963k / 1.500k)
```

### 4.1. Chi tiết Từng Chặng của Phễu

#### Chặng 1 — Móc câu Chuyên môn & Quà tặng Kiếm Lead An toàn Chính sách
- **Nguyên tắc sạch (R1):**
  - Không dùng chiêu ép thả tim/tặng hoa hồng mới giảng tiếp, không dùng mục tiêu quà tự nhân hệ số `×1.5`, không chia đội PK phạt học viên (`Integrity & Authenticity` & `Virtual Items Policy`). Nếu khán giả 18+ tự nguyện tặng quà ảo khích lệ, giáo viên cảm ơn lịch sự bằng lời và tuyệt đối không quy đổi quà ảo thành tiền mặt hay chiết khấu.
  - **Không `Redirecting Traffic`:** Trong phiên LIVE có yếu tố thương mại, **tuyệt đối không đọc số hotline cũ hay số điện thoại cá nhân, không mời kết bạn Zalo/Facebook/Messenger, không giơ mã QR chuyển khoản hay QR ngoài luồng lên màn hình**. Mọi hướng dẫn nhận quà đều đi qua **cổng Web chính thức trên hồ sơ kênh (`khongtunhi.com` / `/tu-van`)**.
- **Cơ chế Quà tặng Trao giá trị:**
  - Sau `15–20 phút` dạy thật (uốn khẩu hình Pinyin + giải mã 4–5 chữ ghép từ Bộ thủ để chứng minh chất lượng sư phạm), giáo viên mở tặng **Bộ học liệu mở đầu** (Bộ thẻ Pinyin & 60 Bộ thủ hình ảnh cho Phụ huynh; hoặc Sổ tay cụm câu Công sở & Nhập hàng cho Người lớn) **kèm Suất Trải nghiệm Web KTN 7 ngày** cho người lớn đăng ký trên Web.

#### Chặng 2 — Thu Lead Chỉ qua Web (`/tu-van` & `#dang-ky` → `POST /api/ktn/leads`)
- **Điểm đón hợp chuẩn:** Trang chủ `khongtunhi.com` (form `#dang-ky`) hoặc trang tư vấn độc lập `/tu-van` (`KTN_CONSULTATION_MODE = "web"`).
- **Trường thông tin thu thập (`cloudflare-worker-sw-proxy.js:24272-24414` & `index.html:607-676`):**
  1. **Họ tên người đăng ký** (*tên Phụ huynh hoặc Người lớn đi làm* — không thu tên riêng trẻ em để gắn dữ liệu công khai).
  2. **Số điện thoại Việt Nam hợp lệ** (kiểm tra theo chuẩn `/^(0|\+84)(3|5|7|8|9)[0-9]{8}$/`, chặn gửi trùng trong `5 phút`).
  3. **Nhóm nhu cầu / độ tuổi** (`Mầm non (5–6t)`, `Tiểu học (7–11t)`, `Thiếu niên (12–17t)`, `Người đi làm (1:1)`, `Gói Đạo Nhân Tâm VIP`).
  4. **Nhãn nguồn (`source` / `summary` tối đa `500` ký tự):** Gắn thẻ chiến dịch TikTok LIVE (tách rõ phiên Phụ huynh vs phiên Người lớn) để đổ về hàng đợi `ktn_consultations` (`channel: 'web'`, `status: 'waiting'`) cho đội `advisor`.
- **Cam kết phản hồi (`SLA`):** Hiển thị đúng câu chuẩn tại `index.html:3720` và `du-an-ktn/SKILL.md:36` — **`5–15 phút (giờ làm việc)`** (tuyệt đối không hứa `1 phút` hay `100%`).

#### Chặng 3 — Gói Trải Nghiệm Web KTN 7 Ngày *(Cầu nối Chiến dịch Live R3)*
- **Định vị minh bạch (`[NỘI BỘ VẬN HÀNH]`):** Trên hệ thống niêm yết chuẩn (`consultation-knowledge.mjs`), gói Web bán thấp nhất là `1 tháng (360.000đ)` (bản demo công khai giới hạn `90 giây`) và buổi học thử trực tiếp là `Học thử Zoom 0đ`. Vì vậy, **Gói Trải Nghiệm Web KTN 7 Ngày** là **cấu phần cầu nối riêng cho chiến dịch TikTok Live (R3)**, được tư vấn viên `advisor` kích hoạt cho các lead hợp lệ từ `/api/ktn/leads` (hiệu lực 7 ngày, không thu phí mở trải nghiệm — nhưng **tuyệt đối không dùng cụm bị cấm `"miễn phí hoàn toàn"`**).
- **Lộ trình 7 ngày gắn đúng học liệu có thật trên KTN:**
  - **Ngày 1–2 (Pinyin chuẩn nền tảng):** Học mẫu phát âm thanh mẫu, vận mẫu, thanh điệu và lời chào mở đầu dựa trên bài giảng chuẩn **`HSK1-30 Bài 1: AI小语，你好！`** (`consultation-knowledge.mjs:142`).
  - **Ngày 3–4 (214 Bộ thủ trực quan):** Khám phá công cụ **214 Bộ thủ** và từ ghép hay gặp trên hệ thống KTN (`radicals214.ts`, `radicals60.ts` — trình bày theo bộ thủ + từ ghép, không phân chia theo Lộ hay HSK theo đúng `du-an-ktn/SKILL.md:54`) kết hợp tài liệu `Bo_thu_tieng_trung.pdf`.
  - **Ngày 5–6 (Chào hỏi cơ bản & Nếp Đạo Nho / Công sở):** Luyện mẫu câu chào hỏi lễ phép (`你好`, `您好`, `谢谢`, `再见`) với trẻ em hoặc cụm giao tiếp công việc (`工作`, `对不起`, `多少钱`) với người đi làm.
  - **Ngày 7 (Tổng kết & Đặt câu hỏi):** Ôn tập 3 nội dung và chuẩn bị câu hỏi tham gia **Webinar Chung Phụ Huynh** (hoặc phiên định hướng 1:1 cho Người lớn).
- **Điểm giữ chân cốt lõi — 2–3 lần Giáo viên Đánh giá Chấm chữa Trực tiếp:**
  - Trong 7 ngày trải nghiệm, học viên (cùng sự hỗ trợ của phụ huynh) **nộp 2–3 bài tập ngắn** (ghi âm phát âm Pinyin/câu chào hoặc ảnh vở luyện viết bộ thủ) lên hệ thống nộp bài của KTN (`KTN_VIDEO_SUBSCRIPTION_PLANS:35`).
  - Giáo viên KTN trực tiếp nghe/xem và trả nhận xét sửa lỗi cụ thể từng bài.
  - **Giữ nguyên ranh giới trung thực (`consultation-knowledge.mjs:38`):** Luôn nói rõ với phụ huynh rằng **trải nghiệm Web** là xem bài mẫu và **nộp bài lên hệ thống để giáo viên chấm chữa, nhận xét**; nếu bé cần giáo viên **tương tác và sửa khẩu hình phát âm trực tiếp ngay trong buổi học** thì sẽ chuyển sang **lớp Zoom** (bắt đầu bằng buổi **Học thử Zoom `0đ`** hoặc đánh giá năng khiếu).

#### Chặng 4 — Webinar Chung Phụ Huynh (`Shared Parent Webinar`)
- **Đối tượng gom về:**
  1. Toàn bộ Phụ huynh đã kích hoạt **Gói Trải nghiệm Web 7 ngày** trong tuần.
  2. Phụ huynh tham gia phiên **Luồng Người lớn tự học** có nhu cầu tìm lớp cho con `5–18 tuổi` (được mời chéo ở cuối phiên).
- **Cấu trúc buổi Webinar (`60–75 phút` cuối tuần):**
  - *Phần 1 (20 phút):* Chia sẻ phương pháp đồng hành cùng con học tiếng Trung không học vẹt qua Pinyin + 214 Bộ thủ & rèn nếp lễ phép Đạo Nho.
  - *Phần 2 (25 phút):* Tổng kết các lỗi phát âm/nhớ chữ phổ biến rút ra từ **2–3 lần chấm chữa bài** của nhóm phụ huynh trong tuần (ẩn danh tính trẻ, tuân thủ `Luật 91/2025/QH15`).
  - *Phần 3 (15–30 phút):* Áp dụng quy tắc **`webVsZoomRule`** (`consultation-knowledge.mjs:87-88`) để tư vấn chọn đúng mô hình cho từng gia đình:
    - Bé tự giác, có bố mẹ đồng hành được → Gói **Web tự học** (`360.000đ/tháng`, `1.080.000đ/3 tháng`, hoặc `COMBO-6` `2.990.000đ`).
    - Bé ngại nói, khó tập trung, cần cô nhắc và sửa phát âm trực tiếp trong buổi học → **Lớp Zoom sĩ số nhỏ / Đạo Nhân Tâm VIP** (mời đặt suất **Học thử Zoom `0đ`** cho bé mới, hoặc **Kiểm tra đầu vào `200.000đ`** nếu bé đã học nơi khác muốn xếp lớp/nhảy cấp).

#### Chặng 5 — Chốt Gói Lõi KTN qua Bước Đệm `FLOW_PRE_CHECKOUT` & Bảng Giá Chuẩn Duy Nhất

Mọi giao dịch chuyển đổi trên `/tu-van` **bắt buộc đi qua bước đệm xác nhận `FLOW_PRE_CHECKOUT`** (`consultation-chatbot.mjs:169-173, 544-558` & `cach-lam-viec-chuan/SKILL.md:13`): tuyệt đối không đẩy thẳng mã QR thanh toán ngay ở bước đầu mà cho khách 3 lựa chọn rõ ràng (`Trò chuyện với tư vấn viên trước`, `Đã rõ · Gửi mã QR chuyển khoản`, `Mình còn thắc mắc thêm`).

**Bảng giá & Quy tắc Niêm yết Chuẩn Duy Nhất (`consultation-knowledge.mjs:28-52, 587-745`):**

| Nhóm sản phẩm | Mã nội bộ (`[NỘI BỘ]`) | Tên gọi cho Phụ huynh / Học viên (`[NGƯỜI XEM]`) | Giá niêm yết chuẩn | Quy tắc & Lưu ý bắt buộc |
|---|---|---|---|---|
| **Web tự học (1 tháng)** | `HSK-MINI` / `HSK_MINI`, `YCT...` (21 khóa lẻ) | Khóa tự học trực tuyến theo tháng *(kèm nộp bài giáo viên chấm nhận xét)* | **`360.000đ / tháng`** *(giá gốc `600.000đ`)* | Không gán sửa phát âm trực tiếp trong buổi học như lớp Zoom. |
| **Web tự học (3 tháng)** | Theo `duration_preset` 3 tháng | Gói tự học trực tuyến 3 tháng | **`1.080.000đ / 3 tháng`** | Giữ tương thích duyệt đơn theo mức giá cũ trước `24/11/2026` ở tầng quản trị; chỉ áp dụng và báo giá `1.080.000đ / 3 tháng` cho khách mới. |
| **Trọn bộ 6 khóa Web** | `COMBO-6` (`BUNDLE_YCT_ALL`) | Trọn bộ 6 khóa học trực tuyến (lộ trình 5–15 tuổi, 111 bài) | **`2.990.000đ`** *(giá gốc `6.000.000đ`)* | Bắt buộc có trong `duration_presets` ở tầng thanh toán. |
| **Zoom Mầm non (`5–6 tuổi`)** | `MINI-01` (`mam_non`) | Lớp trực tuyến Mầm non — Lộ Mini (`4–6 bé`, `60 phút/buổi`) | **`2.500.000đ / 3 tháng`** | **Chia 2 đợt đóng:** Đợt 1 `1.500.000đ` + Đợt 2 `1.000.000đ`. *(Không dùng từ "trả góp")*. |
| **Zoom Tiểu học (`7–11 tuổi`)** | `KIDS-01` (`tieu_hoc`) | Lớp trực tuyến Tiểu học — Lộ 1 (`4–6 bé`, `75 phút/buổi`) | **`2.900.000đ / 3 tháng`** | **Chia 2 đợt đóng:** Đợt 1 `1.500.000đ` + Đợt 2 `1.400.000đ`. *(Không dùng từ "trả góp")*. |
| **Zoom Thiếu niên (`12–17/18 tuổi`)** | `HSK-MINI` (`thieu_nien`) | Lớp trực tuyến Thiếu niên — HSK nhập môn (`6–8 bạn`, `90 phút/buổi`) | **`5.000.000đ / 40 buổi`** | **Chia 2 đợt đóng:** Đợt 1 `2.500.000đ` + Đợt 2 `2.500.000đ`. |
| **Zoom Đạo Nhân Tâm VIP (`25 buổi`)** | `dao_nhan_tam_vip` | Lớp Đạo Nhân Tâm đặc biệt (`6–8 bé`, giới hạn `3 lớp / 24 bé/tháng`) | **Mini (5–6t): `4.500.000đ / 3 tháng`** <br> **Lộ 1 (7–11t): `5.000.000đ / 3 tháng`** | Mini chia 2 đợt: `2.500.000đ + 2.000.000đ`; Lộ 1 chia 2 đợt: `2.500.000đ + 2.500.000đ`. Cần tư vấn viên xác nhận chỗ trống theo đợt. |
| **Học thử Zoom & Test đầu vào** | `hoc_thu_0d` / `KTN_PLACEMENT_TEST` | Buổi học thử trực tiếp + đánh giá năng khiếu / Kiểm tra xếp lớp | **Học thử Zoom: `0đ`** <br> **Kiểm tra đầu vào: `200.000đ`** | Tách bạch hoàn toàn: `0đ` cho bé mới bắt đầu; `200.000đ` cho bé đã học nơi khác muốn kiểm tra xếp lớp/nhảy cấp. |
| **Người đi làm 1:1 (Cơ bản)** | `FLOW_ADULT_OFFICE` (`ad_963k`) | Lớp 1 kèm 1 Giao tiếp công sở & nền tảng (`8 buổi/tháng`) | **`963.000đ / tháng`** | Cho người mới/mất gốc; kèm lựa chọn tự học HSK 3.0 trên Web `360.000đ/tháng` (`1.080.000đ/3 tháng`). |
| **Người đi làm 1:1 (Chuyên sâu)** | `FLOW_ADULT` (`ad_1500k`) | Lớp 1 kèm 1 Nhập hàng & Đàm phán đối tác (`8 buổi/tháng`) | **`1.500.000đ / tháng`** | Dành cho trao đổi nhà cung cấp, báo giá nhập hàng, từ vựng ngành. |

> **Danh sách cụm từ CẤM TUYỆT ĐỐI (`UNVERIFIED_CLAIMS_BLACKLIST`, `consultation-knowledge.mjs:878-886` & `du-an-ktn/SKILL.md:36`):** Không được nói hoặc viết cho khách hàng các cụm sau: **`80% thực hành`**, **`đầu ra sau 8 buổi`**, **`rút ngắn một nửa thời gian`**, **`cam kết đỗ`**, **`đảm bảo đầu ra`**, **`miễn phí hoàn toàn`**, **`trả góp`** (luôn thay bằng **`chia 2 đợt đóng`**), **`1 phút`**, hoặc hứa **`100%`** thiếu căn cứ.

---

## 5. Checklist Tách Biệt Ngôn Ngữ Nội Bộ vs. Ngôn Ngữ Người Xem (0% Kỹ Thuật)

Mọi lời thoại giáo viên, câu trả lời của "Tiểu Khổng Tử", thẻ chữ 9:16 và nút bấm trên luồng `/tu-van` **phải đạt 0% thuật ngữ kỹ thuật** (`cach-lam-viec-chuan/SKILL.md:12` & `consultation-chatbot.mjs:1991`):

| Cột 1 — Thuật ngữ Kỹ thuật / Nội bộ *(CHỈ dùng trong SOP nội bộ)* | Cột 2 — Ngôn ngữ Đời thường Bắt buộc *(Dùng cho Người xem & Màn hình Live)* |
|---|---|
| `SKU`, `MINI-01`, `KIDS-01`, `HSK-MINI`, `BUNDLE_YCT_ALL`, `ad_963k`, `ad_1500k` | *Gói học, chương trình Mầm non 5–6 tuổi, chương trình Tiểu học 7–11 tuổi, lớp Thiếu niên cấp 2–3, trọn bộ 6 khóa, gói cơ bản 1 kèm 1, gói chuyên sâu 1 kèm 1* |
| `LMS`, `Web V2`, `Portal`, `API`, `webhook`, `CRM`, `CSV`, `POST /api/ktn/leads` | *Trang học trực tuyến Khổng Tử Nhí, cổng học tập, hệ thống nộp bài cho cô chấm, trang Tư vấn* |
| `SePay`, `VietQR`, `ORD-XXXXXX`, `đối soát`, `FLOW_PRE_CHECKOUT`, `trả góp` | *Thanh toán chuyển khoản, mã QR chuyển khoản, mã đơn đăng ký, bước xác nhận thông tin trước khi chuyển khoản, chia 2 đợt đóng* |
| `Lead`, `Funnel`, `CTA`, `AIGC`, `[AI]`, `[Kịch bản]`, `TTS`, `LLM`, `Moderator` | *Thông tin đăng ký, lộ trình học thử 7 ngày, nút đăng ký trên trang chính thức, trợ lý Tiểu Khổng Tử, giọng đọc mẫu, thầy cô hỗ trợ phòng học* *(nhãn AI nền tảng chỉ bật qua cài đặt hệ thống khi chạy 100% AI siêu thực, không đọc ký hiệu kỹ thuật ra miệng)* |
| `kids_screened`, `UNDERAGE_SELF_BUY_RE`, `Redirecting Traffic` | *Phòng học dành cho bố mẹ hoặc anh chị người lớn; bạn nhỏ nhờ bố mẹ nhắn qua trang chính thức Khổng Tử Nhí nhé* |
| *(Cấm dùng / không hứa hẹn)* `1 phút`, `100%`, `cam kết đỗ`, `miễn phí hoàn toàn` | *Tư vấn viên hỗ trợ trong **`5–15 phút (giờ làm việc)`**, chương trình trải nghiệm 7 ngày dành riêng cho bố mẹ đăng ký trên trang chính thức* |

### Mẫu Câu Hiển thị Chuẩn cho Người Xem (`[MẪU HIỂN THỊ NGƯỜI XEM]` — Đã kiểm sạch 0% Kỹ thuật)

- **Lời kêu gọi mở đầu phiên Phụ huynh:**
  > *"Chào các bố mẹ đang xem buổi hướng dẫn tối nay của Học Viện Khổng Tử Nhí! Hôm nay cô chia sẻ cách giúp con từ 5 đến 17 tuổi làm quen phát âm chuẩn và nhớ chữ Hán qua 214 Bộ thủ hình ảnh. Bố mẹ nào muốn nhận bộ thẻ học thử 7 ngày trên trang trực tuyến — có 2 đến 3 lần giáo viên bên cô trực tiếp chấm chữa bài cho con — cùng vé mời buổi chia sẻ chung cuối tuần cho phụ huynh, bố mẹ mở trang chính thức Khổng Tử Nhí gắn trên hồ sơ kênh và để lại thông tin ở mục Tư vấn nhé. Tư vấn viên sẽ liên hệ hỗ trợ trong 5–15 phút giờ làm việc ạ!"*
- **Thông báo sau khi Phụ huynh gửi đăng ký trên Web:**
  > *"Cảm ơn phụ huynh đã đăng ký! Học Viện Khổng Tử Nhí sẽ liên hệ qua số điện thoại bạn vừa để lại trong 5–15 phút (giờ làm việc) để kích hoạt suất trải nghiệm 7 ngày và gửi lịch buổi chia sẻ chung cuối tuần."*
- **Nhắc bước đệm trước khi gửi mã chuyển khoản (`/tu-van`):**
  > *"Anh/chị muốn trò chuyện thêm với tư vấn viên để kiểm tra lịch học phù hợp, hay đã rõ lộ trình để nhận mã QR chuyển khoản học phí chia 2 đợt ạ?"*

---

## 6. Bộ Chỉ Số Theo Dõi Nội Bộ & Cổng Nghiệm Thu R3 (`[NỘI BỘ VẬN HÀNH]`)

| Nhóm chỉ số | Chỉ số theo dõi hàng tuần | Nguồn dữ liệu | Ngưỡng kiểm soát chất lượng |
|---|---|---|---|
| **Sức khỏe kênh & An toàn R1** | Số gậy/cảnh báo chính sách, số bình luận bị chặn ở Lớp 1 (`blocked`), tỷ lệ câu được duyệt ở Lớp 2, số lần dùng nút `PAUSE` (phải `<= 3 lần/phiên`, `<= 5 phút/lần`). | Nhật ký bộ lọc R1 & TikTok LIVE Center | **0** gậy `Non-Interactive`, `Unoriginal`, `Redirecting Traffic`, `Third-Party Liability`. |
| **Hiệu quả Sàng lọc Trẻ em** | Số bình luận gắn cờ `kids_screened` vs tỷ lệ bình luận sạch của Phụ huynh/Người lớn; tỷ lệ lead giả/trẻ em tự nhập. | Bộ lọc R1 & `ktn_consultations` | Giảm tối đa thời lượng đọc nhầm bình luận trẻ em; **0** lần lộ tên/thông tin trẻ `>= 7 tuổi` lên sóng. |
| **Chuyển đổi Phễu 7 ngày → Webinar → Gói lõi** | Số lead hợp lệ vào `/api/ktn/leads` (tách Phụ huynh vs Người lớn); tỷ lệ hoàn thành **2–3 lần nộp bài chấm chữa** trong 7 ngày; tỷ lệ tham dự **Webinar Chung Phụ Huynh**; tỷ lệ chuyển đổi sang gói Web (`360k`/`1.080k`/`2.990k`), Zoom (`2.500k`/`2.900k`/`5.000k`), VIP (`4.500k`/`5.000k`) và Người đi làm 1:1 (`963k`/`1.500k`). | CRM `advisor` (`ktn_consultations` + `ktn_orders`) | Thời gian phản hồi đầu tiên giữ đúng chuẩn **`5–15 phút (giờ làm việc)`**; 100% đơn hàng khớp đúng bảng giá duy nhất. |
