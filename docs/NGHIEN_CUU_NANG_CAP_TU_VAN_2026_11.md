# Nghiên cứu & Nâng cấp Hệ thống Tư vấn KTN (Đợt 23/11/2026)

> Mục đích: Tổng hợp kiểm toán 51 dòng góp ý từ bảng checklist trung tâm, phát hiện các điểm mâu thuẫn/lỗi nhập liệu trước khi đưa vào vận hành, đồng thời ghi nhận toàn bộ nâng cấp kiến thức tư vấn và kiến trúc phân quyền vai trò **Tư vấn viên (`advisor`) — đăng nhập chỉ thấy khu vực Tư vấn**.

---

## 1. Phân tích chiến lược: Vì sao khu vực Tư vấn là yếu tố sống còn của trung tâm

Hệ thống tư vấn của Học Viện Khổng Tử Nhí (KTN) nằm đúng điểm chuyển đổi doanh thu (phụ huynh/học viên từ Quảng cáo / Website / Zalo OA → Tư vấn → Học thử / Test xếp lớp → Tạo đơn VietQR → Kích hoạt khóa). Kiểm toán kiến trúc hiện có và phản hồi thực tế từ trung tâm cho thấy 4 nút thắt trực tiếp quyết định tỷ lệ chốt đơn:

| Nút thắt | Rủi ro kinh doanh trước khi nâng cấp | Giải pháp đã triển khai |
|---|---|---|
| **1. Lệch kiến thức sản phẩm & học phí** | Bot/AI còn dùng mức tuổi cũ `4–18`, trỏ nhánh tiểu học 7–11t vào nhầm `KIDS-04` (Lộ 4 thay vì Lộ 1), chưa có gói Web `360k/tháng (combo 3 tháng 1.080k)`, chưa có chia 2 đợt đóng lớp Zoom, chưa có phí test đầu vào `200k` và gói 1 kèm 1 Văn hóa THPT/THCS/Tiểu học. | Cập nhật `consultation-knowledge.mjs` (`v2026-11-23.2`), 72 kịch bản Q&A, `DEFAULT_BOT_FLOW`, AI prompt/grounding, đồng bộ giá Video `360k/1.080k` + SKU `HSK-MINI` trên cả checkout VietQR & DB (`20261124_ktn_course_pricing_and_hsk_mini.sql`). |
| **2. Rủi ro báo giá lẫn lộn (Cross-leakage)** | Khi bổ sung mức đóng đợt 1 (`1.500.000đ`) của lớp Zoom trẻ em, nếu cho phép đơn thuần số `1.500.000đ` vào allowlist chung sẽ dễ làm rò giá gói người lớn `1.500.000đ/tháng` sang câu trả lời trẻ em. | Xây cơ chế kiểm tra ngữ cảnh **`allowedInstallmentRules`**: số tiền đợt 1/đợt 2 chỉ hợp lệ khi câu trả lời nêu đồng thời **tổng học phí khóa tương ứng** và **ngữ cảnh chia 2 đợt** (`đợt 1`/`đợt 2`/`2 đợt`). |
| **3. Phân tán tập trung & lộ dữ liệu học vụ cho nhân sự tư vấn** | Vai trò `advisor` cũ vẫn thấy menu `Tin nhắn lớp`, `Thông báo học vụ`, `Hồ sơ`, vẫn gọi ngầm API LMS (`learning-progress`, `messages/rooms`, `notifications`), chưa có nhánh đổi mật khẩu riêng và API backend chưa chặn hoàn toàn các endpoint ngoài Tư vấn. | Khóa chặt 2 lớp (Backend + Frontend) để vai trò `advisor` **đăng nhập chỉ thấy đúng Hộp thư Tư vấn**, chặn mọi API LMS/Admin khác bằng `403 ADVISOR_SCOPE_FORBIDDEN`, và bổ sung luồng đổi mật khẩu riêng cho `advisor`. |
| **4. Đứt gãy Inbox khi thiếu view migration mới** | Nếu môi trường DB chưa chạy migration `20261121` (`ktn_consultation_support_inbox`), API `staff/inbox` và `staff/alerts` trả lỗi `503`. | Bổ sung fallback an toàn về view nền `ktn_consultation_inbox` trong `consultation-worker.mjs`. |

---

## 2. Kiểm toán 51 dòng góp ý từ bảng checklist trung tâm

Nguồn kiểm toán: Google Sheet checklist trung tâm (`13eniFOyxbY6ioPIdxi5oqacORgkRqQO8`, gồm 5 sheet):

| Sheet | Tổng số dòng | Số dòng có góp ý | Tình trạng xử lý |
|---|---:|---:|---|
| `0_Huong_Dan_Check` | — | 0 | Hướng dẫn rà soát, không có dữ liệu sửa |
| `1_Luong_Di_Nut_Bam` | 21 | 0 | Chưa có góp ý sửa mới; đã tự đồng bộ luồng nút mặc định theo quy định tuổi/giá mới từ Sheet 2 & Sheet 3 |
| `2_Kho_72_Kich_Ban_QA` | 72 | **20** | Áp dụng **19 dòng hợp lệ** (có sửa lỗi chính tả và chỉnh lại 1 dòng bị điền lệch hàng), bỏ qua 1 dòng gõ nhầm `"d"` |
| `3_Bang_Gia_Khoa_Hoc` | 31 | **31** | Áp dụng dữ liệu xác thực (Web 360k/1.080k, Zoom chia 2 đợt, Văn hóa 1:1 theo cấp học, giữ nguyên Người đi làm 963k/1.500k), chặn lỗi copy-paste & đánh dấu các điểm cần Ban Quản Lý chốt |
| `4_Chinh_Sach_Phieu_SLA` | 20 | 0 | Chưa có góp ý sửa mới; giữ nguyên SLA & cấu trúc phiếu hỗ trợ |

### 2.1. Tổng hợp các quy tắc nghiệp vụ cốt lõi đã chuẩn hóa từ góp ý

1. **Định tuyến theo độ tuổi (`KTN_AGE_ROUTING_POLICY`)**:
   - **Bé 4 tuổi**: Hiện **chưa đủ tuổi** vào lộ trình chính khóa → từ chối khéo, mời phụ huynh theo dõi và quay lại khi bé đủ 5 tuổi.
   - **Bé 5–6 tuổi (Mầm non)**: Tư vấn **Lộ Mini** (`MINI-01`, mã khóa `65e7636a0a1b61000825c2ef`).
   - **Bé từ 7 tuổi trở lên (Tiểu học, 7–11t)**: Tư vấn bắt đầu từ **Lộ 1** (`KIDS-01`, mã khóa `65e769bd637339000870618f`) — *sửa lỗi cũ khi bot flow trỏ sang `KIDS-04` (Lộ 4)*.
   - **Học sinh Cấp 2–3 (12–18t)**: Tư vấn **HSK Mini** với mã SKU riêng `HSK-MINI` (`HSK_MINI`) trong catalog, bot flow & `ktn_courses` (khi cấp quyền học trên izTeach vẫn ánh xạ an toàn sang `HSK1-30` `6adadba969897b0002482ca5`).
2. **Phân biệt rõ 2 hình thức học Web vs Zoom**:
   - **Học Web tự học**: `360.000đ/tháng` (gói `1m`; combo 3 tháng `1.080.000đ` cho gói `3m`, hoặc 2 tháng `720.000đ` cho gói `2m`), đồng bộ trên cả AI lẫn checkout VietQR và bảng `ktn_courses`; riêng `COMBO-6` (`BUNDLE_YCT_ALL`) giữ nguyên mức `2.990.000đ`. Lịch học linh hoạt mọi lúc; đã bao gồm video mẫu, giáo trình, tài liệu, và **bài tập nộp trên hệ thống để giáo viên chấm & nhận xét**. Không có sửa phát âm trực tiếp trong buổi học. Phù hợp gia đình bận rộn, bé tự giác hoặc có phụ huynh đồng hành.
   - **Học Zoom trực tiếp cùng giáo viên**: Lịch học theo ca cố định; giáo viên tương tác 2 chiều, khuyến khích bé nói, nhắc nhở khi mất tập trung và sửa phát âm trực tiếp. Phù hợp bé còn nhỏ, ngại nói, dễ mất tập trung hoặc cần kèm sát.
3. **Học phí lớp Zoom trẻ em (chia 2 đợt đóng)**:
   - **Mầm non (5–6t · Lộ Mini)**: `2.500.000đ / 3 tháng` (Đợt 1: `1.500.000đ`, Đợt 2: `1.000.000đ`).
   - **Tiểu học (7–11t · Lộ 1)**: `2.900.000đ / 3 tháng` (Đợt 1: `1.500.000đ`, Đợt 2: `1.400.000đ`).
   - **Cấp 2–3 (12–18t · HSK Mini)**: `5.000.000đ / 40 buổi` (Đợt 1: `2.500.000đ`, Đợt 2: `2.500.000đ`).
   - **Đạo Nhân Tâm VIP (kèm sát)**: Lộ Mini (5–6t) `4.500.000đ / 3 tháng` (Đợt 1: `2.500.000đ`, Đợt 2: `2.000.000đ`); Lộ 1 (7–11t) đã chốt chính thức **`5.000.000đ / 3 tháng`** (Đợt 1: `2.500.000đ`, Đợt 2: `2.500.000đ`, đã chỉnh lỗi gõ `"2tr4"` → `"2tr5"` trong sheet).
   - **Học thử Zoom 0đ**: Giữ nguyên `0đ` (1 buổi kèm đánh giá phát âm/năng khiếu miễn phí cho bé mới bắt đầu).
4. **Kiểm tra đầu vào cho bé đã học nơi khác (`KTN_PLACEMENT_TEST`)**:
   - Trước khi xếp lớp, hỏi rõ: bé đã học giáo trình gì, học bao lâu, đã đọc Pinyin / nhận mặt chữ / giao tiếp mức nào.
   - Trung tâm có bài **test xếp lớp đầu vào với phí test `200.000đ`** (tách biệt hoàn toàn với buổi học thử `0đ` cho bé mới bắt đầu).
5. **Lớp Văn hóa 1 kèm 1 (Toán / Ngữ Văn / Tiếng Việt / Sinh Học / Hóa Học / Lịch Sử / Tiếng Anh — `KTN_CULTURAL_1_1_PROGRAMS`)**:
   - Ban Quản Lý xác nhận giữ nguyên bảng giá chính thức (`requiresAdvisorConfirmation: false`, báo giá trực tiếp cho phụ huynh):
   - **THPT**: Tháng đầu `1.530.000đ/tháng`; đăng ký 2 tháng `1.400.000đ/tháng`; đăng ký 3 tháng `820.000đ/tháng`.
   - **THCS & Tiểu học**: Tháng đầu `1.250.000đ/tháng`; đăng ký 2 tháng `1.100.000đ/tháng`; đăng ký 3 tháng `750.000đ/tháng`.
6. **Gói Người đi làm 1 kèm 1**: Trung tâm xác nhận **Đạt — Giữ nguyên** (`963.000đ/tháng` gói Cơ bản 8 buổi, `1.500.000đ/tháng` gói Chuyên sâu 8 buổi).

---

## 3. Kiểm toán các điểm bất thường & Kết quả Ban Quản Lý đã chốt

Trong quá trình đối chiếu kỹ từng ô dữ liệu, hệ thống phát hiện **9 điểm bất thường**; sau khi trình Ban Quản Lý xác nhận các mục trọng yếu, toàn bộ 9 mục đã được xử lý triệt để như sau:

| # | Vị trí trong Sheet | Nội dung bất thường phát hiện | Cách hệ thống đã xử lý & Chốt |
|---|---|---|---|
| **1** | Sheet 2 · STT 5 (*YCT khác HSK thế nào?*) | Ô góp ý chỉ chứa 1 ký tự `"d"` (lỗi gõ phím nhầm). | **Giữ nguyên** nội dung kịch bản chuẩn ban đầu. |
| **2** | Sheet 2 · STT 13 (*Cho con xem bài mẫu hoặc học thử trước được không?*) | Lỗi gõ thừa ký tự đầu câu `"hBổ sung..."`. | Đã **làm sạch lỗi chính tả** và cập nhật đúng quy trình mời bé học thử Zoom 0đ hoặc xem bài mẫu Web. |
| **3** | Sheet 2 · STT 41 vs STT 42 (**Điền lệch dòng**) | Góp ý *"Phân biệt lịch học Web linh hoạt với lịch học Zoom theo ca cố định..."* bị nhập nhầm vào STT 41 (*Thi hộ / lệ phí thi*) thay vì STT 42 (*Lớp cuối tuần / buổi tối*). | Đã **chuyển đúng sang STT 42** và **giữ nguyên quy định tách bạch lệ phí thi** ở STT 41. |
| **4** | Sheet 3 · STT 26 (*Học thử 0đ `hoc_thu_0d`*) | Ô đề xuất ghi `"2tr9/3 tháng chia làm 2 đợt đóng, đợt 1 là 1tr5, đợt 2 là 1tr4"` — trùng nguyên văn với dòng STT 23 (*Tiểu học*) do copy-paste nhầm. | **Từ chối ghi đè**, giữ nguyên `priceVnd: 0` (Học thử Zoom 0đ). |
| **5** | Sheet 3 · STT 25 (*Đạo Nhân Tâm VIP*) | Mục Lộ 1 (7–11t) ghi `"5tr/3 tháng (đợt 1 là 2tr5, đợt 2 là 2tr4)"` → lệch 100.000đ. | **Đã chốt:** `5.000.000đ / 3 tháng` (**Đợt 1: `2.500.000đ` + Đợt 2: `2.500.000đ`**), sửa lỗi gõ `"2tr4"` → `"2tr5"` và cập nhật vào `vipTiers.lo_1_7_11`. |
| **6** | Sheet 3 · STT 1–21 (*21 khóa Video kể cả `COMBO-6`*) | Toàn bộ 21 dòng bị kéo công thức `"360k/tháng (combo 3 tháng 1tr080k)"` trong khi DB cũ giữ giá `690k–1.290k`. | **Đã chốt:** Đồng bộ **toàn bộ khóa Video lẻ** sang `360.000đ/tháng` (`1m`) và `1.080.000đ/3 tháng` (`3m`) trên AI, checkout VietQR (`resolveServerCoursePrice`) và DB (`20261124_ktn_course_pricing_and_hsk_mini.sql`); giữ nguyên `COMBO-6` ở `2.990.000đ`. |
| **7** | Sheet 3 · STT 29–31 (*Văn hóa 1 kèm 1*) | THPT `1.530k / 1.400k / 820k` & THCS/Tiểu học `1.250k / 1.100k / 750k`. | **Đã chốt:** Báo giá **trực tiếp nguyên văn** từ sheet (`requiresAdvisorConfirmation: false`, không thêm cảnh báo xác nhận). |
| **8** | Sheet 2 · STT 3 (*Lộ trình Cấp 2 — `"hsk mini"`*) | Trung tâm định hướng học sinh cấp 2 học khóa **"HSK Mini"**, trước đó chưa có SKU riêng trên DB. | **Đã chốt:** Tạo SKU **`HSK-MINI`** (`course_id: 'HSK_MINI'`) trong `ktn_courses`, catalog, bot flow & knowledge base; giữ ánh xạ izTeach sang `HSK1-30` (`6adadba969897b0002482ca5`) khi cấp quyền học thực tế. |
| **9** | Sheet 2 · STT 1 & 2 (*Ngưỡng tuổi 4 vs 5*) | Phiên bản trước dùng mốc `4–18 tuổi` (`age_4_6`), góp ý mới khẳng định **bé 4 tuổi chưa đủ tuổi**, bắt đầu từ **5–6 tuổi (Lộ Mini)**. | Đã cập nhật toàn bộ nhánh kịch bản, bot flow và AI sang mốc **5–18 tuổi** và bổ sung phản hồi lịch sự khi phụ huynh hỏi cho bé 4 tuổi. |

---

## 4. Kiến trúc vai trò Tư vấn viên (`advisor`) — "Đăng nhập chỉ thấy Tư vấn"

Đáp ứng trực tiếp yêu cầu *"nên có thêm 1 role nữa là role tư vấn, đăng nhập chỉ thấy tư vấn thôi"*, vai trò `advisor` đã được siết chặt thành **một không gian làm việc đơn nhiệm (single-purpose Consultation Desk)** trên cả Backend Worker và Frontend React:

### 4.1. Lớp Backend (`cloudflare-worker-sw-proxy.js`)
1. **Khóa phạm vi API (`ADVISOR_SCOPE_FORBIDDEN` — HTTP 403)**:
   - Tài khoản `role === 'advisor'` chỉ được gọi:
     - Nhóm Auth: `/api/ktn/auth/login`, `/api/ktn/auth/session`, `/api/ktn/auth/logout`, `/api/ktn/auth/change-password`.
     - Nhóm Tư vấn: `/api/ktn/consultations/*` (tự động phân quyền sâu thêm bên trong: `advisor` chỉ dùng Hộp thư & thao tác hội thoại, không truy cập tab `flags`/`analytics`/`settings`/`advisors` của `manager`).
     - Nhóm hỗ trợ trực tiếp cho màn hình Tư vấn: `GET /api/ktn/courses` (chọn khóa khi tạo đơn VietQR), `GET /api/ktn/admin/students/search` (**bắt buộc truyền từ khóa `q` tối thiểu 2 ký tự, giới hạn tối đa 20 kết quả và chỉ trả 6 trường tối thiểu `code/name/email/phone/class_code/assigned_advisor`**, chặn tuyệt đối việc kéo danh sách toàn bộ học viên trung tâm), và Push Web (`/api/ktn/push/vapid-public-key`, `/api/ktn/push/subscribe`, `/api/ktn/push/ack`).
   - **Mọi API học vụ/LMS/Admin khác** (`/api/ktn/messages/*`, `/api/ktn/notifications*`, `/api/ktn/classes*`, `/api/ktn/homeworks*`, `/api/ktn/forum/*`, `/api/ktn/learning-progress`, `/api/ktn/students/me`, `/api/ktn/orders*`, `/api/ktn/courses/units`, `/api/ktn/media/*`, `/api/ktn/drm/*`, `/api/ktn/admin/*`) đều bị chặn ngay ở cổng Worker với mã **`403 ADVISOR_SCOPE_FORBIDDEN`**.
2. **Sửa lỗi đổi mật khẩu & đăng nhập cho `advisor` / `manager` trong `ktn_advisors`**:
   - Bổ sung nhánh đổi mật khẩu thống nhất cho cả `advisor` lẫn `manager` trong `ktn_advisors` qua `ADVISOR_CREDENTIAL_META` (xác thực trạng thái `active`, phân biệt `503 ADVISOR_LOOKUP_FAILED` khi DB gián đoạn với `403 ADVISOR_ACCOUNT_LOCKED`, tránh lỗi kẹt mật khẩu khi quản lý tư vấn tự đổi mật khẩu hoặc bị hạ quyền từ `manager` xuống `advisor`, và không để `ktn:session-expired` đá đăng xuất khi nhập nhầm mật khẩu hiện tại).
   - Sửa lỗi kiểm tra nhầm `admCredMeta` thay vì `advCredMeta` khi đăng nhập tư vấn viên và không để `stuCredMeta` chặn tài khoản từng là học viên được nâng thành tư vấn viên.
3. **Tái xác thực trạng thái `ktn_advisors` theo thời gian thực**:
   - Khi Quản lý tạm khóa (`active = false`) tài khoản tư vấn viên trong tab Cài đặt Tư vấn, phiên của tư vấn viên bị chặn ngay (`403 ADVISOR_ACCOUNT_LOCKED`) ở request tiếp theo.

### 4.2. Lớp Frontend (`apps/ktn-web-v2`)
1. **Menu điều hướng tối giản tuyệt đối (`navigationConfig.ts`, `RoleDesktopNavigation.tsx`, `AppShell.tsx`)**:
   - Desktop sidebar của `advisor` chỉ hiển thị duy nhất mục **Hộp thư tư vấn** và thẻ tên/vai trò tĩnh + nút **Đăng xuất** (bỏ hoàn toàn link `Tin nhắn`, `Thông báo`, `Hồ sơ`).
   - Top bar của `advisor` ẩn hoàn toàn chuông thông báo LMS (`header-notification-bell`) và nút Hồ sơ (`header-profile-btn`), giữ nút **Đổi mật khẩu** (`open-change-password-modal-btn`, hiện trên cả mobile & desktop) và **Đăng xuất** (`logout-btn`).
   - Ẩn thanh điều hướng đáy mobile (`RoleBottomNavigation`) vì chỉ có 1 màn hình duy nhất, nhường tối đa diện tích cho Hộp thư tư vấn.
   - Không gọi ngầm bất kỳ API LMS nào (`getLearningProgress`, `useChatRooms`, `getNotifications`, `getNotificationsSummary`) khi `role === 'advisor'`.
2. **Khóa Router & Deep-link (`AppRouter.tsx`, `src/lib/utils.ts`)**:
   - Bọc `<RequireRole allowed={['student', 'teacher', 'admin']}>` cho `/chat`, `/notifications`, `/profile` (trước đây chưa chặn `advisor`).
   - Nếu `advisor` gõ trực tiếp URL `/chat`, `/notifications`, `/profile`, `/learning`, `/classrooms`, `/flashcards`, `/games`, `/teacher`, `/admin/orders`, `/admin/students` → hiển thị màn hình chặn quyền với thông điệp rõ ràng và nút **Về Hộp thư tư vấn**.
   - Siết `sanitizePostLoginRedirect` và `resolveNotificationLink`: mọi đường dẫn ngoài `/`, `/consultations`, `/admin/consultations` đều tự chuyển về `/admin/consultations`.
3. **Loại bỏ đường dẫn thoát ra khu Admin bên trong Hộp thư (`ConsultationThreadPane.tsx`)**:
   - Với `advisor` (`!isManager`), chip `HV: <mã HV>` hiển thị dạng nhãn tĩnh (không điều hướng sang `/admin/students`), và nút `Mở đơn` (điều hướng sang `/admin/orders`) chỉ hiển thị với `manager`/`admin`.
   - Sửa lỗi crash `scrollIntoView is not a function` trên một số môi trường trình duyệt/test cũ và nâng cấp 6 nút trả lời nhanh sát thực tế trung tâm (Hỏi tuổi & mức độ, So sánh Web 360k & Zoom, Học thử Zoom 0đ, Test đầu vào 200k, Nhắc quét VietQR, Chăm sóc lại).

---

## 5. Checklist triển khai & Tối ưu giai đoạn tiếp theo

1. **Chạy migration SQL đồng bộ giá mới (`supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql`)**: Đồng bộ `ktn_courses` sang `360.000đ/tháng` (giữ `COMBO-6` `2.990.000đ`), bổ sung 3 SKU `MINI-01`, `KIDS-01`, `HSK-MINI` và cập nhật `ktn_payment_config.default_amount = 360000`.
2. **Đẩy bản nháp 72 Q&A & Bot Flow lên DB vận hành**: Sau khi deploy Worker mới, Quản lý vào **Tư vấn → Cài đặt → Nạp bản nháp chuẩn / Khôi phục mặc định Bot Flow → Lưu** để đồng bộ cấu hình đang chạy trong bảng `ktn_consultation_guidance` (tránh cấu hình cũ trong DB ghi đè cấu hình mặc định trong code).
3. **Tạo tài khoản Tư vấn viên riêng cho đội sale**: Vào **Tư vấn → Cài đặt → Nhân sự tư vấn & Phân quyền**, thêm từng email với vai trò **`Tư vấn viên`** và đặt mật khẩu Web ban đầu (từ 6 ký tự). Khi đăng nhập bằng tài khoản này, nhân sự sẽ chỉ thấy duy nhất Hộp thư Tư vấn.
4. **Đo lường chuyển đổi theo nguồn & kịch bản (Giai đoạn sau)**: Gắn tag nguồn khách (`web_chat`, `ad_963k`, `zalo_oa`) với tỷ lệ tạo đơn & hoàn tất thanh toán theo từng nhóm tuổi/hình thức (Web vs Zoom) để tinh chỉnh tiếp các mẫu Q&A chưa chốt được khách.
