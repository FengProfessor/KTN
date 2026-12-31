# GEMINI.md — Luật Bắt Buộc Khi Sửa KTN Trên Gemini Web / Antigravity Cloud

> **Đọc file này ĐẦU TIÊN trước mọi thay đổi code.** Kiến trúc chi tiết: [AGENTS.md](./AGENTS.md), nhật ký bài học: [docs/lessons.md](./docs/lessons.md), và `.agents/skills/du-an-ktn/SKILL.md`.
> Rút ra trực tiếp từ kiểm toán `v3.14.27`–`v3.14.33` và thực nghiệm VM `spark@ace`.

---

## 9 LUẬT SẮT (KHÔNG CÓ NGOẠI LỆ)

### 1. Giới hạn phạm vi: tối đa 1–2 việc nhỏ / PR
- Mỗi phiên chỉ sửa **1–2 đầu việc liên quan** (khuyến nghị **≤ 10 file code sản phẩm**).
- **CẤM** gom 10 phân khu vào 1 commit 30–70 file.
- **CẤM** nhồi thay đổi của Blog / Học phí / Zalo / Flashcards vào commit `fix(chat)` hoặc ngược lại.

### 2. Luôn tạo nhánh `autofix/<slug>` + mở Pull Request
- Mặc định push lên nhánh **`autofix/<slug>`** và mở PR theo mẫu [`.github/pull_request_template.md`](./.github/pull_request_template.md).
- Chỉ push thẳng `main` khi chủ sở hữu ghi rõ *"push thẳng main"*.

### 3. CẤM viết test giả kiểu `fs.readFileSync()` + regex soi chữ
- **CẤM** lấy `fs.readFileSync(...) + assert.match(...)` hoặc `workerSrc.slice(idx, idx + 450)` làm bài test chính cho logic Worker/API/UI (vừa **gãy trên Windows CRLF `\r\n`**, vừa **không bắt được lỗi HTTP 400 / 403 / 500 thật**).
- Bắt buộc viết **test hành vi chạy hàm thật** (`loadWorkerInstance` / `createLocalWorkerHarness` / import trực tiếp `*-worker.mjs`) kèm mock PostgREST **nghiêm ngặt** (từ chối HTTP `400` nếu sai tên cột `select=`/`PATCH` hoặc dùng sai cú pháp JSONB `.cs.{...}`) và đủ ca biên.
- Nếu bắt buộc phải đọc file nguồn trong test cũ: luôn `.replace(/\r\n/g, '\n')` trước khi cắt chuỗi/regex.

### 4. Kiểm tra schema Supabase THẬT trước khi viết `select=` / `PATCH` / bộ lọc JSONB
Trước khi sửa bất kỳ câu query PostgREST nào, **bắt buộc `grep` trong `supabase_schema.sql` và `supabase/migrations/*.sql`**.

| Bẫy từng làm sập production | Đúng chuẩn bắt buộc |
|---|---|
| `enrolled_classes.cs.{CODE}`, `assigned_classes.cs.{CODE}`, `aliases.cs.{...}` (**HTTP 400 `22P02`** — cột **`JSONB`**, không phải `text[]`!) | `.cs.${encodeURIComponent(JSON.stringify([code]))}` *(đã khóa bằng Gate #7)* |
| Ghi cột `ktn_orders.last_provisioning_error` (**HTTP 400 `42703`** không tồn tại) | Dùng **`last_sync_error`** *(đã khóa bằng Gate #7)* |
| Select `amount_vnd`, `final_amount`, `total_amount`, `price`, `duration_code`, `duration_months`, `paid_at` trên `ktn_orders` | Cột thật: `order_id,student_email,student_name,course_id,course_name,amount,payment_status,approval_status,provisioning_status,approved_at,note,created_at,updated_at` |
| Giả định `ktn_class_tuition_plans.marked_fully_paid_at` đã có trên DB live (**HTTP 400 `42703`**) | Đọc/ghi fallback qua snapshot `TUITION_MARK_FULL_SNAP_*` (`__meta.markedFullyPaidAt`) cho tới khi migration chạy trên prod |
| Thu hẹp `select=` ở `ktn_orders` mà bỏ `note` / `student_name` / `course_name` | `grep` toàn bộ caller (`extractOrderMetaFromRow`, `resolveOrderCourseIds`) trước khi bỏ cột |

### 5. SQL migration KHÔNG tự chạy khi bấm "Phát hành 1 chạm"
- Workflow `KTN Watchdog 1-Tap Live Deploy` ([`scripts/run-watchdog-autofix.mjs`](./scripts/run-watchdog-autofix.mjs)) chỉ deploy **Cloudflare Worker + Web V2**.
- Mọi code dựa vào cột/index SQL mới **bắt buộc có fallback chạy được ngay trên DB hiện hành** VÀ ghi rõ đường dẫn file `supabase/migrations/*.sql` cần chạy tay trong PR/báo cáo.

### 6. Checklist 8 cái bẫy production hay tái diễn
1. **CORS header:** Thêm bất kỳ header `X-KTN-*` nào trong `ktnApiClient.ts` → **bắt buộc** thêm vào `CORS_HEADERS` trong `cloudflare-worker-sw-proxy.js` *(Gate #8)*.
2. **ACL kho tệp `homeworks/` & `session-proofs/`:** Tệp bài tập & ghi âm chấm bài của GV nằm trong `homeworks/<vendor>/<email_gv>/...` → **giữ `isStaffMediaOwnerFolder`** để học viên đọc được tệp GV.
3. **HLS entitlement không được fail-open:** Request `/api/ktn/media/hls-key` hoặc `.m3u8` không có Cookie/Auth → **không `return { ok: true }`**, phải verify role `r` trong `?mt=` và quyền khóa học thật.
4. **PDF bản quyền:** Giữ `paintCanvasWatermarks` khắc thẳng lên `<canvas>` trong `ProtectedPdfModal.tsx` qua `watermarkLinesRef`.
5. **Xuất Excel (`.xlsx`):** URL ký `?mt=` dài >350 ký tự → **cấm** `=HYPERLINK("...")` (giới hạn 255 ký tự). Dùng native OOXML `<hyperlinks>` + `.rels`.
6. **Dropdown trên Mobile (`390px`):** **Cấm** đặt popover `position: absolute` bên trong container `overflow-x-auto`. Dùng fixed bottom-sheet trên mobile (`sm:absolute`).
7. **Inline Bundle Parity (`Gate #1` & `Gate #9`):** Sửa `sw.js` phải đồng bộ đủ **3 nơi** (`sw.js`, `apps/ktn-web-v2/public/sw.js`, `buildSwScript()` trong Worker); sửa `public-i18n-runtime.js` phải đồng bộ `public-i18n-bundle.mjs`.
8. **Async UI `/games` & Edge-cache theo bucket:** Mọi `.then()` / timer `async` phải có `.catch()`/`try-catch` và pre-warm best-effort bật `silentBackgroundSync: true`; xóa edge-cache đúng bucket đọc (`week:<month>-W<weekStart>`).

### 7. Đồng bộ 4 nơi phiên bản & `CHANGELOG.md`
Mỗi commit `feat`/`fix` phải tăng cùng 1 số `v3.x.y` bằng `npm run version:bump -- 3.x.y` (cập nhật 3 file code, tự động chặn bởi Gate #6) và thêm mục mới vào đầu `CHANGELOG.md`:
1. `package.json` (`"version": "3.x.y"`)
2. `cloudflare-worker-sw-proxy.js` (`'X-KTN-Worker-Version': 'ktn-prod-v3.x.y'`)
3. `apps/ktn-web-v2/src/lib/clientErrorReporter.ts` (`export const KTN_CLIENT_APP_VERSION = '3.x.y';`)
4. `CHANGELOG.md` (thêm mục mới lên đầu file)

### 8. Chạy ĐỦ cổng kiểm tra & dán số liệu thật vào commit/PR
```bash
npm run check:ci
```
*(Tương đương cross-platform 7 cổng: `check:worker`, `check:security` **9/9 chốt**, `check:evolution`, `verify:flashcards`, `typecheck`, `test:unit:ci`, `build`. Dùng `npm run check:ci -- --quick` khi chỉ rà soát nhanh 3 cổng đầu.)*
- **Không ghi `[LIVE]`** nếu chưa thực sự deploy; luôn tạo worktree từ `origin/main` (cài `npm ci --prefer-offline` thật trên Windows, cấm junction cho Vitest 2).
- **Không `git add -A`:** Chỉ stage đúng các file thuộc nhiệm vụ.
- **Không đọc nguyên file `cloudflare-worker-sw-proxy.js`** (56.500+ dòng) — dùng `rg -n` rồi `sed -n 'A,Bp'`.

### 9. Nhắc lại mục tiêu (3 dòng) · Timebox đọc · Tự học cuối phiên (Close-Loop Learn)
- **Đầu phiên:** Đọc nhanh [`docs/lessons.md`](./docs/lessons.md), viết **đúng 3 dòng** (*Mục tiêu · Phạm vi allowlist · Điều cấm*). Khi đề bài đã cho sẵn `file:dòng`, khảo sát tối đa **8–10 lượt đọc** rồi bắt tay sửa ngay (không chui sâu vào `node_modules`).
- **Cuối phiên (Rule of Two):** Bắt buộc điền mục `## Bài học tiến hóa (Learn / Retro)` trong PR:
  - Gặp **lần 1** → ghi 1 dòng `watching` vào `docs/lessons.md`.
  - Gặp **lần 2** / lỗi **P0** / bước lặp cố định → chuyển hóa thành **CI Gate / Script / Test / Skill** (giữ mọi file rule/skill `<= 18 KB`, kiểm bằng `npm run check:evolution`).
  - Không có mẫu mới → ghi rõ **`None — không phát sinh mẫu mới`** (cấm bịa).
