# Changelog

All notable production releases of **Học Viện Khổng Tử Nhí (KTN)** are documented in this file.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [3.14.51] - 2026-12-31

### Changed & Polished
- **Tối ưu UI/UX Kho bài giảng trên mobile & desktop (`LectureLibraryPage.tsx`, `LectureBulkUploadModal.tsx`, `LectureUploadModal.tsx`, `LectureViewerModal.tsx`)**:
  - Loại bỏ thẻ `<h1>` lặp và mô tả dài trên `LectureLibraryPage`; đưa 2 nút **Đăng hàng loạt** / **Đăng bài mới** xếp ngang đều nhau trên mobile, thêm nút xóa nhanh ô tìm kiếm và nút **Xem tất cả bài giảng** khi lọc rỗng.
  - Thu gọn dải lọc lộ trên mobile thành 1 hàng cuộn ngang `40px` (`md+` tự xuống dòng), làm mờ các lộ `(0)` và ẩn dải lọc thừa khi giáo viên chỉ phụ trách 1 lộ.
  - Hạ lớp `z-index` của modal đăng lẻ và đăng hàng loạt xuống `z-[130]` để Toast (`z-[200]`) luôn nổi rõ phía trên; bỏ nút đăng tải trùng khi chỉ còn tệp lỗi, thêm banner tóm tắt kết quả, nút **Xóa tệp không hợp lệ**, gộp hàng **Lộ + `Buổi #`** trên mobile và tăng nút xóa dòng lên `36×36px`.
  - Tự nhận diện Lộ và số buổi từ tên tệp khi đăng lẻ (nếu chưa tự đổi lộ).
  - Tăng nút thanh điều khiển trình chiếu trên mobile lên `36×36px` (desktop giữ `h-10`) và chuyển nút nổi **Hiện thanh** vào chính giữa cạnh trên để tránh đè góc bài giảng.
- **Hoàn thiện điều hướng mobile Quản lý (`navigationConfig.ts`, `AdminWorkspace.tsx`)**:
  - Thêm `'/admin/lectures'` vào `matchPrefix` của tab **Thêm** (giữ nguyên `/admin/consultations` ở vị trí đầu) và bổ sung ô truy cập nhanh **Kho bài giảng** trong `/admin/more` (lưới 2×3).

## [3.14.50] - 2026-12-31

### Added & Fixed
- **Khắc phục triệt để lỗi hiển thị, micro và giọng đọc tiếng Trung trên KTN Desktop & trình duyệt (`LectureViewerModal.tsx`, `LectureUploadModal.tsx`, `lecture-library-worker.mjs`)**:
  - Đưa `LectureViewerModal` và `LectureUploadModal` ra `createPortal(..., document.body)` kèm `z-[9999] !m-0 h-dvh w-screen` và khóa cuộn nền để triệt tiêu khoảng hở `16px` do `space-y-4`, không còn lộ huy hiệu đỏ phía sau.
  - Thu gọn thanh điều khiển trên cùng thành thanh mảnh `h-10` kèm nút **Ẩn thanh / Hiện thanh** nổi để bài giảng chiếm tối đa 100% chiều cao khung hình.
  - Mở quyền `allow="autoplay; fullscreen; microphone"`, `Permissions-Policy: microphone=(self), fullscreen=(self), autoplay=(self)`, và cập nhật `sandbox="allow-scripts allow-forms allow-presentation allow-same-origin allow-popups allow-popups-to-escape-sandbox"` (giữ nguyên khóa `allow-downloads` và `allow-top-navigation`) để **Thu âm micro**, **kéo–thả `[draggable="true"]`** và **liên kết video ngoài (`https://`)** hoạt động trên Chrome, Edge và **KTN Desktop `.exe`**.
  - Bổ sung proxy đọc mẫu tiếng Trung `GET /api/ktn/lectures/tts` (phiên `lec_tts` riêng 3 giờ + cache Cloudflare Edge) và lớp dự phòng `speechSynthesis` (`ktn-edge-zh-CN`) tự kích hoạt khi thiết bị/Electron không có giọng đọc `zh-CN` nội bộ.
  - Giảm độ mờ watermark xuống `0.08` (lớp trong) / `0.05` (lớp ngoài) để chữ và hình minh họa sắc nét hơn.
- **Thêm chế độ Đăng hàng loạt bài giảng HTML (`LectureBulkUploadModal.tsx`, `LectureLibraryPage.tsx`)**:
  - Nút **Đăng hàng loạt** cho phép chọn/kéo thả nhiều tệp `.html`, tự nhận diện Lộ, số buổi và tiêu đề từ tên tệp (`Lo1_Bai01.html`, `Lo2_Buoi05.html`, `HSK1_Bai02.html`...), hỗ trợ **Áp lộ cho tất cả**, kiểm tra tệp lỗi tức thì, tải song song `concurrency = 2` kèm thanh tiến độ và nút **Thử lại tệp lỗi** chỉ gửi lại các tệp thất bại.

## [3.14.49] - 2026-12-31

### Fixed & Hardened
- **Khép 4 điểm chồng chéo UX nhỏ cuối cùng trên Web công khai (`cloudflare-worker-sw-proxy.js`, `index.html`, `flashcards/assets/css/style.css`)**:
  - Header `/`: thay `max-width: 138px / 106px / 82px` cố định trên `.ktn-header-brand-title` bằng ràng buộc flexbox (`a:has(.ktn-header-brand-title)` + wrapper + title `min-width: 0; flex: 0 1 auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) để không bao giờ đè lên nút `EN` ở `390×844` và `320×568` (kể cả DPI 125%).
  - Footer `/`: nâng đệm đáy mobile từ `84px` lên `padding-bottom: 176px !important; padding-right: 54px !important` để `Tài liệu miễn phí` thoáng hoàn toàn trước cụm FAB `Hotline` / `0đ` / Chat.
  - Header `/gia-su`: nhắm đúng DOM thực tế (`header a[href="#top-hero"]` vốn có `shrink-0`) ở `@media (max-width: 360px)` để thu gọn logo/tên thương hiệu và giữ `#mobile-menu-toggle-btn` nằm trọn trong màn `320×568`.
  - `/flashcards/` `<select id="levelSelect">`: gỡ `background-image` SVG thừa và vô hiệu hóa pseudo-element `::before`/`::after`, dùng một mũi tên gốc (`appearance: auto; -webkit-appearance: menulist`) duy nhất thay vì hiện 2 mũi tên cạnh nhau (`▼ ⌄`).
- **Kiểm thử hồi quy hành vi (`v3-14-45-public-ux-overlaps.test.ts`, `docs/lessons.md`)**: Mở rộng assertion edge UX guard cho 4 chốt mới và ghi nhận `L-026`.

## [3.14.48] - 2026-12-31

### Fixed & Hardened
- **Chặn `UNHANDLED_REJECTION` trên toàn bộ game còn lại & Flashcards (`BalloonPopGame.tsx`, `MemoryFlipGame.tsx`, `SpeedBlitzGame.tsx`, `ZombieDefenderGame.tsx`, `ThienThuAdventureGame.tsx`, `FlashcardsPage.tsx`, `FlashcardWriteModal.tsx`)**: Gắn `.catch(() => null)` cho mọi lời gọi `startSoloArenaSession`, `submitSoloScore` và `playFlashcardAudio`; gắn `.catch()` chuyển sang `fallbackMode` an toàn khi `loadHanziStrokeAssets` lỗi mạng/CDN.
- **Kiểm thử hồi quy hành vi (`v3-14-48-games-flashcards-promise-hardening.test.tsx`, `docs/lessons.md`)**: Bổ sung 2 ca test hành vi thật vào `test:unit:ci` và ghi nhận `L-025`.

## [3.14.47] - 2026-12-31

### Fixed & Hardened
- **Cuộn dọc & phím `Escape` cho 10 modal dài trên mobile (`ConsultationActionModals.tsx`, `AdminWorkspace.tsx`, `OrderDetailDrawer.tsx`, `TeacherClassSheet.tsx`, `GameResultModal.tsx`)**: Bổ sung `max-h-[90dvh] overflow-y-auto` trên toàn bộ thẻ hộp thoại nội dung để nút Lưu/Xác nhận không bị cắt khi màn thấp hoặc bàn phím ảo bật lên; bổ sung phím `Escape` cho `CreateOrderModal`, `LinkStudentModal` và `GameResultModal`.
- **Chống tràn popover, safe-area & né Header CRM (`TeacherClassSheet.tsx`, `TeacherHome.tsx`, `ConsultationSettingsPanel.tsx`)**: Chuyển `sheet-session-popover` thành bottom-sheet trên mobile (`max-h-[80dvh] overflow-y-auto`); cộng safe-area + `max-h-[75dvh]` cho picker chọn lớp sửa lịch ở `TeacherHome`; nâng khung Xem thử chat CRM từ `sticky top-4` lên `sticky top-16` né Header `52px`.
- **Dọn từ kỹ thuật DB (`ConsultationActionModals.tsx`)**: Gỡ `(student_code)` ở 3 chuỗi hướng dẫn/tiêu đề tiếng Việt và tiếng Anh.
- **Kiểm thử hồi quy hành vi (`v3-14-47-modals-popovers-jargon.test.tsx`, `docs/lessons.md`)**: Bổ sung 4 ca test hành vi thật vào `test:unit:ci` và ghi nhận `L-024`.

## [3.14.46] - 2026-12-31

### Fixed & Hardened
- **Giải phóng stacking context & nâng thang `z-index` toàn cục (`AppShell.tsx`, `ToastViewport.tsx`, `WebChatbotWidget.tsx`)**: Portal `header-notification-dropdown` ra `document.body` (`z-[60]`, tự căn theo nút chuông trên desktop) thoát khỏi `<header z-30 backdrop-blur-md>`; nâng `ToastViewport` lên `z-[200]` và dịch `sm:top-16 sm:right-4` tránh đè Header/modal; thêm `!isGamesRoute` ẩn banner cài app trên `/games`, `line-clamp-2` giới hạn chiều cao banner, safe-area `pb`, `max-h-[90dvh] overflow-y-auto` + `Escape` cho modal Đổi mật khẩu, tắt retry `401/403` cho query tóm tắt diễn đàn; hạ panel mở của `WebChatbotWidget` về `z-50 bottom-16` (`calc(100dvh-128px)`) và giữ launcher nổi `bottom-[184px]`.
- **Sửa popover Vở PDF, thanh sticky SBT & hướng mở emoji Chat (`InteractivePdfOverlayWorkbook.tsx`, `InlineSbtWorkbookViewer.tsx`, `InteractiveSbtWorksheet.tsx`, `MessageBubble.tsx`)**: Đổi `sm:bottom-6` → `sm:bottom-20 lg:bottom-6` tránh thanh nav tablet; portal `mobile-audio-settings-panel` ra `document.body` (`z-[55]`) kèm ref click-outside chống cắt mép `320px`; nâng thanh sticky SBT từ `top-2` lên `top-14` né Header `48px`; mở bảng emoji `right-0` cho tin nhắn của chính mình để không bị cắt mép phải.
- **Kiểm thử hồi quy hành vi (`v3-14-46-v2-overlay-stacking.test.tsx`, `docs/lessons.md`)**: Bổ sung 5 ca test hành vi thật vào `test:unit:ci` và ghi nhận `L-023`.

## [3.14.45] - 2026-12-31

### Fixed & Hardened
- **Khử khiên chặn bấm & nút chat trùng trên Web công khai (`consultation-page.mjs`, `index.html`, `cloudflare-worker-sw-proxy.js`)**: Đặt `pointer-events: none` trên `.ktn-chat-wrap` và `pointer-events: auto` trên `.ktn-chat-fab`/`.ktn-chat-panel` để dải đáy mobile không chặn bấm nút `0đ`/`↑`; gắn class `ktn-public-chat-mounted` để ẩn nút tư vấn trùng trong cụm FAB phải; tự động ẩn `#ktn-public-chat-host` khi mở bất kỳ modal nào trên trang chủ (`MutationObserver` + `ktn-hd-modal-open` + `:has(.is-open)`).
- **Sửa đè Header, tràn ngang `320×568` & đáy footer trên `/`, `/en`, `/gia-su`, `/flashcards/` và `/tu-van`**: Thêm `display: block` + `max-width` đáp ứng cho `.ktn-header-brand-title`, cho phép nút Hero `ĐĂNG KÝ HỌC THỬ` xuống dòng + `min-w-0` cho cụm ảnh `Góc học tập`, thêm `padding-bottom: 84px` cho `footer` mobile; tinh gọn `/tu-van` dưới `@media(max-height:640px)` để ô nhập tin nằm gọn trên màn `320×568`; sửa `/flashcards/` ẩn `.network-badge` từ `<=520px`, chống bóp nát `<select>` & trùng 2 mũi tên, thu gọn toolbar `max-height:620px`; bơm edge CSS guard idempotent (`#ktn-edge-ux-guard`, `#ktn-fc-ux-guard`) trong Worker cho `/`, `/en`, `/gia-su` và `/flashcards/`.
- **Kiểm thử hồi quy hành vi (`v3-14-45-public-ux-overlaps.test.ts`, `docs/lessons.md`)**: Bổ sung 3 ca test hành vi thật vào `test:unit:ci` và ghi nhận `L-022`.

## [3.14.44] - 2026-12-31

### Fixed & Hardened
- **Đồng bộ 3 chiều Service Worker & chốt `public-i18n` (`cloudflare-worker-sw-proxy.js`, `scripts/check-security-gate.mjs`)**: Đồng bộ lại `buildSwScript()` trong Worker khớp từng ký tự với `sw.js` (khôi phục `recipientRole`, nhánh `class_close_requested`/`class_close_request` → `/admin/classes?closeRequest=...`, `co_teacher_added`/`co_teacher_reviewed`, `class_close_approved`/`class_close_rejected`, `isRealSwClassCode` và `schedule_changed` cho GV); nâng `check:security` Gate #1 kiểm tra đủ 3 nguồn (`sw.js` ↔ `apps/ktn-web-v2/public/sw.js` ↔ `buildSwScript()`) và thêm Gate #9 kiểm tra `public-i18n-runtime.js` ↔ `public-i18n-bundle.mjs`.
- **Chống kẹt hàng đợi & bỏ qua deploy thừa docs-only ở Watchdog (`watchdog-worker.mjs`)**: Chuẩn hóa bỏ dấu tiếng Việt cho `isManifestChoreTitle`; bỏ qua deploy live cho commit chỉ sửa tài liệu/skills/manifest (`DOCS_OR_SKILL_ONLY`); đánh dấu `queuedForAutoDeploy = true` khi commit code `main` trùng lượt deploy đang chạy và tự động xả job mới nhất (loại trừ migration SQL) trong `autofix-callback` (`event === 'deployed'`).
- **Khắc phục lỗi `L-017` xóa edge-cache BXH tuần (`cloudflare-worker-sw-proxy.js`)**: `invalidateForumLeaderboardCache` xóa thêm đúng bucket `week/${monthKey}-W${weekStartDate}` cho tuần hiện tại và tuần trước; đồng bộ key in-flight coalescing `lbKey` theo `cacheBucketKey`.
- **Chặn `UNHANDLED_REJECTION` & timeout giả ở `/games` (`arenaClient.ts`, `WordCrushSoloGame.tsx`, `WordCrushPvPArena.tsx`, `LeaderboardPage.tsx`)**: Đặt `timeoutMs: 20000, silentBackgroundSync: true` cho pre-warm `startSoloArenaSession`; bọc `.catch()`/`try-catch` cho toàn bộ chuỗi `.then()`, timer async và handler phòng đấu/ghép trận trong `/games`.
- **Kiểm thử hồi quy & tiến hóa (`v3-14-44-sw-watchdog-forum-worker.test.ts`, `v3-14-44-games-unhandled-rejection.test.tsx`, `docs/lessons.md`, `AGENTS.md`, `GEMINI.md`, `SKILL.md`)**: Bổ sung 5 ca test hành vi thật vào `test:unit:ci`, nâng `L-017` lên `promoted`, ghi nhận `L-019..L-021` (`promoted`) và nâng cấp `AGENTS.md` (9/9 chốt bảo mật, 10 chốt chống hồi quy).

## [3.14.43] - 2026-12-30

### Fixed & Hardened
- **Sửa lỗi P0 `lastThreadData is not defined` trên `/tu-van` (`consultation-page.mjs`)**: Đưa khai báo `let lastThreadData = null;` lên phạm vi `browser()` để `checkout()` luôn đọc an toàn `lastThreadData?.orders`, khôi phục hoàn toàn form đăng ký & tạo mã VietQR tự động; dịch widget nổi `Tư vấn & Hỗ trợ` từ `right:84px` sang `right:96px` trên desktop để tách rõ khỏi cụm nút `0đ`.
- **Hiển thị đầy đủ nội dung phiếu hỗ trợ ở Backend & CRM (`consultation-worker.mjs`, `ConsultationThreadPane.tsx`)**: Ghi thêm tin nhắn tóm tắt `[Phiếu hỗ trợ KTN-... · Danh mục] ...` khi khách gửi `POST /api/ktn/consultations/web/ticket` (bọc `.catch(() => null)` an toàn) và hiển thị thẻ `crm-ticket-summary-card` (`summary`, `details`, `classCode`, `preferredDate`) ở cột phải CRM.
- **Sửa grounding 2 ý Trẻ em + Người đi làm 1:1 (`consultation-chatbot.mjs`)**: Giữ `adult11` và mức giá `963.000đ`/`1.500.000đ` khi câu hỏi có ý người đi làm tường minh, vẫn giữ chặn nghiêm cho câu hỏi thuần trẻ em 1:1.
- **Chống gửi lặp CRM & tinh gọn UI (`ConsultationCrmWorkspace.tsx`, `ConsultationInboxList.tsx`, `ConsultationThreadPane.tsx`, `public-i18n-runtime.js`)**: Thêm khóa `sendingMessageRef` + tái sử dụng `requestId` khi thử lại cùng nội dung; thêm phím `Escape` đóng popover `Mẫu câu`; thêm `title` & tỷ lệ cột hợp lý cho 4 tab lọc nhanh + `flex-wrap`/`ml-auto` cho hàng SĐT & nút `Nhận ca`; dời nút fallback `VI EN` trên trang izTeach xuống góc dưới-trái để không đè nút `Đăng ký`.
- **Kiểm thử hồi quy hành vi (`consultation-qa-e2e-fixes-worker.test.ts`, `consultation-qa-e2e-fixes-ui.test.tsx`)**: Đăng ký đủ 7 ca test hành vi thật vào `test:unit:ci` và ghi nhận `L-016` vào `docs/lessons.md`.

## [3.14.42] - 2026-12-30

### Added
- **Kho bài giảng HTML theo Lộ (chỉ trình chiếu, không cho tải xuống)**:
  - Quản lý (`senior` & `ops`) có thể đăng tải (tự nén gzip tránh chặn nhầm WAF), chỉnh sửa, thay tệp `.html` (tối đa 25 MB) và xóa bài giảng theo 16 lộ chuẩn (`Lộ Mini`, `Lộ 1`–`Lộ 7`, `HSK Mini`, `HSK`, `Phồn Thể`, `1 Buổi/Tuần`, `Kèm 1-1`, `Văn hóa TH/THCS`, `Văn hóa THPT`, `Khác`).
  - Giáo viên chỉ xem và trình chiếu bài giảng thuộc đúng lộ lớp đang phụ trách (bao gồm lớp nâng cấp, lớp `1BT-`/`1V1-` có kèm tên lộ và lớp dạy thay còn hiệu lực); vai trò khác bị chặn ở cả giao diện lẫn máy chủ.
  - Bảo vệ chống tải: lưu tệp riêng tại phân khu `lecture-decks/`, mở bằng phiên ngắn hạn 180 giây (`POST /api/ktn/lectures/:id/launch` → `GET /api/ktn/lectures/:id/view?mt=...`), kiểm tra `Sec-Fetch-Dest: iframe`/`Referer`, khung `sandbox="allow-scripts allow-forms allow-presentation"` (tắt `allow-downloads`, `allow-same-origin`, `allow-popups`, `allow-top-navigation`), watermark người xem và chặn chuột phải/copy/in/lưu.
  - Bổ sung migration `supabase/migrations/20261230_ktn_lecture_decks.sql` (kèm fallback `ktn_dlp_alerts`), route `/lectures` & `/admin/lectures`, lối tắt **"Kho bài giảng"** trên `AdminHome`, và 2 bộ kiểm thử hành vi (`lecture-library-worker.test.ts`, `lecture-library-ui.test.tsx`).

## [3.14.40] - 2026-12-30

### Fixed & Hardened
- **Đồng bộ cộng điểm thi đua khi chấm bài qua Khóa học tự học (`PATCH/POST /api/ktn/homeworks/grade`) (`cloudflare-worker-sw-proxy.js`, `ktnApiClient.ts`, `TeacherGradingPopup.tsx`, `TeacherWorkspace.tsx`)**:
  - Sửa lỗi truyền nhầm `points` và `event_type: 'forum_answer'` (gây lưu `+0đ` / `"Ghi nhận thi đua"` không lý do); chuyển sang bộ sự kiện chuẩn thống nhất với Diễn đàn (`answer_created` +5đ/+2đ, `fast_response` +3đ, `long_pending_resolved` +3đ, `audio_attached` +2đ), kèm `month_key`, `reason`, kiểm tra khóa sổ tháng, trần 50đ/ngày, chống cộng trùng theo câu hỏi/giáo viên và `invalidateForumLeaderboardCache`.
  - Trả về `pointsAwarded` và `awardedEvents` từ `/api/ktn/homeworks/grade`, hiển thị điểm cộng trong toast của `TeacherGradingPopup` và làm mới thêm cache `['ktn-forum-leaderboard']`, `['ktn-teacher-home-forum-summary']`, `['ktn-admin-forum-competition']` tại `TeacherWorkspace`.
- **Sửa điều hướng tab Bài tập trên `LearningPage.tsx`**:
  - Xóa `questionId` khỏi URL khi chuyển sang tab khác `forum` trong `syncUrlParams` và ưu tiên tham số `tab` tường minh hơn `questionId` trong `useEffect([searchParams])`.
- **Sửa bộ đếm tab `Đã trả lời` trên `TeacherForumInbox.tsx`**:
  - Áp dụng cộng/trừ delta từ `localQuestionPatches` lên `rawSummary` của server thay vì đếm lại trên danh sách trang hiện tại đang bị lọc, ngăn số `Đã trả lời` tạm tụt về `0` ngay sau khi bấm `Nhận xử lý`.
- **Kiểm thử hồi quy hành vi (`v3-14-40-homework-grading-leaderboard-fixes.test.tsx`)**: Bổ sung test hành vi thật cho cả Worker và React UI, đăng ký vào `test:unit:ci` và ghi nhận `L-015`.

## [3.14.39] - 2026-12-30

### Fixed & Hardened
- **Khắc phục triệt để lỗi `HTTP 400` (`HOMEWORK_UPLOAD_FAILED`) khi học viên tải ảnh/tệp ở Màn hình Lớp học (`cloudflare-worker-sw-proxy.js`, `r2-media-worker.mjs`, `ktnApiClient.ts`, `mediaCompression.ts`, `HomeworkPanel.tsx`)**:
  - Chuẩn hóa `cleanName` trong `validateAndAuthorizeUploadRequest` và `mediaCompression.ts` để khử dấu chấm lặp (`Bai 1..jpg` -> `Bai_1.jpg`, `Bai_1..webp` -> `Bai_1.webp`), giới hạn stem 80 ký tự, đồng thời chuyển kiểm tra path traversal trên `/api/ktn/upload-media`, `/api/ktn/r2/put`, `/api/ktn/media/r2/*` sang kiểm tra theo segment (`seg === '.' || seg === '..'`) để chặn `../` nhưng không từ chối nhầm `400 INVALID_S3_RELAY_KEY` với tên tệp hợp lệ chứa `..`.
  - Bóc tách mã lỗi JSON `StorageBackendError` ẩn trong wire-`HTTP 400` của Supabase Storage tại `putObjectToSupabaseStorage` (`statusCode: "415" invalid_mime_type`, `"413"`, `"409" Duplicate`, `"500"|"503"|"504"|"429"`), chuẩn hóa MIME về chuẩn IANA (`image/jpg` -> `image/jpeg`, `audio/mp3` -> `audio/mpeg`, `audio/x-m4a` -> `audio/mp4`, `audio/x-wav` -> `audio/wav`), tự động nới `allowed_mime_types` cho bucket `ktn-media` + thử lại `application/octet-stream` khi bị `415`, và ánh xạ lỗi tạm thời/luồng cắt giữa chừng về `502`/`408` thay vì lọt `400` làm khóa cơ chế retry.
  - Ở phía trình duyệt, đọc snapshot `arrayBuffer()` ngay khi chọn tệp (`<= 25 MB`) trong `HomeworkPanel.tsx` để chặn lỗi stale `File` handle `0 byte` trên iOS/Android/Zalo WebView khi học viên gõ ghi chú trước khi bấm `"Submit"`, bổ sung fallback `fetch POST` trong `uploadBinaryWithRelayFallback` khi `XMLHttpRequest PUT` bị proxy làm rỗng body trả `400`, mở rộng `extMimeMap` (`avif/doc/docx/ppt/pptx`), và chỉ gửi telemetry `HOMEWORK_UPLOAD_FAILED` kèm `requestId` sau khi đã hết lượt retry.
- **Kiểm thử hồi quy hành vi (`homework-upload-400-regression.test.tsx`)**: Bổ sung 5 bài kiểm thử đơn vị tái hiện đầu-cuối luồng học viên nộp bài trên Worker thật & `ktnApiClient.uploadHomeworkFile`, đảm bảo giữ nguyên nghiệp vụ và phân quyền 6 vai trò.

## [3.14.38] - 2026-12-30

### Fixed & Hardened
- **Chặn lỗi giả `HTTP 503 R2_NOT_ENABLED` trên `PUT /api/ktn/r2/put?mt` & dự phòng Supabase Storage `ktn-media` (`r2-media-worker.mjs`, `cloudflare-worker-sw-proxy.js`, `blog-worker.mjs`)**:
  - Đưa bước xác thực chữ ký token `verifyR2UploadToken(?mt)`, kiểm tra tiền tố `SAFE_R2_KEY_REGEX`, kích thước `Content-Length` và chặn tệp script/HTML/SVG lên **trước** bước kiểm tra R2 binding để mọi request khách vãng lai / token giả hoặc hết hạn trả đúng `403 INVALID_R2_UPLOAD_TOKEN` thay vì bắn cảnh báo `503 R2_NOT_ENABLED` lên Watchdog.
  - Khi token `r2put` hợp lệ nhưng chưa gắn `KTN_MEDIA_R2` (hoặc vừa cập nhật Worker trong cửa sổ 15 phút TTL của presign), `handleR2DirectPut` tự động lưu dự phòng vào Supabase Storage `ktn-media` (cả chế độ buffer `<= 4 MiB` và stream `> 4 MiB` kèm kiểm tra magic bytes HTML/SVG); đồng thời siết `resolveR2Bucket` & các nhánh presign kiểm tra `typeof bucket.put === 'function'` và ánh xạ phản hồi `400 Object not found` từ Supabase Storage trên `/api/ktn/media/r2/*` về đúng `404`.
- **Kiểm thử hồi quy hành vi (`v3-14-38-r2-put-guest-503-regression.test.ts`, `apps/ktn-web-v2/package.json`, `docs/lessons.md`)**: Bổ sung 3 bài test hành vi chạy Worker thật kiểm chứng chặn guest `403` không sinh cảnh báo Watchdog 5xx, fallback Supabase Storage `ktn-media` cho cả buffer & stream, ánh xạ `404` cho tệp thiếu và giữ nguyên phân quyền 6 vai trò (`L-014`).

## [3.14.37] - 2026-12-28

### Added & Hardened
- **Watchdog Zero-Touch Auto-Telegram & Auto-Deploy (`watchdog-worker.mjs`, `watchdog-dashboard-page.mjs`, `ci-quality-gate.yml`)**: Nối job chốt `watchdog-auto-release` sau khi cả 3 cổng CI trên `main` xanh 100% sang `POST /api/ktn/watchdog/ci-release-ready` — tự động báo tin về `@KTNhi_bot` và tự kích hoạt `watchdog-autofix.yml` đưa bản mới lên `khongtunhi.com`.
- **3 Khóa an toàn phát hành tự động**: Chặn lặp vô hạn với commit chỉ cập nhật `v3-release-manifest.json` hoặc trùng `lastDeployedSha`; tự động phanh về duyệt tay 1 chạm khi có tệp `supabase/migrations/*.sql`; hỗ trợ bật/tắt tức thì qua lệnh `/autodeploy on|off`, nút inline Telegram hoặc nút gạt trên `/suc-khoe-web`.
- **Unit CI & Evolution (`v3-14-37-watchdog-auto-deploy.test.ts`, `docs/lessons.md`)**: Thêm 5 bài test hành vi thật kiểm chứng xác thực khóa bí mật, loại trừ self check-run đang chạy, chống lặp manifest, phanh SQL migration, công tắc `/autodeploy` và kiểm tra không rò rỉ thuật ngữ kỹ thuật; ghi nhận bài học `L-013`.

## [3.14.36] - 2026-12-28

### Fixed & Hardened (Co-Teaching Payroll Attribution Revert, Multi-Shift Co-Teacher Guard, Fail-Closed Sync & Chat Hardening)
- **Hoàn trả công buổi học về giáo viên chính khi thu hồi `native_teacher` đã `completed` (`cloudflare-worker-sw-proxy.js`)**: Khi Quản lý cấp cao gọi `POST /api/ktn/teacher/session-co-teachers/cancel` lên phân công `native_teacher` đã `completed` (`replacesPrimaryCredit !== false`), tự đối chiếu `ktn_class_sessions` theo ngày & ca (`slot_start_time`) để hoàn trả `taught_by_email` và `teacher_code` về bản ghi thay thế hợp lệ còn lại hoặc về giáo viên đứng lớp chính (`ktn_classes.teacher_email` / `teacher_code`); nếu lưu `ktn_class_sessions` thất bại thì rollback `CLASS_TEACHING_ASSIGNMENT` và trả `HTTP 502 CO_TEACHER_REVERT_FAILED` (fail-closed, không treo công cho GV bản ngữ đã hủy).
- **Chặn mặc định giờ `19:30` mù trên ngày nhiều ca & đồng bộ `COTEACH_*` fail-closed (`cloudflare-worker-sw-proxy.js`)**:
  - `POST /api/ktn/teacher/session-co-teachers` nạp `loadAllClassScheduleConfigs` + `getSameDayScheduledSlotsForDate`, khớp `ktn_class_sessions` theo `startTime`/`sessionNum` và trả `HTTP 400 AMBIGUOUS_SHIFT_START_TIME` nếu ngày học có `>= 2` ca nhưng thiếu `startTime` (ngăn nhân đôi `+1` công chính & `+1` công bản ngữ trên ngày 2 ca).
  - `POST /api/ktn/teacher/session-action` (`action === 'taught'`) chuyển bước đồng bộ `COTEACH_*` và `substitute` lên trước `saveClassSessionWithFallback`, bỏ `.catch(() => null)` để trả `HTTP 502 CO_TEACHER_SYNC_FAILED` / `SUBSTITUTE_SYNC_FAILED` kèm rollback 2 chiều khi lỗi ghi DB.
- **Ổn định `useChatRealtime` & placeholder hội thoại 1-1 (`useChatRealtime.ts`, `ChatLayout.tsx`, `MessageComposer.tsx`)**: Đặt `networkMode: 'always'` cho cả `chat-room-members` và `chat-read-receipts`, siết nhận diện biến mutation chat để không bị kích hoạt nhầm bởi mutation ngoài `/chat` có trường `roomId`, dọn `clearTimeout(onlineTimerRef.current)` khi unmount, và hiển thị đúng tên người nhận ở ô nhập chat riêng 1-1 thay vì mã lớp hoặc chuỗi `student:<email>`.
- **Khóa hồi quy hành vi thật & bài học tiến hóa (`v3-14-36-coteach-payroll-and-chat-fixes.test.tsx`, `apps/ktn-web-v2/package.json`, `docs/lessons.md`)**: Bổ sung 5 test hành vi chạy Worker/Payroll/React thật trong `test:unit:ci`, ghi nhận `L-012` (`promoted`) và đồng bộ 4 nơi phiên bản `3.14.36`.

## [3.14.35] - 2026-12-28

### Changed (Direct Co-Teaching Assignment: Remove Manager Approval Gate for Native Teacher & TA)
- **Bỏ bước Quản lý duyệt khi phân công GV bản ngữ (`native_teacher`) và Trợ giảng (`assistant`) (`cloudflare-worker-sw-proxy.js`)**:
  - `POST /api/ktn/teacher/session-co-teachers` tạo phân công trực tiếp ở trạng thái `assigned` (không tạo `pending_approval` và ngừng gửi thông báo `co_teacher_approval_request` cho Quản lý); gửi thông báo phân công trực tiếp kèm link `/teacher?class=...` cho giáo viên được giao.
  - `POST /api/ktn/teacher/teaching-assignments/complete` bổ sung chặn chấm trước ngày học (`400 FUTURE_SESSION_DATE_FORBIDDEN`); khi bấm **Đã dạy + ảnh lớp** sẽ chuyển thẳng sang `completed`, đồng bộ các bản ghi `COTEACH_` cùng lớp/ngày/ca (`startTime`), và tự backfill `ktn_class_sessions` cho `native_teacher` có `replacesPrimaryCredit !== false`.
  - `POST /api/ktn/teacher/teaching-assignments/meeting-link` đồng bộ link phòng học của buổi `native_teacher` lên lịch lớp & chat lớp như `substitute`.
  - `POST /api/ktn/teacher/session-action` tự đồng bộ batch sang `completed` và gán công chính cho GV bản ngữ khi GV chính chấm **Đã dạy** từ Sổ lớp; giữ nguyên `/api/ktn/admin/teaching-assignments/review` để xử lý nốt các bản ghi `pending_approval` cũ.
- **Chấm công, bảng lương & nhắc việc (`teacher-attendance-worker.mjs`)**: Ghi nhận `assigned` vào `pendingReplacedPrimaryMap` để GV chính không bị báo thiếu công giả; phân loại buổi đồng giảng `assigned` thành `upcoming_scheduled`/`uncompleted_excluded` (không cộng nhầm `scheduledPastCount`); mở rộng `runTeacherCompletionReminders` cho giáo viên có phân công `native_teacher`/`assistant`.
- **Giao diện Web V2 & xuất báo cáo (`SessionCoTeacherModal.tsx`, `TeacherHome.tsx`, `TeacherClassSheet.tsx`, `TeacherWorkspace.tsx`, `TeacherCompletionAlertBanner.tsx`, `scheduleCalendarUtils.ts`, `teacherAttendanceExport.ts`)**: Đổi nhãn nút `Lưu phân công`, badge `Đã phân công` / `✓ Đã dạy` (giữ `Chờ duyệt` cho bản ghi cũ), hiển thị màu/nhãn riêng trên lịch và sidebar, cập nhật cột xuất Excel/CSV sang `GV bản ngữ` / `Trợ giảng`, và cập nhật/bổ sung kiểm thử hành vi trong `test:unit:ci`.

## [3.14.34] - 2026-12-28

### Fixed & Hardened (Watchdog `/suc-khoe-web` Remediation: Chat Upload Limits/Retry & Proof Storage Resilience)
- **Khắc phục `WD_ERR_d90dae362258e547` (`UNHANDLED_REJECTION` ở `/chat` — `MessageComposer.tsx`, `cloudflare-worker-sw-proxy.js`, `ChatLayout.tsx`, `MessageBubble.tsx`)**:
  - Đồng bộ giới hạn tài liệu phía client với Worker (`MAX_UPLOAD_DOC_BYTES = 100MB`, `MAX_UPLOAD_AUDIO_BYTES = 50MB`), sửa thông báo mô tả từ `500MB` về `100MB` kèm gợi ý đăng Google Drive khi tệp lớn hơn.
  - Mở rộng regex `isVideoUpload` ở Worker `POST /api/ktn/upload-url` sang `/\.(mp4|mov|m4v|webm|avi|mkv)$/i` để video Windows thiếu MIME không bị phân loại nhầm thành tài liệu `100MB`.
  - Bọc `Promise.resolve(...).catch(() => undefined)` cho nút `"Thử lại"` (`MessageBubble`, `ChatLayout`) và `recallMessage` để không đẩy lỗi mutation ra `window.onunhandledrejection`.
- **Khắc phục `WD_ERR_8e835caa72a7af7d` (`PROOF_UPLOAD_FAILED` HTTP `502` ở `/teacher` — `r2-media-worker.mjs`, `ktnApiClient.ts`)**:
  - Bổ sung retry tự động tối đa 3 lần cho upload buffer (chỉ với `429/500/502/503/504`/lỗi mạng; giữ `maxAttempts = 1` cho `ReadableStream` và không retry `400/401/403/413`/`DANGEROUS_MAGIC_BYTES`) trong `putObjectToSupabaseStorage`.
  - Thêm backoff trước retry `POST` cùng endpoint (`350ms` prod / `10ms` test) trong `uploadBinaryWithRelayFallback` và giữ nguyên `status: 0` thay vì ép thành HTTP `502` giả.
  - Thêm 1 lần retry ngoài tự động cho `uploadSessionProofImage`; báo đúng `kind: 'network_timeout'`, `status: 0`, `isNetworkError: true` (`PROOF_UPLOAD_NETWORK_ERROR` / `NETWORK_ERROR` ở cả `uploadSessionExerciseAttachment`) khi rớt mạng phía client, kèm `requestId` & `errorMessage`.
- **Khóa hồi quy & nhật ký bài học (`v3-14-34-suckhoeweb-upload-retry.test.tsx`, `v3-14-34-suckhoeweb-worker-upload.test.ts`, `apps/ktn-web-v2/package.json`, `docs/lessons.md`)**: Bổ sung 5 test hành vi chạy code thật (3 jsdom + 2 node) đã đăng ký vào `test:unit:ci`, và ghi nhận `L-009`, `L-010` (`promoted`).

## [3.14.33] - 2026-12-27

### Fixed & Hardened (Live QA 3-Issue Remediation: Live-Only Learning 403 Guard, Blog Google Ads CSP & Virtual Offline Chat Self-Healing)
- **Chặn gọi thừa `GET /api/ktn/courses/units` (`HTTP 403`) cho học sinh chỉ học lớp live (`LearningPage.tsx`)**: Khóa `studentEntitlementSettled` chỉ hoàn tất khi cả `studentMeQuery` và `myOrdersQuery` đều đã kết thúc (`isFetched || isError`), đóng khe hở race condition khi hai API phản hồi lệch nhịp; bổ sung chốt chặn `!studentNeedsEntitlementCheck` ở cả `enabled`, `queryFn` và nút `Thử lại` để không bắn `HTTP 403 COURSE_NOT_ENTITLED` vào Console và Watchdog telemetry.
- **Cho phép ping Google Ads trên CSP trang Blog công khai (`blog-public-page.mjs`)**: Bổ sung `https://www.google.com` vào chỉ thị `connect-src` của `buildBlogSecurityHeaders` để trình duyệt không chặn các request đo lường chuyển đổi/remarketing Google Ads (`/ccm/collect`, `/rmkt/collect`).
- **Tự phục hồi trạng thái `connected` phòng chat khi `navigator.onLine` báo `false` ảo (`useChatRealtime.ts`)**: Theo dõi kết quả `QueryCache`, `MutationCache` và `broadcastChatEvent` của các luồng polling/gửi `/api/ktn/messages` (kèm `networkMode: 'always'` cho truy vấn phòng chat); khi nhận phản hồi `HTTP 200` thật và không bật `isOfflineSimulated`, tự khôi phục `onlineManager` + chuyển `connectionState` về `connected` thay vì treo badge đỏ `Mất kết nối`.
- **Khóa hồi quy hành vi thật trong CI (`v3-14-33-qa-2way-fixes.test.tsx`, `apps/ktn-web-v2/package.json`)**: Bổ sung bộ test hành vi chạy component/hook/Worker thật kiểm chứng race lệch nhịp `students/me` ↔ `orders/my`, SSR `/blog` CSP với mock PostgREST nghiêm ngặt, và tự phục hồi `useChatRealtime` khi `navigator.onLine === false`; đồng bộ 4 nơi phiên bản `3.14.33`.

## [3.14.32] - 2026-12-27

### Fixed & Hardened (Chat Room Matching Collision `gv001` / `ONTAP-HSK3`, Teacher 1-1 Deep-Link & Worker Room-Key Isolation)
- **Sửa lỗi bấm nhóm lớp bị nhảy sang tin nhắn 1-1 học sinh (`chatApi.ts`, `ChatLayout.tsx`, `useChatRooms.ts`, `ConversationHeader.tsx`)**: Thêm helper `findChatRoomByParam` luôn ưu tiên khớp chính xác `roomId` (chuẩn hóa cả `direct:student:`), chỉ fallback theo `classCode` khi đích là phòng lớp (`class:` hoặc mã lớp cũ không chứa `:`) và chỉ khớp với phòng `type === 'class'`; sửa `reconcileRoomsWithActiveClasses` chỉ gom `existingCodes` từ phòng lớp; hiển thị avatar `getInitials` cho phòng 1-1 thay vì mã lớp (`DH` thay vì `ONTA`).
- **Mở phòng nháp 1-1 cho giáo viên khi deep-link & thông báo thân thiện (`TeacherClassSheet.tsx`, `ChatLayout.tsx`, `useMessages.ts`, `useSendMessage.ts`)**: Truyền metadata học viên qua router state khi bấm nhắn riêng từ Sổ lớp; cho phép vai trò `teacher` mở phòng nháp 1-1 qua `?room=student:...` (Worker `canAccessChatRoom` vẫn giữ quyền kiểm soát `403`); sửa câu thông báo khi không truy cập được phòng `student:`/`course:` để không lộ tiền tố kỹ thuật; chuẩn hóa `direct:student:` trong `doesMessageBelongToRoom` và không gán `class_code` lạc chỗ cho tin nhắn 1-1/khóa học.
- **Cô lập khóa phòng chat ở Worker & dự phòng phát hành Supabase Storage (`cloudflare-worker-sw-proxy.js`, `deploy_ktn_react_v2_izteach.cjs`)**: Chỉ ghi alias `class:<CODE>` trong `POST /api/ktn/messages/read` và `enrichRoomsWithStats` khi `access.type === 'class'`; bổ sung fallback `uploadBufferToSupabaseStorage` (nén gzip qua `zlib.gzipSync`) khi chạy deploy local không có `KTN_AUTOFIX_SECRET`; đồng bộ 3 chiều phiên bản `3.14.32`.
- **Khóa hồi quy trong CI (`chat-ui-overhaul.test.tsx`, `apps/ktn-web-v2/package.json`)**: Bổ sung 5 test hành vi thật (tìm phòng `findChatRoomByParam`, chuyển đổi `ChatLayout` `ONTAP-HSK3` ↔ `Duy Hoàng`, deep-link 1-1 giáo viên, thông báo `student:` thân thiện, cô lập khóa `readStateByRoom`) và đưa `tests/unit/chat-ui-overhaul.test.tsx` vào `test:unit:ci`.

## [3.14.31] - 2026-12-27

### Fixed & Hardened (Full Audit Remediation of `v3.14.27`–`v3.14.30` + CI Guardrails + Agent Guides)
- **Khóa CORS & đồng bộ 3 chiều phiên bản (`cloudflare-worker-sw-proxy.js`, `clientErrorReporter.ts`, `package.json`, `scripts/check-security-gate.mjs`)**: Bổ sung `X-KTN-Client-Screen` vào `Access-Control-Allow-Headers` và `X-KTN-Request-Id` vào `Access-Control-Expose-Headers` (cả tuyến media); đồng bộ `3.14.31` ở cả `package.json`, `X-KTN-Worker-Version` và `KTN_CLIENT_APP_VERSION`.
- **Sửa lỗi P0 học viên bị chặn `403` tệp bài tập/ghi âm chấm bài của giáo viên & `session-proofs/` đồng nghiệp (`cloudflare-worker-sw-proxy.js`)**: Cho phép học viên đọc tệp thuộc thư mục email nhân sự/giáo viên (`isStaffMediaOwnerFolder`, cache 60s) trong `homeworks/` mà vẫn chặn chéo giữa học viên với nhau; nhúng `classCode` khi tải minh chứng mới, sửa regex ranh giới dấu `_`, và tra cứu dự phòng `ktn_class_sessions.proof_image_url` cho giáo viên cùng lớp/dạy thay.
- **Sửa lỗi P0 Họp phụ huynh dùng sai cú pháp `JSONB` `.cs.{CODE}` (`parent-meeting-worker.mjs`)**: Đổi sang `.cs.${encodeURIComponent(JSON.stringify([classCode]))}` cho `enrolled_classes` & `assigned_classes`; bỏ nhánh fallback chỉ lọc `class_code=eq.` để không rớt học viên học đa lớp và `account_status`.
- **Khóa P0 thu hồi khóa học, `executive_overview` & `advance-level` (`cloudflare-worker-sw-proxy.js`)**: Bổ sung `course_name` khi tra cứu đơn khác của học viên, fail-closed không thu hồi khi truy vấn lỗi `5xx`, ghi đúng cột `last_sync_error` (thay `last_provisioning_error` không tồn tại), sửa danh sách cột `ktn_orders` trong `executive_overview` (bỏ 7 cột ảo, giữ `note` & `student_name`), hạ trần `maxPages` an toàn 50 subrequest, siết regex `queryMayMatchSecondaryClass` để khôi phục `rpc/ktn_search_students` cho truy vấn tên tiếng Việt, và fail-closed `502` nếu `advance-level` tải danh sách học viên lỗi.
- **Khóa P0 bản quyền HLS & PDF (`cloudflare-worker-sw-proxy.js`, `ProtectedPdfModal.tsx`, `InteractivePdfOverlayWorkbook.tsx`)**: Đính kèm role `r` vào HLS `?mt=` và chặn fail-open khi request không có Cookie/Authorization; khôi phục `paintCanvasWatermarks` qua `watermarkLinesRef` (vẫn không re-render theo đồng hồ 30s); dùng `transform: [1, 0, 0, 1, 0, -sy]` chuẩn của PDF.js 3.11.174 để không hở nền trắng dưới đáy ảnh crop.
- **Khắc phục P1 Thu học phí, Phòng chat, Watchdog, R2 Media, Excel & Mobile UX (`tuition-worker.mjs`, `watchdog-worker.mjs`, `r2-media-worker.mjs`, `sw.js`, `simpleXlsxBuilder.ts`, `TeacherHome.tsx`, `GameHeaderHud.tsx`, `StudentIntroVideoModal.tsx`, `ktnApiClient.ts`, `AdminWorkspace.tsx`, `OrderDetailDrawer.tsx`, `ClassMembersModal.tsx`, `TeacherTuitionModal.tsx`, `lo6.ts`)**:
  - Lưu & khôi phục `markedFullyPaidAt` qua metadata snapshot trên SQL DB để học viên mới vào vẫn bị nhắc phí; lưu/hydrate `proposedByRole`; giữ lớp legacy-DLP trong `loadTuitionExecutiveSummary`.
  - Hỗ trợ cả `__class:` và `__CLASS:`, trả `truncated: true` khi cắt batch và tính đúng `unreadCount` cho giáo viên >250 học viên trong `GET /api/ktn/messages/rooms`.
  - Gắn `passcodeHash` vào cả 5 chỗ tạo magic-link Telegram và từ chối token cũ không gắn khóa khi đã đặt mã riêng; tránh crash `hmacHex('')` lúc `/login` thiếu secret.
  - Bắt `uploadErr.cause.message` cho `FILE_TOO_LARGE` (`413`), bắt lỗi đứt luồng `FixedLengthStream` (`400`), và giữ phân trang tìm thư mục con trong `listExpiredSupabaseKeysInPrefix` khi có ≥100 tệp mới.
  - Sửa `sw.js` (đồng bộ 2 nơi) đưa Admin về `/admin/classes?closeRequest=...` khi bấm thông báo `class_close_requested`.
  - Chuyển link ảnh minh chứng Excel từ công thức `=HYPERLINK(...)` (lỗi `#VALUE!` >255 ký tự) sang `<hyperlinks>` + `xl/worksheets/_rels/sheetN.xml.rels` chuẩn OOXML.
  - Sửa dropdown *"Sửa lịch lớp"* trên mobile không bị cắt bởi `overflow-x-auto`; sửa nút back/tiêu đề `GameHeaderHud`; chỉ khởi chạy stall timer `StudentIntroVideoModal` khi bắt đầu phát video; tôn trọng `options.credentials` & cấu hình nén ảnh minh chứng `250KB / 1280px`; truyền `durationMode` ở `AdminWorkspace` & giữ phân trang khi ẩn toàn bộ tài khoản thử; làm sạch câu chữ `OrderDetailDrawer`, `ClassMembersModal`, `TeacherTuitionModal`; bổ sung audio sẵn có cho `lo6:31` & `lo6:41`.
- **Nâng cấp cổng kiểm định & tài liệu hướng dẫn Gemini web (`scripts/check-security-gate.mjs`, `v3-14-31-audit-remediation.test.ts`, `GEMINI.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`, `.agents/agents/ktn-*.md`)**: Thêm Gate #6–#8, sửa 4 lỗi CRLF Windows ở suite `v3.14.28`/`v3.14.29`, và bổ sung 13 test hành vi thật (`v3-14-31-audit-remediation.test.ts`).

## [3.14.30] - 2026-12-26 *(bổ sung nhật ký hồi cứu)*
- **`05d570e`, `d4f8792`, `ffd2498`**: Sửa lỗi đọc lặp `request.body` cho tệp >4MB trên Supabase Storage; khóa 5 lỗ hổng Watchdog P0 & ghép cặp `X-KTN-Request-Id`/`?mt=`; xử lý lỗi `503 Error 1102` ở `GET /api/ktn/messages/rooms` cho giáo viên.

## [3.14.29] - 2026-12-26 *(bổ sung nhật ký hồi cứu)*
- **`45d1c89`**: Gia cố 10 phân khu luồng Giáo viên/Học viên (DLP, Diễn đàn SLA giờ hành chính, điểm danh/bảng lương, học phí đa lớp, HSK, Arena, Flashcards, Radicals).

## [3.14.28] - 2026-12-26 *(bổ sung nhật ký hồi cứu)*
- **`c827b35`**: Gia cố 10 luồng vai trò Quản lý (giữ nguyên 100% quyền `ops` và bảng giá/SKU chuẩn).

## [3.14.27] - 2026-12-25 *(bổ sung nhật ký hồi cứu)*
- **`360070f`, `65cb637`**: Vá XSS/SSRF/R2 private auth, webhook `neq.paid`, fail-closed Telegram webhook, LRU/single-flight cache và thêm composite index `20261225213000_ktn_v3_14_27_composite_indexes.sql`.

## [3.14.26] - 2026-12-25 *(bổ sung nhật ký hồi cứu)*
- **`ff01863`**: Mở cổng tải ảnh signed `mt` cho `writer`/`advisor` và vá `MAX_GIFT_FILE_BYTES`.

## [3.14.25] - 2026-12-25

### Fixed & Hardened (10-Agent Production Audit Remediation: P0 Substitute ACL, Parent Meeting `send-now` & Sidecar Guards, 365-Day Payroll Proof Retention, Edge Cold-Cache & CI Gates)
- **Khóa kín P0 hạn 3 ngày & chặn `scheduled` trên toàn bộ tầng ACL Dạy thay (`cloudflare-worker-sw-proxy.js`)**: Đồng bộ điều kiện hết hạn 3 ngày (`sessionDate >= subCutoffYmd`), loại `type === 'trial'` và `pending`/`pending_assign` vào hàm dùng chung `hasTeacherClassOrActiveAssignmentAccess` (bảo vệ `/api/ktn/class-sessions`, `/api/ktn/homeworks`, `/api/ktn/teacher/session-action`), khóa thêm action `'scheduled'` trong `primaryOnlyActions`, và bổ sung `PAST_MONTH_LOCKED` cho `POST /api/ktn/teacher/session-co-teachers/cancel`.
- **Chặn P0 bắn nhầm *"Hôm nay họp phụ huynh"* & neo tuần cố định / chống hồi sinh sidecar (`parent-meeting-worker.mjs`)**: Khóa nút Admin `send-now` chỉ phát Nhịp 2 khi `scheduledDate === todayYmd`, ưu tiên `refYmd` (`phase1SentAt || createdAt`) trước `suggestedMeetingDate` để không trượt hạn `overdue` sang tuần sau, và tôn trọng giá trị `null` từ cột mở rộng DB chính thay vì đọc đè dữ liệu cũ từ sidecar `PM_EXT_*`.
- **Giữ ảnh minh chứng chấm công 365 ngày, gom batch dọn video chat 7 ngày & tách Edge Cache (`r2-media-worker.mjs`, `setup-ktn-r2-bucket.mjs`, `watchdog-worker.mjs`, `cloudflare-worker-sw-proxy.js`)**: Nâng thời hạn lưu `session-proofs/` từ 45 ngày lên 365 ngày phục vụ đối soát lương năm, gom xóa batch `deleteSupabaseObjects` kèm trần 20 video/lượt cron (`< 50` subrequest Cloudflare), và chỉ bật `public, max-age=31536000, immutable` cho `releases/` (`private, max-age=86400` cho `chat/`, `homeworks/`, `session-proofs/`).
- **Gia cố xác thực Quản lý vận hành (`ops`), bảo toàn `KTN_ORDER_META` & tối ưu độ trễ lạnh `/gia-su` + BXH Arena (`cloudflare-worker-sw-proxy.js`, `consultation-worker.mjs`, `arena-worker.mjs`)**: Fail-closed `503` khi tra cứu `OPS_MANAGER_DIRECTORY` lỗi 5xx cho tài khoản có shadow row `ktn_advisors(role='manager')`, hỗ trợ regex `<!--KTN_(?:ORDER_)?META:...-->` khi báo chuyển khoản, khử trùng lặp khối `<style>` 32.9 KB + bật Edge `caches.default` kèm security headers cho `/gia-su`, song song hóa `refreshStaffArenaEmailCache` (`TTL 60s`) và cập nhật `X-KTN-Worker-Version: ktn-prod-v3.14.25`.
- **Xanh hóa cổng `test:static` (`STATIC-03`/`STATIC-04`), khóa `StudentTuitionReminderOverlay` `?tuition=open` & bổ sung unit test (`static_safety.test.mjs`, `StudentTuitionReminderOverlay.tsx`, `v31425-audit-hardening.test.tsx`)**: Hỗ trợ kiểm tra trên shallow clone, cập nhật số khóa học chuẩn `14`, thêm `afterEach(cleanup)` vào `setup.ts` và bổ sung bộ kiểm thử hồi quy toàn diện.

## [3.14.24] - 2026-12-24

### Fixed (Triệt để lỗi tải ảnh/tệp Giáo viên 403, P0 nộp BTVN, định tuyến minh chứng, Cẩm nang & cảnh báo `/suc-khoe-web`)
- **Sửa lỗi P0 `POST /api/ktn/homeworks` crash `ReferenceError: validS3Prefix is not defined` (`cloudflare-worker-sw-proxy.js`)**: Kiểm tra trực tiếp file bài làm trên Supabase Storage bằng `HEAD` nội bộ (`getObjectFromSupabaseStorage`) không cần tự gọi lại chính domain mình, và chuẩn hóa map URL AWS S3 cũ sang CloudFront.
- **Chuyển thẳng tải tệp 1 chặng vào Supabase Storage `ktn-media` khi chưa bật R2 (`cloudflare-worker-sw-proxy.js`, `blog-worker.mjs`)**: Bỏ hoàn toàn vòng lặp thừa qua AWS S3 đã hết hạn khóa (`InvalidAccessKeyId`), ngắt ngay ở lần thử đầu nếu gặp lỗi khóa AWS trên luồng dự phòng, đồng thời bổ sung dự phòng R2/Supabase Storage cho cả `/api/ktn/blog/upload-url` và `/api/ktn/blog/mirror-image`.
- **Sửa định tuyến thư mục `session-proofs/` & xóa sạch tệp hết hạn (`cloudflare-worker-sw-proxy.js`, `r2-media-worker.mjs`)**: Ảnh minh chứng check-in giáo viên (`teaching_proof` / `session_proof` / `teaching-proofs`) đi đúng thư mục `session-proofs/` để tự dọn sau 45 ngày; `deleteR2AttachmentByUrl` tự động xóa trên Supabase Storage `ktn-media` khi chưa gắn R2 (tuyệt đối chặn đụng vào `releases/`).
- **Xử lý sạch lỗi vượt 50 MB (`413`) & im lặng đồng bộ ngầm đã đọc tin nhắn (`ktnApiClient.ts`, `chatApi.ts`, `r2-media-worker.mjs`)**: Hỗ trợ đọc `fileUrl`/`message` từ phản hồi JSON và `onProgress` cho cả `PUT`/`POST`, không bắn cảnh báo giả lên `/suc-khoe-web` khi người dùng chọn tệp vượt 50 MB hoặc rớt mạng tạm thời lúc gửi trạng thái đã đọc.
- **Đồng bộ bảng giới hạn `/suc-khoe-web` (`watchdog-worker.mjs`)**: Cập nhật đúng hạn mức hiện hành (ảnh `25 MB`, kho miễn phí `50 MB`, video nhắn tin lớp tự xóa sau `7 ngày`, ảnh minh chứng tự xóa sau `45 ngày`).

## [3.14.22] - 2026-12-22

### Improved (UX Phân Công Giáo Viên — Gõ Lọc Nhanh Theo Tên / Mã GV / Email Không Dấu)
- **Thay thế `<select>` danh sách dài bằng ô gõ lọc tức thì ở cả 2 luồng Phân công (`TeacherAssignmentsPanel.tsx`, `SearchableTeacherCombobox.tsx`)**:
  - Chuyển cả hai ô **Chọn giáo viên nhận dạy thay** và **Giáo viên dạy thử** sang `SearchableTeacherCombobox` có biểu tượng tìm kiếm, hỗ trợ gõ lọc không dấu / viết tắt / mã `GV...` / email, phím mũi tên + `Enter` chọn nhanh không kích hoạt nộp form sớm, nút `×` xóa chọn 1 chạm và hiển thị rõ `Tên giáo viên (Mã GV)` sau khi chọn.
  - Sắp xếp danh sách giáo viên theo bảng chữ cái tiếng Việt và đẩy các tài khoản thử nghiệm (`test*`, `demo*`, `e2e.*`) xuống cuối danh sách (không ẩn im lặng), nâng `focus-within:z-30` cho thẻ đang mở và tự động lật danh sách lên trên (`bottom-full`) khi thẻ nằm sát đáy màn hình.

## [3.14.21] - 2026-12-22

### Added
- **Gói Đấu Trường Giáo Viên (`Teacher Exhibition Mode & Class Hub`)**:
  - Tách chế độ Giao lưu 1v1 cho tài khoản Giáo viên & Quản lý (`arena-worker.mjs`): không ghi nhân sự vào `ktn_arena_profiles`, `ktn_arena_score_events`, `ktn_arena_ghost_replays`, loại tự động email `ktn_teachers` khỏi Bảng xếp hạng học sinh và giữ nguyên điểm MMR/AP của học sinh khi đấu giao lưu cùng thầy/cô.
  - Bổ sung API `GET /api/ktn/arena/class-activity` và thẻ theo dõi mức độ tham gia Đấu trường theo từng lớp (`ArenaLeaderboardPanel.tsx`) kèm danh sách học viên chưa luyện từ trong kỳ; hỗ trợ giáo viên nhiều lớp (`assignedClasses`) chuyển đổi lớp trên tab `"Lớp của bạn"`.
  - Thêm thanh **"Tạo phòng & Gửi mã vào Nhắn tin lớp"** 1 chạm trong `WordCrushPvPArena.tsx` giúp giáo viên gửi trực tiếp lời mời kèm mã phòng 4 số vào nhóm chat lớp.
- **Đạt 100% Nút Âm Thanh Từng Câu Nghe (`770/770` câu trên 69 bộ bài HSK 1–3) & Nộp Bài Số Có Cấu Trúc**:
  - Tách khoảng lặng âm học RMS chính xác tới từng câu để bổ sung đủ **157** nút bấm âm thanh (`audioSlice` + `playPos`) còn thiếu trên `hsk3-sgk-l01.json` (`4` câu nghe SGK) và `hsk1-l01..l06.json` (`153` câu ngữ âm/ghép hội thoại File 1).
  - Mở khóa bấm nghe trực tiếp trên vạch `lineCues`, mở thanh nộp bài cho SGK có câu hỏi tương tác (`HSK 3 Bài 1`) và đồng bộ đầy đủ `workbookAnswers` JSONB (`answers`, `autoCorrectCount`, `autoTotalCount`, `score10`, `bookTab`) lên `POST /api/ktn/homeworks`.
- **Đo Thời Lượng Xem Video Thực Tế & Lưu Mốc Xem Bền Vững Khóa Quay Sẵn**:
  - Nâng cấp `HlsVideoPlayer.tsx`, `LearningPage.tsx` và `GET/POST /api/ktn/learning-progress` lưu mốc tua lại vào `localStorage` xuyên phiên đóng trình duyệt, chống tua nhảy giả thời lượng và đồng bộ ngầm `watched_seconds` + `duration_seconds` (`watchOnly: true`, `GREATEST`) vào `ktn_lesson_progress` mỗi 30 giây, khi tạm dừng và khi kết thúc video mà không tự đánh dấu hoàn thành sớm.

## [3.14.20] - 2026-12-22

### Fixed & Optimized (KTN Arena Full-Stack Hardening: Adaptive Sync, DO-DB Authority, Anti-Exploit, Ghost Replay & Watchdog Telemetry)
- **Zero-HTTP Bot Clock & Adaptive Single-Flight PvP Sync (`WordCrushPvPArena.tsx`, `arenaClient.ts`)**: Replaced the unbounded 1-second `setInterval` HTTP POST loop (`~106` POSTs per 90s match) with a `250ms` monotonic local clock (`performance.now()`), deterministic client-side `simulateBotLiveTick` (`0` background HTTP POSTs during Bot matches + `1` settlement POST), and single-flight `AbortController`-guarded adaptive checkpointing (`25s` when WebSocket is active, `3s` fallback when WS is offline or in Ghost matches).
- **Durable Object ↔ Supabase Split-Brain Fix & Atomic Queue/Room Guards (`arena-worker.mjs`, `arena-match-do.mjs`)**: Added `POST /sync` on `ArenaMatchDurableObject`, merged authoritative DO `/state` WebSocket scores + timelines before conditional `status=eq.active` delta-only settlement patches, added conditional `status=eq.waiting` queue claiming on `/pvp/matchmake`, added cross-isolate DB duplicate checks + `action: 'cancel'` + conditional `status=eq.waiting_room` join on 4-digit rooms, and bounded `invalidateLeaderboardCache` to `<= 27` targeted Edge cache keys (eliminating Cloudflare 50-subrequest limit crashes).
- **Cross-Isolate Ghost Replays & Client-Server Scoring Parity (`arena-worker.mjs`, `scoringEngine.ts`, 5 Solo Games)**: Persisted Ghost Replays (both P1 and human P2 with real DO timelines) into `ktn_arena_ghost_replays`, hydrated `KTNGHOST-*` across cold V8 isolates while preserving `isGhost: true` (`isBot: false`), wired `elapsedWaitMs` in matchmaking to resurrect 6s Ghost fallback, synced `scoringEngine.ts` 1:1 with `arena-worker.mjs`, added `computeSoloCompletionFactor` (`MODE_MIN_CORRECT` / `MODE_MIN_FULL_SCORE`) to block 1-word Tier-5 suicide farming, isolated `soloGamesToday` fatigue from `pvpGamesToday`, and added opt-in `idempotentRetry: true` on `session/finish` while keeping raw replay rejection (`409 SESSION_ALREADY_COMPLETED`).
- **Watchdog Telemetry Precision & Arena Mobile/PvP UX (`clientErrorReporter.ts`, `WordCrushBoard.tsx`, `WordCrushPvPArena.tsx`, `ArenaLeaderboardPanel.tsx`)**: Added a `6_000ms` TTL on `lastActionLabel`, `data-watchdog-ignore-action="1"` on `"Nghe phát âm"`, and `silentBackgroundSync` to stop misattributing background sync timeouts as user data-loss errors while still reporting `>= 500` server faults; added human initials (`pvp-opp-avatar-human`) and Ghost (`👻`) opponent avatars, 2-tap forfeit anti-misclick confirmation, `compactClues` + `0.84` diagonal drag hitboxes on `WordCrushBoard`, multi-class `enrolled_classes` Class Cup attribution, and an active track badge on Class Cup.

## [3.14.19] - 2026-12-21

### Fixed & Added (Independent Per-Shift Scheduling, "Lỏng lịch, chặt công" & LO7-N04 Fix)
- **Independent Multi-Shift Same-Day Attendance & Postpone (`LO7-N04`)**: Added idempotent migration `supabase/migrations/20261221_ktn_session_slot_start_time.sql` (`slot_start_time` + index on `ktn_class_sessions`) with automatic dual-storage fallback into `CLASS_SESSION_META` (`saveClassSessionWithFallback` Try 0b) so consecutive shifts on the same day (e.g., `18:00–19:00` postponed, `19:00–20:00` taught as `Buổi 15`) stay 100% independent across Calendar, Class Sheet, Pending Completions, Monthly Payroll Summary, and Student Schedule Calendar without clobbering sibling shifts or proof photos.
- **Per-Shift 4-Pass Matcher & Split Legacy Postpone**: Replaced date-only taught/pending matching in `teacher-attendance-worker.mjs` and `scheduleCalendarUtils.ts` with deterministic 4-pass slot matching (`matchDayOccurrencesToSessions`), updated `taughtDatesByClassMap` to count taught shifts per date, added `clearSingleShiftPostponedException` to split legacy whole-day postpone exceptions when only one shift is taught/restored, and included shift time (`ca HH:MM–HH:MM`) + `"(Các ca khác trong ngày vẫn học bình thường.)"` in class chat and push notices (with shift-scoped dedup keys).
- **Flexible Schedule Policy ("Lỏng lịch, chặt công")**: Removed the permanent 1-time `TEACHER_WEEKLY_SCHEDULE_LOCKED` block so teachers can edit weekly schedules flexibly while logging `teacher_weekly_schedule_updated` history and notifying active admins; kept payroll locks strict (`PAST_MONTH_LOCKED`, `FUTURE_SESSION_DATE_FORBIDDEN`, `PROOF_IMAGE_REQUIRED`, 1 shift = 1 credit).
- **New Per-Shift UX (Options 1–4)**:
  - **Option 1**: Added 1-click `Bỏ hoãn (Khôi phục)` (`unpostpone`), enabled `Đổi ngày/giờ buổi này` on postponed blocks, added `Chuyển sang ca khác` (`transfer_shift`, keeping proof photo & recording URL), and added `Xóa buổi lẻ` / `Hoàn tác đổi lịch` on non-taught extra/makeup blocks.
  - **Option 2**: Replaced the forced yellow extra-shift warning checkbox in `TeacherCompletionProofModal` with a calm `Ca X/Y theo lịch` pill when the class schedule already defines `>= 2` shifts on that date (keeping the checkbox for unscheduled extra shifts).
  - **Option 3**: Added `+ Thêm buổi lẻ` quick button and compact modal on `TeacherHome` toolbar to append one-off sessions to `customSessions` without altering fixed weekly slots.
  - **Option 4**: Added 1-step `Đổi sang Hoãn` (`switch_to_postponed`) directly on `Đã dạy` popover blocks (respecting `PAST_MONTH_LOCKED` for teachers).

## [3.14.18] - 2026-12-21

### Fixed (Watchdog 1-Tap Web V2 Live Deploy `ETIMEDOUT` & Bounded S3/CDN Upload Concurrency)
- **Bounded Parallel S3 Upload & CloudFront Verification (`deploy_ktn_react_v2_izteach.cjs`)**: Replaced sequential 1-by-1 uploading across 140+ `dist/assets` chunks (`~420` cross-region HTTPS round-trips from GitHub Actions US-East to AWS `ap-southeast-1` exceeding 300s) with order-preserving `mapWithConcurrency(..., 6)` (`KTN_UPLOAD_CONCURRENCY`, clamped `1..12`), reducing live asset upload + SHA-256 CDN verification time ~5–6x while keeping atomic Custom Page switchover only after 100% of assets pass verification.
- **Watchdog Runner Timeout & CI Cache (`scripts/run-watchdog-autofix.mjs`, `.github/workflows/watchdog-autofix.yml`)**: Raised Web V2 deploy subprocess timeout from `300_000` ms to `600_000` ms, raised job `timeout-minutes` to `20`, and enabled `apps/ktn-web-v2/package-lock.json` npm caching on `watchdog-autofix.yml`.

## [3.14.17] - 2026-12-21

### Fixed (iOS Safari < 16.4 RegExp Lookbehind Crash & Bundle Guard)
- **iOS Safari `< 16.4` RegExp Lookbehind Crash (`UI_CRASH_CHATBOT` / `VITE_PRELOAD_ERROR`)**: Replaced all 8 `(?<!...)` negative lookbehind expressions in `apps/ktn-web-v2/src/features/consultations/utils/consultationHelpers.ts` (`PHONE_PII_RE` and `detectAdultWorking11Context`) and `(?<!\d)` in `apps/ktn-web-v2/src/lib/utils.ts` (`inspectDlpClient`) with behavior-equivalent `(?:^|[^...])` / `(?:^|\D)` boundary prefixes so older iPhone/iPad Safari engines no longer throw `SyntaxError: Invalid regular expression: invalid group specifier name` when loading `admin-drawers` / `WebChatbotWidget` or validating classroom chat DLP.
- **Static & Unit Bundle Lookbehind Gate**: Added Gate #5 in `scripts/check-security-gate.mjs` and unit regression tests in `utils-and-chat.test.tsx` scanning browser client sources and compiled `dist/assets/*.js` bundles against `(?<=` / `(?<!` regressions.

## [3.14.16] - 2026-12-20

### Fixed (Postponed Session Auto-Renumbering & Legacy Gap Compaction)
- **Postponed Sessions Preserve Lesson Numbers (`Hoãn` Không Tốn Số Buổi)**: Updated `resolveScheduledSessionNumbersForClass()`, `computeMonthlyTeacherAttendanceSummary()`, `computeClassSheetSessionDates()`, and `computeWeekCalendarBlocks()` so only `taught` sessions consume a lesson number (`Buổi N`). When `Buổi 14` on `11/12` is marked `Hoãn` (`postponed`), the next active teaching occurrence (`14/12` or makeup date) automatically inherits `Buổi 14` instead of jumping to `Buổi 15` across Class Sheet, Weekly Calendar, Pending Completion Banner, and Monthly Payroll Summary (including multi-shift same-day schedules with `originalStartTime` and unanchored classes).
- **Slot Reuse, Exception Archival & Retroactive Auto-Compaction in `POST /api/ktn/teacher/session-action`**: Persisted postponed dates into `CLASS_SCHEDULE_CONFIG.exceptions` (including `unconfirmed` schedules and per-shift `originalStartTime`), allowed teaching the rolled-forward date on an existing `postponed` `session_num` without allocating `maxNum + 1`, bypassed false past-month locks on the old postponed date when teaching in a new month, and automatically compacted later `ktn_class_sessions`, `CLASS_SESSION_META`, `ktn_attendance`, and `ktn_homeworks` down by `-1` when an earlier overdue session is retroactively postponed — plus added 1-click `Cập nhật lại số buổi sau` (`compact_postponed`) in `TeacherClassSheet.tsx` to heal legacy gaps.

## [3.14.15] - 2026-12-20

### Fixed (Web Consultation Start 502 Hardening & Watchdog 5xx Diagnostics)
- **`POST /api/ktn/consultations/web/start` HTTP 502 Hardening**: Sanitized `webSessionToken` against control characters (`\r`, `\n`, `\t`, `\0`) and wrapped `new Request(..., { Authorization })` construction safely, guarded client POST body stream disconnects (`AbortError` / premature close) in `bodyOf()` as `400 CLIENT_BODY_ABORTED` instead of unhandled `502`, failed open safely if `KTN_CONSULTATION_LIMIT` throws a transient binding fault, and guarded empty `ktn_consultations` PostgREST representation responses with explicit `503 CONSULTATION_INIT_EMPTY`.
- **Watchdog Consultation 5xx Stack Preservation**: Wired `attachInternalErrorToResponse` into `consultationDependencies` and `handleConsultation()` catch block so any unexpected `502` inside `consultation-worker.mjs` records redacted `errorCode`, underlying exception message, and stack trace in Watchdog instead of only the generic fallback string.

## [3.14.14] - 2026-12-20

### Added & Fixed (Flexible Multi-Shift Same-Day Class Schedules)
- **Multiple Weekly Shifts on the Same Weekday**: Removed duplicate-weekday restrictions in `ClassScheduleModal.tsx`, `cloudflare-worker-sw-proxy.js`, `teacher-attendance-worker.mjs`, `scheduleCalendarUtils.ts`, `opsInputGuards.ts`, `AdminWorkspace.tsx`, and `TeacherHome.tsx`. Classes can now schedule 2+ shifts on the same day (including back-to-back shifts where `end === start`, up to 14 weekly rows), while strictly rejecting overlapping time ranges on the same day with `400 OVERLAPPING_WEEKLY_SCHEDULE_SLOTS` and inline UI warnings.
- **Canonical Array `scheduleSlots` & Backward Compatibility**: Standardized writes to `Array<{ dayOfWeek, startTime, endTime }>` while preserving legacy `Record<dayKey, slot>` read compatibility across Worker, attendance/payroll, calendar rendering, and UI hydration — zero DB schema migrations required.
- **Per-Shift Single-Date Exceptions (`originalStartTime`)**: Added optional `originalStartTime` on `ClassScheduleException` with a target shift selector (`exception-target-shift-select`) on Tab 2 ("Đổi / Thêm 1 buổi lẻ") and automatic shift targeting in `TeacherHome.tsx` quick reschedule so postponing/rescheduling 1 shift leaves other shifts on the same day intact.
- **Taught-Count-Aware Reminders & Formatting**: Updated `computeUpcomingClassSessions()` and `runClassScheduleReminders()` to track taught counts per date (`Map<dateStr, count>`) so teaching shift 1 no longer suppresses the 30-minute reminder for shift 2 on the same day. Updated `formatOfficialScheduleDisplay()` and `formatWeeklyScheduleSummary()` to display multi-shift schedules cleanly (e.g., `Thứ 7 (08:00–09:30, 18:00–20:00)`).
- **Test Coverage**: Updated 4 legacy Record-shape assertions and added multi-shift unit tests covering modal creation/hydration/overlap rejection/per-shift exceptions (`teacher-completion-ux.test.tsx` #26), attendance/payroll expansion and numbering (`teacher-attendance-worker.test.ts`), and Worker validation/formatting/overlap checks (`ops-hardening-and-guards.test.tsx` #7).

## [3.14.13] - 2026-12-19

### Fixed (HSK 1–3 Interactive Homework, Card Mode & Multi-Part Sub-Unit Submissions)
- **HSK 3 Lesson 1 Page 3 `blank_pick` (`TV3`)**: Added `"年轻"` to `pickChoices` on `hsk3-l01-v1..v5` in `hsk3-l01.json` and `scripts/measure_hsk3_sbt.py`, verifying `0` `pickChoices` mismatches across all 69 HSK JSON bundles (1,780 questions).
- **Card Mode (`Dạng thẻ lớn`) for HSK 1/2 Mock Exams & HSK 3 Crop Lessons**: Added `'read_mcq'` interactive option rendering in `InteractiveSbtWorksheet.tsx` (enabling Q21–40 `A–F` on HSK 1 Mock), added `Dạng thẻ lớn` toggle on Mock Exam tabs for HSK 1 & HSK 2, and tightened `canRenderCardMode()` in `HomeworkPanel.tsx` so crop-overlay HSK 3 lessons hide the unsupported empty Card Mode button.
- **HSK 3 Multi-Part Sub-Unit Homework Submission & Local Dev Parity**: Updated `resolveCourseUnitId()` and `getEquivalentUnitIdsForCourse()` in `cloudflare-worker-sw-proxy.js` to accept all 58 sub-unit IDs across HSK 3 Lessons 1–18 without `400 UNIT_COURSE_MISMATCH` while preserving cross-lesson validation, and synced Lessons 5–18 (58 sub-units) in `local-worker-middleware.mjs`.
- **HSK 3 SGK Audio Pin Layering**: Elevated `sectionAudioPins` (`Nghe Từ mới`) and `practicePins` to `z-10` above `lineCues` (`z-[2]` / `z-[4]`) in `InteractivePdfOverlayWorkbook.tsx`.

## [3.14.0] - 2026-12-16

### Added (Private 7-Role Error Watchdog Dashboard & 1-Tap Telegram Bot)
- **Standalone Owner-Only Dashboard (`/suc-khoe-web`)**: Added `watchdog-dashboard-page.mjs` and `watchdog-worker.mjs` with `X-Robots-Tag: noindex, nofollow, noarchive` and `Disallow: /suc-khoe-web` in `/robots.txt`, showing 7 role status tiles (`guest`, `student`, `teacher`, `advisor`, `writer`, `ops`, `senior`), 4 infrastructure health lights, 100% plain-Vietnamese grouped error cards, and 3 quick actions (`Tự chạy sửa lại`, `Chép gửi AI sửa`, `Đã xong` / `Tạm ẩn 24h`).
- **1-Tap Telegram Bot & Anti-Spam Engine**: Added BotFather token configuration (`getMe` + HMAC `setWebhook` + `t.me/<bot>?start=<code>` owner lock), instant alerts on critical/error issues with 20-minute per-fingerprint cooldown aggregation, morning health digest at 08:00 VN, and callback handlers (`/trangthai`, `/kiemtra`, `wd:ai`, `wd:fix`, `wd:done`, `wd:mute`).
- **Silent Full-Stack Error Collection & 15-Minute Patrol**: Captured worker 5xx errors automatically in `cloudflare-worker-sw-proxy.js`, silent React/API/upload/chunk errors in `clientErrorReporter.ts`, public guest errors in `blog-public-page.mjs` and `consultation-page.mjs`, and 15-minute HTTP/DB drift patrols (`ktn_provisioning_jobs`, paid pending orders > 2h, payment mismatches, failed consultation messages) with automatic 30-day retention cleanup.

## [3.13.0] - 2026-12-16

### Added & Fixed (6-Role QA Remediation Waves 1–4)
- **Wave 1 — Revenue, VietQR, Consultations, Leads & Shortlinks**:
  - Supported 1:1 Adult live packages (`ADULT_1V1_BASIC` = 963,000 VND, `ADULT_1V1_STANDARD` = 1,500,000 VND) and fixed 360k single-course duration calculation across public/staff orders and SePay auto-provisioning.
  - Accepted Vietnamese `02...` landline numbers in `/api/ktn/leads` (+ `giasu.html`), deduplicated rapid submissions safely, reopened `closed` threads on fresh customer messages, guarded `auto_assign` RPC to advisors, preserved manager claim metadata, added `report_transfer` on staff consultation threads, and resolved `/go/` 26-char prefix collisions deterministically with FNV-1a suffixes.
  - Restricted `rel="manifest"` injection to V2 portal paths (`/custom-page/so-lien-lac-test`) while excluding V1 `/custom-page/so-lien-lac`.
- **Wave 2 — Student & Teacher Learning / Attendance / Payroll Integrity**:
  - Synchronized `HSK_MINI` <-> `6adadba969897b0002482ca5` forum entitlement & multi-class Arena leaderboard filtering, persisted emoji reactions (`POST /api/ktn/messages/react`) and unmark progress (`completed: false`), exempted Meeting ID/Passcode from false-positive DLP alerts, cleared `strictLock` immediately when `transferClaimedAt` is set, and excluded `/learning` lockouts for active online course learners.
  - Enforced `PAST_MONTH_ATTENDANCE_LOCKED` for teacher edits while preserving existing attendance notes on status toggles, fixed co-teach/substitute payroll replacement matching when approved DB sessions omit `startTime`, scoped `teacher/class-sheet` strictly by `CLASS_<code>`, awarded forum grading contribution points, and deduplicated instant Zoom link announcements.
- **Wave 3 — Admin Operations, Scale Pagination, Tuition & Exports**:
  - Preserved `closedStudentEmails` across close/reopen, reset `current_lesson` when recreating previously closed classes, preserved `__prev_class:` across teacher deactivation/reactivation, merged `enrolled_classes` + cleared stale `STU_LIFE_` flags during `bulk-import`, added explicit `allowClearPhone` handling, and paginated `sync-check`, `CLASS_SESSION_AUDIT`, `executive-overview`, and `admin/forum/questions` past 1,000 rows using stable `,email.asc` ordering.
  - Restored `preMarkFullSnapshot` on `mark-full` undo, counted paid-only revenue in `executive-overview`, added Ops installment proposal inputs and `"QL báo đã CK"` status in `ClassTuitionDrawer`, re-enabled consultation drawer actions for `ops`, hid only the 4 already-backend-blocked `403 SENIOR_ADMIN_ONLY` UI buttons for `ops`, added `?tab=competition` & `?questionId=` support to `AdminForumPage`, and upgraded Forum Competition exports to real OOXML `.xlsx` workbooks (`buildForumCompetitionExportXlsx`).
- **Wave 4 — Mobile `390x844`, Writer Desk, SEO & Public Routing**:
  - Added `/profile` access + `"Đổi mật khẩu"` shortcut for `writer` while keeping all `writer` editorial permissions open, redirected `/dang-bai/*` & `/viet-bai/*` preserving subpaths, separated `/giao-vien/recruitment` SEO canonical/metadata, added `/giao-vien/recruitment` and verified `/ebook-detail/*` routes to `/sitemap.xml`, preserved `/en/blog/` and query parameters across 301 slug redirects, allowed `blog/` uploads in `r2-media-worker.mjs`, routed public blog/consultation portal links through `/hoc`, updated editorial tuition pricing, and tuned `100dvh`/`overflow-x-clip` across mobile views.
- **CI Regression Coverage**: Added `qa-6-roles-wave1-4-worker.test.ts` and `qa-6-roles-wave1-4-ui.test.tsx` to `test:unit:ci` (26 suites).

## [3.12.2] - 2026-12-16

### Fixed
- **New Class Creation & Multi-Class Add-Student Reliability (`LOPTHUPHAP`)**:
  - Fixed multi-isolate `__ktnActiveClassesCache` race in `getTeacherAssignedClassCodes()` so newly created classes are verified against `ktn_classes` instead of stripped from teacher scope (`403 TEACHER_CLASS_SCOPE_FORBIDDEN`), and bypassed cache on write/class-sheet checks.
  - Guarded `POST /api/ktn/classes` post-write schedule, teacher sync, and Web Push dispatches with `try/catch` to prevent partial-commit failures while resetting `CLASS_LIFECYCLE_<CODE>` when recreating closed class codes.
  - Updated Postgres trigger `ktn_students_update_search_fields()` (`20261216_fix_student_search_enrolled_classes.sql`) and Worker search (`buildStudentSearchText`, `filterAndRankStudents`, PostgREST fallback) to index all `enrolled_classes`, plus fixed `23505` email-conflict fallback, secondary-class `class_joined` notifications, and `student_class_assign_rejected` sync logs.
  - Stabilized `StudentDetailDrawer` multi-class checkboxes across background refetches, stripped archived primary classes on save, added quick class search + newest-first ordering, and added `+ Thêm học viên ngay` CTA on `AdminWorkspace` class creation banner.
- **CI Regression Coverage**: Added `new-class-student-add-hardening.test.ts` and `new-class-student-add-ui.test.tsx` to `test:unit:ci` (24 suites) and aligned `admin-class-inline-roster.test.tsx` `TEST_CLASSES` fixture.

---

## [3.12.1] - 2026-12-15

### Added
- **Class Lifecycle & `>=80%` Progress Export**:
  - Added class close request / review / direct close / reopen workflows preserving **100%** of historical teacher payroll, attendance, and homework records.
  - Added integer-exact `>=80%` near-completion and `>=100%` completed-lesson filters across AdminWorkspace, plus formatted Excel (`.xlsx`) and Zalo weekly summary exports (`classProgressExport.ts`).
- **Ops Manager Consultation CRM**: Opened Consultation CRM and web/QR pipeline controls to `ops_manager` alongside `senior_admin`.
- **CI Quality Gate Coverage**: Expanded `test:unit:ci` from 15 to **22 core Vitest suites**, adding regression coverage for class close lifecycle, progress export, multi-role tuition UI, and Dec 15 hot-flow hardening.

### Fixed
- **P0 Scheduling & Attendance Integrity**: Prevented single-session overrides (`teacherWeeklyUpdate: false`) from triggering `TEACHER_WEEKLY_SCHEDULE_LOCKED`; enforced `ktn_attendance.date === ktn_class_sessions.session_date` across all 6 write/edit/reschedule paths; preserved multi-class `enrolled_classes` without re-injecting archived classes; kept `reopen` `effectiveFrom` current.
- **P0/P1 DLP & Cron Stability**: Ignored URL substrings before DLP mobile phone checks (preserving document/meeting links while still blocking phones and social links); cut reminder noise via 7-day default lookback, completed-class skip, startTime-independent dedup, and TTL alignment (`PUSH_EVENT_DEDUP: 3d`, `CLASS_REMINDER_LOG: 8d`, `KTN_LIFECYCLE_NOTIFICATION: 45d`); auto-closed >24h empty web consultations; routed notification `actionUrl`s cleanly to `/custom-page/so-lien-lac-test#...`.
- **P2 Chat, Homework & Co-Teaching**: Fixed `GET /api/ktn/messages?before=` SQL cursor pagination past 500 messages, normalized client upload limits (10 MB image / 20 MB audio / 50 MB doc) with 90s timeout + retries, locked past-month sessions regardless of status, blocked self-assistant assignments, and backfilled `ktn_class_sessions` when approving `native_teacher` with `replacesPrimaryCredit: true`.

---

## [3.11.0] - 2026-12-14

### Added
- **Teacher Timekeeping, Attendance & Parent BTVN Reports**:
  - Strengthened monthly teacher payroll calculations across primary, substitute, native teacher, and teaching assistant roles with Excel export (`TeacherMonthlyAttendancePanel`).
  - Added chronological session renumbering, proof-image upload validation, homework link attachments, and parent BTVN summary reports.

---

## [3.10.0] - 2026-12-13

### Added
- **Edge Modularization & Automated Maintenance**: Extracted [`attendance-worker.mjs`](./attendance-worker.mjs), [`dlp-maintenance-worker.mjs`](./dlp-maintenance-worker.mjs), and [`r2-media-worker.mjs`](./r2-media-worker.mjs) (`ReadableStream` uploads > 4 MiB); added Durable Object `alarm()` cleanup in [`arena-match-do.mjs`](./arena-match-do.mjs) and SQL migration `20261213_ktn_dlp_alerts_indexes_and_kv_prep.sql`.
- **Portfolio CI & Documentation**: Added root `package.json`, `check-security-gate.mjs`, `verify-dlp-migration-pglite.mjs`, and GitHub Actions CI gates.

### Changed
- **90% Bundle Size Reduction**: Reduced Web V2 production `dist/` from ~106 MB to ~11.01 MB local (~9.53 MB CloudFront, max chunk `< 380 KiB`) via `manualChunks` and pilot feature gating.

### Security
- **Comprehensive PII Purge**: Replaced live contact samples with synthetic `0900000xxx` / `@example.com` fixtures across source, CSV templates, and `.env.example`.
