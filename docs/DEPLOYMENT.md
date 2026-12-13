# Quy trình Build & Phát hành (Deployment Runbook)

## 1. Biến môi trường cần thiết

Tạo `.env` từ [`.env.example`](../.env.example) ở local, hoặc cài qua `wrangler secret put` cho Cloudflare Workers:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`
- `IZTEACH_ADMIN_EMAIL`, `IZTEACH_ADMIN_PASSWORD`
- `SESSION_HMAC_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`
- `VITE_ENABLE_THIEN_THU` *(để trống / `false` trên production để giữ dist gọn ~11 MB)*

## 2. Kiểm tra trước khi phát hành (Pre-Deploy Gate)

Chạy đầy đủ các bước sau tại thư mục gốc repo:

```bash
npm run check:worker
npm run typecheck
npm run test:unit
npm run build
npm run deploy:web:dry
```

Tiêu chí đạt:
- `typecheck` và toàn bộ Vitest pass 100%, exit code `0`.
- `deploy:web:dry` báo `0` lỗi ngân sách chunk (`< 500 KiB / chunk`).
- `sw.js` ở root khớp byte với `apps/ktn-web-v2/public/sw.js`.

## 3. Phát hành lên Production (`https://khongtunhi.com`)

### Bước A — Cập nhật Cloudflare Worker & Durable Objects
```bash
npx wrangler deploy
```

### Bước B — Phát hành Web V2 lên CloudFront & izTeach Custom Page (`/hoc`)
*(Bắt buộc cả biến môi trường xác nhận và cờ CLI để tránh ghi đè nhầm trang production)*

```powershell
$env:KTN_ALLOW_PROD_CUSTOM_PAGE_OVERWRITE = "true"
node deploy_ktn_react_v2_izteach.cjs --live --allow-prod-page-overwrite --tag v3.10.0
```

### Bước C — Phát hành Trang chủ chia tách (nếu có thay đổi `index.html`)
```bash
node deploy_homepage_split_demo_live.cjs --live
```

## 4. Xác minh sau phát hành (Post-Deploy Smoke Checks)

1. `GET https://khongtunhi.com/tu-van` -> HTTP `200`, header CSP chứa `https://ad.doubleclick.net`, danh mục gói hiển thị HSK 3 và VietQR.
2. `GET https://khongtunhi.com/hoc` -> HTTP `302` về CDN mới (`v3.10.0`) hoặc đọc manifest trả về tag khớp release.
3. Kiểm tra bundle `AdminWorkspace-*.js` trên live không chứa dữ liệu SĐT thật.
4. Nếu cần rollback khẩn cấp:
```bash
node deploy_ktn_react_v2_izteach.cjs --dry-run --rollback reports/ktn-three-way-reliability/v3-release-manifest.json
```
