# AGENTS.md — Quy Chuẩn Kiến Trúc KTN V2 (Storefront + 4 Roles LMS/CRM)

> Áp dụng bắt buộc cho mọi Agent / Subagent khi đọc, sửa, build hoặc deploy trong `FengProfessor/KTN` (`d:\Vibe\khongtunhi_sofl_style\`). Nạp đầy đủ 4 skill sẵn trong repo: [du-an-ktn](.agents/skills/du-an-ktn/SKILL.md), [cach-lam-viec-chuan](.agents/skills/cach-lam-viec-chuan/SKILL.md), [thiet-ke-app-mobile](.agents/skills/thiet-ke-app-mobile/SKILL.md), và [thiet-ke-web-chuan-gu](.agents/skills/thiet-ke-web-chuan-gu/SKILL.md).

---

## 1. BỨC TRANH TỔNG THỂ (V2 PRODUCTION)

Hệ thống Học Viện Khổng Tử Nhí gồm **2 Cổng công khai (`khongtunhi.com` & `/giao-vien/gia-su`)** kết nối qua **Cloudflare Worker BFF (`cloudflare-worker-sw-proxy.js`) + Supabase + SePay** tới **Ứng dụng LMS/CRM React V2 (`apps/ktn-web-v2`)** gồm **4 vai trò**:

| Phân khu / Vai trò | Đường dẫn / Điểm vào | Nhiệm vụ chính | Source of Truth |
|---|---|---|---|
| **0A. Trang chủ KTN** | `https://khongtunhi.com` | Tuyển sinh Tiếng Trung (Trẻ em 4–18t + Người đi làm 1:1), kho video/tài liệu miễn phí, widget chat tư vấn | `index.html`, `prepared_section_html.json`, `video-library-redesign/`, `free-library-redesign/` |
| **0B. Trang Gia sư K12** | `/giao-vien/gia-su` | Tuyển sinh Gia sư môn văn hóa K12 (giữ bộ màu riêng, không ép màu KTN), đẩy lead về `/api/ktn/leads` | `giasu.html` / `khongtunhi_k12_ladipage/` |
| **0C. Trang Tư vấn Độc lập** | `/tu-van` | Chatbot kịch bản + AI tư vấn & tạo đơn VietQR/SePay (chế độ **Web-only**, ẩn Zalo OA / Messenger) | `scripts/consultation-*.mjs` |
| **1. Quản lý (`admin`)** | React Web V2 (`/admin/*`) | KPI, Đơn hàng & duyệt (tương thích giá mới + đơn cũ), Học viên, Lớp học, Giáo viên, Thu học phí lớp, Cấp tài khoản Tư vấn | `apps/ktn-web-v2/src/`, `cloudflare-worker-sw-proxy.js` |
| **2. Giáo viên (`teacher`)** | React Web V2 (`/teacher/*`) | Lịch dạy phân màu + gắn link Zoom (tự gửi trước 30p), Điểm danh, Giao/Chấm BTVN, Nhóm lớp, Theo dõi học phí | `apps/ktn-web-v2/src/` |
| **3. Học viên (`student`)** | React Web V2 (`/student/*`) | Khóa học video HLS AES-128, Lịch học, 214 Bộ thủ, 605 Flashcards PWA, 4 Game Arena & Class Cup, Nộp BTVN, Nhắc học phí VietQR | `apps/ktn-web-v2/src/`, `flashcards/` |
| **4. Tư vấn viên (`advisor`)** | React Web V2 (`/advisor/*`) | Hộp thư CRM 3 cột cô lập phạm vi (`403` ngoài ca phụ trách), nhận ca, note nội bộ, tạo đơn VietQR | `apps/ktn-web-v2/src/`, `scripts/consultation-*.mjs` |

---

## 2. BẢNG GIÁ, SKU & BIẾN MÔI TRƯỜNG BẤT BIẾN

| Hạng mục | Mã SKU | Giá chuẩn | Lưu ý kỹ thuật |
|---|---|---|---|
| Khóa video lẻ (1 tháng) | `HSK-MINI` / `HSK_MINI`, `YCT...` | **360.000đ** | Nhận cả `HSK-MINI` và `HSK_MINI`. |
| Khóa video lẻ (3 tháng) | Theo `duration_preset` 3 tháng | **1.080.000đ** | `/api/ktn/orders` & `/approve` phải nhân theo `duration_preset`; giữ tương thích duyệt đơn `890.000đ` trước `24/11/2026`. |
| Combo 6 khóa YCT | `BUNDLE_YCT_ALL` / `COMBO-6` | **2.990.000đ** | Phải có key trong `duration_presets` (`consultation-sepay.mjs`) để không trả `503`. |
| Người đi làm 1:1 | `FLOW_ADULT_OFFICE` / `FLOW_ADULT` | **963.000đ** / **1.500.000đ** | Gói Cơ bản (`963k`) & Nhập hàng/Đàm phán (`1.500k`). |

- **Config bắt buộc:** `KTN_CONSULTATION_MODE = "web"`, `KTN_SEPAY_SANDBOX = "false"` trên production.
- **Cam kết phản hồi hiển thị:** `5–15 phút (giờ làm việc)` — không hứa `1 phút` hay `100%`.

---

## 3. QUY TẮC FILE GỐC VS FILE DẪN XUẤT (CHỐNG SỬA NHẦM V1/V2)

| Khi muốn sửa... | CHỈ SỬA TẠI ĐÂY | TUYỆT ĐỐI KHÔNG SỬA / DÙNG LẠI |
|---|---|---|
| **Giao diện & logic 4 Roles (LMS, Lịch, Bộ thủ, Arena, Thu phí, CRM)** | `apps/ktn-web-v2/src/` + `apps/ktn-web-v2/server/local-worker-middleware.mjs` | Các file V1 cũ (`so-lien-lac.html`, `so-lien-lac-lms.js`, `portal_template.html`, `demo_hsk1_student_portal.html`) |
| **API BFF, Auth, SePay, Tư vấn, SEO SSR Worker** | `cloudflare-worker-sw-proxy.js` + `scripts/consultation-*.mjs` | Hardcode secret/key vào code; phải dùng `wrangler secret` / `.env` |
| **Service Worker PWA** | Sửa đồng bộ cả `sw.js` (root) và `apps/ktn-web-v2/public/sw.js` | Chỉ sửa 1 nơi gây lệch cache |
| **Trang chủ `khongtunhi.com`** | `index.html`, `video-library-redesign/section.html`, `free-library-redesign/section.html` + đồng bộ `prepared_section_html.json` | Khôi phục `#bang-vang` hoặc đẩy đường dẫn tương đối lỗi lên izTeach |
| **Video giới thiệu hướng dẫn** | `apps/ktn-video-studio/src/data/video-scripts.json` & `src/components/` | Giữ chữ kỹ thuật (`LMS`, `SKU`, `CSV`, `-test`) hoặc ảnh chụp lệch tên nút thật |
| **Schema Database** | `supabase/migrations/*.sql` (kèm kiểm tra đã chạy lên Supabase live) | Đổi bảng trực tiếp ngoài migration |

---

## 4. RÀNG BUỘC UI & KIỂM ĐỊNH TRƯỚC KHI DEPLOY

1. **Mobile `390x844`:** Kiểm tra 3 lớp nổi (`ToastViewport`, Banner cài App trong `AppShell`, `WebChatbotWidget`) không đè lên nhau; không tràn ngang (`scrollWidth <= clientWidth`), không che bằng `overflow-x: hidden`; với popup/popover nổi (`position: absolute/fixed`, bảng chọn nhiều từ), bắt buộc chụp ảnh thật và kiểm tra `getBoundingClientRect()` nằm trọn trong `[0, innerWidth]` (tránh bị cắt mép trái/phải dù `scrollWidth` vẫn đạt).
2. **Ngôn ngữ & Bản sắc:** 0% từ kỹ thuật trên UI người dùng cuối; `formatShortPersonName` phải loại phần `(...)` trong tên; giữ ảnh màu sắc sinh động cho Flashcard/Game trẻ em; không để lộ tài khoản `e2e.*` hay URL `-test` trên ảnh/video bàn giao.
3. **Lệnh kiểm định chuẩn (chạy trong `d:\Vibe\khongtunhi_sofl_style`):**
   - Frontend V2: `npm --prefix apps/ktn-web-v2 run typecheck` (hoặc `npx tsc --noEmit`), `npm --prefix apps/ktn-web-v2 run build`, Vitest & E2E liên quan.
   - Worker/Scripts: `node --check cloudflare-worker-sw-proxy.js` và các `scripts/consultation-*.mjs` vừa sửa.
   - Deploy Web V2 lên `[LIVE]`: `deploy_ktn_react_v2_izteach.cjs` mặc định chỉ chạy `--dry-run`; muốn phát hành thật bắt buộc truyền đủ `KTN_ALLOW_PROD_CUSTOM_PAGE_OVERWRITE=true` kèm `node deploy_ktn_react_v2_izteach.cjs --live --allow-prod-page-overwrite --tag=v3.x.y`, rồi xác minh `"mode": "live"`, `cdnVerifiedCount` và `customPageUpdated: true` trong `v3-release-manifest.json`.
   - Báo cáo kết quả phải phân tách rõ **`[LOCAL]`** (đã sửa & test tại máy) và **`[LIVE]`** (đã deploy Worker/Web V2/izTeach + chạy SQL migration).

---

## 5. NEVER

- **NEVER** commit `.env`, API key (Groq/Gemini/SePay/Supabase service role), hoặc mật khẩu test lên Git.
- **NEVER** nhầm tính năng mới của Web V2 vào bộ script V1 (`deploy_clean_student_portal.cjs` đã khóa).
- **NEVER** báo "đã live" khi chưa chạy deploy thực tế và chưa xác minh SQL migrations trên Supabase production.

---

## 6. QUY TRÌNH SỬA TỪ XA TRÊN ANTIGRAVITY CLOUD (KHI ĐI VẮNG)

1. Trước khi commit bất kỳ bản sửa nào từ `https://antigravity.google.com`, chạy đủ 5 vòng kiểm tra tại gốc repo:
   - `npm run check:worker`
   - `npm run check:security`
   - `npm run typecheck`
   - `npm run test:unit:ci`
   - `npm run build`
2. Tạo commit với thông điệp tiếng Việt ngắn gọn dễ hiểu (`fix: <mô tả ngắn dễ hiểu>`) và push lên nhánh `autofix/<slug>` hoặc `main` trên `FengProfessor/KTN`.
3. Thông báo cho chủ sở hữu biết có thể đưa bản sửa lên `khongtunhi.com` (`[LIVE]`) chỉ với 1 chạm qua lệnh `/phathanh` (hoặc bấm **🚀 Phát hành bản mới**) trên Telegram `@KTNhi_bot` hoặc `/suc-khoe-web`.

---

## 7. LUẬT BỔ SUNG CHO AGENT TỪ XA (Gemini web / Cloud / máy ảo)

> Rút ra từ review commit `a187c96` (chống 503 phòng chat). Áp dụng cho mọi agent không chạy trên máy chủ sở hữu.

1. **Không cắt dữ liệu trong im lặng.** Khi thêm trần (`.slice(0, MAX_...)`, `limit`, giảm số pass) để né giới hạn Cloudflare/Supabase, PHẢI: (a) trả cờ `truncated: true` (hoặc tương đương) về client, (b) UI hiện câu đời thường kiểu "Còn tin cũ chưa tải hết", (c) ghi rõ ngưỡng trong mô tả commit.
2. **Không thu hẹp `select=` mà không kiểm chứng.** Trước khi đổi `select=*` thành danh sách cột, `grep` mọi nơi dùng kết quả (Worker + `apps/ktn-web-v2/src/`) theo từng vai trò; liệt kê cột bị bỏ trong mô tả commit.
3. **Versioning bắt buộc.** Mọi commit `feat/fix` lên `main` phải: tăng phiên bản `v3.x.y` trong tiêu đề, thêm 1 dòng vào `CHANGELOG.md`, cập nhật manifest phát hành như các commit khác.
4. **Ưu tiên nhánh + PR.** Agent từ xa push lên `autofix/<slug>` và mở PR; chỉ push thẳng `main` khi chủ sở hữu yêu cầu rõ.
5. **Mô tả commit/PR phải có 4 mục:** Nguyên nhân · Cách sửa · Đánh đổi/rủi ro (vd ngưỡng cắt) · Kết quả 5 vòng kiểm tra mục 6 (dán số test pass). Không ghi `[LIVE]` nếu chưa deploy.
6. **Test phải có ca biên:** ngoài ca "dưới trần", thêm ca "vượt trần" chứng minh không mất dữ liệu ưu tiên (phòng mới nhất, phòng chưa đọc) và cờ `truncated` bật đúng.
7. **Ưu tiên sửa tệp trực tiếp & bắt buộc dry-run lệnh hàng loạt.** Với sửa code/văn bản thông thường, dùng công cụ sửa tệp trực tiếp thay vì script ghi đè. Trước khi chạy lệnh terminal/script xóa, dọn dẹp, di chuyển hoặc ghi đè nhiều tệp, PHẢI chạy thử (dry-run) liệt kê danh sách tệp bị tác động trước khi thực thi thật; không chạm vào tệp ngoài Git (`.env`, dữ liệu cục bộ) nếu chưa sao lưu.
