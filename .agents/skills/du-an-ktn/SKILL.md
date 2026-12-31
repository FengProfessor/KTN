---
name: du-an-ktn
description: Playbook vận hành, thiết kế, bảng giá, nghiệp vụ 4 vai trò và kiểm định kỹ thuật dành riêng cho hệ sinh thái Học Viện Khổng Tử Nhí (khongtunhi.com, Gia sư K12, LMS/SLL V2, Tư vấn Web & SePay, 214 Bộ thủ, Arena và KTN Video Studio). Kích hoạt bất cứ khi nào người dùng làm việc với dự án KTN hoặc khongtunhi.
---

> Áp dụng bắt buộc cho mọi tác vụ thuộc hệ sinh thái **Học Viện Khổng Tử Nhí (KTN)** tại kho `FengProfessor/KTN` (`apps/ktn-web-v2/`, Worker, Trang chủ & Gia sư K12). Đọc kèm rule cục bộ [AGENTS.md](../../../AGENTS.md) và kỹ năng chung [cach-lam-viec-chuan](../cach-lam-viec-chuan/SKILL.md).

# Playbook Dự án Học Viện Khổng Tử Nhí (KTN)

## 1. Bản đồ Hệ sinh thái KTN (Phạm vi Chốt)

| Phân hệ | Đường dẫn / Hạ tầng | Vai trò & Mục tiêu | Lưu ý bản sắc |
|---|---|---|---|
| **Web chính KTN** | `khongtunhi.com` (`index.html` + `prepared_section_html.json` trên izTeach + Worker) | Tuyển sinh Tiếng Trung (Trẻ em 4–18t + Người đi làm 1:1) & Kho sách/video miễn phí | Phong cách **Học viện Đạo Nho** (`#CB3D30`, `#D97706`, `#FDFBF7`, `#1F2937`). **Không khôi phục `#bang-vang`**. |
| **Web Gia sư K12** | `/giao-vien/gia-su` (`giasu.html`) | Tuyển sinh gia sư môn văn hóa K12 + 141 SGK KNTT | **Không ép theo bảng màu KTN**. Chọn Lớp/Môn phải đập vào mắt ngay đầu trang. Form đổ về `/api/ktn/leads` (`source: 'k12-giasu'`). |
| **LMS & SLL V2** | `apps/ktn-web-v2/` + Worker BFF + Supabase + `apps/ktn-desktop` (`.exe`) | Vận hành **6 vai trò** (`senior` admin, `ops` admin, `teacher`, `student`, `advisor`, `writer`) | Bảo mật video **HLS AES-128 + watermark**. Miễn trừ Tab DLP Admin riêng. |
| **Tư vấn & SePay** | `/tu-van`, `WebChatbotWidget`, `consultation-worker.mjs`, `consultation-worker-entry.mjs` | Tư vấn **Chỉ Web (`KTN_CONSULTATION_MODE=web`) + SePay tự động** | Ẩn Zalo OA & Meta Messenger trên UI tư vấn. Bắt buộc bước đệm xác nhận trước khi gửi mã QR. |
| **Học cụ & Arena** | Flashcards PWA (605 thẻ), 214 Bộ thủ, 4 Game Arena (`WordCrush`, `Zombie`...) | Tự học & thi đua giữa học viên / các lớp (Class Cup) | Flashcard giữ ảnh màu trẻ em. Bộ thủ chỉ chia theo bộ thủ (không chia Lộ/HSK). |
| **KTN Video Studio** | `apps/ktn-video-studio/` (Remotion + TTS cache SHA-256) | Bộ video giới thiệu & hướng dẫn từng vai trò | 0% từ kỹ thuật, không viết tắt gây vấp TTS, ảnh chụp phải khớp 100% nhãn nút thật. |

### 1.1. Bản đồ 6 Vai trò & Nguồn chuẩn Định danh

| Vai trò | Bảng / Kho định danh chuẩn | Kho mật khẩu | Dấu hiệu nhận biết nhanh |
|---|---|---|---|
| **Quản lý cấp cao (`senior`)** | `SENIOR_ADMIN_EMAIL_SET` | `ADMIN_CREDENTIAL_META` (`ADM_CRED_*`) | `quanly@khongtunhi.com`, `hocvienkhongtunhi123@gmail.com` |
| **Quản lý vận hành (`ops`)** | `OPS_MANAGER_DIRECTORY` *(ưu tiên hơn shadow row `ktn_advisors`)* | `ADMIN_CREDENTIAL_META` (`ADM_CRED_*`) | Thường dùng hậu tố `*.vh@khongtunhi.com` (vd `lo1.vh`, `lananh.vh`) — **không phải giáo viên** |
| **Giáo viên (`teacher`)** | `ktn_teachers` | `ktn_teachers.aliases` (`__pwd_hmac:`) | Mã `GV001+` / `GV-KTN-*` / `VH*` |
| **Học viên (`student`)** | `ktn_students` | `STUDENT_CREDENTIAL_META` | Mã `2026xxxx` / email cá nhân |
| **Tư vấn viên (`advisor`)** | `ktn_advisors` | `ADVISOR_CREDENTIAL_META` (`ADV_CRED_*`) | Chỉ truy cập Hộp thư Tư vấn |
| **Người viết bài (`writer`)** | `ktn_blog_writers` | `WRITER_CREDENTIAL_META` | Chỉ truy cập khu vực biên tập bài viết |

> **Cảnh báo hạ tầng:** Supabase MCP cục bộ có thể đang trỏ project **`LingoPro-EdTech` (`jyhdxhqkftirncbstfpe`)** (dự án Vocab), **KHÔNG phải** DB của KTN. Khi kiểm tra DB KTN trực tiếp, luôn đọc `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` từ `.env` trong `d:\Vibe\khongtunhi_sofl_style\`.

---

## 2. Bảng Giá & SKU Chuẩn Duy Nhất

Mọi chỉnh sửa ở Trang chủ, Chatbot `/tu-van`, Worker SePay (`/api/ktn/orders`, `/approve`) và CRM Admin phải khớp tuyệt đối bảng giá này:

| Gói / Đối tượng | Mã SKU chuẩn | Giá niêm yết chuẩn | Quy tắc nghiệp vụ bắt buộc |
|---|---|---|---|
| **Khóa video Trẻ em / HSK lẻ (1 tháng)** | `HSK-MINI` / `HSK_MINI`, các khóa `YCT...` | **360.000đ / tháng** | API nhận cả `HSK-MINI` và `HSK_MINI`; kiểm tra giá theo `duration_preset` (1 tháng = `360.000đ`). |
| **Gói 3 tháng (Khóa video lẻ)** | Theo `duration_preset` 3 tháng | **1.080.000đ / 3 tháng** | Không so số tiền `1.080.000đ` với giá 1 tháng `360.000đ`; giữ tương thích duyệt các đơn `890.000đ` tồn trước `24/11/2026`. |
| **Combo 6 khóa YCT** | `BUNDLE_YCT_ALL` / `COMBO-6` | **2.990.000đ** | Bắt buộc khai báo đủ trong `duration_presets` ở tầng SePay/Worker để tránh lỗi `503`. |
| **Người đi làm 1:1 — Cơ bản** | Luồng `FLOW_ADULT_OFFICE` | **963.000đ** | Tư vấn viên xếp lịch 1:1 hoặc đăng ký khóa video kèm QR. |
| **Người đi làm 1:1 — Nhập hàng / Đàm phán** | Luồng `FLOW_ADULT` | **1.500.000đ** | Tách rõ khi khách hỏi tiếng Trung công sở / kinh doanh. |

- **Môi trường Production:** `wrangler.toml` bắt buộc giữ `KTN_SEPAY_SANDBOX = "false"`.
- **Cam kết phản hồi:** Ghi **`5–15 phút (giờ làm việc)`** — cấm hứa `1 phút` hoặc `100%`.

---

## 3. Quy ước Nghiệp vụ & UI Đặc thù KTN

1. **Giáo viên & Học sinh — Lịch & Link lớp:**
   - Lịch học/dạy hiển thị trực quan theo màu riêng từng lớp.
   - Giáo viên gán link Zoom/phòng học trực tiếp vào từng buổi trên lịch (hỏi có muốn dùng lại link cũ không) → đồng bộ sang lịch học sinh + tự gửi nhắc vào nhóm lớp trước giờ học 30 phút.
2. **Chat lớp & Lưu trữ media:**
   - Xem thành viên lớp và bấm xem thông tin nhanh ngay trong chat (theo quyền); xem **ai đã xem** tin nhắn (PC: chuột trái; Mobile: nhấn giữ).
   - Video gửi trong chat lớp > 30 phút → nhắc đăng lên Drive hoặc áp chính sách tự xóa sau 60 ngày.
   - Phân biệt tuyệt đối `roomId` (`class:<CODE>`, `course:<ID>`, `student:<email>`) với `classCode` metadata của học viên: dùng `findChatRoomByParam` ở client, chỉ tạo alias `class:<CODE>` khi `type === 'class'` ở Worker, và cho phép giáo viên mở phòng nháp 1-1 qua deep-link (`canAccessChatRoom` giữ quyền chặn `403`).
   - Upload & Retry: giữ giới hạn đồng bộ client↔Worker (`100MB` tài liệu, `500MB` video gồm `mp4/mov/m4v/webm/avi/mkv`), bọc `.catch()` mọi nút retry/recall Promise, retry buffer `429/5xx` ở Storage và giữ nguyên `status: 0` khi rớt mạng (không ép `502` giả).
3. **Thu học phí đa luồng:**
   - **Quản lý:** Lớp quá hạn / sắp đến hạn nhảy lên đầu danh sách; có chế độ **`Báo lớp đã thu đủ`** để tắt toàn bộ nhắc nhở của lớp đó.
   - **Giáo viên:** Gom gọn thành 1 nút `Học phí` + chip bấm 1 chạm dưới tên học sinh đến hạn.
   - **Học sinh:** Hiện hộp thoại nhắc kèm mã VietQR + nút **`Tôi đã chuyển khoản`** và nút **`Để sau, vào học tiếp`** (thu gọn thành dải nhắc nhẹ trên đầu trang).
4. **214 Bộ thủ & Flashcard:**
   - Flashcard giữ hình vẽ màu sắc sinh động cho trẻ em.
   - Bộ thủ: chỉ là kho **bộ thủ + các từ ghép hay gặp** (không phân chia Lộ hay HSK); tô màu từng bộ ghép vào chữ Hán, làm tối những bộ không ghép được với bộ đang chọn; phần *"Xem thêm"* mở bằng popup lưới ô vuông sát nhau; không lặp chữ Hán 2 lần; kèm hướng dẫn ngắn có nút tích *"Đã hiểu"*.
5. **Arena (Đấu trường):** Giữ 4 game chủ lực; WordCrush Pinyin không dấu lấy hình minh họa từ kho Flashcard; 3 game còn lại có linh vật cổ vũ chuyển động mượt; BXH & Class Cup tính điểm công bằng theo Bayesian.
6. **Popup hướng dẫn & Cài thông báo:**
   - Popup video giới thiệu trải nghiệm hiện 1 lần cho người mới kèm nút **`Đã hiểu, không hiện lại`** (không tự bật lặp lại nếu chỉ là thông báo mặc định).
   - Hướng dẫn bật thông báo chia 3 nhánh rõ: **Máy tính** (mặc định tải file cài `.exe`), **Android**, **iPhone** (đưa ra màn hình chính rồi bật thông báo).
7. **Diễn đàn Hỏi đáp, Chấm bài Khóa Web & Kiểm thử `[LIVE]` cô lập (`v3.14.40`):**
   - Chấm bài Khóa Web (`PATCH/POST /api/ktn/homeworks/grade`) dùng chung bộ tính điểm `forum-competition-worker.mjs` (`points_delta`/`month_key`/`reason`, trần 50đ/ngày VN, cấm nhãn cũ `forum_answer`/`+0đ` `"Ghi nhận thi đua"`) và gọi `invalidateForumLeaderboardCache`; phía UI làm mới đồng thời `ktn-forum-leaderboard`, `ktn-teacher-home-forum-summary`, `ktn-admin-forum-competition`.
   - `TeacherForumInbox` cộng/trừ delta theo `localQuestionPatches` trên `rawSummary` (không làm tụt `Đã trả lời (N)` về `0` khi `claim`/`unclaim`); `LearningPage` xóa `questionId` khi chuyển khỏi `forum`.
   - Khi kiểm thử `[LIVE]`, dùng tài khoản tạm `qa.live.*` (tránh `e2e.*` bị lọc khỏi BXH), tạo GV với `provisionOnIzTeach: false` chỉ gán khóa test khi đã xác nhận không có GV thật phụ trách (chặn push nhầm), tạo HS trực tiếp trên Supabase + `reset-password` (dùng `khongtunhi@gmail.com` nếu `quanly@khongtunhi.com` đã xoay mật khẩu riêng), kiểm tra pre-flight login trước khi gọi subagent trình duyệt, sau đó xóa cứng cả tệp `ktn-media` lẫn dữ liệu theo thứ tự FK (`event_id` là PK của `ktn_teacher_contribution_events`) và rà soát `0` tồn dư.
8. **Tư vấn `/tu-van`, CRM & Phát hành Worktree sạch (`v3.14.41`):**
   - Trong `consultation-page.mjs`, luôn giữ `lastThreadData` ở scope `browser()` để `checkout()` không văng `ReferenceError`; tách vị trí widget nổi `Tư vấn & Hỗ trợ` (`right:96px`) khỏi nút `0đ`, và đặt nút fallback `VI EN` trên izTeach ở góc dưới-trái (`bottom:18px; left:16px`).
   - `web/ticket` ghi đồng thời `ticket_meta` + tin nhắn tóm tắt `[Phiếu hỗ trợ KTN-... · Danh mục]`, CRM render thẻ `crm-ticket-summary-card` và đóng `Mẫu câu` bằng `Escape`; chặn gửi lặp reply CRM bằng `sendingMessageRef` + tái sử dụng `request_id` theo draft; giữ `adult11` (`963k`/`1.500k`) khi câu hỏi có ý người đi làm tường minh.
   - Trước khi deploy Worker `[LIVE]` từ worktree cô lập, **luôn** `git fetch origin main` + rebase lên `origin/main` (bỏ qua deploy thừa docs-only; Watchdog tự xả `queuedForAutoDeploy` khi lượt trước xong — `L-020`); trên Windows, cài `apps/ktn-web-v2/node_modules` thật (`npm ci --prefer-offline`) thay vì NTFS junction cho Vitest 2 (`L-018`).
9. **Đấu trường `/games` & Edge-cache BXH (`v3.14.44`):**
   - Mọi `.then()` / timer `async` ở `/games` bắt buộc có `.catch()`/`try-catch`; pre-warm `startSoloArenaSession` đặt `silentBackgroundSync: true` (`L-021`). `invalidateForumLeaderboardCache` xóa cả bucket `week:<month>-W<weekStart>` (`L-017`).

---

## 4. Checklist 10 Cổng Gác Kỹ thuật Trước Khi Báo Xong

1. `[ ]` **Overlay Mobile `390x844`:** `ToastViewport`, Banner cài App và `WebChatbotWidget` không đè tọa độ nhau.
2. `[ ]` **Không tràn ngang `320/390/768/1366`:** `scrollWidth <= clientWidth` thật, không giấu lỗi bằng `overflow-x: hidden`.
3. `[ ]` **Tên người dùng có ngoặc:** `formatShortPersonName` đã bỏ phần `(...)` trước khi lấy tên chào.
4. `[ ]` **Đồng bộ Service Worker & i18n:** Khớp đủ 3 nơi `sw.js` ↔ `apps/ktn-web-v2/public/sw.js` ↔ `buildSwScript()` *(Gate #1)* và `public-i18n-runtime.js` ↔ `public-i18n-bundle.mjs` *(Gate #9)*.
5. `[ ]` **Migration & Seed DB:** Kiểm tra các file SQL migration (`supabase/migrations/`) đã chạy trên môi trường mục tiêu chưa trước khi báo `[LIVE]`.
6. `[ ]` **SEO SSR (izTeach + Worker):** `HTMLRewriter` giữ đủ `<title>`, `canonical`, `og:*`, `/robots.txt`, `/sitemap.xml` khi đụng trang công khai.
7. `[ ]` **Không lọt dữ liệu kiểm thử:** Không lộ `e2e.*`, tài khoản thử nghiệm hay URL `-test` trong ảnh/video bàn giao.
8. `[ ]` **Sách & Kho tài liệu:** Không để sót mô tả lặp máy móc hoặc file thiếu bìa mà không báo rõ.
9. `[ ]` **Build & Test:** Chạy `npm run check:ci` (đủ 7 cổng gồm `check:evolution`, `typecheck`, `test:unit:ci`, `build`); ghi rõ kết quả chạy thực tế sau lần sửa cuối.
10. `[ ]` **Phân định `[LOCAL]` / `[LIVE]`:** Nêu rõ hạng mục nào mới nằm ở máy local, hạng mục nào đã deploy live.

---

## 5. NEVER (Ranh giới cứng KTN)

- **NEVER** sửa nhầm giá cũ (`890.000đ` / `690.000đ–990.000đ`) vào code mới hoặc làm gãy duyệt đơn tồn trước `24/11/2026`.
- **NEVER** hardcode API key Groq/Gemini, mật khẩu tài khoản mẫu, hoặc SePay secret vào code hay tài liệu Git; chỉ dùng biến môi trường / Worker secrets.
- **NEVER** khôi phục section `#bang-vang` lên trang chủ `khongtunhi.com` hoặc nhồi Zalo OA / Messenger vào luồng tư vấn Web-only hiện tại.
- **NEVER** ép trang Gia sư K12 (`giasu.html`) đổi sang bộ màu đỏ-vàng của KTN.
- **NEVER** gán lại link file vào luồng V1 cũ (`so-lien-lac-lms.js`, `demo_hsk1_student_portal.html`) cho tính năng thuộc React Web V2 (`apps/ktn-web-v2`).
- **NEVER** dùng `room.classCode === param` để khớp phòng chat mà không kiểm tra `type === 'class'`, để lộ tiền tố `student:`/`course:` trong thông báo lỗi UI, hoặc quên đăng ký file test hồi quy mới vào `test:unit:ci`.
