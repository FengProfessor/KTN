# Quy chuẩn đóng góp mã nguồn (Contributing Guide)

## 1. Quy tắc Git & Nhánh làm việc

- **`main`**: Nhánh ổn định sẵn sàng phát hành production, gắn tag theo chuẩn SemVer (`v3.x.y`).
- **Branch làm việc**: Sử dụng prefix rõ ràng (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
- **Không bao giờ dùng `git push --force` lên `main`** và không commit trực tiếp file nhị phân nặng (`.pdf`, `.mp4`, `.zip`, `.xlsx`, ảnh screenshot debug) hay `.env`.

## 2. Quy chuẩn cấu trúc

- **Worker Edge**: Mỗi nghiệp vụ mới tạo thành `<domain>-worker.mjs` độc lập tại root và export pure helpers để test được bằng Vitest Node environment hoặc `node:test`.
- **Frontend (`apps/ktn-web-v2`)**: Chia tính năng theo `src/features/<domain>/`, ưu tiên tách modal/drawer nặng ra chunk riêng (`admin-drawers`) và tuyệt đối không hardcode PII/SĐT thật trong dữ liệu mẫu hoặc unit test.
- **Database**: Mọi thay đổi schema thêm file SQL mới có ngày tháng trong `supabase/migrations/YYYYMMDD_<mo_ta>.sql`, bắt buộc cấu hình RLS an toàn.

## 3. Checklist trước khi mở Pull Request

```bash
npm run check:worker
npm run typecheck
npm run test:unit
npm run build
npm run test:static
```

Tất cả thay đổi phải vượt qua cả 2 workflow trên GitHub Actions (`CI Quality Gate` và `Flashcards Quality Gate`) trước khi merge.
