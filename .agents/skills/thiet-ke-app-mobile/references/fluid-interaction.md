> Áp dụng khi thiết kế hoặc tinh chỉnh cảm giác chạm, chuyển động giao diện, chất liệu kính mờ, typography tiếng Việt và khả năng tiếp cận (Accessibility) cho cả Web App tương tác lẫn Landing Page. Tài liệu trung tính thuộc `core/shared/`, dùng cho mọi khách hàng.

# Fluid Interaction — Chuẩn Tương Tác Mượt & Vật Lý Giao Diện

> Chắt lọc tinh hoa thiết kế tương tác tự nhiên (WWDC *Designing Fluid Interfaces*, *Details of UI Typography*, *Audio-Haptic* & *Accessibility*) thành quy chuẩn nhẹ, thực chiến trên nền tảng Web và tiếng Việt.

## 1. Phản hồi tức thì (`pointer-down`, triệt tiêu độ trễ)

| Nguyên tắc | Cách triển khai Web | Lưu ý |
|---|---|---|
| **Phản hồi ngay khi chạm** | Gắn `touch-action: manipulation` và `-webkit-tap-highlight-color: transparent` lên `button, a[href], summary`. | Bỏ độ trễ chạm trên mobile và vệt nháy xanh mặc định. |
| **Độ lún tay (Tactile Press)** | `.btn-tactile:active:not(:disabled) { transform: scale(0.97); transition: transform 100ms cubic-bezier(0.22, 1, 0.36, 1); }` | Phản hồi ngay ở `:active`, không chờ sự kiện `click` nhả tay. |
| **Kéo thả 1:1 theo ngón tay** | Dùng Pointer Events (`setPointerCapture`) cập nhật vị trí 1:1 suốt lúc kéo, giữ đúng điểm chạm (`grabOffset`). | Không giật phần tử về tâm; không đợi thả tay mới chạy animation. |

## 2. Chuyển động ngắt được & Vật lý lò xo (2 tầng công nghệ)

| Môi trường | Công cụ & Thông số | Hành vi bắt buộc |
|---|---|---|
| **Landing Page tĩnh (HTML/CSS)** | Chỉ animate `transform` và `opacity` với `cubic-bezier(0.22, 1, 0.36, 1)` (`150–250ms`). **Không** kéo thư viện JS motion/Framer Motion; không rải `will-change` cố định. | Thao tác mở/đóng drawer hoặc chuyển tab luôn cho phép bấm đảo chiều ngay giữa chừng, không khóa input. |
| **Web App tương tác (React/SPA — Drawer, Bottom Sheet, Flashcard)** | Spring mặc định: `damping 1.0` (`bounce: 0`), `response 0.3–0.4s`. Chỉ dùng `damping ~0.8` (`bounce: 0.2`) khi có cú vẩy/kéo mang quán tính. | Bắt đầu từ giá trị đang hiển thị (`presentation value`), giữ vận tốc lúc thả tay (`velocity handoff`). |

Công thức vật lý chuẩn cho App kéo/vẩy (Bottom Sheet, Carousel, Flashcard):
- **Chiếu điểm dừng theo quán tính:** `project(v, d = 0.998) = (v / 1000) * d / (1 - d)` — chọn điểm neo gần nhất với `currentPosition + project(releaseVelocity)`.
- **Kháng mềm ở biên (Rubber-banding):** `rubberband(overshoot, dimension, 0.55) = (overshoot * dimension * 0.55) / (dimension + 0.55 * Math.abs(overshoot))`.

## 3. Đồng nhất không gian (`Spatial Consistency`)

- **Mở hướng nào thu ngược đúng hướng đó:** Menu mở từ cạnh header trượt xuống → khi đóng thu ngược lên; drawer trượt từ cạnh phải → khi đóng trượt sang phải.
- **Neo gốc phóng to (`transform-origin`):** Popover, menu chọn lọc đặt `transform-origin` gắn vào phía nút vừa bấm, không phóng từ giữa màn hình rời rạc.

## 4. Chất liệu kính mờ & Phân tầng (`Materials & Depth`)

- **Thanh nổi an toàn cho mobile tầm trung:** `background: rgba(255, 255, 255, 0.88); backdrop-filter: blur(12px) saturate(160%);` kèm đường viền mảnh tách nền.
- **Phân biệt Modal vs Panel:** Tác vụ chặn (Modal) dùng nền tối mờ phía sau để tập trung; thanh điều hướng/tiện ích dùng kính mờ nhẹ để nội dung vẫn trượt mượt phía dưới.
- **Giữ tương phản chữ:** Chữ trên lớp kính mờ phải đậm và rõ nét tối thiểu `>= 4.5:1` (nội dung chính `>= 7:1`), không dùng màu xám nhạt.

## 5. Typography quang học hiệu chỉnh cho Tiếng Việt

| Hạng mục | Thông số chuẩn | Lý do hiệu chỉnh cho Tiếng Việt |
|---|---|---|
| **Tracking (`letter-spacing`)** | Tiêu đề lớn: `-0.02em`; thân bài: `0`; nhãn nhỏ (`11–12px`): `+0.01em` khi cần | Cỡ chữ lớn tự nhiên tạo cảm giác thưa nên cần thu nhẹ; cỡ nhỏ cần thoáng để dễ đọc. |
| **Leading (`line-height`)** | Tiêu đề lớn: **`1.2–1.25`**; thân bài: **`1.5–1.6`** | **Hiệu chỉnh bắt buộc:** Tiếng Việt có dấu mũ và dấu thanh (`Ấ`, `Ợ`, `Ặ`); ép `line-height: 1.05` như mẫu tiếng Anh sẽ làm dính/cắt dấu. |
| **Tự thích nghi kích thước chữ** | Dùng `rem`/`em` cho khoảng cách và vùng chạm, không khóa chiều cao cứng bằng `px` cho khối có văn bản | Tránh vỡ khung khi người dùng tăng cỡ chữ hệ thống. |

## 6. Accessibility 3 tầng bắt buộc

Mọi trang công khai và app đều phải phản ứng đầy đủ với 3 tín hiệu từ hệ điều hành:

```css
@media (prefers-reduced-motion: reduce) {
  /* Đổi trượt/phóng sang mờ dần 150ms hoặc tĩnh; giữ nguyên trạng thái màu sắc */
}
@media (prefers-reduced-transparency: reduce) {
  /* Chuyển mọi lớp kính mờ về nền đặc #FFFFFF, bỏ backdrop-filter */
}
@media (prefers-contrast: more) {
  /* Nền đặc, tăng độ đậm viền và độ tương phản ranh giới thẻ/nút */
}
```

## 7. Đơn giản ≠ Tối giản quá đà (`Simplicity ≠ Minimalism` & `Wayfinding`)

- Đưa lựa chọn phổ biến nhất ra ngay tầm mắt thay vì giấu mọi thứ vào một nút menu bí ẩn.
- Nhãn nút gọi thẳng tên hành động và đối tượng cụ thể; kiểm tra và báo lỗi nhập liệu ngay tại chỗ (`inline`) khi người dùng sửa.

## NEVER

- **NEVER** ép `line-height: 1.05` lên tiêu đề tiếng Việt có dấu.
- **NEVER** khóa thao tác người dùng trong lúc chuyển cảnh hoặc chờ animation kết thúc mới nhận lệnh mới.
- **NEVER** gắn hiệu ứng bật nảy (`bounce`) lên menu dropdown, hộp thoại hay nút hiện tĩnh.
- **NEVER** xếp 2 lớp kính mờ (`backdrop-filter`) chồng lên nhau hoặc đặt `blur(>= 20px)` trên trang có nhiều ảnh cuộn.
- **NEVER** kéo thư viện JS animation nặng (Motion/GSAP) vào landing page tĩnh khi CSS thuần đủ mượt.
- **NEVER** viết `transition: all` trên các thành phần tương tác lặp nhiều lần — luôn chỉ định rõ thuộc tính (`transform, opacity, background-color, border-color, color, box-shadow`).
