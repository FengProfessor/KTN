## Nguyên nhân
<!-- Lỗi/yêu cầu gì, xảy ra ở vai trò nào (Quản lý / Giáo viên / Học viên / Tư vấn) -->

## Cách sửa
<!-- Tóm tắt thay đổi chính, file nào -->

## Đánh đổi / rủi ro
- Có thêm trần/giới hạn dữ liệu? Ngưỡng bao nhiêu, client có được báo (`truncated`) không:
- Có thu hẹp `select=` / bỏ trường dữ liệu? Liệt kê cột bị bỏ và nơi đã kiểm tra:

## Kiểm tra (dán kết quả thật)
- [ ] `npm run check:worker`
- [ ] `npm run check:security`
- [ ] `npm run typecheck`
- [ ] `npm run test:unit:ci` — số test pass: 
- [ ] `npm run build`
- [ ] Test mới có ca vượt trần / ca biên

## Phát hành
- [ ] Đã tăng phiên bản `v3.x.y` + thêm dòng `CHANGELOG.md`
- Trạng thái: `[LOCAL]` (chưa deploy) / `[LIVE]` (đã deploy + đã kiểm chứng)
