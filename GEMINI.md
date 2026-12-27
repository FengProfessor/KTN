# GEMINI.md — Luật Bắt Buộc Khi Sửa KTN Trên Gemini Web / Antigravity Cloud

> **Đọc file này ĐẦU TIÊN trước mọi thay đổi code.** Tài liệu kiến trúc chi tiết nằm ở [AGENTS.md](./AGENTS.md) và `.agents/skills/du-an-ktn/SKILL.md`.
> Rút ra trực tiếp từ kiểm toán `v3.14.27`–`v3.14.30` (đã gây ra các lỗi P0 live dù CI xanh giả).

---

## 8 LUẬT SẮT (KHÔNG CÓ NGOẠI LỆ)

### 1. Giới hạn phạm vi: tối đa 1–2 việc nhỏ / PR
- Mỗi phiên chỉ sửa **1–2 đầu việc liên quan** (khuyến nghị **≤ 10 file code sản phẩm**).
- **CẤM** gom 10 phân khu vào 1 commit 30–70 file.
- **CẤM** nhồi thay đổi của Blog / Học phí / Zalo / Flashcards vào commit `fix(chat)` hoặc ngược lại.

### 2. Luôn tạo nhánh `autofix/<slug>` + mở Pull Request
- Mặc định push lên nhánh **`autofix/<slug>`** và mở PR theo mẫu [`.github/pull_request_template.md`](./.github/pull_request_template.md).
- Chỉ push thẳng `main` khi chủ sở hữu ghi rõ *"push thẳng main"*.

### 3. CẤM viết test giả kiểu `fs.readFileSync()` + regex soi chữ
- **CẤM** lấy `fs.readFileSync(...) + assert.match(...)` hoặc `workerSrc.slice(idx, idx + 450)` làm bài test chính cho logic Worker/API/UI (vừa **gãy trên Windows CRLF `\r\n`**, vừa **không bắt được lỗi HTTP 400 / 403 / 500 thật**).
- Bắt buộc viết **test hành vi chạy hàm thật** (`loadWorkerInstance` / `createLocalWorkerHarness` / import trực tiếp `*-worker.mjs`) kèm:
  - Mock PostgREST **nghiêm ngặt** (từ chối HTTP `400` nếu sai tên cột `select=`/`PATCH` hoặc dùng sai cú pháp JSONB `.cs.{...}`).
  - Ca biên (vượt trần dữ liệu, lỗi DB 500, thiếu Cookie/Authorization, quyền chéo 6 vai trò).
- Nếu bắt buộc phải đọc file nguồn trong test cũ: luôn `.replace(/\r\n/g, '\n')` trước khi cắt chuỗi/regex.

### 4. Kiểm tra schema Supabase THẬT trước khi viết `select=` / `PATCH` / bộ lọc JSONB
Trước khi sửa bất kỳ câu query PostgREST nào, **bắt buộc `grep` trong `supabase_schema.sql` và `supabase/migrations/*.sql`**.

| Bẫy từng làm sập production | Đúng chuẩn bắt buộc |
|---|---|
| `enrolled_classes.cs.{CODE}`, `assigned_classes.cs.{CODE}`, `aliases.cs.{...}` (**HTTP 400 `22P02`** vì đây là cột **`JSONB`**, không phải `text[]`!) | `.cs.${encodeURIComponent(JSON.stringify([code]))}` *(đã khóa bằng Gate #7)* |
| Ghi cột `ktn_orders.last_provisioning_error` (**HTTP 400 `42703`** không tồn tại) | Dùng **`last_sync_error`** *(đã khóa bằng Gate #7)* |
| Select `amount_vnd`, `final_amount`, `total_amount`, `price`, `duration_code`, `duration_months`, `paid_at` trên `ktn_orders` | Các cột thật: `order_id,student_email,student_name,course_id,course_name,amount,payment_status,approval_status,provisioning_status,approved_at,note,created_at,updated_at` |
| Giả định `ktn_class_tuition_plans.marked_fully_paid_at` đã có trên DB live (**HTTP 400 `42703`**) | Đọc/ghi fallback qua snapshot `TUITION_MARK_FULL_SNAP_*` (`__meta.markedFullyPaidAt`) cho tới khi migration chạy trên prod |
| Thu hẹp `select=` ở `ktn_orders` mà bỏ `note` hoặc `student_name` hoặc `course_name` | `grep` toàn bộ caller (`extractOrderMetaFromRow`, `resolveOrderCourseIds`) trước khi bỏ bất kỳ cột nào |

### 5. SQL migration KHÔNG tự chạy khi bấm "Phát hành 1 chạm"
- Workflow `KTN Watchdog 1-Tap Live Deploy` ([`scripts/run-watchdog-autofix.mjs`](./scripts/run-watchdog-autofix.mjs)) chỉ deploy **Cloudflare Worker + Web V2**.
- Mọi code dựa vào cột/index SQL mới **bắt buộc có fallback chạy được ngay trên DB hiện hành** VÀ ghi rõ đường dẫn file `supabase/migrations/*.sql` cần chạy tay trong PR/báo cáo.

### 6. Checklist 7 cái bẫy production hay tái diễn
1. **CORS header:** Thêm bất kỳ header `X-KTN-*` nào trong `apps/ktn-web-v2/src/services/api/ktnApiClient.ts` → **bắt buộc** thêm vào `CORS_HEADERS['Access-Control-Allow-Headers']` (hoặc `Access-Control-Expose-Headers`) trong `cloudflare-worker-sw-proxy.js` *(đã khóa bằng Gate #8)*.
2. **ACL kho tệp `homeworks/` & `session-proofs/`:** Tệp bài tập & ghi âm chấm bài của giáo viên cũng nằm trong `homeworks/<vendor>/<email_gv>/...` → **không được chặn `student` đọc tệp của nhân sự/giáo viên** (`isStaffMediaOwnerFolder`).
3. **HLS entitlement không được fail-open:** Khi request `/api/ktn/media/hls-key` hoặc `.m3u8` không có Cookie/Authorization, **không được `return { ok: true }`** — phải kiểm tra theo role `r` ký trong `?mt=` và verify quyền khóa học thật.
4. **PDF bản quyền:** Giữ `paintCanvasWatermarks` khắc thẳng lên `<canvas>` trong `ProtectedPdfModal.tsx` (dùng `watermarkLinesRef` để tránh re-render theo đồng hồ 30s — **không xóa** hàm vẽ watermark).
5. **Xuất Excel (`.xlsx`):** URL ký `?mt=` dài >350 ký tự → **cấm** dùng công thức `=HYPERLINK("...")` (Excel giới hạn 255 ký tự, báo `#VALUE!`). Bắt buộc dùng `<hyperlinks>` + `xl/worksheets/_rels/sheetN.xml.rels`.
6. **Dropdown trên Mobile (`390px`):** **Cấm** đặt popover `position: absolute` bên trong container có `overflow-x-auto` (CSS ép `overflow-y: auto` và cắt cụt danh sách). Dùng fixed bottom-sheet trên mobile (`sm:absolute`).
7. **Cô lập `roomId` phòng chat vs `classCode` metadata & đăng ký CI:** Hội thoại 1-1 `student:<email>` luôn kèm `classCode` của học viên → mọi hàm tìm/lọc phòng, avatar header, alias `readStateByRoom` và `enrichRoomsWithStats` **bắt buộc** khớp chính xác `roomId` trước, chỉ fallback theo `classCode` khi `type === 'class'` (dùng helper `findChatRoomByParam`, chuẩn hóa `direct:student:` → `student:`). Mọi thông báo lỗi phòng chat phải tách riêng `student:`/`course:`/`class:` (cấm lộ tiền tố kỹ thuật) và mọi test hồi quy mới phải được thêm vào `apps/ktn-web-v2/package.json` → `test:unit:ci`.

### 7. Đồng bộ 4 nơi phiên bản & `CHANGELOG.md`
Mỗi commit `feat`/`fix` phải tăng cùng 1 số `v3.x.y` tại **cả 4 chỗ** *(tự động chặn bởi Gate #6)*:
1. `package.json` (`"version": "3.x.y"`)
2. `cloudflare-worker-sw-proxy.js` (`'X-KTN-Worker-Version': 'ktn-prod-v3.x.y'`)
3. `apps/ktn-web-v2/src/lib/clientErrorReporter.ts` (`export const KTN_CLIENT_APP_VERSION = '3.x.y';`)
4. `CHANGELOG.md` (thêm mục mới lên đầu file)

### 8. Chạy ĐỦ 6 cổng kiểm tra & dán số liệu thật vào commit/PR
```bash
npm run check:worker
npm run check:security
npm run verify:flashcards
npm run typecheck
npm run test:unit:ci
npm run build
```
- **Không ghi `[LIVE]`** nếu chưa thực sự deploy.
- **Thân commit/PR bắt buộc có 4 mục:** `Nguyên nhân` · `Cách sửa` · `Đánh đổi / rủi ro` · `Kết quả 6 cổng kiểm tra (dán số test pass thật)`.
- **Không `git add -A`:** Chỉ stage đúng các file thuộc nhiệm vụ.
