# Nghiên cứu Nâng cấp Diễn đàn Hỏi đáp Bài học & Hệ thống Thi đua Giáo viên KTN

> **Ngày thực hiện:** 02/12/2026  
> **Phạm vi:** Trải nghiệm Diễn đàn Hỏi đáp theo từng bài học cho học viên đăng ký khóa học online (`LearningPage` + `LessonForumPanel`) và Hệ thống Thi đua, Chống gian lận, Kiểm duyệt, Chốt sổ tháng, Xuất bảng tính Excel cho Giáo viên & Quản lý (`TeacherForumInbox`, `TeacherHome`, `AdminWorkspace` -> `Thi đua Hỏi đáp`, `forum-competition-worker.mjs`).  
> **Mục tiêu:** Chuẩn hóa một bộ quy tắc tính điểm thi đua duy nhất giữa giao diện và máy chủ, tính chuẩn xác theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`, GMT+7), khóa chặt quyền diễn đàn theo trạng thái khóa học online còn hạn, triệt tiêu kẽ hở gian lận và cung cấp báo cáo đối soát 100% khớp Web cho Quản lý xét thưởng.

---

## 1. Benchmark Nền tảng Khóa học Online & Diễn đàn Hỏi đáp

### 1.1. Nền tảng EdTech tại Việt Nam (HOCMAI, Prep.vn, VUIHOC, Unica)

| Nền tảng | Mô hình Hỏi đáp theo Bài học | Cơ chế Cam kết Tốc độ & Học liệu | Kiểm soát Quyền Học viên | Bài học Rút ra cho KTN |
|---|---|---|---|---|
| **HOCMAI** | Mục thảo luận gắn ngay dưới từng video bài giảng để học sinh trao đổi và hỏi trợ giảng/giáo viên. | Kho bài giảng đồ sộ, nhưng do lượng học viên lớn nên phản hồi hỏi đáp thường không có đồng hồ cam kết rõ ràng. | Chỉ tài khoản đã đăng ký khóa học mới được gửi câu hỏi trong bài học thuộc khóa đó. | KTN cần giữ hỏi đáp gắn sát từng bài học nhưng phải có đồng hồ theo dõi tồn đọng (`> 2 giờ`, `> 12 giờ`) và nhắc tự động cho giáo viên để không bị "trôi câu hỏi". |
| **Prep.vn** | Đặt câu hỏi trực tiếp gắn bài học và bài tập, mentor/giáo viên chấm chữa chi tiết từng lỗi. | Nhấn mạnh **cam kết thời gian phản hồi** rõ ràng theo khung giờ làm việc và chuẩn chất lượng chấm chữa. | Phân quyền chặt theo gói luyện thi đang còn hiệu lực. | KTN áp dụng khung giờ làm việc chuẩn Việt Nam (`08:00–22:00` GMT+7) để tính thưởng phản hồi nhanh `< 2 giờ` công bằng cho cả câu hỏi ban đêm lẫn ban ngày. |
| **VUIHOC** | Tính năng "Hỏi bài & Chữa bài" tức thì ngay trên nền tảng, đi kèm kèm cặp sát sao với phụ huynh/học sinh nhỏ tuổi. | Phản hồi trực quan bằng hình ảnh/âm thanh/video ngắn giúp học sinh nhỏ tuổi dễ hiểu ngay. | Tách rõ học viên thuộc khóa học và tài khoản hết hạn. | KTN đặc thù dạy Tiếng Trung (trẻ em 4–18 tuổi và người đi làm 1:1) nên hỗ trợ đính kèm **video hướng dẫn** và **ghi âm đọc mẫu phát âm trực tiếp** ngay trong câu trả lời. |
| **Unica** | Khung hỏi đáp dưới mỗi bài giảng cho phép đặt câu hỏi và tìm câu hỏi cũ trước khi hỏi mới. | Giảng viên tự chủ trả lời, chưa có bảng thi đua hay kiểm soát thời gian phản hồi tập trung. | Gắn với từng khóa học đã mua. | KTN cần bổ sung bộ lọc nhanh ("Của em", "Chưa có trả lời", "Đã giải đáp") và cảnh báo rõ cho học viên hết hạn hoặc chưa đăng ký khóa học. |

### 1.2. Nền tảng Quốc tế (Udemy Q&A, Coursera Forums, Ed Discussion, Piazza)

| Nền tảng | Thực hành Tốt về Hỏi đáp Bài học | Cách Tổ chức Nội dung & Độ tin cậy | Áp dụng vào KTN V2 |
|---|---|---|---|
| **Udemy Q&A** | Gắn mốc thời gian video (`02:15`) trực tiếp vào câu hỏi; bấm vào mốc thời gian là tua ngay video tới đúng đoạn học viên thắc mắc. | Có bộ lọc theo bài giảng, tìm kiếm từ khóa và nhãn "Instructor" nổi bật trên phản hồi giảng viên. | KTN giữ nguyên nút **`Hỏi về đoạn này`** trên trình phát video HLS và nút tua thẳng tới mốc thời gian; bổ sung lọc **`Của em`** và bảo toàn riêng tư không lộ email học viên khác. |
| **Coursera Forums** | Phân quyền chặt theo trạng thái ghi danh (active enrollment vs expired/audit), học viên hết hạn không làm loãng hàng chờ hỗ trợ của giảng viên. | Ghim câu hỏi thường gặp, phân tách phản hồi đã được xác nhận giải quyết vấn đề. | KTN chia 3 trạng thái rõ ràng cho học viên: **Còn hạn** (hỏi/thảo luận đầy đủ), **Hết hạn** (chỉ xem lại câu cũ của mình + nhắc gia hạn), **Chưa đăng ký** (khóa truy cập + nút tư vấn). |
| **Ed Discussion / Piazza** | Huy hiệu xác nhận câu trả lời chuẩn từ người học/giảng viên (`Accepted Answer`), đồng hồ ưu tiên các câu chưa có phản hồi. | Đánh dấu trực quan trạng thái "Unanswered" giúp đội ngũ trợ giảng quét hàng chờ trong vài giây. | KTN đặt mặc định hộp thư giáo viên ở bộ lọc **Chưa trả lời**, phân biệt rõ nhãn màu: **Chờ giải đáp**, **Chờ hơn 2 giờ**, **Tồn hơn 12 giờ · Giải cứu**. |

---

## 2. Benchmark Hệ thống Thi đua, SLA & Chống Gian lận

Tham khảo mô hình danh tiếng & chống trục lợi của **Stack Overflow** và **Chegg / Online Tutoring Networks**:

| Cơ chế Chuẩn | Vấn đề nếu Thiếu (Rủi ro Gian lận) | Giải pháp Chuẩn Áp dụng tại KTN |
|---|---|---|
| **Giới hạn điểm trực tiếp mỗi ngày (Daily Cap)** | Giáo viên hoặc tài khoản bất thường có thể rải hàng loạt câu trả lời ngắn để cày điểm vượt trội trong 1 ngày. | Áp dụng trần **`50 điểm/ngày` (giờ Việt Nam)** cho nhóm điểm trả lời trực tiếp (`Trả lời đầu`, `Trả lời bổ sung`, `Phản hồi nhanh < 2h`, `Video`, `Ghi âm`, `Giải cứu > 12h`). Riêng điểm học viên ghi nhận chất lượng (`Hiểu bài +10đ`, `Hữu ích +2đ`) được bảo vệ bằng luật chống thông đồng riêng. |
| **Chống tự bầu chọn & chéo bầu chọn (Anti-Collusion)** | Giáo viên tự bấm "Hữu ích" hoặc hai giáo viên bấm qua lại cho nhau, hoặc tự bấm "Đã hiểu bài" để lấy `+10đ`. | Cấm tuyệt đối tự vote; **chỉ học viên đã đăng ký khóa học mới tạo điểm `+2đ` Hữu ích** (tối đa `3` lượt tính điểm/câu trả lời); chỉ **học viên chủ câu hỏi** (hoặc Quản lý) mới được bấm **"Câu trả lời giúp em hiểu bài" (`+10đ`)** và tối đa `1` lần/câu hỏi. |
| **Xác thực Video & Ghi âm thật trên kho KTN** | Gửi link giả (`https://example.com/a.mp4` hoặc `blob:`) để ăn thưởng `+5đ` video hoặc `+2đ` ghi âm. | Chỉ công nhận và cộng điểm khi đường dẫn thuộc tên miền lưu trữ hợp lệ của KTN (CloudFront/S3/Supabase nội bộ) và đúng định dạng video/âm thanh tải lên hoàn tất. |
| **Tự động nhả nhận trả lời (Claim TTL 60 phút)** | Giáo viên bấm **"Nhận trả lời"** để giữ chỗ nhưng quên trả lời, làm câu hỏi bị kẹt mãi không ai khác hỗ trợ. | Tự động đặt hạn giữ chỗ **60 phút**; quá 60 phút chưa trả lời thì tự động nhả về hàng chờ chung **`Chờ giải đáp`** để giáo viên khác hỗ trợ kịp thời. |
| **Tự động thu hồi điểm khi vi phạm (Audit & Revoke)** | Câu trả lời spam hoặc sai kiến thức bị Quản lý/Giáo viên ẩn đi nhưng điểm thưởng đã cộng vẫn còn nguyên trên Bảng xếp hạng. | Khi ẩn câu trả lời, hệ thống tự động tạo sự kiện khấu trừ (`answer_hidden_revoke`, idempotent theo mã câu trả lời) để trừ đúng toàn bộ điểm dương đã cộng cho câu trả lời đó. |
| **Khóa sổ cuối kỳ & Đối soát 100% Web – Excel** | Cộng điểm nhầm tháng do lệch múi giờ UTC, hoặc chỉnh tay làm lệch bảng thưởng sau khi đã chốt chi trả thưởng tháng. | Mọi bộ lọc tuần/tháng tính theo **giờ Việt Nam (GMT+7)**; Quản lý cấp cao có nút **Chốt sổ thi đua tháng** để đóng băng bảng xếp hạng xét thưởng và xuất file Excel 2 khối (Tổng hợp + Chi tiết sự kiện) khớp **100%** với giao diện Web. |

---

## 3. Kiểm toán Hiện trạng Diễn đàn KTN (Trước vs Sau Nâng cấp)

| Hạng mục kiểm toán | Hiện trạng Trước nâng cấp | Khoảng trống / Lỗi phát hiện | Kết quả Sau khi Hoàn thiện |
|---|---|---|---|
| **Quy tắc tính điểm giữa Giao diện & Backend** | Giao diện hiển thị `+5đ` trả lời đầu, `+3đ < 2h`, `+5đ` video, `+10đ` hiểu bài; nhưng Worker thực tế lại cộng `+1đ / +2đ / +3đ / +5đ / +2đ` và không có thưởng `< 2h`. | Giáo viên bị mất niềm tin khi thấy điểm hiển thị trên thông báo khác hẳn lời hứa trên màn hình hướng dẫn. | Chuẩn hóa 1 bảng quy tắc duy nhất qua `FORUM_COMPETITION_CONFIG`: `+5đ` trả lời đầu (`+2đ` bổ sung), `+3đ` phản hồi `< 2h` giờ làm việc VN, `+5đ` video, `+2đ` ghi âm mẫu, `+10đ` Học viên xác nhận Hiểu bài, `+2đ` Hữu ích, `+3đ` giải cứu `> 12h`. |
| **Múi giờ & Bộ lọc Tháng/Tuần trên BXH** | Endpoint `/api/ktn/forum/leaderboard` lọc `created_at.startsWith(month)` theo **giờ UTC**; các cột `answersCount`, `videoGuidesCount`, `acceptedAnswersCount` cộng **tích lũy toàn thời gian**. | Hoạt động từ `00:00–06:59` sáng ngày mùng 1 giờ VN bị tính nhầm sang tháng trước; xem tháng mới vẫn hiện số câu trả lời của các tháng cũ. | Tính toàn bộ tuần/tháng/ngày theo múi giờ **`Asia/Ho_Chi_Minh` (GMT+7)**; đồng bộ tất cả chỉ số phụ lẫn danh hiệu đúng theo kỳ đang chọn (`Tháng` / `Tuần` / `Tất cả`). |
| **Chống gian lận thi đua** | `daily_substantive_cap: 30` khai báo nhưng chưa kiểm tra; cho phép URL `https://` bất kỳ lấy điểm video; GV có thể tự/chéo vote; GV có thể gửi `markResolved` ngay khi trả lời; ẩn bài không trừ điểm. | Dễ phát sinh cày điểm ảo, giữ chỗ câu hỏi quá lâu không nhả, hoặc mất công bằng giữa các giáo viên. | Triển khai đủ 7 lớp bảo vệ: Trần `50đ/ngày` giờ VN, xác thực kho lưu trữ media KTN, chặn GV tự/chéo vote & accept, tự nhả nhận câu hỏi sau 60 phút, tự thu hồi điểm khi ẩn câu trả lời, khóa sửa điểm sau chốt sổ. |
| **Phân quyền Học viên khóa online** | Kiểm tra `canAccessChatRoom` mới kiểm tra học viên có tên trong danh sách khóa học hay không, chưa kiểm tra hạn sử dụng khóa học (`expiresAt` / `limitTime`). | Học viên đã hết hạn khóa online vẫn có thể gửi câu hỏi mới không giới hạn vào hàng chờ của giáo viên. | Chia 3 trạng thái rõ ràng: **Còn hạn** (đầy đủ), **Hết hạn** (chỉ xem lại câu hỏi & lời giải cũ của chính mình + nút tư vấn gia hạn), **Chưa đăng ký** (khóa truy cập + nút tư vấn đăng ký). |
| **Ghi âm phát âm & Tự động nhắc tồn đọng** | Giáo viên mới tải tệp âm thanh rời; chưa có ghi âm trực tiếp trong ô trả lời; chưa có cron nhắc câu hỏi tồn `> 2h` / `> 12h`. | Khó sửa phát âm tiếng Trung nhanh cho học viên; câu hỏi tồn lâu dễ bị bỏ sót ngoài giờ dạy trực tiếp. | Tích hợp nút **Ghi âm mẫu (+2đ)** trực tiếp cho giáo viên; bổ sung cron 5 phút tự nhả câu quá hạn 60 phút và gửi nhắc câu hỏi tồn `> 2h` / `> 12h` (trong khung `08:00–22:00` giờ VN, chống gửi trùng). |
| **Quản trị Thi đua & Xuất Excel** | Tab `Giáo viên` của Quản lý chỉ có *Danh sách giáo viên* và *Chấm công tháng*; chưa có nơi xem BXH thi đua, kiểm duyệt tập trung, chốt sổ hay xuất Excel. | Quản lý phải mở từng hồ sơ giáo viên để xem điểm, không kiểm soát được kỳ thưởng tháng hoặc đối soát từng sự kiện cộng/trừ điểm. | Xây dựng tab **`Thi đua Hỏi đáp`** (3 góc nhìn: Bảng xếp hạng, Kiểm duyệt câu hỏi, Nhật ký điểm), có **Chốt sổ thi đua tháng** (vinh danh Top 3) và **Tải bảng tính Excel** 2 khối khớp **100%** với Web. |

---

## 4. Kiến trúc Quy tắc Chuẩn hóa Đã Triển khai

### 4.1. Bảng Điểm Thi đua Chuẩn Duy nhất

| Hạng mục | Điểm | Điều kiện & Giới hạn Chống Gian lận |
|---|---|---|
| **Trả lời đầu tiên cho câu hỏi** | **`+5đ`** | Chưa có câu trả lời nào của giáo viên trước đó; nội dung `≥ 15` ký tự hoặc có video/ghi âm/tệp hợp lệ. |
| **Trả lời bổ sung chất lượng** | **`+2đ`** | Câu hỏi đã có giáo viên khác trả lời; mỗi giáo viên chỉ nhận tối đa 1 lần điểm trả lời trên 1 câu hỏi. |
| **Phản hồi nhanh (`< 2 giờ` làm việc VN)** | **`+3đ`** | Tính cho câu trả lời đầu tiên của giáo viên trong vòng `≤ 120` phút thuộc khung `08:00–22:00` giờ Việt Nam. |
| **Video hướng dẫn thật** | **`+5đ`** | Video `≤ 100 MB` tải lên kho lưu trữ KTN; tối đa 1 lần/giáo viên/câu hỏi. |
| **Ghi âm đọc mẫu phát âm thật** | **`+2đ`** | Âm thanh `≤ 20 MB` tải lên kho lưu trữ KTN (hoặc thu trực tiếp); tối đa 1 lần/giáo viên/câu hỏi. |
| **Giải cứu câu hỏi tồn `> 12 giờ`** | **`+3đ`** | Câu hỏi tồn thực tế `> 12 giờ` chưa có giáo viên trả lời; không cộng trùng với thưởng `< 2 giờ`. |
| **Học viên xác nhận "Hiểu bài"** | **`+10đ`** | Chỉ học viên chủ câu hỏi (hoặc Quản lý) bấm xác nhận; tối đa 1 câu trả lời/câu hỏi. |
| **Học viên bấm "Hữu ích"** | **`+2đ`** | Chỉ học viên khác tác giả câu trả lời bấm; tối đa `3` lượt tính điểm/câu trả lời. |
| **Trần điểm trả lời trực tiếp / ngày** | **`50đ / ngày`** | Tính theo ngày Việt Nam (`GMT+7`) cho nhóm điểm trả lời trực tiếp để chống cày điểm hàng loạt. |

### 4.2. Chuẩn Xuất Bảng tính Excel Thi đua
- Định dạng tệp `.csv` chuẩn **UTF-8 BOM (`\uFEFF`) + CRLF (`\r\n`)** để Excel Windows mở thẳng không lỗi font tiếng Việt.
- Bảo vệ chống tiêm công thức (`=`, `+`, `-`, `@`, `\t`, `\r`) trên mọi cột văn bản.
- Ô số đếm (`Tổng điểm`, `Trả lời đầu`, `Nhanh <2h`, `Video`, `Ghi âm`, `Hiểu bài`, `Hữu ích`, `Giải cứu`, `Điều chỉnh/Thu hồi`) xuất ở dạng **số nguyên thuần** để dùng ngay hàm `SUM()`.
- Gồm đủ **2 khối**: **Khối 1 — Bảng Tổng hợp Thi đua theo Giáo viên** và **Khối 2 — Chi tiết Nhật ký Cộng/Trừ Điểm**, khớp **100%** với dữ liệu hiển thị trên Web và giữ nguyên trạng thái đã chốt sổ nếu tháng đã khóa.
