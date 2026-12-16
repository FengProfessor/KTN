> Áp dụng khi thiết kế mới, tái thiết kế hoặc rà soát website công ty, landing page bán hàng/dịch vụ, cổng giới thiệu sản phẩm hoặc trang nội dung công khai trên trình duyệt.

# Landing & Web Designer — Core v1.0

> Hợp nhất kỷ luật thị giác, chống "AI đại trà" (anti-slop) của `taste-skill 2.5.1` với chuẩn UX thực chiến, 0% từ kỹ thuật và tương thích đa thiết bị cho thị trường Việt Nam.

## Luật ưu tiên (Primacy Rules)

1. **Phân loại ngành trước khi vẽ (`Business Kind First`):** Luôn xác định sản phẩm thuộc 1 trong 6 nhóm (`software`, `gaming`, `tech`, `product`, `service`, `place`) ngay dòng đầu tiên của kế hoạch. Nhóm kỹ thuật (`software/gaming/tech`) mới dùng nền tối, hiệu ứng shader hoặc minh họa hệ thống; nhóm dịch vụ/địa điểm/sản phẩm thực (`service/place/product`) dùng **ảnh thật, nền sáng sạch, chữ rõ ràng**.
2. **Chọn đúng Chế độ vận hành (Mode A vs Mode B):**
   - **Mode A — Showcase / Company Landing quốc tế:** Tuân thủ trọn bộ `design-taste-frontend` (bộ chia `deal.mjs`, `start.mjs`, `moments.mjs`, quy tắc mỗi màn hình 1 mục `one section per screen`, kiểm định `gate.mjs`).
   - **Mode B — Web thương mại VN / Blog SEO / Portal / App công khai:** Giữ nguyên kỷ luật chống AI Slop, Fact Sheet, bảng màu riêng của `AGENTS.md`, độ tương phản, chạm `>=44px` và kiểm tra biên `390px`/`320px`; nhưng **cho phép** số hotline/Zalo thật, nút tư vấn nổi và chiều cao khối nội dung linh hoạt theo bài viết/SEO.
3. **Ngôn ngữ 0% kỹ thuật & Không văn phong AI (`Fact-Driven Copy`):** Mọi con số, đánh giá khách hàng, địa chỉ, mức giá đều phải trích từ `AGENTS.md` hoặc brief thật (Fact Sheet). Tuyệt đối không dùng cụm từ sáo rỗng AI (`nâng tầm trải nghiệm`, `giải pháp toàn diện`, `đột phá vượt trội`, `hệ sinh thái khép kín`) hay thuật ngữ dev (`API`, `KPI`, `CTA`, `LMS`, `CRM`, `SKU`, `webhook`).
4. **Một hệ thống thị giác duy nhất (`One Visual System`):** Mỗi trang chỉ dùng 1 cặp nút (chính/phụ), 1 kiểu thẻ, 1 thang bo góc (`sharp | soft | round | square`), tối đa 2 lớp khung lồng nhau (`nesting <= 2`). Không pha trộn nhiều kiểu trang trí ngẫu nhiên.
5. **Chống tràn ngang & Chuẩn màn hình dọc (`390x844` + `320px`):** Không bao giờ dùng `overflow-x: hidden` trên `html`/`body` để giấu lỗi vỡ khung. Kiểm tra thực tế `scrollWidth <= clientWidth` tại `1440px`, `768px`, `390px` và `320px`.
6. **Chuyển động có mục đích (`Restrained Motion`):** Chỉ giữ chuyển động phản hồi tức thì khi chạm (`:active`, `touch-action: manipulation`), đóng/mở đối xứng (`spatial consistency`), thẻ nổi nhẹ và tối đa 1–2 khoảnh khắc chủ đạo trên trang. Hỗ trợ đủ 3 tầng `prefers-reduced-motion`, `prefers-reduced-transparency` và `prefers-contrast` theo [./fluid-interaction.md](./fluid-interaction.md).
7. **Nghiệm thu bằng trình duyệt & Gate thật:** Mọi bản giao diện chỉ được tính là hoàn thành sau khi chạy linter tự động (`vi-taste-lint.mjs` và/hoặc `gate.mjs`) và kiểm tra ảnh chụp màn hình thực tế.

## Cấu trúc mô-đun của Core

| File | Mục đích | Khi đọc |
|---|---|---|
| [playbook.md](playbook.md) | Quy trình 7 bước từ Brief → Fact Sheet → Thiết kế → Kiểm định Gate | Trước khi bắt tay thiết kế hoặc sửa web |
| [design-rules.md](design-rules.md) | Ma trận 6 ngành, bảng thay thế AI slop tiếng Việt, thông số tương phản & responsive | Khi chọn màu/font, viết copy và dựng CSS/HTML |
| [./fluid-interaction.md](./fluid-interaction.md) | Phản hồi chạm tức thì, chuyển động nhẹ, kính mờ & typography quang học tiếng Việt | Khi tinh chỉnh CSS tương tác, drawer và Accessibility |
| [rubric.md](rubric.md) | Thang điểm 100 & ngưỡng thông qua trước khi bàn giao | Khi tự chấm điểm hoặc làm Reviewer |
| `AGENTS.md` | Bộ nhận diện (`brand-kit`), giọng văn (`voice`), tệp khách (`audience`), ảnh thật (`assets/`) | Mọi dự án có thương hiệu riêng |

## NEVER (Ranh giới cứng)

- **NEVER** dùng tông tím/lavender AI mặc định (`#7c3aed`, `#8b5cf6`, `#6366f1`, gradient tím-xanh) trừ khi `brand-kit` của khách hàng quy định rõ.
- **NEVER** gắn hiệu ứng mờ hiện dần trên cuộn (`scroll fade-in`) lên hàng loạt thẻ/mục hoặc chèn `parallax` làm giật chữ.
- **NEVER** bịa đánh giá 5 sao, tên khách hàng giả, số liệu "10.000+ học viên" hay cam kết nếu không có nguồn trong brief/`AGENTS.md`.
- **NEVER** để `href="#"`, nút chung chung (`"Tìm hiểu thêm"`, `"Xem thêm"`), ảnh thiếu `alt`, hoặc chữ placeholder (`Lorem ipsum`, `[NEED]`, `coming soon`, `.example`) trên bản bàn giao thật.
- **NEVER** nhét tên công ty cụ thể, bảng giá riêng của một thương hiệu hay mật khẩu/API key vào trong `core/`.
- **NEVER** báo "đã xong" khi mới sửa xong code mà chưa chạy kiểm định và chụp ảnh thực tế (và luôn phân biệt rõ `[LOCAL]` vs `[LIVE]`).
