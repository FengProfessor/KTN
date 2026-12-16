---
name: thiet-ke-web-chuan-gu
description: >-
  Thiết kế, nâng cấp và kiểm định website công ty, landing page bán hàng hoặc trang công khai
  chuẩn gu thẩm mỹ: phân loại 6 ngành kinh doanh, lập Fact Sheet không bịa, chống văn phong
  & màu tím AI đại trà, chuẩn cảm ứng & không tràn ngang 1440/768/390/320px. Kích hoạt khi làm mới,
  thiết kế lại, đánh giá hoặc đánh bóng landing page, website doanh nghiệp, trang dịch vụ/giáo dục/cửa hàng.
---

# Skill: Thiết Kế Web & Landing Page Chuẩn Gu (`/thiet-ke-web-chuan-gu`)

> Tài liệu tự đóng gói đầy đủ cho kho **Học Viện Khổng Tử Nhí (`FengProfessor/KTN`)**, mặc định vận hành theo **Mode B (Web thương mại VN / Giáo dục / Portal công khai)**.

## Các bước thực thi (đọc theo thứ tự)

1. **Đọc bộ quy tắc thiết kế Web (`./references/`):**
   - [references/system.md](references/system.md) — 7 Primacy Rules, 2 Mode vận hành & NEVER-list (chống màu tím AI mặc định, chống bịa số liệu, chống tràn ngang).
   - [references/playbook.md](references/playbook.md) — quy trình 7 bước (từ khóa ngành → Fact Sheet & Voice Card → Bảng màu thương hiệu → Copy sạch 0% thuật ngữ → Gate → Ảnh chụp).
   - [references/design-rules.md](references/design-rules.md) — ma trận 6 ngành (`software`, `gaming`, `tech`, `product`, `service`, `place`), bảng thay thế AI Slop tiếng Việt & quy tắc Mode B.
   - [references/fluid-interaction.md](references/fluid-interaction.md) — phản hồi chạm tức thì, chuyển động nhẹ, kính mờ & typography quang học tiếng Việt.
   - [references/rubric.md](references/rubric.md) — thang điểm 100 & ngưỡng thông qua trước khi bàn giao.

2. **Đọc cấu hình thương hiệu dự án KTN:**
   - Đọc [AGENTS.md](../../../AGENTS.md) và [du-an-ktn](../du-an-ktn/SKILL.md) để khóa bảng màu Đạo Nho (cho trang chính KTN) hoặc bảng màu riêng (cho Gia sư K12) và bảng giá chuẩn.

3. **Chạy Linter & Kiểm chứng đa thiết bị bắt buộc:**
   - Chạy linter tiếng Việt + chống AI visual slop có sẵn trong kho:
     `node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <duong_dan_file_hoac_thu_muc> --mode landing`
   - Chụp ảnh thực tế bằng trình duyệt ở Desktop (`1440x900` hoặc `1366x860`) và Mobile (`390x844`), kiểm tra thêm độ rộng `320px` để chắc chắn `scrollWidth <= clientWidth` trước khi bàn giao.
