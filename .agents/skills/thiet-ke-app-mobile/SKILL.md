---
name: thiet-ke-app-mobile
description: Thiết kế và rút gọn giao diện ứng dụng trên điện thoại (Mobile-First 390x844), tối giản chữ, ưu tiên nút bấm tự hiểu không cần giải thích dài dòng và bảo toàn 100% logic/DOM. Dùng khi cần làm gọn app web/mobile, tối ưu thao tác một chạm, cắt bỏ văn bản thừa và kiểm thử đa thiết bị.
---

# Skill: Thiết Kế & Rút Gọn Ứng Dụng Điện Thoại (`/thiet-ke-app-mobile`)

> Tài liệu chuẩn hóa đầy đủ cho kho **Học Viện Khổng Tử Nhí (`FengProfessor/KTN`)** để chạy đồng bộ cả trên máy tính cá nhân và Antigravity Cloud.

## Các bước thực thi (đọc theo thứ tự)

1. **Đọc bộ quy tắc thiết kế Mobile-First (`./references/`):**
   - [references/system.md](references/system.md) — 6 luật ưu tiên (Nút tự hiểu, Màn hình `390x844` + `320px`, Tối giản chữ, Bảo toàn hợp đồng DOM/Logic, Phản hồi trạng thái tức thì, Phân tầng Lớp nổi) & NEVER-list.
   - [references/playbook.md](references/playbook.md) — quy trình 6 bước: Khảo sát neo DOM → Cắt tỉa chữ thừa → Chuẩn hóa nút tự hiểu → Bố cục Mobile `390x844` → Kiểm tra luồng logic → Chạy test & chụp nghiệm thu.
   - [references/design-rules.md](references/design-rules.md) — bảng quy đổi chữ dài sang nút ngắn (`Icon + Động từ 1–3 từ`) và thông số kích thước chuẩn trên điện thoại.
   - [references/fluid-interaction.md](references/fluid-interaction.md) — quy chuẩn phản hồi chạm tức thì, chuyển động nhẹ và Accessibility 3 tầng.
   - [references/rubric.md](references/rubric.md) — thang điểm 100 nghiệm thu giao diện & logic.

2. **Đọc quy chuẩn dự án KTN:**
   - Đọc [AGENTS.md](../../../AGENTS.md) và [du-an-ktn](../du-an-ktn/SKILL.md) để nắm bảng giá, vai trò và ranh giới V1/V2.

3. **Thực thi & Kiểm chứng:**
   - Rà chống văn phong AI / thuật ngữ dev bằng `node .agents/skills/thiet-ke-web-chuan-gu/scripts/vi-taste-lint.mjs <duong_dan> --mode app`.
   - Chạy bộ kiểm thử E2E/Unit liên quan (`npm run typecheck && npm run test:unit:ci && npm run build`) và chụp ảnh đối chiếu `390x844` + `1366x860` trước khi báo cáo.
