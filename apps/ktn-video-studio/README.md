# KTN Video Studio — Hệ thống Tự động Tạo Video Hướng dẫn & Kịch bản Tư vấn

Hệ thống dựng video tự động bằng code cho **Học Viện Khổng Tử Nhí (KTN)**, kết hợp **Remotion + Playwright + Edge-TTS (Microsoft Neural Tiếng Việt) + `@fontsource/be-vietnam-pro` + FFmpeg**.

## Đặc điểm kỹ thuật
- **Tuyệt đối không "font AI":** Đóng gói cục bộ font tiếng Việt thật (`Be Vietnam Pro` & `JetBrains Mono`) qua `@fontsource`, render bằng Chromium ở chuẩn Full HD `1920×1080 · 30fps · H.264 yuv420p`.
- **100% giao diện thực tế:** Playwright tự khởi chạy `ktn-web-v2` cục bộ (không chạm dữ liệu production), chụp giao diện thật HiDPI và tự đo tọa độ chính xác từng nút (`Bật TB máy`, `Nhận ca`, `Tạo đơn VietQR`, `Thêm / Cập nhật`, `Cảnh báo AI`, `Xuất CSV`).
- **Âm thanh tiếng Việt 2 giọng tự nhiên:** `vi-VN-HoaiMyNeural` (Giảng viên / Tư vấn viên / Bot) & `vi-VN-NamMinhNeural` (Phụ huynh / Khách hàng), chuẩn hóa `-16 LUFS` bằng FFmpeg `loudnorm`, tự tính số khung hình từng cảnh khớp từng mili-giây.

## Lệnh sử dụng

```powershell
# Mở trình xem trước trực quan từng frame trên trình duyệt
npm run studio

# Chạy toàn bộ quy trình 1 chạm: Chụp UI -> Tạo giọng đọc -> Render 3 MP4 -> Kiểm định
npm run build:all

# Chạy từng bước độc lập
npm run capture          # Chụp 10 màn hình thật từ ktn-web-v2 & xuất src/data/captures.json
npm run audio            # Tạo giọng đọc tiếng Việt (có cache SHA-256) & xuất src/data/audio-manifest.json
npm run render:advisor   # Xuất 01_Huong_Dan_Su_Dung_Tu_Van_Vien_KTN.mp4
npm run render:manager   # Xuất 02_Huong_Dan_Quan_Tri_Cho_Quan_Ly_KTN.mp4
npm run render:scenarios # Xuất 03_Kich_Ban_Tu_Van_Chuan_Thuc_Chien_KTN.mp4
npm run verify           # Kiểm định codec, độ phân giải, âm lượng & xuất khung hình QA
npm run typecheck        # Kiểm tra TypeScript strict
```

## Video đầu ra (`../../docs/videos/`)
1. `01_Huong_Dan_Su_Dung_Tu_Van_Vien_KTN.mp4` — Hướng dẫn sử dụng chi tiết cho Tư vấn viên (`advisor`).
2. `02_Huong_Dan_Quan_Tri_Cho_Quan_Ly_KTN.mp4` — Hướng dẫn quản trị, phân quyền 30 giây, Cảnh báo AI & Báo cáo cho Quản lý (`admin`).
3. `03_Kich_Ban_Tu_Van_Chuan_Thuc_Chien_KTN.mp4` — Bộ 6 kịch bản tư vấn chuẩn thực chiến 2 giọng đọc (đồng bộ bảng giá 23/11/2026).

## Chỉnh sửa nội dung khi cập nhật bảng giá / kịch bản
Chỉ cần chỉnh sửa file `src/data/video-scripts.json` rồi chạy `npm run audio && npm run render:all && npm run verify`. Hệ thống chỉ tổng hợp lại các câu thoại thay đổi nhờ cơ chế cache SHA-256 trong `.cache/audio/`.
