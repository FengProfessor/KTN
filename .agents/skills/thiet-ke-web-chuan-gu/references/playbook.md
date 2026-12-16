> Mục đích: Quy trình 7 bước thiết kế website / landing page chuẩn gu thẩm mỹ, không mang dáng vẻ "AI làm đại trà" và đạt chuẩn chuyển đổi thực tế.

# Playbook — Quy trình 7 bước Thiết kế Web & Landing Page

| Bước | Tên bước | Hành động cốt lõi | Đầu ra bắt buộc |
|---|---|---|---|
| **1** | **Khóa phạm vi, Mode & Ngành** | Xác định thư mục dự án, vùng được sửa/cấm đụng, chọn **Mode A** (Showcase/Quốc tế) hay **Mode B** (Thương mại VN/Blog/Portal), và chốt 1 trong 6 ngành (`software`, `gaming`, `tech`, `product`, `service`, `place`). | Dòng định danh ngành + Mode trên đầu kế hoạch. |
| **2** | **Lập Fact Sheet & Voice Card** | Trích 100% dữ kiện thật từ brief và `AGENTS.md` (bán gì, cho ai, khác biệt gì, giá thật, địa chỉ/hotline, giới hạn thật) + chốt giọng văn riêng để trang này không giống trang ngành khác. | Bảng sự thật (Fact Sheet) + thẻ giọng văn (Voice Card). |
| **3** | **Khóa hệ màu, chữ & bố cục (Deal)** | **Có brand-kit khách:** chạy `start.mjs brand` hoặc lấy đúng token từ `AGENTS.md`. **Chưa có:** dùng `start.mjs deal` + `deal.mjs` (lưu history ngoài thư mục dự án nếu chỉ test) để tránh lặp mẫu giữa các dự án. | Bộ token màu/font/bo góc duy nhất + danh sách các khối màn hình. |
| **4** | **Dựng khung & Copy sạch** | Viết copy trước theo Fact Sheet: tiêu đề lớn nêu rõ *sản phẩm + đối tượng*, có **1 con số/sự thật cứng** ngay màn hình đầu, nút hành động dạng `Động từ + Đối tượng` (cấm `"Tìm hiểu thêm"`). Dùng ảnh thật ưu tiên trước ảnh dựng. | Mã HTML/CSS/Component sạch, 1 hệ thẻ, tối đa 2 lớp khung lồng. |
| **5** | **Chạy Linter & Cổng kiểm định** | **Mode A & Mode B:** chạy `node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <target> --mode landing`. **Mode A:** chạy thêm `copy-lint.mjs`, `consistency.mjs`, `perf.mjs` và `gate.mjs`. | `GATE: PASS` không còn lỗi `FAIL`. |
| **6** | **Kiểm tra đa thiết bị bằng mắt** | Chụp ảnh thực tế qua trình duyệt tại `1440x900`, `768x1024`, `390x844` và kiểm tra biên `320px`. Xác nhận `scrollWidth <= clientWidth`, độ tương phản dễ đọc, không đè lớp nổi (toast/chat/menu). | Bộ ảnh nghiệm thu không tràn ngang, không vỡ bố cục. |
| **7** | **Báo cáo bàn giao trung thực** | Tách rõ trạng thái `[LOCAL]` hay `[LIVE]`, liệt kê các ảnh thật/nội dung thật khách hàng cần cung cấp bổ sung (nếu có dùng ảnh tạm hợp lệ), và đính kèm kết quả Gate. | Báo cáo gọn, đúng đối tượng người nhận. |

## Quy tắc viết tiêu đề & màn hình đầu tiên (Above the Fold)

1. **Trả lời đủ 3 câu trong 3 giây đầu:** Đây là gì? Dành cho ai / ở đâu? Bước tiếp theo bấm vào đâu?
2. **Tối đa 2 nút hành động** ở khu vực mở đầu (`1` nút chính rõ động từ + tối đa `1` nút phụ nhẹ).
3. **Trên điện thoại (`<= 640px`):** Thanh đầu trang chỉ giữ logo/tên gọn + **1 nút hành động chính** (tránh nhét 2–3 nút gây tràn ngang `390px`). Các đường dẫn phụ đưa xuống chân trang hoặc ngăn kéo menu.

## Checklist trước khi chuyển sang bước kiểm định

- [ ] Đã xóa sạch toàn bộ từ kỹ thuật (`API`, `KPI`, `CTA`, `LMS`, `CRM`, `webhook`) và văn mẫu AI?
- [ ] Mọi ảnh đều có `alt` mô tả tự nhiên, đúng tỷ lệ khung (không kéo méo, không phóng to ảnh vỡ hạt)?
- [ ] Không đặt caption giải thích thừa ("Ảnh minh họa dưới đây là...") dưới mỗi tấm hình?
- [ ] Mọi đường dẫn thật, biểu mẫu đều kiểm tra được luồng gửi/báo lỗi rõ ràng?
