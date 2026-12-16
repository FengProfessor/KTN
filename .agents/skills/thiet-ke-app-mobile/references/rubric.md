> Áp dụng khi kiểm tra và chấm điểm chất lượng giao diện ứng dụng điện thoại trước khi bàn giao.

# Rubric — Nghiệm thu Ứng dụng Điện thoại (Thang 100)

| Tiêu chí | Trọng số | Đạt chuẩn (Pass) | Không đạt (Fail) |
|---|---|---|---|
| **1. Nút tự hiểu & Ít chữ (Minimal Copy)** | 25đ | Nhãn nút 1–3 từ kèm icon rõ nghĩa; không còn đoạn văn giải thích thừa dưới tiêu đề/nút. | Còn các đoạn hướng dẫn dài dòng lặp lại ý nghĩa của nút bấm. |
| **2. Vừa khít màn hình `390x844` & `320px` (Mobile Fit)** | 25đ | Không tràn ngang (`scrollWidth <= clientWidth`) ở cả `390px` và `320px`; không dùng `overflow-x: hidden` che lỗi; Header gọn; tương phản chữ `>= 4.5:1`. | Tràn ngang ở `390px`/`320px`, vỡ hàng nút bấm, chữ nhạt hoặc Header chiếm quá 1/3 màn hình. |
| **3. Bảo toàn Logic & Hợp đồng DOM** | 30đ | 100% tính năng, luồng trạng thái, API và bài test tự động E2E chạy PASS. | Gãy sự kiện click, thiếu ID phần tử, hoặc rớt bất kỳ bài test nào. |
| **4. Tốc độ thao tác (Thumb-Zone UX)** | 20đ | Các thao tác chính (Học bài, Thu âm, Nộp bài, Chấm điểm, Nhắn tin) thực hiện trong 1–2 chạm; nút cao `>=38px` và cách nhau tối thiểu `8px`. | Phải cuộn qua nhiều đoạn chữ mới tới nút bấm hoặc nút quá nhỏ/dính sát nhau dễ bấm nhầm. |

## Ngưỡng thông qua (Gate)

- **Tổng điểm ≥ 90/100** và **Tiêu chí 3 (Logic & DOM) bắt buộc đạt 30/30**.
- Bất kỳ lỗi tràn màn hình ngang trên khung nhìn `390x844` hoặc rớt bài kiểm thử E2E đều tính là **FAIL** và phải sửa ngay trước khi báo cáo.
