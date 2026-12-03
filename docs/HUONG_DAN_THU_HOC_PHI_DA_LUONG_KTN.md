# Hướng dẫn Vận hành Thu Học phí & Nhắc phí Đa luồng KTN

> **Phạm vi:** 3 vai trò **Quản lý (`admin`) → Giáo viên (`teacher`) → Học sinh / Phụ huynh (`student`)**  
> **Nguyên tắc an toàn:** Các lớp **chưa cài hạn thu phí** sẽ không tự hiện thông báo làm phiền học sinh. Khi Quản lý bấm **"Báo lớp đã thu đủ"**, toàn bộ nhắc phí của lớp đó tự động tắt ngay lập tức.

---

## 1. Luồng 1 — Quản lý / Chủ trung tâm (`admin`)

1. **Tự động nổi lớp cần chú ý trên Tổng quan & Danh sách lớp:**
   - Mở **Tổng quan** → nếu có lớp sắp đến hạn hoặc quá hạn, dải cảnh báo nhẹ hiện ngay phía trên *"Việc cần xử lý"*.
   - Mở **Lớp học** → hệ thống mặc định bật **`Ưu tiên sắp đến hạn`**:
     - Lớp **Quá hạn / Sắp đến hạn** tự động **nhảy lên đầu danh sách** kèm viền nổi nhẹ và nhãn số HS chưa đóng + số tiền còn thiếu.
     - Lớp đã hoàn tất hiện nhãn xanh **`Đã thu đủ`**.
     - Có thể lọc riêng ở ô trạng thái: **`Thu phí: Sắp hạn / Quá hạn`** hoặc **`Thu phí: Đã thu đủ`**.
2. **Cài đặt kỳ thu & Báo lớp đã thu đủ:**
   - Bấm nút **`Thu phí`** trên dòng của từng lớp:
     - Nếu cả lớp đã đóng xong: bấm **`Báo lớp đã thu đủ`** → lớp chuyển xanh lá, tắt toàn bộ nhắc phí cho cả học sinh và giáo viên.
     - Nếu theo dõi từng học viên: điền **Tên kỳ thu**, **Mức học phí mặc định**, **Hạn đóng phí**, **Số ngày nhắc trước** (mặc định 5 ngày), chọn chế độ hiện trên app HS (**Nhắc nhẹ + Pop-up ngày hạn** hoặc **Chèn hộp thoại sớm <=2 ngày**), rồi bấm **`Lưu kỳ thu`**.
     - Với từng học viên: bấm **`Đã đóng`** khi nhận được tiền (hệ thống tự gửi thông báo cảm ơn cho học sinh), hoặc bấm **`Sửa`** để ghi nhận đóng 1 phần / dời hạn riêng / miễn giảm, hoặc bấm **`Nhắc HS`** / **`Nhắc tất cả HS đến hạn`** (có thể tích kèm báo giáo viên lớp).
     - Khi sang tháng/kỳ mới: bấm **`+ Mở kỳ thu mới`** để đặt lại trạng thái cho chu kỳ tiếp theo.

---

## 2. Luồng 2 — Giáo viên (`teacher`)

- Trên **Lịch dạy (Trang chủ)**, nếu lớp phụ trách có học viên sắp/quá hạn, nút cảnh báo nhẹ hiện ở góc trên.
- Trong **Bảng lớp học**, giáo viên nhìn nhanh trạng thái từng học viên (`Đã đóng`, `Còn X ngày`, `Quá hạn`) và bấm **`Học phí`** để:
  1. Bấm **`Nhắc nhẹ app`** gửi thông báo trong ứng dụng + Web Push cho phụ huynh/học sinh.
  2. Bấm **`Mẫu Zalo`** để sao chép sẵn tin nhắn lịch sự kèm số tiền, hạn đóng và cú pháp chuyển khoản gửi qua nhóm/inbox Zalo phụ huynh.
  3. Khi phụ huynh gửi ảnh chuyển khoản cho giáo viên: bấm **`Báo Quản lý`** nhập ghi chú để đẩy thông báo sang Quản lý đối soát & chốt **`Đã đóng`**.
  *(Giáo viên chỉ xem và nhắc nhẹ, không tự đánh dấu đã thu tiền để giữ chặt kỷ luật tài chính).*

---

## 3. Luồng 3 — Học sinh / Phụ huynh (`student`)

- **Gần đến hạn (trong vòng số ngày cảnh báo):** Đầu trang hiện thanh nhắc nhẹ gọn gàng, bấm **`Xem thông tin đóng phí`** để xem chi tiết.
- **Đúng ngày hạn hoặc quá hạn (chưa đóng):** Khi học sinh mở app / vào học, hộp thoại nhắc đóng học phí tự động chèn lên với:
  - Tên lớp, kỳ thu, hạn đóng, số tiền còn lại.
  - Mã **VietQR** (khi đã cấu hình tài khoản ngân hàng) + thông tin chuyển khoản (`KTN HP <MÃ LỚP> <MÃ HS>`).
  - Nút **`Tôi đã chuyển khoản — Báo Quản lý`** để báo trung tâm kiểm tra ngay, nút **`Nhắn GV`**, và nút **`Để sau, vào học tiếp`** (trừ khi Quản lý bật khóa xác nhận khi quá hạn).
- **Nhắc tự động mỗi ngày (Cron 10:00 giờ Việt Nam):** Tự động nhắc học sinh đúng mốc báo trước, trước hạn 1 ngày, ngày hạn, và định kỳ khi quá hạn; đồng thời báo nhẹ giáo viên lớp và gửi 1 bản tóm tắt trong ngày cho Quản lý nếu có lớp cần chú ý.
