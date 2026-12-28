# Nhật ký Bài học Tiến hóa KTN (`docs/lessons.md`)

> Áp dụng **Quy tắc 2 lần (Rule of Two)** — thay vì nhồi luật rác vào `AGENTS.md`, mọi ma sát/lỗi sau mỗi PR được phân loại tại đây:
> - **`watching` (`1` lần):** Mới gặp lần đầu — theo dõi, chưa đẻ thêm luật mới làm nặng context.
> - **`promoted` (`>= 2` lần / P0 / bước lặp cố định):** Bắt buộc đã chuyển hóa thành **CI Gate / Script / Test / Skill** thực thi được.
> - **`retired`:** Đã lỗi thời hoặc được thay thế bởi cơ chế tốt hơn (giữ gọn bảng).

| ID | Mẫu lỗi / Ma sát | Số lần | Trạng thái | Hướng xử lý / Chuyển hóa | Tham chiếu |
|---|---|---:|---|---|---|
| L-001 | Dùng bộ lọc `.cs.{CODE}` của `text[]` lên cột `JSONB` (`enrolled_classes`, `assigned_classes`, `aliases`) gây HTTP 400 `22P02` | 3 | promoted | Chặn tự động bằng Gate #7 trong `scripts/check-security-gate.mjs` + bắt buộc mock PostgREST kiểm cú pháp JSONB | `v3.14.31` |
| L-002 | Ghi cột ảo `ktn_orders.last_provisioning_error` (thật là `last_sync_error`) hoặc select cột không tồn tại (`amount_vnd`, `paid_at`) gây HTTP 400 `42703` | 3 | promoted | Chặn tự động bằng Gate #7 + bảng schema thật trong `GEMINI.md` | `v3.14.31` |
| L-003 | Thêm header `X-KTN-*` ở client nhưng quên thêm vào `CORS_HEADERS` của Worker làm vỡ request trên trình duyệt | 2 | promoted | Chặn tự động bằng Gate #8 (`CORS_HEADERS` parity) trong `scripts/check-security-gate.mjs` | `v3.14.31` |
| L-004 | Viết test chính bằng `fs.readFileSync` + regex/slice cứng gây fail giả trên Windows CRLF và bỏ lọt lỗi HTTP 400/403/500 | 4 | promoted | Cấm trong `GEMINI.md` Luật 3 & `AGENTS.md` Mục 7; bắt buộc test hành vi gọi hàm thật | `v3.14.31` |
| L-005 | Chèn `shadow row` quản lý vận hành vào `ktn_advisors` để thỏa FK gây khóa đăng nhập `401` toàn bộ `OPS_MANAGER_DIRECTORY` | 2 | promoted | Khóa thứ tự ưu tiên nguồn chuẩn trong `AGENTS.md` Luật 10 + test vòng đời chéo bảng | `v3.14.31` |
| L-006 | `LearningPage` lệch nhịp `studentMeQuery`/`myOrdersQuery` gây `403` thừa; `/blog` CSP thiếu `google.com`; Chat treo badge `Mất kết nối` ảo theo `navigator.onLine` | 2 | promoted | Đã vá & thêm 4 test hành vi thật `v3-14-33-qa-2way-fixes.test.tsx` (PR #3) | `v3.14.33` |
| L-007 | Cloud VM `spark@ace` mặc định Node 18, `2 vCPU`, `Swap=0`, `/tmp` `3.8 GB`, `PID 1` Python không reap `nohup &` | 2 | promoted | Chuẩn hóa lệnh setup Node 22/20, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, `--maxWorkers=2`, `timeout --kill-after=5s`, `tmux` trong Skill `ktn-edge-lms-ops` v2.1 | `v2.1.0` |
| L-008 | `TeacherClassSheet` & `ClassroomsPage` chưa có UI nhập/hiển thị nhận xét từng buổi (`records[].note`) dù API `/api/ktn/attendance` đã hỗ trợ | 1 | watching | Theo dõi; nếu giáo viên/phụ huynh cần sẽ tách 1 PR tính năng riêng | QA 2-chiều `2026-12-27` |
| L-009 | Giới hạn tệp tài liệu lệch giữa client (`500MB`) và Worker (`100MB`), Worker thiếu regex đuôi video `webm/avi/mkv`, cộng nút `"Thử lại"` gọi promise không `.catch()` gây `UNHANDLED_REJECTION` trên Watchdog | 2 | promoted | Đồng bộ `MAX_UPLOAD_DOC_BYTES`/`MAX_UPLOAD_AUDIO_BYTES`, mở rộng regex video Worker, bọc `.catch()` ở `MessageBubble`/`ChatLayout` + test hành vi `v3-14-34-suckhoeweb-upload-retry.test.tsx` | `WD_ERR_d90dae362258e547` |
| L-010 | Upload ảnh minh chứng thiếu retry tự động ở Edge Storage & outer client, đồng thời ép lỗi mạng `status: 0` thành HTTP `502` giả (`PROOF_UPLOAD_FAILED`) | 2 | promoted | Retry `429/500/502/503/504`/network cho buffer ở `putObjectToSupabaseStorage`, backoff + retry 1 lần ở `uploadTeachingProof`, giữ nguyên `status: 0` (`isNetworkError: true`) + test hành vi `v3-14-34-suckhoeweb-upload-retry.test.tsx` | `WD_ERR_8e835caa72a7af7d` |
