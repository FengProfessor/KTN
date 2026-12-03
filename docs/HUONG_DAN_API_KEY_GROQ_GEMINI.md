# Hướng dẫn tạo và cấu hình API Key Groq & Gemini (KTN Tư vấn)

> Mục đích: Hướng dẫn lấy API key chính thức từ Groq và Google AI Studio, nạp an toàn vào `.env` cục bộ (chạy test/đối chiếu R4) và Cloudflare Workers Secrets (staging/production).

## Kiến trúc bảo mật AI Backend

Toàn bộ lời gọi AI của phân hệ Tư vấn / Hỗ trợ KTN chỉ chạy ở phía backend (`Cloudflare Worker` và script CLI). Giao diện Web V2 (Vite/React) chỉ đọc các biến có tiền tố `VITE_`; không có API key hay cấu hình chọn provider/model nào được đưa xuống trình duyệt.

| Thành phần | Biến môi trường / Secret | Vai trò | Nơi lưu |
|---|---|---|---|
| **Groq (AI chính)** | `GROQ_API_KEY` | Trả lời nhanh câu hỏi thông thường | `.env` cục bộ / Cloudflare Secret |
| **Model Groq** | `KTN_GROQ_MODEL`, `KTN_GROQ_FALLBACK_MODELS` | Mặc định `llama-3.3-70b-versatile`, dự phòng `llama-3.1-8b-instant` | `wrangler.toml` `[vars]` / `.env` |
| **Gemini (AI dự phòng)** | `KTN_GEMINI_KEYS`, `GEMINI_API_KEY` | Xử lý câu hỏi phức tạp hoặc khi Groq lỗi, quá hạn mức (429) hay không đạt kiểm tra dữ liệu; gọi qua `KtnGeminiRelayDO` | `.env` cục bộ / Cloudflare Secret |
| **Model Gemini** | `KTN_GEMINI_MODEL`, `KTN_GEMINI_FALLBACK_MODELS` | Model chính và danh sách dự phòng cho Gemini | `wrangler.toml` `[vars]` / `.env` |
| **Chuyển nhân viên** | Tự động (không dùng key) | Kích hoạt ngay khi khách khiếu nại, hoàn tiền, hoặc cả hai AI lỗi | Logic backend Worker |

---

## Bước 1 — Lấy Groq API Key chính thức

1. Truy cập trang quản lý API Key chính thức của GroqCloud: [https://console.groq.com/keys](https://console.groq.com/keys)
2. Đăng nhập hoặc tạo tài khoản GroqCloud.
3. Mở mục **API Keys** → chọn **Create API Key**.
4. Đặt tên gợi nhớ theo môi trường sử dụng (ví dụ: `ktn-local-bench` cho máy cá nhân, `ktn-worker-staging` cho staging).
5. Sao chép ngay chuỗi key (bắt đầu bằng `gsk_...`, chỉ hiển thị **một lần** lúc mới tạo) và lưu tạm vào trình quản lý mật khẩu trước khi nạp vào `.env` hoặc Cloudflare Secret.

---

## Bước 2 — Lấy Google Gemini API Key chính thức

1. Truy cập Google AI Studio: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Đăng nhập bằng tài khoản Google quản lý dự án.
3. Chọn **Create API key**, sau đó chọn hoặc tạo một Google Cloud project phù hợp.
4. Sao chép chuỗi key được cấp (bắt đầu bằng `AIza...`).
5. **Tùy chọn xoay vòng nhiều key**: Bạn có thể tạo 2–3 key thuộc các project khác nhau và ghép thành danh sách phân cách bởi dấu phẩy (không có khoảng trắng thừa) cho biến `KTN_GEMINI_KEYS` để `KtnGeminiRelayDO` tự luân chuyển khi chạm hạn mức; hoặc dùng `GEMINI_API_KEY` khi chỉ cần 1 key đơn (phù hợp để chạy test/benchmark cục bộ).

---

## Bước 3 — Nạp vào `.env` cục bộ để chạy kiểm thử & đối chiếu R4

1. Tạo file `.env` từ file mẫu `.env.example` (file `.env` đã nằm trong `.gitignore` nên không bị commit):
   - PowerShell (Windows):
     ```powershell
     Copy-Item .env.example .env
     ```
   - Bash / macOS / Linux:
     ```bash
     cp .env.example .env
     ```
2. Mở `.env` và điền API key của bạn vào các biến sau (giữ nguyên tên biến, không thêm tiền tố `VITE_`):
   ```dotenv
   GROQ_API_KEY=<nhap-groq-key>
   KTN_GROQ_MODEL=llama-3.3-70b-versatile
   KTN_GROQ_FALLBACK_MODELS=llama-3.1-8b-instant
   GEMINI_API_KEY=<nhap-gemini-key>
   KTN_GEMINI_KEYS=<key_1>,<key_2>
   ```
3. Chạy kịch bản đối chiếu Groq vs Gemini (R4):
   - **Chế độ mô phỏng / offline** (chạy được ngay khi chưa nạp API key, hoặc khi đặt `KTN_AI_SANDBOX=true`):
     ```bash
     node scripts/benchmark/groq-vs-gemini.mjs --mode=offline
     ```
   - **Chế độ gọi API thật** (sau khi đã điền `GROQ_API_KEY` và `GEMINI_API_KEY` / `KTN_GEMINI_KEYS` vào `.env`):
     ```bash
     node scripts/benchmark/groq-vs-gemini.mjs --mode=live
     ```

---

## Bước 4 — Nạp vào Cloudflare Workers (Staging / Production) qua Secrets

Các cấu hình không bí mật (`KTN_GROQ_MODEL`, `KTN_GROQ_FALLBACK_MODELS`, `KTN_GEMINI_MODEL`, `KTN_GEMINI_FALLBACK_MODELS`) đã được khai báo trong `[vars]` của `wrangler.toml`.

Riêng các API key bí mật **phải** nạp qua Cloudflare Secrets bằng CLI `wrangler` (CLI sẽ hỏi bạn nhập giá trị key một cách ẩn):

```powershell
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put KTN_GEMINI_KEYS
npx wrangler secret put GEMINI_API_KEY
```

- Nếu cấu hình cho môi trường staging riêng (khi `wrangler.toml` có `[env.staging]`), thêm cờ `--env staging`:
  ```powershell
  npx wrangler secret put GROQ_API_KEY --env staging
  npx wrangler secret put KTN_GEMINI_KEYS --env staging
  npx wrangler secret put GEMINI_API_KEY --env staging
  ```
- Kiểm tra danh sách tên secret đã nạp trên Worker (chỉ hiển thị tên biến, không lộ giá trị):
  ```powershell
  npx wrangler secret list
  ```
- **Lưu ý phạm vi hiện tại**: Giai đoạn nghiệm thu cục bộ/staging **không** thực hiện `wrangler deploy` lên môi trường Live (`khongtunhi.com`).

---

## Bước 5 — Quy tắc xoay vòng (Rotation) & Bảo mật

| Tình huống | Hành động khuyến nghị |
|---|---|
| Định kỳ mỗi **90 ngày** | Tạo key mới trên `console.groq.com/keys` / `aistudio.google.com/apikey` → cập nhật bằng `npx wrangler secret put` và `.env` → kiểm tra hoạt động → thu hồi (Revoke/Delete) key cũ. |
| Nghi ngờ lộ key hoặc hết quota bất thường | Tạo key mới và chạy `npx wrangler secret put` ngay lập tức, sau đó xóa/thu hồi key cũ trên trang nhà cung cấp. |
| Xoay vòng `KTN_GEMINI_KEYS` không gián đoạn | Thêm key mới vào chuỗi phân cách bằng dấu phẩy → nạp lại `KTN_GEMINI_KEYS` → xác nhận ổn định rồi mới xóa key cũ. |

### Danh sách tuyệt đối KHÔNG làm (NEVER)

- **NEVER** commit `.env`, `.env.*` (ngoại trừ `.env.example`), `.dev.vars`, hay dùng `git add -f .env`.
- **NEVER** dán API key thật vào `wrangler.toml`, mã nguồn `.ts`/`.tsx`/`.js`/`.mjs`, tài liệu `.md`, ảnh chụp màn hình hoặc log hội thoại.
- **NEVER** đặt biến chứa API key với tiền tố `VITE_` (như `VITE_GROQ_API_KEY` hay `VITE_GEMINI_API_KEY`) vì Vite sẽ nhúng vào bundle JS phía trình duyệt.
- Sau khi chỉnh cấu hình, luôn chạy kiểm tra an toàn tĩnh để xác nhận không rò rỉ bí mật:
  ```bash
  node tests/e2e-zalo-crm/run_all_e2e.mjs --suite safety
  ```
