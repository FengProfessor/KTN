# Quy chuẩn đóng góp mã nguồn (Contributing Guide)

> Agent AI (Gemini Web / Antigravity Cloud / Desktop) đọc **[`GEMINI.md`](./GEMINI.md)** và **[`AGENTS.md`](./AGENTS.md)** trước khi sửa bất kỳ file nào.

## 1. Quy tắc Git & Nhánh làm việc

- **`main`**: Nhánh ổn định sẵn sàng phát hành production, gắn tag theo chuẩn SemVer (`v3.x.y`).
- **Branch làm việc**: Sử dụng prefix rõ ràng (`autofix/...`, `feat/...`, `fix/...`, `docs/...`, `chore/...`). Ưu tiên mở Pull Request theo `.github/pull_request_template.md` thay vì push thẳng `main`.
- **Phạm vi nhỏ & gọn**: Tối đa 1–2 đầu việc liên quan mỗi PR (khuyến nghị `≤ 10` file sản phẩm). Không gom nhiều phân khu không liên quan vào 1 commit lớn.
- **Không bao giờ dùng `git push --force` lên `main`**, **KHÔNG `git add -A`**, và không commit `.env` hay file nhị phân nặng (`.pdf`, `.mp4`, `.zip`, `.xlsx`, ảnh screenshot debug).

## 2. Quy chuẩn cấu trúc & kiểm tra schema

- **Worker Edge**: Mỗi nghiệp vụ mới tạo thành `<domain>-worker.mjs` độc lập tại root và export pure helpers để test được bằng Vitest Node environment.
- **Frontend (`apps/ktn-web-v2`)**: Chia tính năng theo `src/features/<domain>/`, ưu tiên tách modal/drawer nặng ra chunk riêng và tuyệt đối không hardcode PII/SĐT thật trong dữ liệu mẫu hoặc unit test.
- **Database**: Mọi thay đổi schema thêm file SQL mới có ngày tháng trong `supabase/migrations/YYYYMMDD_<mo_ta>.sql`, bắt buộc cấu hình RLS an toàn. Luôn kiểm tra tên cột & kiểu dữ liệu thật (`enrolled_classes`, `assigned_classes`, `aliases` là `JSONB` → dùng `.cs.["..."]`, không dùng `.cs.{...}`; `ktn_orders` dùng `last_sync_error`).
- **Phát hành 1 chạm KHÔNG tự chạy SQL migration** — code phụ thuộc cột mới phải có fallback chạy ngay trên DB hiện hành.

## 3. Đồng bộ phiên bản (4 nơi bắt buộc)

Mỗi PR `feat`/`fix` tăng đồng bộ `v3.x.y` tại:
1. `package.json`
2. `cloudflare-worker-sw-proxy.js` (`X-KTN-Worker-Version`)
3. `apps/ktn-web-v2/src/lib/clientErrorReporter.ts` (`KTN_CLIENT_APP_VERSION`)
4. `CHANGELOG.md`

## 4. Checklist 6 cổng trước khi mở Pull Request

```bash
npm run check:worker
npm run check:security
npm run verify:flashcards
npm run typecheck
npm run test:unit:ci
npm run build
```

Tất cả thay đổi phải viết **test hành vi chạy code thật** (cấm chỉ dùng `fs.readFileSync` + regex) và vượt qua cả 2 workflow trên GitHub Actions (`CI Quality Gate` và `Flashcards Quality Gate`) trước khi merge.
