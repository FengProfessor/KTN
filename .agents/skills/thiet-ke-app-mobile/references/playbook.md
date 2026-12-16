> Mục đích: Quy trình 6 bước rút gọn và tối ưu ứng dụng trên điện thoại (gọn giao diện, ít chữ, nút tự hiểu, giữ nguyên logic).

# Playbook — Thiết kế & Rút gọn Ứng dụng Điện thoại

## Quy trình 6 bước

| Bước | Tên bước | Hành động cốt lõi | Đầu ra kiểm chứng |
|---|---|---|---|
| **1** | **Khảo sát Hợp đồng Logic (DOM & State Audit)** | Liệt kê toàn bộ `id`, selector, hàm `window.*`, cấu trúc DOM con và chuỗi text mà JS/Test kiểm tra. | Danh sách neo DOM bất khả xâm phạm. |
| **2** | **Cắt tỉa Chữ thừa (Copy Pruning)** | Xóa/ẩn các đoạn `<p>`, `<small>` giải thích dài dòng; rút gọn tiêu đề và nhãn nút còn 1–4 từ. | Giảm ≥40% lượng chữ tĩnh trên màn hình. |
| **3** | **Chuẩn hóa Nút tự hiểu (Action-First Controls)** | Chuyển nhóm thao tác thành nút có `Icon + Động từ ngắn` + Badge trạng thái ngay trên nút/thẻ. | Nhìn nút hiểu ngay hành động, không cần đọc chú thích. |
| **4** | **Bố cục Khung nhìn Điện thoại (`390x844`)** | Gom Header + Thanh điều hướng gọn trong 1–2 hàng (`padding: 8px–12px`); chia lưới nút 2 cột hoặc cuộn ngang gọn. | Không tràn ngang (`scrollWidth <= clientWidth`), thấy ngay nội dung chính. |
| **5** | **Kiểm tra Logic & Luồng Trạng thái** | Kiểm tra luồng: Mở trang → Chọn mục → Thao tác (Xem/Thu âm/Tải tệp/Chấm/Duyệt/Nhắn tin) → Báo lỗi/Thành công. | Mọi nút phản hồi tức thì, khóa chống bấm đúp khi đang gửi. |
| **6** | **Chạy Linter, Test & Chụp nghiệm thu** | Chạy `node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <target> --mode app`, chạy toàn bộ test E2E và chụp ảnh màn hình `390x844`, `320px` (kiểm biên) + `1366x860`. | Linter PASS + PASS 100% test + ảnh đối chiếu trực quan. |

## Nguyên tắc bảo toàn khi sửa App đang chạy

1. **Rút gọn hiển thị nhưng giữ neo DOM:**
   - Nếu một phần tử chứa chuỗi bắt buộc cho logic/test hoặc JS cập nhật động (`innerText`/`innerHTML`), giữ nguyên `id` và chỉ rút gọn văn bản tĩnh hoặc thu gọn `padding/margin/font-size`.
   - Nếu đoạn mô tả thuần trang trí không gắn với logic nhưng có `id`, giữ thẻ cùng `id` và đặt nội dung ngắn gọn hoặc `display: none` qua CSS khi rỗng.
2. **Nếu có bước build từ template:**
   - Luôn sửa tại file nguồn (ví dụ template gốc), sau đó chạy script build để sinh file đích. Không sửa tay file đích dễ bị ghi đè.
3. **Log vận hành:**
   - Mọi script kiểm tra bố cục hoặc trạng thái trên console dùng prefix `[MobileApp]`.

## NEVER

- NEVER rút gọn làm mất trạng thái phản hồi lỗi (ví dụ nút `Gửi lại` hoặc thông báo lỗi ngắn khi mất mạng).
- NEVER dùng popup/modal chồng chéo trên điện thoại khi có thể hiển thị gọn ngay trên thẻ (inline state).
- NEVER bỏ qua bước kiểm tra thực tế trên khung nhìn `390x844`.
