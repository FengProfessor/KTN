# AGENTS.md — Quy Chuẩn Kiến Trúc KTN V2 (Storefront + 6 Roles LMS/CRM)

> Áp dụng bắt buộc cho mọi Agent / Subagent trong `FengProfessor/KTN`. Đọc kèm [GEMINI.md](./GEMINI.md), [docs/lessons.md](./docs/lessons.md), và 4 skill trong `.agents/skills/`: `du-an-ktn`, `cach-lam-viec-chuan`, `thiet-ke-app-mobile`, `thiet-ke-web-chuan-gu`.

---

## 1. BỨC TRANH TỔNG THỂ (V2 PRODUCTION)

Hai cổng công khai (`khongtunhi.com` & `/giao-vien/gia-su`) kết nối qua **Cloudflare Worker BFF (`cloudflare-worker-sw-proxy.js`) + Supabase + SePay** tới **LMS/CRM React V2 (`apps/ktn-web-v2`)** gồm **6 vai trò** (`senior` admin, `ops` admin, `teacher`, `student`, `advisor`, `writer`):

| Phân khu / Vai trò | Đường dẫn | Nhiệm vụ chính | Source of Truth |
|---|---|---|---|
| **Trang chủ KTN** | `https://khongtunhi.com` | Tuyển sinh Tiếng Trung (4–18t + 1:1 người đi làm), kho video/tài liệu miễn phí | `index.html`, `prepared_section_html.json`, `video-library-redesign/`, `free-library-redesign/` |
| **Gia sư K12** | `/giao-vien/gia-su` | Tuyển sinh gia sư văn hóa K12 (màu riêng, đẩy lead `/api/ktn/leads`) | `giasu.html`, `khongtunhi_k12_ladipage/` |
| **Tư vấn Web** | `/tu-van` | Chatbot kịch bản + AI tạo đơn VietQR/SePay (`web`-only, ẩn Zalo/Messenger) | `consultation-worker.mjs`, `consultation-worker-entry.mjs` |
| **Admin (`senior`/`ops`)** | `/admin/*` | KPI, đơn hàng & duyệt, học viên, lớp, GV, thu học phí, cấp tài khoản tư vấn | `apps/ktn-web-v2/src/`, `cloudflare-worker-sw-proxy.js` |
| **Giáo viên (`teacher`)** | `/teacher/*` | Lịch dạy, link Zoom, điểm danh, giao/chấm BTVN, lớp dạy thay 3 ngày, theo dõi lương | `apps/ktn-web-v2/src/` |
| **Học viên (`student`)** | `/learning`, `/classrooms` | Video HLS AES-128, lịch học, 214 Bộ thủ, 605 Flashcards PWA, Game Arena, BTVN | `apps/ktn-web-v2/src/`, `flashcards/` |
| **Tư vấn (`advisor`) / Viết bài (`writer`)** | `/consultations`, `/writer` | Hộp thư CRM 3 cột cô lập phạm vi (`403` ngoài ca); biên tập Blog SEO | `apps/ktn-web-v2/src/`, `blog-public-page.mjs` |

---

## 2. BẢNG GIÁ, SKU & CẤU HÌNH BẤT BIẾN

| Hạng mục | SKU | Giá chuẩn | Lưu ý |
|---|---|---|---|
| Video lẻ (1 tháng) | `HSK-MINI` / `HSK_MINI`, `YCT...` | **360.000đ** | Nhận cả `-` và `_`. |
| Video lẻ (3 tháng) | Theo `duration_preset` | **1.080.000đ** | Nhân theo `duration_preset`; giữ duyệt đơn `890.000đ` tồn trước `24/11/2026`. |
| Combo 6 khóa YCT | `BUNDLE_YCT_ALL` / `COMBO-6` | **2.990.000đ** | Phải có key trong `duration_presets` (`consultation-sepay.mjs`). |
| Người đi làm 1:1 | `FLOW_ADULT_OFFICE` / `FLOW_ADULT` | **963.000đ** / **1.500.000đ** | Cơ bản (`963k`) & Nhập hàng/Đàm phán (`1.500k`). |

- Prod bắt buộc: `KTN_CONSULTATION_MODE = "web"`, `KTN_SEPAY_SANDBOX = "false"`.
- Cam kết phản hồi hiển thị: `5–15 phút (giờ làm việc)` — không hứa `1 phút` hay `100%`.

---

## 3. FILE GỐC VS FILE CẤM CHẠM

| Phạm vi | CHỈ SỬA TẠI | KHÔNG SỬA / DÙNG LẠI |
|---|---|---|
| **Web V2 (LMS/CRM)** | `apps/ktn-web-v2/src/`, `apps/ktn-web-v2/server/local-worker-middleware.mjs` | V1 cũ (`so-lien-lac.html`, `so-lien-lac-lms.js`, `portal_template.html`, `demo_hsk1_student_portal.html`) |
| **Worker / Auth / SePay / Blog** | `cloudflare-worker-sw-proxy.js`, `consultation-worker*.mjs`, `blog-public-page.mjs` | Hardcode secret/key (dùng `wrangler secret` / `.env`) |
| **Service Worker PWA** | Đồng bộ **3 nơi**: `sw.js` (root) + `apps/ktn-web-v2/public/sw.js` + `buildSwScript()` trong `cloudflare-worker-sw-proxy.js` *(Gate #1)* | Chỉ sửa 1–2 nơi |
| **Public i18n Runtime** | Đồng bộ **2 nơi**: `public-i18n-runtime.js` + `public-i18n-bundle.mjs` *(Gate #9)* | Chỉ sửa 1 nơi |
| **Schema DB** | `supabase/migrations/*.sql` (phải có fallback runtime) | Sửa bảng trực tiếp ngoài migration |
| **Video hướng dẫn** | `apps/ktn-video-studio/src/data/video-scripts.json` & `src/components/` | Chữ kỹ thuật (`LMS`, `SKU`, `CSV`, `-test`) hoặc tài khoản `e2e.*` trên ảnh/video |

---

## 4. UI MOBILE, KIỂM ĐỊNH & NEVER

- **Mobile `390x844`:** Không tràn ngang (`scrollWidth <= clientWidth`, cấm che bằng `overflow-x: hidden`); 3 lớp nổi (`ToastViewport`, banner app, `WebChatbotWidget`) không đè nhau; popover/dropdown nổi nằm trọn `[0, innerWidth]` (cấm `position: absolute` trong `overflow-x-auto`). 0% từ kỹ thuật trên UI người dùng cuối; `formatShortPersonName` bỏ phần `(...)`.
- **Deploy `[LIVE]` Web V2:** `deploy_ktn_react_v2_izteach.cjs` mặc định `--dry-run`; deploy thật cần `KTN_ALLOW_PROD_CUSTOM_PAGE_OVERWRITE=true` + `--live --allow-prod-page-overwrite --tag=v3.x.y`, xác minh `"mode": "live"` trong `v3-release-manifest.json`.
- **Phân tách rõ `[LOCAL]` vs `[LIVE]`.**
- **NEVER:** commit `.env` / API key / PII / mật khẩu test; sửa tay giả `v3-release-manifest.json`; dùng `deploy_clean_student_portal.cjs` (V1); báo `[LIVE]` khi chưa deploy thật; `git add -A` (tránh kéo `Microsoft/`).

---

## 5. 6 CỔNG CI CHUẨN + EVOLUTION GATE

Chạy 1 lệnh tại gốc repo (`npm run check:ci`, hoặc `-- --quick` cho 3 cổng nhanh; trên Cloud VM dùng Node 20/22, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, `NODE_OPTIONS="--max-old-space-size=4096"`, Vitest `--maxWorkers=2`):

```bash
npm run check:ci
```

Tương đương chuỗi 7 cổng: `check:worker` · `check:security` · `check:evolution` · `verify:flashcards` · `typecheck` · `test:unit:ci` · `build`. Dùng `npm run version:bump -- 3.x.y` để đồng bộ nhanh 3 file mã nguồn version trước khi cập nhật `CHANGELOG.md`.

- `check:security`: đủ **9/9 chốt** (3-way SW parity, env, PII, DDL, iOS lookbehind `<16.4`, 3-way version parity, JSONB/bad-col, CORS header parity, `public-i18n` bundle parity).
- `check:evolution`: trần `<= 18 KB` cho `GEMINI.md`/`AGENTS.md`/`.agents/skills/*/SKILL.md`, `docs/lessons.md` hợp lệ, PR có mục `## Bài học tiến hóa`.
- Khi đụng migration/deploy scripts: chạy thêm `npm run verify:migrations` (PGlite) và `npm run deploy:web:dry`.

---

## 6. LUẬT KỸ THUẬT CỐT LÕI (RÚT TỪ SỰ CỐ PRODUCTION)

1. **Không cắt im lặng:** Mọi trần `.slice`/`limit` mới phải trả `truncated: true` kèm thông báo UI đời thường.
2. **Không thu hẹp `select=` bừa bãi:** `grep` toàn bộ caller trước khi bỏ cột.
3. **Đồng bộ 4 nơi phiên bản (`Gate #6`):** `npm run version:bump -- 3.x.y` (`package.json`, `X-KTN-Worker-Version`, `KTN_CLIENT_APP_VERSION`) + đầu `CHANGELOG.md`.
4. **Nhánh + PR + 4 mục + Retro:** Push `autofix/<slug>` + PR gồm `Nguyên nhân` · `Cách sửa` · `Đánh đổi/rủi ro` · `Kết quả CI thật` · `Bài học tiến hóa`. Chỉ push thẳng `main` khi chủ yêu cầu rõ.
5. **Khóa phạm vi chống mega-commit (`v3.14.27–30`):** Mỗi phiên/PR tối đa **1–2 vấn đề (`<= 10` file code sản phẩm)**.
6. **Dry-run lệnh hàng loạt & sửa file trực tiếp:** Không dùng script ghi đè cho chỉnh sửa code thường.
7. **Trần 50 subrequest Cloudflare & ghi đa bảng an toàn:** Cấm vòng lặp `for` gọi `DELETE`/`PATCH` từng dòng (dùng batch `id=in.(...)`/RPC). Check khóa (`PAST_MONTH_LOCKED`, quyền, validation) **trước** ghi DB; cấm `.catch(() => null)` nuốt lỗi ghi đa bảng.
8. **Chống xung đột định danh chéo bảng (Luật 10):** Tài khoản thuộc `OPS_MANAGER_DIRECTORY` (ngoài `SENIOR_ADMIN_EMAIL_SET`) luôn lấy `OPS_MANAGER_DIRECTORY` + `ADMIN_CREDENTIAL_META` làm nguồn chuẩn cho `active`, mật khẩu và `adminTier='ops'`, kể cả khi có shadow row `role='manager'` trong `ktn_advisors`. Mọi sửa đổi tự động `INSERT`/`UPSERT` bảng định danh/auth phải `grep` đủ luồng login/session/change-password và có test vòng đời chéo (`403 SENIOR_ADMIN_ONLY`, `403 OPS_MANAGER_INACTIVE`).
9. **Cô lập phiên song song, Worktree chuẩn & Watchdog Auto-Deploy:** Chỉ stage file trong `allowlist` (kiểm `git diff --stat -- <allowlist>`). Luôn `git fetch origin main` và tạo worktree từ `origin/main` (trên Windows cài `npm ci --prefer-offline` thật, cấm NTFS junction cho Vitest 2 — `L-018`); dọn bằng `git worktree remove --force <tmp>`. Commit chỉ sửa docs/skills/manifest bỏ qua deploy live và Watchdog tự xả job xếp hàng (`queuedForAutoDeploy`) khi lượt deploy trước xong (`L-020`). Truy vấn DB KTN dùng `.env` cục bộ của KTN (không nhầm Supabase MCP trỏ project khác).
10. **Cấm test regex soi file nguồn:** Test mới bắt buộc gọi code thật (`loadWorkerInstance`, `createLocalWorkerHarness`, import `*-worker.mjs`) + mock PostgREST kiểm tên cột & `JSONB` `.cs.["..."]` + ca biên. Test cũ buộc đọc nguồn phải `.replace(/\r\n/g, '\n')`.
11. **Schema thật & migration thủ công:** `enrolled_classes`/`assigned_classes`/`aliases` là **`JSONB`** → `.cs.${encodeURIComponent(JSON.stringify([val]))}` (cấm `.cs.{VAL}`); `ktn_orders` dùng `last_sync_error` (cấm `last_provisioning_error`, `amount_vnd`, `paid_at`); giữ fallback snapshot `marked_fully_paid_at`. Watchdog 1-Tap Deploy **không tự chạy SQL migration**.
12. **10 chốt chống hồi quy:** (a) header `X-KTN-*` → thêm vào `CORS_HEADERS`; (b) `homeworks/` giữ `isStaffMediaOwnerFolder`; (c) HLS không fail-open khi thiếu Cookie/Auth; (d) `ProtectedPdfModal` giữ `paintCanvasWatermarks` qua ref; (e) Excel link >255 ký tự dùng OOXML `<hyperlinks>` + `.rels`; (f) Dropdown `absolute` không đặt trong `overflow-x-auto` mobile; (g) Cô lập `roomId` phòng chat khỏi `classCode` metadata và đăng ký test mới vào `test:unit:ci` (vì `.gitignore` ẩn `tests/*` ở root); (h) Upload/Retry an toàn: khớp giới hạn tệp client↔Worker (`100MB` tài liệu, video gồm `webm/avi/mkv`), bọc `.catch()` mọi nút retry/recall Promise, retry buffer `429/5xx` ở Storage (giữ `ReadableStream` 1 lần), không ép `status: 0` thành HTTP `502` giả; (i) Mọi `.then()` / `setInterval(async)` / `setTimeout(async)` ở UI (nhất là `/games` & dynamic import) bắt buộc có `.catch()`/`try-catch`, mọi pre-warm API best-effort đặt `silentBackgroundSync: true` (`L-021`); (j) Xóa edge-cache đúng bucket đọc (`week:${monthKey}-W${weekStartDate}` + in-flight `cacheBucketKey` — `L-017`) và khóa parity 3 chiều SW + 2 chiều `public-i18n` (`L-019`).
13. **Môi trường Sandbox cục bộ (Gemini Desktop):** Nếu bị cô lập `%APPDATA%`, chỉ commit cục bộ đúng `allowlist`, không gọi `gh`/`git push` (chủ dự án tự bấm `Push KTN`).

---

## 7. QUY TRÌNH THỰC THI ĐÚNG CỠ (KHÔNG ĐẺ SUBAGENT THỪA)

1. **Mặc định 1 luồng (Single-thread / Orchestrator):** Áp dụng cho mọi fix `1–2` lỗi (`<= 10` file) hoặc đụng chung `cloudflare-worker-sw-proxy.js`. Đầu phiên nhắc lại **3 dòng** (*Mục tiêu · Allowlist · Điều cấm*); khi đã có `file:dòng` thì khảo sát tối đa **8–10 lượt đọc** rồi sửa code ngay (không đọc nguyên file Worker 56.500+ dòng, không chui sâu vào `node_modules`).
2. **Đa luồng song song (2–4 subagent điểm ngọt):** CHỈ bật khi đụng **`>= 2` mảng file hoàn toàn độc lập** (`ktn-reviewer` / `research` chỉ đọc ghi chi tiết ra `/tmp/ktn_s*.md`, trả `<= 10` dòng về luồng chính; 1 mình Agent chính sửa code; 1 Cold Reviewer soi `git diff` + log CI). Trên Antigravity Web dùng `/swarm` (`2–3` worker); trên Gemini Tasks dùng subagent 1 tầng & script bash trên VM `spark@ace`.
3. **Tái sử dụng phiên & chống Zombie:** Nhắn lại subagent idle thay vì tạo mới; bọc lệnh dài bằng `timeout --kill-after=5s <sec>s`, tránh `nohup &` không timeout (dùng `tmux`).

---

## 8. VÒNG LẶP TỰ HỌC CUỐI PHIÊN (CLOSE-LOOP LEARN — RULE OF TWO)

Mọi phiên làm việc & PR trên `FengProfessor/KTN` kết thúc theo **3 bậc tiến hóa** (cưỡng chế 0-token bởi `scripts/check-evolution-gate.mjs` + `.github/workflows/evolution-loop.yml`):

1. **Lần 1 (`watching`):** Ghi 1 dòng ngắn vào [`docs/lessons.md`](./docs/lessons.md) (ID `L-xxx`, mẫu lỗi, số lần `1`, tham chiếu).
2. **Lần 2 / lỗi P0 / bước lặp cố định (`promoted`):** GitHub Action tự tạo Issue `[Evolution]` nếu còn `watching` với `count >= 2` → **bắt buộc chuyển hóa thành CI Gate / Script / Test hành vi / Skill** thay vì chỉ nhắc suông trong chat.
3. **Kho não 2 tầng:** Quy tắc đặc thù KTN sống tại repo này; 5 Skill dùng chung/có version sống tại repo private **`FengProfessor/agent-brain`** (tự đóng gói `dist/all-skills.txt` để đồng bộ sang Gemini Ultra 1 lần/tuần).
