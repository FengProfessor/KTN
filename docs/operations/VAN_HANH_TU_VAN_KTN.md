# Vận hành hộp thư tư vấn KTN

> Mục đích: Ghi nhận toàn bộ tư vấn mới trên web và Fanpage, kiểm tra chất lượng và theo dõi học phí.

## Pilot web

- Chạy migration trên Supabase KTN. Đặt `KTN_CONSULTATIONS_ENABLED=true`, `KTN_CONSULTATION_MODE=web`, khóa phiên riêng và Supabase publishable key cho Worker. Kiểm tra tuyến `/tu-van`, `/tu-van/nhan-vien` và API cùng origin.
- Tạo ba tài khoản Supabase Auth đã xác nhận email. Quản lý cấp quyền tại **Tư vấn → Dữ liệu chatbot → Tư vấn viên**. Gửi link `/tu-van` cho nhóm pilot trước khi xuất bản CTA.
- Khách gửi tin trên web. Tư vấn viên nhận hoặc được giao ca, trả lời, ghi chú, đặt hẹn và đóng ca. Quản lý xem lịch sử, chỉ số theo người và xuất CSV. Nhập ví dụ đã ẩn danh để chuẩn bị kịch bản.
- Messenger, bot tự trả lời, AI gắn cờ và tự động thanh toán chỉ chạy khi cấu hình `KTN_CONSULTATION_MODE=full` và hoàn thành phần kết nối bên dưới.

## Dùng hội thoại cũ để chuẩn bị chatbot

1. Trung tâm chọn 20–30 cuộc tư vấn đại diện cho ba nhân viên trên Zalo và Fanpage. Ưu tiên ca đã mua, ca từ chối, ca hỏi giá và ca cần gặp người thật. Tiếp tục xử lý các cuộc Zalo đang mở theo cách hiện tại.
2. Sao chép phần cần nghiên cứu vào tài liệu nội bộ. Xóa tên, thông tin nhận dạng học sinh, email, số điện thoại, địa chỉ, mã giao dịch và liên kết cá nhân. Loại bỏ tệp đính kèm và ảnh chụp màn hình trước khi đưa ví dụ lên hệ thống.
3. Rút cặp câu hỏi và cách tư vấn. Ghi lại trình tự hỏi tuổi, trình độ, mục tiêu, cách chọn khóa, cách xử lý do dự và lúc nên bàn giao. Thay học phí, thời hạn và ưu đãi cũ bằng dữ liệu trung tâm đang áp dụng.
4. Quản lý kiểm tra và dán ví dụ vào **Tư vấn → Dữ liệu chatbot**. Ví dụ có định dạng `[{"question":"Con mới bắt đầu nên học gì?","answer":"Hỏi độ tuổi và mục tiêu trước khi đề xuất khóa."}]`. Lưu chính sách và khai báo từng mã khóa kèm thời hạn như `mã-khóa:1m`. Các ví dụ là dữ liệu tham chiếu khi bot trả lời. Hội thoại mới có thể được chọn lại và duyệt để cập nhật bộ ví dụ.
5. Giữ lại vài ca riêng để kiểm tra cách hỏi, báo giá, bàn giao và từ chối ưu đãi ngoài chính sách trước khi bật bot.

### Bộ mẫu nghiên cứu ban đầu

Trong **Tư vấn → Dữ liệu chatbot**, chọn **Nạp mẫu để rà soát** để bổ sung bộ 72 tình huống vào bản nháp. Quản lý rà câu trả lời rồi bấm **Lưu dữ liệu**. Kho chứa tối đa 120 mục sau khi chạy migration `20261115_ktn_consultation_example_capacity.sql`. Khi bot hoạt động, Worker chọn tối đa 4 ví dụ từ kho đã lưu, dựa vào câu hỏi hiện tại và hai câu gần nhất của phụ huynh. Tìm kiếm hỗ trợ tiếng Việt có dấu, không dấu và một số cách viết tắt. Giá và thời hạn hiển thị lấy từ danh mục đang bán.

| Nhu cầu giả định từ nguồn công khai | Điều cần làm trong tư vấn |
|---|---|
| Phụ huynh phân vân độ tuổi, trình độ và chứng chỉ | Hỏi điều còn thiếu trước khi đề xuất. Phân biệt mục tiêu giao tiếp và kỳ thi YCT/HSK. |
| Phụ huynh lo con khó tập trung, ngại nói hoặc cần sửa phát âm | Làm rõ mức độ phụ huynh có thể kèm và mức tương tác cần thiết. Phân biệt khả năng của video với lớp có giáo viên. |
| Phụ huynh cần biết tổng chi phí, hạn xem và hỗ trợ sau mua | Lấy thông tin theo đúng khóa. Chuyển người thật khi thiếu chính sách hoặc có ngoại lệ thanh toán. |

Các tình huống là mẫu tổng hợp. Cần dùng ca thật đã ẩn danh để kiểm chứng tần suất và bổ sung cách tư vấn riêng của KTN. Tài liệu của trung tâm khác chỉ dùng để tìm nhóm câu hỏi. [KTN](https://khongtunhi.com/) · [YCT](https://www.chinesetest.cn/YCT?lang=en) · [HSK](https://www.chinesetest.cn/HSK?lang=en) · [Cẩm nang phụ huynh CNLingo](https://www.cnlingo.cn/vi/kids-chinese)

Xem [nghiên cứu và ma trận tình huống](../specs/NGHIEN_CUU_TU_VAN_KTN.md) để rà phạm vi trước khi bật bot.

## Tài khoản và kết nối đầy đủ

| Hạng mục | Thiết lập |
|---|---|
| Dữ liệu | Chạy migration `20261114_ktn_consultations.sql` trên Supabase KTN trước khi bật chức năng. Kiểm tra cơ chế provisioning izTeach hiện tại và backup DB. |
| Người dùng | Tạo ba người dùng đã xác nhận email trong Supabase Auth. Quản lý đăng nhập KTN như hiện tại và cấp quyền theo email tại **Tư vấn → Dữ liệu chatbot**. Trang riêng cho nhân viên là `/tu-van/nhan-vien`. Tư vấn viên được chia ca theo vòng giữa các tài khoản được bật. |
| Worker | Khai báo các biến ở `.env.example` bằng Cloudflare Secrets và cấu hình. `KTN_CONSULTATION_AUTH_KEY` dùng Supabase publishable key. `KTN_CONSULTATION_SECRET` dùng chuỗi ngẫu nhiên riêng. Worker cần phục vụ `/tu-van*` và `/api/ktn/consultations/*` cùng origin website. |
| Messenger | Đặt webhook tại `/api/ktn/consultations/meta`, đăng ký `messages` và `message_echoes`, cấu hình Page token, App ID, App Secret, verify token và Graph version đang được Meta hỗ trợ. Dùng hộp thư KTN để lưu tên người trả lời. |
| SePay | Tạo webhook JSON sự kiện tiền vào đến `/api/ktn/consultations/sepay`, chọn API Key và bật retry khi lỗi HTTP. Số tài khoản hoặc cấu hình VA phải khớp trường `accountNumber` từ webhook thực tế. Bật **Mở thanh toán VietQR** trong **Dữ liệu chatbot** khi bắt đầu pilot. |
| Email và AI | Xác minh địa chỉ gửi trên Resend. Dùng tài khoản thử để kiểm tra email nhận khóa và hướng dẫn đăng nhập. Đặt model Gemini cùng các API key, phân cách key bằng dấu phẩy. |
| Bật tính năng | Đặt `KTN_CONSULTATIONS_ENABLED=true` sau khi migration và Worker sẵn sàng. Xuất bản bản React có mục Tư vấn. Khi pilot đạt, cập nhật gói trang chủ và chuyển các mục tư vấn công khai sang `/tu-van`. |

## Nghiệm thu trước khi chuyển khách

- Mở hộp thư bằng một quản lý và ba tư vấn viên. Thử chia ca, nhận ca đồng thời, phân lại, ghi chú, hẹn lại, truy báo cáo xuống hội thoại và kiểm tra quyền đọc.
- Khởi tạo cuộc web và Fanpage từ tài khoản thử. Kiểm tra bàn giao cho người thật, tin gửi hai chiều, tin ngoài cửa sổ 24 giờ và đối chiếu giá với cấu hình KTN.
- Tạo đơn giá trị nhỏ từ mỗi kênh. Kiểm tra xác thực webhook, thanh toán lệch số tiền, gửi lại cùng giao dịch, thử cấp quyền sau lỗi, đăng nhập đúng khóa và nhận email. Với tiền đã vào nhưng chưa thể khớp mã đơn, kế toán đối soát trên SePay rồi xử lý theo quy trình đơn hàng KTN.
- Chạy tải trên môi trường thử trước khi cam kết công suất. Xác nhận thời hạn lưu hội thoại và ai được xuất báo cáo với trung tâm.

Nếu cần tạm ngưng bot, bỏ chọn **Bật chatbot**. Nếu cần ngừng tạo đơn mới, bỏ chọn **Mở thanh toán VietQR**. Webhook tiếp tục xử lý giao dịch cho đơn đã tạo. Khi cần tắt cả tính năng, khôi phục CTA trang chủ trước khi tắt cờ Worker.
