# AGENTS.md — Quy Chuẩn Kiến Trúc KTN V2 (Storefront + 4 Roles LMS/CRM)

> Áp dụng bắt buộc cho mọi Agent / Subagent khi đọc, sửa, build hoặc deploy trong `FengProfessor/KTN` (`d:\Vibe\khongtunhi_sofl_style\`). Nạp đầy đủ 4 skill sẵn trong repo: [du-an-ktn](.agents/skills/du-an-ktn/SKILL.md), [cach-lam-viec-chuan](.agents/skills/cach-lam-viec-chuan/SKILL.md), [thiet-ke-app-mobile](.agents/skills/thiet-ke-app-mobile/SKILL.md), và [thiet-ke-web-chuan-gu](.agents/skills/thiet-ke-web-chuan-gu/SKILL.md).

---

## 1. BỨC TRANH TỔNG THỂ (V2 PRODUCTION)

Hệ thống Học Viện Khổng Tử Nhí gồm **2 Cổng công khai (`khongtunhi.com` & `/giao-vien/gia-su`)** kết nối qua **Cloudflare Worker BFF (`cloudflare-worker-sw-proxy.js`) + Supabase + SePay** tới **Ứng dụng LMS/CRM React V2 (`apps/ktn-web-v2`)** gồm **4 vai trò**:

| Phân khu / Vai trò | Đường dẫn / Điểm vào | Nhiệm vụ chính | Source of Truth |
|---|---|---|---|
| **0A. Trang chủ KTN** | `https://khongtunhi.com` | Tuyển sinh Tiếng Trung (Trẻ em 4–18t + Người đi làm 1:1), kho video/tài liệu miễn phí, widget chat tư vấn | `index.html`, `prepared_section_html.json`, `video-library-redesign/`, `free-library-redesign/` |
| **0B. Trang Gia sư K12** | `/giao-vien/gia-su` | Tuyển sinh Gia sư môn văn hóa K12 (giữ bộ màu riêng, không ép màu KTN), đẩy lead về `/api/ktn/leads` | `giasu.html` / `khongtunhi_k12_ladipage/` |
| **0C. Trang Tư vấn Độc lập** | `/tu-van` | Chatbot kịch bản + AI tư vấn & tạo đơn VietQR/SePay (chế độ **Web-only**, ẩn Zalo OA / Messenger) | `consultation-worker.mjs`, `consultation-worker-entry.mjs` |
| **1. Quản lý (`admin`)** | React Web V2 (`/admin/*`) | KPI, Đơn hàng & duyệt (tương thích giá mới + đơn cũ), Học viên, Lớp học, Giáo viên, Thu học phí lớp, Cấp tài khoản Tư vấn | `apps/ktn-web-v2/src/`, `cloudflare-worker-sw-proxy.js` |
| **2. Giáo viên (`teacher`)** | React Web V2 (`/teacher/*`) | Lịch dạy phân màu + gắn link Zoom (tự gửi trước 30p), Điểm danh, Giao/Chấm BTVN, Nhóm lớp, Theo dõi học phí | `apps/ktn-web-v2/src/` |
| **3. Học viên (`student`)** | React Web V2 (`/student/*`) | Khóa học video HLS AES-128, Lịch học, 214 Bộ thủ, 605 Flashcards PWA, 4 Game Arena & Class Cup, Nộp BTVN, Nhắc học phí VietQR | `apps/ktn-web-v2/src/`, `flashcards/` |
| **4. Tư vấn viên (`advisor`)** | React Web V2 (`/advisor/*`) | Hộp thư CRM 3 cột cô lập phạm vi (`403` ngoài ca phụ trách), nhận ca, note nội bộ, tạo đơn VietQR | `apps/ktn-web-v2/src/`, `consultation-worker.mjs` |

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
| **API BFF, Auth, SePay, Tư vấn, SEO SSR Worker** | `cloudflare-worker-sw-proxy.js` + `consultation-worker.mjs` + `consultation-worker-entry.mjs` | Hardcode secret/key vào code; phải dùng `wrangler secret` / `.env` |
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
   - Worker/Scripts: `node --check cloudflare-worker-sw-proxy.js` và các file `*.mjs` root vừa sửa (vd `consultation-worker.mjs`).
   - Deploy Web V2 lên `[LIVE]`: `deploy_ktn_react_v2_izteach.cjs` mặc định chỉ chạy `--dry-run`; muốn phát hành thật bắt buộc truyền đủ `KTN_ALLOW_PROD_CUSTOM_PAGE_OVERWRITE=true` kèm `node deploy_ktn_react_v2_izteach.cjs --live --allow-prod-page-overwrite --tag=v3.x.y`, rồi xác minh `"mode": "live"`, `cdnVerifiedCount` và `customPageUpdated: true` trong `v3-release-manifest.json`.
   - Báo cáo kết quả phải phân tách rõ **`[LOCAL]`** (đã sửa & test tại máy) và **`[LIVE]`** (đã deploy Worker/Web V2/izTeach + chạy SQL migration).

---

## 5. NEVER

- **NEVER** commit `.env`, API key (Groq/Gemini/SePay/Supabase service role), hoặc mật khẩu test lên Git.
- **NEVER** nhầm tính năng mới của Web V2 vào bộ script V1 (`deploy_clean_student_portal.cjs` đã khóa).
- **NEVER** báo "đã live" khi chưa chạy deploy thực tế và chưa xác minh SQL migrations trên Supabase production.

---

## 6. QUY TRÌNH SỬA TỪ XA TRÊN ANTIGRAVITY CLOUD (KHI ĐI VẮNG)

1. Đọc nhanh [`GEMINI.md`](./GEMINI.md) ở gốc repo trước khi bắt tay sửa. Trước khi commit bất kỳ bản sửa nào từ `https://antigravity.google.com`, chạy đủ **6 vòng kiểm tra** tại gốc repo:
   - `npm run check:worker`
   - `npm run check:security` *(8 chốt: SW parity, env, PII, DDL, iOS lookbehind, 3-way version parity, JSONB/bad-column guard, CORS header parity)*
   - `npm run verify:flashcards`
   - `npm run typecheck`
   - `npm run test:unit:ci`
   - `npm run build`
2. Tạo commit với thông điệp tiếng Việt ngắn gọn dễ hiểu (`fix(v3.x.y): <mô tả ngắn dễ hiểu>`) kèm đủ 4 mục trong thân commit (`Nguyên nhân` · `Cách sửa` · `Đánh đổi / rủi ro` · `Kết quả 6 cổng kiểm tra`) và push lên nhánh `autofix/<slug>` rồi mở PR (chỉ push thẳng `main` khi chủ sở hữu yêu cầu rõ).
3. Thông báo cho chủ sở hữu biết có thể đưa bản sửa lên `khongtunhi.com` (`[LIVE]`) chỉ với 1 chạm qua lệnh `/phathanh` (hoặc bấm **🚀 Phát hành bản mới**) trên Telegram `@KTNhi_bot` hoặc `/suc-khoe-web`. *(Lưu ý: phát hành 1 chạm KHÔNG tự chạy SQL migration.)*

---

## 7. LUẬT BỔ SUNG CHO AGENT TỪ XA (Gemini web / Cloud / máy ảo)

> Rút ra từ review commit `a187c96` (chống 503 phòng chat). Áp dụng cho mọi agent không chạy trên máy chủ sở hữu.

1. **Không cắt dữ liệu trong im lặng.** Khi thêm trần (`.slice(0, MAX_...)`, `limit`, giảm số pass) để né giới hạn Cloudflare/Supabase, PHẢI: (a) trả cờ `truncated: true` (hoặc tương đương) về client, (b) UI hiện câu đời thường kiểu "Còn tin cũ chưa tải hết", (c) ghi rõ ngưỡng trong mô tả commit.
2. **Không thu hẹp `select=` mà không kiểm chứng.** Trước khi đổi `select=*` thành danh sách cột, `grep` mọi nơi dùng kết quả (Worker + `apps/ktn-web-v2/src/`) theo từng vai trò; liệt kê cột bị bỏ trong mô tả commit.
3. **Versioning bắt buộc.** Mọi commit `feat/fix` lên `main` phải tăng phiên bản `v3.x.y` trong tiêu đề và thêm 1 dòng vào `CHANGELOG.md`. **Chỉ cập nhật `v3-release-manifest.json` khi chạy lệnh deploy thật (`--live`)** — tuyệt đối không sửa tay giả riêng dòng `releaseTag` trong khi `gitCommit`/`s3Prefix` vẫn là bản cũ.
4. **Ưu tiên nhánh + PR.** Agent từ xa push lên `autofix/<slug>` và mở PR; chỉ push thẳng `main` khi chủ sở hữu yêu cầu rõ.
5. **Mô tả commit/PR phải có 4 mục:** Nguyên nhân · Cách sửa · Đánh đổi/rủi ro (vd ngưỡng cắt) · Kết quả 5 vòng kiểm tra mục 6 (dán số test pass). Không ghi `[LIVE]` nếu chưa deploy.
6. **Test phải có ca biên:** ngoài ca "dưới trần", thêm ca "vượt trần" chứng minh không mất dữ liệu ưu tiên (phòng mới nhất, phòng chưa đọc) và cờ `truncated` bật đúng.
7. **Ưu tiên sửa tệp trực tiếp & bắt buộc dry-run lệnh hàng loạt.** Với sửa code/văn bản thông thường, dùng công cụ sửa tệp trực tiếp thay vì script ghi đè. Trước khi chạy lệnh terminal/script xóa, dọn dẹp, di chuyển hoặc ghi đè nhiều tệp, PHẢI chạy thử (dry-run) liệt kê danh sách tệp bị tác động trước khi thực thi thật; không chạm vào tệp ngoài Git (`.env`, dữ liệu cục bộ) nếu chưa sao lưu.
8. **Bảo vệ trần 50 subrequest Cloudflare & ghi đa bảng an toàn.** Cấm viết vòng lặp `for` gọi `DELETE`/`PATCH` từng dòng PostgREST (phải gom batch `id=in.(...)` hoặc RPC). Luôn kiểm tra đủ điều kiện khóa (`PAST_MONTH_LOCKED`, quyền vai trò, validation) **trước** mọi lệnh ghi DB. Không nuốt lỗi ghi đa bảng bằng `.catch(() => null)` rồi vẫn trả `ok: true`.
9. **Chế độ tự quyết & môi trường Sandbox cục bộ (Gemini Desktop):** Trong phạm vi yêu cầu đã rõ, tự chọn phương án kỹ thuật tối ưu theo chuẩn KTN và triển khai thẳng tới khi pass đủ kiểm định — không dừng hỏi duyệt vụn vặt từng bước (chỉ dừng hỏi khi đụng rủi ro dữ liệu/nghiệp vụ nghiêm trọng hoặc thiếu thông tin bắt buộc). Khi chạy trong sandbox bị cô lập `%APPDATA%` (như Gemini Desktop), chỉ sửa code, chạy kiểm thử và `git commit` cục bộ đúng các file trong `allowlist` (KHÔNG `git add -A` để tránh kéo `Microsoft/` hay `.env`); **KHÔNG thử chạy `gh` hoặc `git push`** (chủ dự án tự bấm `Push KTN` 1 chạm ngoài Desktop).
10. **Chống xung đột định danh chéo bảng & hồi quy phân quyền (Cross-Table Identity Collision Guard):** Rút ra từ sự cố chồng chéo `ktn_advisors` × `OPS_MANAGER_DIRECTORY` (commit `653652a` / `e6d2c8a` tự chèn Quản lý vào `ktn_advisors` để giữ khóa ngoại tư vấn, làm khóa đăng nhập `401` toàn bộ Quản lý vận hành):
    - Trước khi thêm bất kỳ lệnh tự động `INSERT`/`UPSERT` nào vào bảng định danh (`ktn_advisors`, `ktn_teachers`, `ktn_students`, `ktn_blog_writers`, `OPS_MANAGER_DIRECTORY`) — kể cả bên trong SQL RPC/trigger để thỏa mãn khóa ngoại — PHẢI `grep` toàn bộ luồng xác thực (`/api/ktn/auth/login`, `/api/ktn/auth/session`, `/api/ktn/auth/change-password`, `revalidateStaffSession`) để bảo đảm 1 email xuất hiện ở 2 bảng không gây: (a) khóa đăng nhập do lệch kho mật khẩu (`ADMIN_CREDENTIAL_META` vs `ADVISOR_CREDENTIAL_META` vs `ktn_teachers.aliases`), (b) leo thang quyền ngầm (`ops` → `senior`), hoặc (c) lách khóa tài khoản (`active = false`).
    - **Thứ tự ưu tiên nguồn chuẩn bất biến:** Tài khoản thuộc `OPS_MANAGER_DIRECTORY` (ngoài `SENIOR_ADMIN_EMAIL_SET`) luôn lấy `OPS_MANAGER_DIRECTORY` + `ADMIN_CREDENTIAL_META` làm nguồn chuẩn duy nhất cho trạng thái `active`, mật khẩu và `adminTier = 'ops'`, kể cả khi có bản ghi bóng (`shadow row`, `role = 'manager'`) trong `ktn_advisors` phục vụ khóa ngoại `ktn_consultations.owner_email`.
    - **Test hồi quy chéo vai trò bắt buộc:** Mọi thay đổi chạm bảng định danh, RPC tư vấn hoặc luồng đăng nhập phải có unit test đi trọn vòng đời: thao tác chéo tạo shadow row → đăng xuất → đăng nhập lại → giữ đúng `adminTier` & chặn `403 SENIOR_ADMIN_ONLY` → đổi mật khẩu → khóa tài khoản (`403 OPS_MANAGER_INACTIVE`).
11. **Cô lập phiên sửa song song & Deploy Worker từ Clean Worktree:** Khi có nhiều agent (Web/Cloud/Desktop/Local) cùng làm việc trên repo:
    - Trước khi `git add`, **chỉ stage đúng danh sách file thuộc `allowlist`** và kiểm tra `git diff --stat -- <allowlist>` khớp đúng thay đổi của mình (nếu file bị phiên khác chạm vào, dừng lại báo/re-plan thay vì ghi đè). **CẤM** `git add -A`, `git add .` hoặc hoàn tác file sửa dở không thuộc nhiệm vụ.
    - Khi cần **deploy Cloudflare Worker `[LIVE]`** mà working tree đang bẩn ở các file khác (vd `arena-worker.mjs`, `*.mjs` root đang sửa dở), **BẮT BUỘC** tạo detached worktree sạch tại commit vừa kiểm định: `git worktree add --detach <tmp> <sha>` → chạy `npm run check:worker` → nạp `CLOUDFLARE_API_TOKEN` từ `.env` (không in ra log) → chạy `npx --yes wrangler deploy` → **luôn dọn** `git worktree remove --force <tmp>` trong khối `finally`.
    - **Lưu ý công cụ:** Supabase MCP có thể đang trỏ project khác (vd `LingoPro-EdTech` của dự án Vocab); mọi truy vấn DB KTN trực tiếp phải dùng `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` từ `.env` cục bộ của KTN (hoặc xác minh đúng project trước khi chạy).
12. **Khóa phạm vi chống mega-commit (rút ra từ `v3.14.27`–`v3.14.30`):** Mỗi phiên/PR chỉ xử lý **1–2 vấn đề liên quan** (khuyến nghị `≤ 10` file code sản phẩm). **CẤM** gộp 10 phân khu vào 1 commit 30–70 file hoặc nhồi sửa Blog/Học phí/Zalo/Flashcards vào commit `fix(chat)`.
13. **CẤM lạm dụng test regex soi file nguồn & bảo vệ tương thích Windows CRLF:**
    - Không dùng `fs.readFileSync(...) + assert.match(...)` hoặc `.slice(idx, idx + N)` làm test chính cho logic Worker/API/UI (sẽ fail giả trên Windows `\r\n` và không bắt được lỗi `400/403/500` thật).
    - Test mới bắt buộc gọi code thật (`loadWorkerInstance`, `createLocalWorkerHarness`, hoặc import trực tiếp `*-worker.mjs`) kèm mock PostgREST kiểm tra tên cột & cú pháp JSONB. Nếu phải đọc file nguồn trong test cũ, luôn `.replace(/\r\n/g, '\n')`.
14. **Xác minh schema Supabase thật & SQL migration không tự chạy khi deploy 1 chạm:**
    - `grep` `supabase_schema.sql` và `supabase/migrations/*.sql` trước khi viết `select=`, `PATCH`, hay bộ lọc PostgREST. Đặc biệt: `enrolled_classes`/`assigned_classes`/`aliases` là **`JSONB`** → dùng `.cs.${encodeURIComponent(JSON.stringify([val]))}`, **CẤM** `.cs.{VAL}`; `ktn_orders` dùng `last_sync_error` (**CẤM** `last_provisioning_error`), không có `amount_vnd`/`paid_at`; `ktn_class_tuition_plans` chưa có `marked_fully_paid_at` trên prod nên phải giữ fallback snapshot.
    - `KTN Watchdog 1-Tap Live Deploy` chỉ deploy Worker + Web V2, **không tự chạy SQL migration**. Code dùng cột/index mới phải có fallback an toàn và ghi rõ đường dẫn migration cần chạy tay.
15. **7 chốt chống hồi quy lặp lại trước khi commit:** (a) Thêm header `X-KTN-*` ở client → phải thêm vào `CORS_HEADERS` ở Worker (`Gate #8`); (b) ACL `homeworks/` phải cho phép học viên đọc tệp thuộc thư mục email giáo viên/nhân sự (`isStaffMediaOwnerFolder`); (c) HLS entitlement không được fail-open khi thiếu Cookie/Auth; (d) `ProtectedPdfModal` giữ `paintCanvasWatermarks` qua ref; (e) Link Excel dài >255 ký tự dùng native OOXML `<hyperlinks>` + `.rels` (cấm `=HYPERLINK()`); (f) Dropdown `absolute` không được nằm trong container `overflow-x-auto` trên mobile; (g) Cô lập `roomId` phòng chat khỏi `classCode` metadata (`findChatRoomByParam`, chỉ fallback/ghi alias `class:` khi `type === 'class'`, chuẩn hóa `direct:student:`) và đăng ký file test hồi quy vào `test:unit:ci`.
16. **Đồng bộ 4 nơi phiên bản (`Gate #6`):** Mỗi commit `feat`/`fix` tăng đồng thời `package.json`, `X-KTN-Worker-Version`, `KTN_CLIENT_APP_VERSION` (`clientErrorReporter.ts`) và thêm mục tương ứng ở đầu `CHANGELOG.md`.

---

## 8. ĐỘI HÌNH 4 VAI TRÒ SUBAGENT CUỐN CHIẾU (CHẠY NHANH & ĐÚNG TRỌNG TÂM)

> **Ngưỡng kích hoạt:** Áp dụng mặc định cho mọi tác vụ sửa từ **2 file trở lên**, sửa lỗi đụng Worker/DB, hoặc thêm tính năng mới. Riêng sửa nhỏ 1 file ≤20 dòng (typo/docs/comment) thì Agent chính làm thẳng để khỏi tốn thời gian khởi tạo subagent.

| Vai trò | Subagent (`TypeName`) | Nhiệm vụ cốt lõi | Ranh giới cứng |
|---|---|---|---|
| **1. Điều phối** | Agent chính | Chốt nguyên nhân gốc, lập `allowlist` file được sửa, phát việc song song, hợp nhất & commit | Không tự code lan man; khóa tối đa 2 vòng sửa nếu còn `BLOCKER` |
| **2. Ông làm** | `ktn-implementer` | Sửa code gọn, đúng gốc lỗi theo `allowlist` | Cấm chạm file ngoài `allowlist`, cấm refactor thừa |
| **3. Ông cuốn chiếu** | `ktn-reviewer` (chỉ đọc) | Chạy song song: Pha 1 quét caller/ảnh hưởng chéo; Pha 2 soi `git diff` bắt bug & diff thừa | Chỉ đọc, tuyệt đối không sửa file |
| **4. Ông test** | `ktn-tester` | Nhịp 1 chạy test vùng chạm + viết test ca biên; Nhịp 2 chốt đủ 5 vòng CI mục 6 | Chỉ viết/chạy test, báo lỗi thật để Điều phối giao sửa |

### Nhịp cuốn chiếu 4 bước (chạy song song để giảm thời gian chờ trên Web/Cloud)

1. **Khoanh vùng nhanh (Điều phối):** Xác định nguyên nhân gốc + chốt `allowlist` file + tiêu chí xong.
2. **Song song Làm + Cuốn chiếu Pha 1:** Gọi đồng thời `ktn-implementer` (sửa đúng `allowlist`) và `ktn-reviewer` (quét trước toàn bộ caller/side-effect của các hàm sắp sửa).
3. **Song song Review Diff + Test vùng chạm:** Ngay khi `ktn-implementer` xong, gọi đồng thời `ktn-reviewer` (soi `git diff` theo 6 chốt chặn) và `ktn-tester` (chạy test đúng file bị chạm + thêm test ca biên). Nếu có `BLOCKER`, đánh thức lại chính `ktn-implementer` đang idle qua `send_message` để vá đúng chỗ.
4. **Chốt 5 vòng CI & bàn giao:** `ktn-tester` chạy đủ 5 vòng mục 6 (`check:worker`, `check:security`, `typecheck`, `test:unit:ci`, `build`), Điều phối kiểm `git diff --stat` sạch 100% rồi commit/push.

### Cơ chế gọi tương thích cả Máy cục bộ & Web/Cloud (`antigravity.google.com`)

1. **Ưu tiên 1 (Mặc định):** Gọi `invoke_subagent` với `TypeName`: `ktn-implementer`, `ktn-reviewer`, `ktn-tester` (định nghĩa sẵn trong `.agents/agents/`). Tác vụ chỉ đọc/chạy lệnh đơn giản có thể truyền `Model: "flash"` để tăng tốc; sửa logic/review phức tạp giữ `inherit`.
2. **Fallback Web/Cloud (nếu phiên chưa tự nạp `.agents/agents/`):** Điều phối gọi `define_subagent` ngay đầu phiên theo đúng nội dung 3 file `.agents/agents/ktn-*.md` (hoặc dùng built-in `research` làm Ông cuốn chiếu + `self` làm Ông làm & Ông test).
3. **Nếu chạy `/swarm` trên Web:** Dùng đúng 3 worker trên bảng swarm (`coder`, `reviewer`, `tester`) bám theo 3 file trong `.agents/agents/`.
4. **Tái sử dụng phiên:** Khi cần vá tiếp, nhắn lại subagent đang idle qua `send_message` thay vì tạo mới để giữ ngữ cảnh và tiết kiệm thời gian.
