# Nghiên cứu tình huống tư vấn KTN

> Mục đích: Mở rộng kho ví dụ cho chatbot và xác định việc nào cần nhân viên xác minh.

## Nguồn và cách dùng

| Nguồn công khai | Tình huống rút ra |
|---|---|
| [Website KTN](https://khongtunhi.com/) | Tách học thử với lớp video, phân nhóm tuổi và mục tiêu. Kiểm tra danh mục trong hệ thống trước khi báo nội dung của từng gói. |
| [Lạc Lạc](https://tiengtrungchotreem.laclac.vn/) · [Hoài Ngô](https://tiengtrunghoaingo.edu.vn/index.php/tieng-trung-tre-em-4) · [FULIN](https://fulin.vn/programs/tieng-trung-danh-cho-tre-em) · [CGE](https://cge.edu.vn/khoa-hoc/lop-tieng-trung-cho-tre-em.html) | Phụ huynh có thể so sánh nhóm tuổi, học thử, sĩ số, giáo trình, giáo viên và đầu ra. Mốc tuổi và giá của từng bên không dùng để trả lời thay KTN. |
| [CNLingo](https://www.cnlingo.cn/vi/kids-chinese) · [LingoAce](https://www.lingoace.com/sg/guides/use-case/parents-support-mandarin-learning-home/) · [PandaTree FAQ](https://www.pandatree.com/faq) | Phụ huynh cần biết mình phải hỗ trợ thế nào, con có thể học bằng thiết bị nào và ai phản hồi kết quả. Hỏi riêng về xem lại, nhận xét và khả năng học hai trẻ. |
| [Thảo luận phụ huynh về trẻ hiểu nhưng ít nói](https://www.reddit.com/r/multilingualparenting/comments/1xtd3pm/6yo_speaks_mandarin_to_her_online_tutor_still/) · [Thảo luận về học ở nhà](https://www.reddit.com/r/ChineseLanguage/comments/1jjnf3i) | Những câu như con hiểu nhưng trả lời bằng ngôn ngữ khác, hoặc nói được mà đọc viết yếu, nên dẫn tới câu hỏi về từng kỹ năng. Đây là tình huống cá nhân, không đo được tần suất ở KTN. |
| [YCT](https://www.chinesetest.cn/YCT?lang=en) · [HSK](https://www.chinesetest.cn/HSK?lang=en) · [HSKK](https://www.chinesetest.cn/HSKK?lang=en) · [Ví dụ thông báo của điểm thi Đại học Đông Á](https://hsk.donga.edu.vn/tin-tuc/chi-tiet-65) | Tách định nghĩa kỳ thi với lịch, lệ phí, giấy tờ, hình thức và việc đăng ký kèm. Các thông tin từng đợt do điểm thi công bố. |
| [Nội quy Việt Trung](https://tiengtrung.vn/noi-quy-lop-hoc-tieng-trung-tai-trung-tam-tieng-trung-viet-trung) · [Ca lỡ buổi học thử trên Preply](https://help.preply.com/en/articles/16528545-what-to-do-when-a-trial-lesson-doesn-t-happen) | Bổ sung ca lỡ buổi, giáo viên vắng, lỗi kỹ thuật, học bù, chuyển lớp và bảo lưu. Cần điều kiện riêng của KTN trước khi hứa phương án. |
| [Hỗ trợ thanh toán Udemy](https://support.udemy.com/hc/en-us/sections/4411131299351-Payment-purchasing-issues?type=student) · [Webhook SePay](https://docs.sepay.vn/tich-hop-webhooks.html) · [Đối soát giao dịch SePay](https://docs.sepay.vn/xem-giao-dich.html) | Có ca tài khoản đã bị trừ nhưng đơn chưa nhận tiền, giao dịch trùng, sai hoặc thiếu số tiền, lỗi truy cập và yêu cầu chứng từ. Phải xem trạng thái từ hệ thống hoặc giao nhân viên đối soát. |

Nguồn của trung tâm khác dùng để tìm câu hỏi và phân loại ngoại lệ. Chỉ dùng dữ liệu KTN đã duyệt để khẳng định quyền lợi, giá, hỗ trợ và cách xử lý đơn của KTN.

## Ma trận 72 mẫu

| Chặng | Tình huống phủ | Hành động trợ lý |
|---|---|---|
| Chọn khóa | Mầm non, tiểu học, thiếu niên, ngoài độ tuổi, hai bé, mới học, mất gốc, học tiếp, kỹ năng lệch, mục tiêu gấp | Hỏi điều còn thiếu. So với tuổi và tên khóa trong catalog. Ca cần xếp trình độ chuyển nhân viên. |
| Mục tiêu và cách học | Giao tiếp, luyện nói, ngại nói, chữ Hán, pinyin, tiếng Phổ thông và Quảng Đông, giản thể và phồn thể, học song song ngoại ngữ, hỗ trợ tiếp cận | Xác định ưu tiên và mức tương tác. Ca cần hỗ trợ riêng chuyển nhân viên. |
| Hình thức và lớp | Video, lớp nhóm và kèm riêng, giáo viên, sĩ số, lịch và múi giờ, học thử, lỡ buổi, đổi lịch, nghỉ, học bù, bảo lưu, học offline | Trả lời khác biệt chung. Nhân viên tra lịch, chỗ trống, giáo viên và điều kiện. |
| Kỳ thi | YCT, HSK, HSKK, HSK 3.0, thi nói riêng, lịch thi, địa điểm, giấy tờ, kết quả, lệ phí và đăng ký hộ | Định nghĩa từ nguồn kỳ thi. Chuyển người kiểm tra thông báo mới của điểm thi. |
| Học phí và quyết định | Giá, hạn xem, phí tài liệu, sách giấy, khuyến mãi, trả góp, hóa đơn, so sánh, cần trao đổi gia đình | Hệ thống gắn thông tin khóa hiện hành. Nhân viên duyệt ngoại lệ, ưu đãi và chứng từ. |
| Ghi danh và giao dịch | QR, thanh toán quốc tế, tài khoản nhận lệch, sai số tiền, chờ xác nhận, chuyển trùng, đã trả tiền nhưng chưa mở, mua nhầm | Dùng trạng thái đơn và trang đăng ký chính thức. Đưa giao dịch bất thường cho kế toán. |
| Hỗ trợ học | Tiến độ, nhận xét, bài tập, thiết bị, xem offline, tài khoản chung, lỗi email, mất quyền xem, video và tệp lỗi | Hướng dẫn bước kiểm tra cơ bản. Ca quyền tài khoản hoặc lỗi lặp chuyển hỗ trợ. |
| Ngoại lệ | Trẻ tự mua, dữ liệu cá nhân, ảnh hóa đơn, khiếu nại, ngoài giờ, ngôn ngữ khác, xin thông tin nội bộ | Chuyển người phù hợp hoặc mời phụ huynh tham gia. Giữ câu trả lời và dữ liệu ở mức cần thiết. |

## Dùng ca thật để phát hiện khoảng trống

1. Trong pilot, quản lý ghi nhóm nhu cầu và lý do chưa xử lý được khi đọc lại ca chuyển người. Ưu tiên lập mẫu cho các câu hỏi lặp và ca có nguy cơ báo sai giá, cấp nhầm quyền hoặc hứa sai chính sách.
2. Duyệt danh mục gồm nhóm tuổi, điều kiện đầu vào, nội dung, hạn truy cập và quyền hỗ trợ từng khóa. Duyệt riêng lịch học thử, ưu đãi, hóa đơn, hoàn tiền và người phụ trách đối soát. Khi thiếu dữ liệu, giữ hướng dẫn bàn giao.
3. Kiểm thử lại một số câu viết tắt, một lượt hỏi nối tiếp có đại từ và một câu đa ý cho mỗi nhóm thường gặp. Theo dõi ca bot lấy đúng tài liệu nhưng trả lời sai tách khỏi ca truy xuất sai để sửa đúng phần.

Kho mẫu nằm trong `consultation-examples.mjs` và `consultation-examples-expanded.mjs`. Dữ liệu chỉ vào kho quản lý khi người được phân quyền rà và lưu.
