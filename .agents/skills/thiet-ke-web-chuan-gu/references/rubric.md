> Áp dụng khi nghiệm thu, tự đánh giá hoặc Reviewer chấm điểm chất lượng một website / landing page trước khi giao cho khách.

# Rubric — Nghiệm thu Web & Landing Page (Thang 100)

| Tiêu chí | Trọng số | Đạt chuẩn (Pass) | Không đạt (Fail) |
|---|---|---|---|
| **1. Bản sắc thương hiệu & Đúng ngành** | 20đ | Phân loại đúng 1 trong 6 ngành; màu/font thống nhất từ `brand-kit` hoặc `dealer`; ảnh thật đúng ngữ cảnh; không dính màu tím AI mặc định. | Trộn màu/nút lộn xộn; nhồi hiệu ứng 3D/shader vào web giáo dục/dịch vụ/cửa hàng truyền thống. |
| **2. Nội dung thật & 0% AI Slop / Kỹ thuật** | 20đ | Dựa trên Fact Sheet; tiêu đề đầu trang nêu rõ sản phẩm + đối tượng + 1 sự thật cứng; nút có động từ cụ thể; 0% từ kỹ thuật & văn mẫu AI. | Sáo rỗng ("giải pháp toàn diện", "nâng tầm..."); bịa số liệu/đánh giá; nút "Tìm hiểu thêm"; lộ `API/KPI/CRM/Lorem ipsum`. |
| **3. Bố cục nhất quán & Vệ sinh giao diện** | 20đ | 1 hệ thẻ, tối đa 2 lớp khung lồng; khoảng trống thoáng; không caption thừa dưới ảnh; không mờ hiện giật cục khi cuộn; độ tương phản `>= 4.5:1`. | Thẻ lồng 3–4 lớp; chữ nhạt khó đọc; thiếu khoảng thở; lỗi `href="#"` hoặc thiếu `alt` ảnh. |
| **4. Đa thiết bị (`1440 / 768 / 390 / 320`)** | 20đ | `scrollWidth <= clientWidth` trên cả 4 kích thước; nút cao `>= 44px` và cách nhau `>= 8px`; header di động gọn (tối đa 1 nút chính); lớp nổi không đè nhau. | Tràn ngang ở `390px` hoặc `320px`; giấu lỗi bằng `overflow-x: hidden`; header mobile gãy hàng. |
| **5. Hiệu năng & Tiếp cận (A11y)** | 10đ | Thứ tự heading đúng (`h1 -> h2 -> h3`); ảnh tối ưu kích thước & có kích thước rõ; hỗ trợ điều hướng bàn phím & `prefers-reduced-motion`. | Nhảy bậc heading; ảnh nặng không nén gây giật khung; điều khiển không có tên truy cập. |
| **6. Kiểm định Gate & Ảnh chụp thực tế** | 10đ | `vi-taste-lint.mjs` đạt `GATE: PASS` (cùng `gate.mjs` nếu ở Mode A); đã kiểm tra trực tiếp bằng mắt qua ảnh chụp Desktop + Mobile. | Bỏ qua bước chạy linter hoặc chưa xem ảnh chụp thực tế sau lần sửa cuối. |

## Ngưỡng thông qua (Gate)

- **Tổng điểm >= 90/100** và **không có điểm liệt ở bất kỳ mục nào dưới đây**:
  1. `vi-taste-lint.mjs` phải trả về **`GATE: PASS`** (mã thoát `0`).
  2. Nếu chạy **Mode A**: `gate.mjs` của `design-taste-frontend` phải trả về `GATE: PASS` (hoặc có `waiver` hợp lệ giải trình rõ).
  3. **0 lỗi tràn ngang** tại cả `390x844` và `320px`, xác nhận bằng ảnh chụp thực tế sau lần chỉnh sửa cuối cùng.
