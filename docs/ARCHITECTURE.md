# Kiến trúc hệ thống KTN (System Architecture)

Tài liệu này mô tả thiết kế kỹ thuật thực tế đang vận hành trên `https://khongtunhi.com`.

## 1. Luồng yêu cầu qua Edge BFF (`Cloudflare Workers`)

Toàn bộ API `/api/ktn/*`, `/tu-van`, `/sw.js`, `/manifest.json` đi qua entrypoint [`consultation-worker-entry.mjs`](../consultation-worker-entry.mjs) và lõi điều phối [`cloudflare-worker-sw-proxy.js`](../cloudflare-worker-sw-proxy.js), tách thành các domain module độc lập:

| Module | Trách nhiệm chính |
|---|---|
| [`consultation-worker.mjs`](../consultation-worker.mjs), [`consultation-page.mjs`](../consultation-page.mjs) | Bot tư vấn `/tu-van`, catalog lộ trình (YCT, HSK 3), đối soát VietQR thủ công & CRM |
| [`attendance-worker.mjs`](../attendance-worker.mjs), [`teacher-attendance-worker.mjs`](../teacher-attendance-worker.mjs) | Điểm danh lớp học, thống kê chuyên cần và đồng bộ thông báo phụ huynh |
| [`tuition-worker.mjs`](../tuition-worker.mjs) | Đề xuất học phí, phê duyệt 2 cấp và theo dõi công nợ |
| [`forum-competition-worker.mjs`](../forum-competition-worker.mjs) | Diễn đàn bài tập công khai & bảng xếp hạng thi đua |
| [`blog-worker.mjs`](../blog-worker.mjs), [`blog-public-page.mjs`](../blog-public-page.mjs), [`blog-html-engine.mjs`](../blog-html-engine.mjs) | CMS Blog Pro, short-link tracking, redirects & SEO SSR |
| [`r2-media-worker.mjs`](../r2-media-worker.mjs) | Upload media streaming thẳng `ReadableStream` lên Cloudflare R2 cho file `> 4 MiB` (tránh tràn 128 MiB Worker RAM) |
| [`dlp-maintenance-worker.mjs`](../dlp-maintenance-worker.mjs) | Cron hàng ngày (`0 3 * * *`) dọn key tạm hết hạn trong `ktn_dlp_alerts` theo TTL từng prefix, bảo vệ tuyệt đối config hệ thống |
| [`arena-worker.mjs`](../arena-worker.mjs), [`arena-match-do.mjs`](../arena-match-do.mjs) | WebSocket Arena đối kháng realtime trên Durable Object `KtnArenaMatchDO` kèm `alarm()` tự giải phóng storage (30 phút phòng mở / 10 phút sau kết thúc) |

## 2. Cơ chế xác thực & Phân quyền 4 vai trò (RBAC)

1. **Session Token**: Ký HMAC-SHA256 phía Edge, lưu kèm metadata vai trò và phân cấp quản trị (`senior` vs `ops`).
2. **2-Tier Admin Separation**:
   - `senior_admin`: Toàn quyền tài chính, phê duyệt đề xuất, cấu hình giá, đồng bộ izTeach, và **Tư vấn khách hàng (#1)**.
   - `ops_manager`: Điều hành học vụ, xếp lớp, **Tư vấn khách hàng (#1)**, bị chặn các API tài chính nhạy cảm cấp hệ thống.
3. **Revocation**: Hỗ trợ thu hồi phiên tức thì thông qua danh sách thu hồi `AUTH_REVOKED_*` kiểm tra tại Worker.

## 3. Chiến lược đóng gói Web V2 (`apps/ktn-web-v2/vite.config.ts`)

- **Code-splitting theo nghiệp vụ**: Tách riêng `vendor-react`, `app-core`, `admin-drawers`, `blog-studio`, `blog-editor`, `radicals-214`, `games-ui` để giữ mọi JS chunk `< 500 KiB`.
- **Pilot Feature Gating**: Các phân hệ thử nghiệm nặng (`thien-thu` 3D sử dụng Three.js/GLB và `story-2d`) được giữ nguyên mã nguồn phát triển nhưng stub/prune tự động khi build production (`VITE_ENABLE_THIEN_THU !== 'true'`), giảm tổng dung lượng `dist/` từ ~106 MB xuống ~11 MB.
- **CDN Media**: Video hướng dẫn học viên (`student-intro-*.mp4`) ưu tiên phát từ CloudFront CDN trên môi trường production.

## 4. Chiến lược kiểm thử (Testing Pyramid)

1. **Syntax & Static Safety**: `node --check` toàn bộ `.mjs`/`.cjs`/`.js` + `static_safety.test.mjs` bảo vệ tách biệt V1 `/custom-page/so-lien-lac` và chặn rò rỉ `.env`.
2. **Unit & Component Tests (`Vitest` + `Testing Library`)**: Kiểm thử RBAC 2 cấp, bộ lọc CSV không PII, R2 streaming, DO `alarm()`, DLP TTL, giao diện CRM & Games.
3. **In-Memory PostgreSQL E2E (`PGlite`)**: 4 tầng (`tier1..4`) mô phỏng dữ liệu Supabase thật mà không cần mạng hay ghi nhầm lên DB production (`ALLOW_PRODUCTION_WRITE_TESTS=false`).
