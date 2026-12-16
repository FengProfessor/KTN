> Áp dụng khi thiết kế bố cục, nút bấm và câu chữ trên giao diện điện thoại (`390x844`).

# Design Rules — Giao diện Điện thoại Tối giản & Tự hiểu

## 1. Bảng chuyển đổi Chữ dài sang Nút/Nhãn tự hiểu

| Kiểu cũ (Rườm rà, nhiều chữ) | Kiểu chuẩn Mobile App (Nút tự hiểu) |
|---|---|
| Tiêu đề dài + đoạn văn 2–3 dòng giải thích bên dưới | Chỉ giữ **Tiêu đề ngắn (2–4 từ)** + **Badge số lượng/trạng thái** |
| `"Hãy bấm nút bên dưới để thu âm giọng đọc của bạn rồi gửi..."` | Nút `🎙️ Thu âm` → `⏹️ Dừng (00:05)` → `▶️ Nghe lại` |
| `"Chọn ảnh chụp bài tập hoặc tải tệp từ thiết bị lên..."` | Nút `📷 Chụp / Chọn ảnh` + Chip tên tệp đính kèm |
| `"Danh sách bài nộp của học sinh đang chờ chấm điểm"` | Tab/Header `📝 Bài nộp` + Badge số lượng `3` |
| `"Lưu & Giao bài tập này cho toàn bộ lớp học"` | Nút `✓ Giao bài` |
| `"Quay lại danh sách tất cả các khóa học của tôi"` | Nút `← Khóa học` |
| `"Đánh dấu tất cả thông báo là đã đọc"` | Nút `✓ Đã đọc hết` |

## 2. Thông số Khung nhìn Điện thoại (`390x844`)

| Thành phần | Quy chuẩn trên Mobile (`<= 640px`) | Lý do |
|---|---|---|
| **Top App Bar (Header)** | Cao tối đa `52px–84px` (gồm cả thanh tab), `padding: 8px 12px` | Dành >80% màn hình cho nội dung chính |
| **Thanh điều hướng (Nav Tabs)** | 3–4 nút ngang gọn (`padding: 7px 10px`, `font-size: 12.5px`), có icon | Chạm 1 lần để chuyển khu vực, không rớt dòng lộn xộn |
| **Card / Khối nội dung** | `padding: 12px`, `border-radius: 12px`, `gap: 8px–10px` | Tránh lãng phí khoảng trắng hai bên mép màn hình |
| **Nút thao tác (Touch Target)** | Cao `38px–44px`, nhãn `12.5px–14px` đậm (`font-weight: 700`) | Dễ bấm bằng ngón cái, không bấm nhầm |
| **Cụm nộp bài (Ảnh + Thu âm)** | Xếp lưới 2 cột ngang nhau (`grid-template-columns: 1fr 1fr`) + Nút `Nộp bài` full-width bên dưới | Toàn bộ khu vực nộp bài gọn trong 1 nửa màn hình |
| **Danh sách ngang (Buổi học / Tab)** | `overflow-x: auto`, `white-space: nowrap`, ẩn thanh cuộn thô | Chuyển buổi học 1 chạm không chiếm chiều dọc |

## 3. Cấu trúc Phân cấp Thông tin trên 1 Thẻ (Card Anatomy)

Mỗi thẻ trên điện thoại chỉ gồm tối đa **3 tầng**:
1. **Hàng đầu (Header Row):** Tên mục ngắn + Badge trạng thái (`Chờ chấm` / `9.5/10` / `Đang học`).
2. **Hàng giữa (Core Content):** Nội dung chính (Video / Câu hỏi / Ô nhập điểm & nhận xét ngắn / Tin nhắn).
3. **Hàng cuối (Action Bar):** 1 nút chính (`btn-primary`) + tối đa 1–2 nút phụ (`Icon + từ khóa`).

## 4. Cảm giác chạm, Chuyển động & Accessibility 3 tầng

Chi tiết kỹ thuật và công thức vật lý xem tại [./fluid-interaction.md](./fluid-interaction.md). Tóm tắt thông số áp dụng cho App:

| Hạng mục | Quy chuẩn trên Mobile App | Lưu ý |
|---|---|---|
| **Phản hồi lúc chạm** | `:active:not(:disabled) { transform: scale(0.97); }` (`100ms`) + `touch-action: manipulation` | Phản hồi ngay ở `pointer-down`, bỏ trễ `click`. |
| **Spring mặc định (Tab/Drawer/Sheet)** | `damping 1.0` (`bounce: 0`), `response 0.3–0.4s` | Luôn cho phép chạm/kéo ngắt giữa chừng từ vị trí đang hiển thị. |
| **Kéo/vẩy có quán tính (Flashcard/Sheet)** | `damping ~0.8` (`bounce: 0.2`) + chiếu điểm dừng `project(v, 0.998)` + `rubberband(..., 0.55)` | Chỉ bật nảy nhẹ khi thao tác mang quán tính thả tay. |
| **Đồng nhất không gian & Kính mờ** | Đóng/mở đối xứng cùng hướng; thanh nổi dùng `rgba(255,255,255,0.88)` + `blur(12px)` | Không chồng 2 lớp kính mờ lên nhau. |
| **Accessibility 3 tầng** | Hỗ trợ đủ `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast` | Đổi slide sang mờ dần 150ms hoặc bỏ mờ/tăng viền khi hệ thống yêu cầu. |

## NEVER

- NEVER đặt quá 3 dòng văn bản tĩnh liên tiếp trên màn hình điện thoại.
- NEVER để các nút trên Header chèn ép gây tràn ngang màn hình `390px`.
- NEVER dùng nhãn nút mơ hồ như `"Xử lý"`, `"Thực hiện"` — luôn dùng động từ cụ thể (`"Nộp bài"`, `"Lưu điểm"`, `"Duyệt đơn"`, `"Gửi"`).
