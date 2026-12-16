> Áp dụng khi thiết kế mới hoặc rút gọn ứng dụng web/mobile theo chuẩn Mobile-First, tối giản chữ, ưu tiên nút bấm tự giải nghĩa và bảo toàn logic nghiệp vụ.

# Mobile App Designer — Core v0.2

## Luật ưu tiên (Primacy Rules)

1. **Nút bấm tự giải nghĩa (Self-Explanatory Actions):** Mọi tác vụ chính thể hiện bằng `Icon + Nhãn động từ ngắn (1–3 từ)` hoặc trạng thái trực quan. Bỏ các đoạn văn giải thích cách bấm nút.
2. **Không gian màn hình dọc (`390x844` + biên nhỏ `320px`):** Thông tin quan trọng nhất và nút hành động chính (Primary CTA) nằm ngay trong màn hình đầu tiên (Above the fold), không tràn ngang (`scrollWidth <= clientWidth`) ở cả `390px` lẫn `320px`. Không dùng `overflow-x: hidden` trên `html/body` để giấu lỗi tràn khung.
3. **Tối giản chữ (Zero-Bloat Copy):** Xóa subtitle rườm rà, đoạn văn chào hỏi dài, hướng dẫn nhiều bước lặp lại nội dung của nút. Giữ lại: Tiêu đề ngắn, Badge trạng thái, Số liệu/Điểm số và Nút thao tác.
4. **Bảo toàn tuyệt đối Hợp đồng Logic & DOM (Contract Integrity):** Khi rút gọn giao diện hiện có, giữ nguyên 100% `id`, `data-*`, tên hàm sự kiện (`onclick`, `onchange`), cấu trúc con DOM được script đọc và chuỗi trạng thái phục vụ kiểm thử.
5. **Phản hồi trạng thái tức thì (State Driven UI & Tactile Feel):** Mỗi nút phải phản hồi ngay khi chạm (`:active`, `touch-action: manipulation`), giữ chuyển động ngắt được theo chuẩn `./fluid-interaction.md` và phản ánh rõ 4 trạng thái bằng nhãn ngắn + màu sắc: `Sẵn sàng` → `Đang xử lý...` → `Thành công (✓)` / `Lỗi (Gửi lại)`.
6. **Phân tầng Lớp nổi & Vùng chạm an toàn:** Trên màn hình `390x844`, tách rõ tọa độ/vị trí giữa Thông báo nổi (Toast), Thanh nhắc cài App và Nút hỗ trợ nổi để không bao giờ che khuất hoặc khóa thao tác lẫn nhau; khoảng cách giữa 2 nút bấm liền kề tối thiểu `>= 8px`, độ tương phản chữ tối thiểu `4.5:1` (`7:1` cho nội dung đọc chính).

## Đọc theo tác vụ

| File | Khi đọc |
|---|---|
| [playbook.md](playbook.md) | Quy trình 6 bước thiết kế / rút gọn ứng dụng điện thoại |
| [design-rules.md](design-rules.md) | Quy tắc bố cục vùng ngón cái, kích thước nút, mật độ chữ và cắt tỉa câu chữ |
| [./fluid-interaction.md](./fluid-interaction.md) | Quy chuẩn cảm giác chạm, spring physics cho app, kính mờ và Accessibility 3 tầng |
| [rubric.md](rubric.md) | Chấm điểm nghiệm thu giao diện điện thoại & logic |
| Client được chỉ định (`AGENTS.md` ở gốc repo) | Bảng màu thương hiệu, thuật ngữ vai trò, dữ liệu thật |

## Đầu ra

- Giao diện HTML/CSS/JS chuẩn Mobile-First (`390x844` đến Desktop), không tràn ngang, mật độ chữ tối giản.
- Bảo toàn 100% bài kiểm thử tự động (Unit / Integration / E2E Browser).
- Ảnh chụp màn hình thực tế trên khung nhìn điện thoại (`390x844`) và máy tính (`1366x860`).

## NEVER

- NEVER viết đoạn văn hướng dẫn dài ("Hãy bấm vào nút bên dưới để...") khi bản thân nút bấm đã rõ nghĩa.
- NEVER đổi hoặc xóa `id`, `class` móc nối JS, hoặc cấu trúc phần tử con mà bộ kiểm thử/logic đang truy vấn.
- NEVER để phần tử tràn ngang (`overflow-x`) trên màn hình `390px` hoặc nút bấm nhỏ hơn vùng chạm chuẩn (`min-height: 38px–44px`).
- NEVER ẩn tính năng thật hoặc làm giả trạng thái thành công khi API trả lỗi.
- NEVER xóa bỏ hình minh họa giàu màu sắc khi sản phẩm phục vụ trẻ em, hoặc làm mất các nút thao tác dữ liệu thiết yếu (Tải xuống, Xuất file, Quay lại danh sách) khi cắt gọn UI.
- NEVER nhét tên thương hiệu hoặc dữ liệu riêng của một công ty vào `core/`.
