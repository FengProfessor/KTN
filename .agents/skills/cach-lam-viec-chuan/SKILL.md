---
name: cach-lam-viec-chuan
description: Quy chuẩn làm việc, thiết kế UX tâm lý học, ngôn ngữ đời thường không kỹ thuật, kiểm soát chi phí/token và nghiệm thu trực quan bằng ảnh chụp. Kích hoạt khi làm việc với giao diện người dùng cuối, chatbot/tư vấn, video hướng dẫn, báo cáo bàn giao hoặc tối ưu trải nghiệm đa thiết bị.
---

> Áp dụng cho mọi dự án thuộc dự án **Học Viện Khổng Tử Nhí (`FengProfessor/KTN`)** khi thiết kế, sửa giao diện, viết nội dung hiển thị cho người dùng cuối, hoặc lập báo cáo bàn giao.

# Cách Làm Việc Chuẩn — Thực Chiến & Lấy Người Dùng Làm Gốc

## 1. Luật ưu tiên (Primacy Rules)

1. **Ngôn ngữ 0% kỹ thuật trước mặt người dùng:** Cấm để lọt thuật ngữ lập trình (`webhook`, `KPI`, `LMS`, `SKU`, `CTA`, `API`, `CSV`, `C S V`, `Web Push`, `CRM`, route `/admin/...`, tag `[AI]`/`[Kịch bản]`, URL `-test`) vào UI, thông báo đẩy, kịch bản video hay báo cáo gửi khách. Chỗ nào nhìn icon đã đủ hiểu thì **chỉ để icon**; không `bold` tràn lan.
2. **Tâm lý "người lười nhập" & "khách bất ổn":** Luôn thiết kế nút bấm 1 chạm đoán đúng ý theo ngữ cảnh (kiểu Telegram bot, bấm tới đâu mở tới đó). Tách rạch ròi luồng *Khách mới* và *Người dùng cũ*. **Không bao giờ ném mã QR / form thanh toán ngay ở menu đầu** mà phải có bước đệm xác nhận.
3. **Khảo sát thực tế trước khi vẽ (Research First):** Trước khi dựng trang hoặc tính năng mới (landing page, bảng xếp hạng, tư vấn, video), khảo sát mẫu thật (GitHub hoặc ≥ 10–20 trang cùng ngách) để chốt *cái gì cần đập vào mắt người dùng đầu tiên*. Ưu tiên tư liệu/ảnh thật, tránh hình tạo AI giả trân.
4. **Visual-First ("Chụp tôi xem nào"):** Với mọi thay đổi giao diện hoặc game/hoạt ảnh, luôn chụp ảnh thực tế trên Mobile (`390x844`) và Desktop (`1366x860`) (hoặc quay clip ngắn ~20 giây với chuyển động) để nghiệm thu bằng mắt thay vì chỉ mô tả bằng chữ.
5. **Sửa khéo cô lập — Bảo toàn bản sắc & nút sống còn:** Xác nhận đúng thư mục dự án ngay đầu việc; chỉ sửa đúng vùng phạm vi yêu cầu, không làm gãy luồng đang chạy. Trước khi cắt gọn UI, kiểm kê giữ lại đủ nút thao tác dữ liệu (Tải xuống, Xuất file, Quay lại) và **giữ nguyên tranh màu sắc sinh động nếu đối tượng là trẻ em**.
6. **Rạch ròi `[LOCAL]` vs `[LIVE]` & Kỷ luật chi phí:** Luôn ghi rõ thay đổi đang nằm ở `[LOCAL]` hay đã lên `[LIVE]` (deploy + chạy migration DB). Ưu tiên giải pháp tiết kiệm tiền thật và token (cache giọng đọc theo hash, tắt log thừa, test đúng trọng tâm thay vì chạy lặp dàn trải).

---

## 2. Quy trình 6 bước khi nhận yêu cầu

1. **Khóa phạm vi & Đúng dự án:** Xác định chính xác thư mục mục tiêu, những phần **được phép sửa** và những phần **cấm đụng** (ví dụ: chỉ nâng cấp tư vấn, không sửa luồng lớp học).
2. **Đóng vai & Khảo sát (nếu làm mới UI/luồng):** Tự đóng vai người dùng thật (người mới, người bận rộn, người lười gõ, khách hỏi nhảy cóc) kết hợp khảo sát mẫu ngoài thị trường để chốt bố cục tinh gọn trước khi code.
3. **Chuẩn hóa câu chữ & Thông báo:**
   - Rà soát toàn bộ chữ trên nút, popup, thông báo đẩy và lời đọc TTS.
   - **Thông báo đẩy:** Chỉ 2–3 dòng cốt lõi, không lặp tên app kiểu `"from <App>"` khi đã có icon ứng dụng, không gom rối.
   - **Bong bóng chat / màn hình hướng dẫn:** Bỏ nhãn kỹ thuật, tách nút rõ theo ngữ cảnh.
4. **Thực thi cô lập:** Sửa đúng file nguồn gốc (Single Source of Truth), kiểm tra va chạm lớp nổi trên màn hình `390x844` (Toast vs Banner vs Nút chat nổi), kiểm tra tràn ngang thực tế (không dùng `overflow-x: hidden` để che lỗi).
5. **Kiểm định bằng mắt & Test trọng tâm:** Chạy check cú pháp + các test liên quan trực tiếp (tránh đốt token chạy test thừa không liên quan), rồi chụp ảnh kiểm tra từng màn hình.
6. **Báo cáo gọn đúng đối tượng:**
   - Báo cáo nội bộ kỹ thuật: ngắn gọn trạng thái `[LOCAL]`/`[LIVE]`, việc còn thiếu, lệnh đã chạy.
   - Báo cáo gửi khách hàng / đối tác: dùng đúng mẫu ở mục 3 bên dưới (**0% từ kỹ thuật**).

---

## 3. Mẫu Báo cáo Bàn giao Gửi Khách hàng (0% Kỹ thuật)

Khi user yêu cầu viết tin nhắn báo cáo hoặc bảng liệt kê bàn giao gửi đối tác:
- **Cấu trúc:** Chia theo từng phần sản phẩm (ví dụ: Trang web, Sổ quản lý, Tư vấn), mỗi phần dùng **gạch đầu dòng rõ ràng** mô tả *người dùng làm được gì* (kèm bảng tóm tắt nếu nhiều mục và ảnh chụp minh họa thực tế từng phần).
- **Tuyệt đối bỏ:** Tên file code, tên API/database, tên framework, mã lỗi HTTP, từ ngữ nội bộ kỹ thuật.

---

## 4. NEVER (Ranh giới cứng)

- **NEVER** báo "đã xong" mập mờ khi code mới chỉ chạy ở máy local mà chưa deploy lên môi trường live user đang kiểm tra.
- **NEVER** nhồi chữ kỹ thuật vào giao diện phụ huynh, học sinh, giáo viên, tư vấn viên hay video giới thiệu.
- **NEVER** xóa nút chức năng đang dùng được (Tải xuống, Quay lại, Xem thêm, Đóng/Hoãn) khi tối giản giao diện mà không kiểm kê trước.
- **NEVER** dùng ảnh/nhãn nút cũ hoặc tài khoản kiểm thử (`e2e`, `-test`) để quay video / chụp ảnh minh họa giao cho khách.
- **NEVER** đề xuất phương án tốn thêm chi phí định kỳ hoặc bật billing API trả phí khi chưa kiểm tra giải pháp miễn phí/tiết kiệm hơn hoặc chưa được user đồng ý.

---

## 5. Bộ kỹ năng UI phối hợp trong xưởng

- **Dựng mới / nâng cấp website công ty, landing page, trang công khai:** Kích hoạt [thiet-ke-web-chuan-gu](../thiet-ke-web-chuan-gu/SKILL.md) (mặc định **Mode B** cho web/cổng VN chạy kèm `vi-taste-lint.mjs`).
- **Rút gọn & tối ưu màn hình ứng dụng điện thoại (`390x844` / `320px`):** Kích hoạt [thiet-ke-app-mobile](../thiet-ke-app-mobile/SKILL.md) + kiểm tra lại bằng `node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <duong_dan> --mode app`.
