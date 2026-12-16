> Áp dụng khi lựa chọn phong cách thị giác, biên tập câu chữ tiếng Việt và kiểm soát thông số responsive cho web / landing page.

# Design Rules — Tiêu chuẩn Thẩm mỹ & Chống AI Slop

## 1. Ma trận 6 ngành kinh doanh (Từ `taste-skill 2.5.1`)

| Ngành (`kind`) | Ví dụ | Nền mặc định | Chủ đạo thị giác | Hiệu ứng Shader / 3D |
|---|---|---|---|---|
| `software` | SaaS, app học tập, công cụ AI | Sáng sạch hoặc tối kỹ thuật (chọn 1) | Ảnh/HTML mô phỏng **giao diện thật của app** | Được dùng tối đa 1 hiệu ứng vừa phải |
| `gaming` | Game, studio game | Tối hoặc giàu không khí | Key art & tên game lớn | Được dùng cho cảnh thế giới game |
| `tech` | Phần cứng, thiết bị, robot | Sáng công nghiệp hoặc tối | Ảnh thiết bị thật cận cảnh + thông số cứng | Chỉ dùng khi brief yêu cầu 3D |
| `product` | Sản phẩm tiêu dùng, sách, đồ vật lý | Nền phẳng sạch, 1 dải màu thương hiệu | Ảnh thật từng góc, mỗi mục 1 ảnh khác nhau | **Cấm** shader màu mè |
| `service` | Trung tâm đào tạo, phòng khám, agency, luật | Nền phẳng ấm/sạch theo `brand-kit` | Ảnh thật đội ngũ, khách hàng, lớp học + quy trình rõ | **Cấm** shader/gradient AI |
| `place` | Quán, xưởng, trường có địa chỉ đến trực tiếp | Nền phẳng gần gũi | Nhiều ảnh không gian thật + khối chỉ đường/giờ mở cửa | **Cấm** mọi shader, loop giả, tab rườm rà |

## 2. Bảng chuyển hóa AI Slop & Từ kỹ thuật sang Tiếng Việt đời thường

| Cấm dùng (AI Slop / Kỹ thuật) | Hướng viết lại (Cụ thể, đời thường, có bằng chứng) |
|---|---|
| `"Giải pháp toàn diện, nâng tầm trải nghiệm"` | Nêu thẳng kết quả cụ thể: *"Học 1 kèm 1 qua video, báo bài cho phụ huynh sau mỗi buổi"* |
| `"Đột phá vượt trội với hệ sinh thái khép kín"` | Kể quy trình thật: *"Từ đánh giá đầu vào, luyện phát âm mỗi ngày đến theo dõi tiến bộ"* |
| `"Tối ưu hóa toàn diện hiệu suất học tập"` | Nêu con số thật từ Fact Sheet (nếu có) hoặc cách làm thực tế |
| `"Tìm hiểu thêm"` / `"Xem thêm"` / `"Khám phá ngay"` | Dùng `Động từ + Đối tượng`: `"Xem lộ trình học"`, `"Đặt lịch học thử 0đ"`, `"Tải tài liệu"` |
| `CTA`, `KPI`, `LMS`, `CRM`, `API`, `Webhook` | Đổi sang: *"nút đăng ký"*, *"chỉ số"*, *"hệ thống học tập"*, *"chăm sóc khách"*, *"kết nối tự động"* |
| `Không chỉ A mà còn B` (lặp >2 lần/trang) | Viết thẳng câu đơn chủ-vị rõ ràng, mỗi câu 1 ý |
| Lạm dụng dấu gạch ngang dài `—` (>6 lần/1000 từ) | Tách thành câu ngắn hoặc dấu phẩy, chấm câu tự nhiên |

## 3. Tiêu chuẩn Thị giác & Đa thiết bị

| Hạng mục | Tiêu chuẩn bắt buộc | Lý do |
|---|---|---|
| **Màu tím AI mặc định** | **Cấm** `#7c3aed`, `#8b5cf6`, `#a855f7`, `#6366f1`, `bg-purple-*`, `bg-violet-*` (trừ khi `brand-kit` khách hàng quy định) | Dấu hiệu nhận biết trang do AI tạo hàng loạt thiếu đầu tư |
| **Độ tương phản chữ** | Chữ nội dung chính ưu tiên `>= 7:1`; nhãn phụ tối thiểu `>= 4.5:1` | Đọc rõ trên điện thoại ngoài trời và cho người lớn tuổi |
| **Kích thước vùng chạm** | Landing/Web công khai: `>= 44px` cao; khoảng cách 2 nút cạnh nhau `>= 8px` | Ngón cái bấm thoải mái trên điện thoại, tránh bấm nhầm |
| **Cỡ chữ thân bài** | Tối thiểu `16px` (`15–17px` trên bài đọc dài), độ rộng dòng `55–72` ký tự | Mắt không mỏi khi đọc nội dung dài trên desktop & mobile |
| **Kiểm tra tràn ngang** | Kiểm ở `1440px`, `768px`, `390px` và **`320px`**. Không dùng `overflow-x: hidden` trên `html/body` để che lỗi | Bắt buộc sửa cấu trúc lưới/nút thực sự (`min-width: 0`, wrap gọn) |
| **Lồng khung & Thẻ** | Tối đa **2 lớp thẻ lồng nhau**; không đặt nút quá 2 kiểu; tránh đường viền giả lặp lại vô ích | Bố cục thoáng, chuyên nghiệp ngang chuẩn studio thiết kế |

## 4. Quy tắc Ghi đè thị trường Việt Nam (**Mode B** vs **Mode A**)

| Quy tắc của `taste-skill` gốc | Mode A (Showcase quốc tế) | Mode B (Web VN / Blog SEO / Portal khách) |
|---|---|---|
| Cấm SĐT thật, địa chỉ số nhà, nút chat nổi | Giữ nguyên (dùng `.example` ở bản dựng thử) | **Ghi đè có kiểm soát:** Cho phép hiển thị đúng Hotline, Zalo, số nhà lấy từ `AGENTS.md` |
| Bắt buộc `height: calc(var(--h) * 100svh)` cứng từng section | Giữ nguyên (`one section per screen`) | **Ghi đè:** Giữ màn hình đầu (Hero) gọn sạch; các mục danh sách/bài viết/bảng giá co giãn tự nhiên theo nội dung |
| Cấm caption dưới mọi tấm ảnh | Giữ nguyên | Cho phép `<figcaption>` ngắn mô tả ngữ cảnh sư phạm/thực tế trong bài viết Blog SEO (tránh chú thích kiểu `"Ảnh minh họa..."`) |
| `copy-lint.mjs` tiếng Anh làm cổng chặn | Bắt buộc PASS | Dùng `vi-taste-lint.mjs` làm cổng chặn chính cho tiếng Việt; `consistency/perf` dùng để đo thêm |

## 5. Cảm giác chạm, Chuyển động nhẹ & Accessibility 3 tầng

Chi tiết xem tại [./fluid-interaction.md](./fluid-interaction.md). Với Landing Page tĩnh, áp dụng bản CSS nhẹ (không kéo thư viện JS animation):

- **Phản hồi chạm tức thì:** `touch-action: manipulation` cho liên kết/nút và `.tactile:active { transform: scale(0.97); transition: transform 100ms cubic-bezier(0.22, 1, 0.36, 1); }` (không dùng `transition: all`).
- **Đóng/mở đối xứng:** Menu mobile, accordion và popover mở từ cạnh nào thu ngược về cạnh đó; neo `transform-origin` tại vị trí nút kích hoạt.
- **Typography tiếng Việt:** Tiêu đề giữ `letter-spacing: -0.02em` và `line-height: 1.2–1.25` (không ép `1.05` gây dính dấu tiếng Việt).
- **Kính mờ nhẹ & Accessibility 3 tầng:** Header dính dùng `rgba(255,255,255,0.88)` + `blur(12px)`, bắt buộc có fallback cho `prefers-reduced-motion`, `prefers-reduced-transparency` và `prefers-contrast`.
