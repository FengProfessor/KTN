## Nguyên nhân
<!-- Lỗi/yêu cầu gì, xảy ra ở vai trò nào (Quản lý / Giáo viên / Học viên / Tư vấn / Biên tập) -->

## Cách sửa
<!-- Tóm tắt thay đổi chính, liệt kê từng file (khuyến nghị <= 10 file sản phẩm, tối đa 1-2 đầu việc / PR) -->

## Đánh đổi / rủi ro
- Có thêm trần/giới hạn dữ liệu? Ngưỡng bao nhiêu, client có được báo (`truncated`) không:
- Có thu hẹp `select=` / đổi cột DB / lọc JSONB? Ghi rõ cột giữ/bỏ và file schema đã đối chiếu (`supabase_schema.sql` / `supabase/migrations/*.sql`):
- Có file `supabase/migrations/*.sql` mới cần chạy tay sau khi bấm Phát hành 1 chạm không?:
- Có thêm header `X-KTN-*` ở client? Đã thêm vào `CORS_HEADERS` của Worker chưa?:

## Kiểm tra (dán kết quả THẬT — không tick suông)
- [ ] `npm run check:worker`
- [ ] `npm run check:security` *(8/8 chốt: SW, env, PII, DDL, iOS lookbehind, 3-way version, JSONB/bad-col, CORS)*
- [ ] `npm run check:evolution` *(trần `<= 18 KB` cho rules/skills + `docs/lessons.md` hợp lệ)*
- [ ] `npm run verify:flashcards`
- [ ] `npm run typecheck`
- [ ] `npm run test:unit:ci` — số suite / test pass:
- [ ] `npm run build`
- [ ] Test mới chạy **code thật** (KHÔNG chỉ `fs.readFileSync` + regex soi chữ), có ca biên & mock PostgREST kiểm tra tên cột / JSONB

## Phát hành & Phiên bản
- [ ] Đã đồng bộ `v3.x.y` ở 4 nơi: `package.json`, `X-KTN-Worker-Version`, `KTN_CLIENT_APP_VERSION`, `CHANGELOG.md`
- [ ] Không sửa tay giả `v3-release-manifest.json`
- Trạng thái: `[LOCAL]` (chưa deploy) / `[LIVE]` (đã deploy + đã kiểm chứng)

## Bài học tiến hóa (Learn / Retro — bắt buộc)
<!-- Quy tắc 2 lần (Rule of Two): Gặp lần 1 -> ghi 1 dòng vào docs/lessons.md (watching). Gặp lần 2 / lỗi P0 / bước lặp cố định -> chuyển thành CI Gate / Script / Test / Skill. Nếu không có mẫu mới, ghi rõ "None — không phát sinh mẫu mới" (cấm bịa). -->
- Bài học mới / mẫu lặp:
- Đã cập nhật `docs/lessons.md` / CI Gate / Skill (hoặc ghi `None`):
