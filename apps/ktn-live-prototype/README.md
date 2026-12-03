# KTN 9:16 Live Interactive Prototype (OSS / Self-Hosted)

Nguyên mẫu ứng dụng livestream dọc **9:16** cho nền tảng học tiếng Trung **Khổng Tử Nhí (KTN)**, chạy hoàn toàn cục bộ bằng công nghệ mã nguồn mở / tự host (**0% API trả phí**).

> **Cô lập an toàn:** Nguyên mẫu chạy độc lập tại `127.0.0.1:8000` (Backend) và `127.0.0.1:5174` (Frontend), không chỉnh sửa mã nguồn hay CSDL của ứng dụng web chính.

---

## 1. Kiến trúc hệ thống

```text
[Simulator / TikTokLive (tùy chọn)]
               │
               ▼
[Backend Starlette + Uvicorn :8000]
  ├─ Bộ lọc an toàn R1 (chặn spam, SĐT/Zalo, sàng lọc trẻ nhỏ <18)
  ├─ Chế độ Bán AI (Hàng đợi duyệt) & 100% AI (nhãn AIGC + cooldown)
  ├─ Trợ lý KTN tự host: Ollama cục bộ (tùy chọn) + Offline CPU (pypinyin + RapidFuzz)
  ├─ OSS TTS tự host: kokoro-onnx / pyttsx3 / synthetic WAV + edge-tts (tùy chọn)
  ├─ Lip-sync envelope 25fps (40ms/khung) + cache SHA-256
  └─ WebSocket /ws/live + REST /api/*
               │
               ▼
[Frontend Vite + React + Tailwind :5174]
  ├─ Sân khấu dọc 9:16 (bảng màu Học viện Đạo Nho #CB3D30, #D97706, #FDFBF7)
  ├─ Phễu Lead chỉ Web (mô phỏng /api/lead-preview, cam kết 5–15 phút giờ làm việc)
  └─ Bảng Điều Phối & Giả Lập (cạnh phải trên desktop, ngăn kéo trên mobile)
```

---

## 2. Yêu cầu môi trường

- **Python 3.10+** (đã kiểm thử với Python 3.14)
- **Node.js 18+** & **npm**
- *(Tùy chọn)* **Ollama** chạy cục bộ (`http://127.0.0.1:11434`, ví dụ model `qwen2.5:1.5b`) để nâng cấp câu trả lời LLM tự host. Nếu không bật Ollama, hệ thống tự động dùng động cơ CPU offline `offline_ktn`.
- *(Tùy chọn)* **`TikTokLive`** (`pip install TikTokLive`) để kết nối phòng TikTok Live thật thay cho chế độ Giả lập mặc định.

---

## 3. Cài đặt

```powershell
# 1. Cài phụ thuộc Python cho Backend
cd apps\ktn-live-prototype
pip install -r requirements.txt

# 2. Cài phụ thuộc Node cho Frontend
cd frontend
npm install
```

---

## 4. Khởi chạy cục bộ

### Cách 1: Một lệnh với `start.ps1` (Khuyên dùng)

```powershell
cd apps\ktn-live-prototype
.\start.ps1
```

Các tùy chọn hỗ trợ:
- `.\start.ps1 -NoBrowser` — Khởi động Backend (`8000`) & Frontend (`5174`) không tự mở trình duyệt.
- `.\start.ps1 -BackendOnly` — Chỉ chạy Backend trên cổng `8000`.
- `.\start.ps1 -FrontendOnly` — Chỉ chạy Frontend trên cổng `5174`.
- `.\start.ps1 -SkipInstall` — Bỏ qua bước tự động kiểm tra `npm install`.

### Cách 2: Chạy thủ công 2 cửa sổ terminal

Terminal 1 (Backend `127.0.0.1:8000`):
```powershell
cd apps\ktn-live-prototype
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Terminal 2 (Frontend `127.0.0.1:5174`):
```powershell
cd apps\ktn-live-prototype\frontend
npm run dev
```

Mở trình duyệt tại: **`http://127.0.0.1:5174`**

---

## 5. Hướng dẫn chạy thử & kiểm thử

### Trải nghiệm nhanh trong giao diện
1. **Chế độ Bán AI (mặc định):** Gửi bình luận ở Bảng Điều Phối → câu hỏi vào **Hàng đợi duyệt Bán AI** → bấm **Duyệt** hoặc **Từ chối**.
2. **Chế độ 100% AI:** Bấm **100% AI (AIGC)** → huy hiệu `AIGC` xuất hiện trên sân khấu và AI tự động trả lời kèm lip-sync 25fps.
3. **Tách luồng Phụ huynh / Người lớn:** Chuyển giữa **Phụ huynh (5–18t)** (trải nghiệm 7 ngày, 214 Bộ thủ, Webinar) và **Người lớn (1:1)** (giao tiếp công sở, nhập hàng `963.000đ` / `1.500.000đ`).
4. **5 Kịch bản mẫu tích hợp:** `parent_qa`, `adult_office`, `kid_screen`, `toxic_spam`, `gift_wave`.
5. **Tùy chọn `TikTokLive` & `Ollama`:** Chuyển nguồn sang `TikTok Live Room` và nhập `@username` để thử kết nối phòng thật, hoặc khởi động `ollama serve` trước khi chạy backend.

### Lệnh kiểm định tự động

```powershell
# Unit tests Backend
cd apps\ktn-live-prototype
python -m pytest backend\tests -q

# Typecheck, Unit tests & Build Frontend
cd apps\ktn-live-prototype\frontend
npm run typecheck
npm test
npm run build

# Bộ kiểm thử E2E toàn diện (Tiers 1–4 với auto-start 8000 & 5174)
cd ..\..\..
python apps\ktn-live-prototype\tests\e2e\run_e2e.py --tier all --autostart
```
