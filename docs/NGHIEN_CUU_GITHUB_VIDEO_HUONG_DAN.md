# Nghiên cứu các dự án GitHub tạo Video Hướng dẫn Tự động & Kiến trúc KTN Video Studio

> **Cập nhật:** 24/11/2026 (số liệu sao, giấy phép, ngày cập nhật được xác minh trực tiếp từ GitHub API)  
> **Mục tiêu:** Chọn và cài đặt bộ công cụ mã nguồn mở tốt nhất trên Windows để **tự động hóa 100%** việc sản xuất video hướng dẫn sử dụng ứng dụng Khổng Tử Nhí (KTN) và video kịch bản tư vấn thực chiến — đạt chuẩn **Full HD 1080p, tiếng Việt chuẩn giọng tự nhiên, typography chuẩn Việt (`Be Vietnam Pro`), tuyệt đối không "font AI" lỗi dấu hay hiệu ứng AI sến**.

---

## 1. Tại sao không dùng AI Video Generator (Sora / Runway / Kling / HeyGen)?

Khi làm video hướng dẫn sử dụng phần mềm và kịch bản tư vấn nghiệp vụ tiếng Việt, các công cụ sinh video AI dạng diffusion thường gặp 4 lỗi nghiêm trọng:

1. **Lỗi "font AI" & vỡ dấu tiếng Việt:** Chữ trên giao diện app, bảng giá (`360.000đ`, `1.080.000đ`, `HSK-MINI`) bị biến dạng, mất dấu hoặc sai số tiền — cực kỳ nguy hiểm trong đào tạo nhân viên tư vấn.
2. **Giao diện bịa (hallucination):** Không hiển thị đúng nút thật (`Bật TB máy`, `Gửi thử`, `Nhận ca`, `Tạo đơn VietQR`, `Nhân sự tư vấn & Phân quyền`) của ứng dụng KTN.
3. **Không cập nhật lặp lại được:** Mỗi khi bảng giá hoặc giao diện đổi 1 nút, phải quay hoặc tạo lại từ đầu.
4. **Chi phí theo phút / Watermark:** Tốn phí thuê bao hàng tháng, khó chạy hàng loạt.

**Giải pháp chuẩn kỹ thuật (Code-Driven Video Pipeline):** Chụp/ghi **giao diện thật 100%** từ trình duyệt bằng **Playwright**, kết hợp **Remotion (React)** để dựng khung hình, zoom-to-cursor mượt kiểu Screen Studio, hiển thị bảng giá/hội thoại bằng font tiếng Việt thật (`@fontsource/be-vietnam-pro`), thuyết minh tự động bằng **Edge-TTS tiếng Việt**, và xuất MP4 H.264 bằng **FFmpeg**.

---

## 2. Khảo sát & So sánh 14 kho GitHub mã nguồn mở hàng đầu (2026)

### Nhóm A · Framework dựng video bằng code (Programmatic Video Engines)

| Repo GitHub | ⭐ Stars | Giấy phép | Cập nhật gần nhất | Điểm mạnh | Hạn chế |
|---|---:|---|---|---|---|
| [`remotion-dev/remotion`](https://github.com/remotion-dev/remotion) | **75,376** | Remotion License (miễn phí nhóm nhỏ/cá nhân ≤3 người; xem điều khoản thương mại) | 2026-11-24 | Tiêu chuẩn công nghiệp dựng video bằng React/CSS/SVG; hỗ trợ font tiếng Việt chuẩn 100% (Chromium render thật); zoom/pan spring physics mượt; CLI headless render ổn định trên Windows; có Studio xem trước từng frame. | Cần cài Node.js + FFmpeg; render CPU tốn vài chục giây đến vài phút cho video dài. |
| [`remotion-dev/skills`](https://github.com/remotion-dev/skills) | **7,928** | Official Skills | 2026-11-23 | Bộ best-practice chính thức của Remotion cho AI coding agent (tính duration theo audio, font loading, transitions, captions). | Chỉ là bộ quy chuẩn hướng dẫn, chạy kèm Remotion. |
| [`motion-canvas/motion-canvas`](https://github.com/motion-canvas/motion-canvas) | **20,199** | MIT | 2026-07-02 | Rất mạnh về hoạt hình vector 2D giải thích thuật toán/sơ đồ (kiểu 3Blue1Brown). | Ít thuận tiện hơn Remotion khi nhúng giao diện web/React UI, bảng biểu, chat bubble phức tạp và render CLI tự động hoàn toàn. |

### Nhóm B · Tự động quay Demo sản phẩm bằng Playwright (Automated Product Demo)

| Repo GitHub | ⭐ Stars | Giấy phép | Cập nhật gần nhất | Cơ chế hoạt động | Đánh giá cho KTN |
|---|---:|---|---|---|---|
| [`microsoft/playwright`](https://github.com/microsoft/playwright) | **100,967** | Apache-2.0 | 2026-11-24 | Điều khiển Chromium thật, đăng nhập thật vào `ktn-web-v2`, đo chính xác tọa độ `(x, y, w, h)` của từng nút bấm và chụp ảnh HiDPI 2× (Desktop + Mobile). | **Bắt buộc dùng** làm lớp thu hình thật của ứng dụng KTN. |
| [`greentfrapp/testreel`](https://github.com/greentfrapp/testreel) | **111** | MIT | 2026-04-07 | Cấu hình JSON điều khiển Playwright + cursor + zoom + khung cửa sổ macOS. | Mạnh cho quay màn hình thuần, nhưng thiếu bố cục slide giải thích bảng giá, sơ đồ 4 bước và hội thoại kịch bản 2 giọng. |
| [`ThePatriczek/playwright-recast`](https://github.com/ThePatriczek/playwright-recast) | **66** | MIT | 2026-11-11 | Đọc file `trace.zip` của Playwright để tăng tốc đoạn chờ + thêm zoom + TTS (ElevenLabs/OpenAI). | Rất sáng tạo cho tái sử dụng E2E trace, nhưng phụ thuộc TTS trả phí tiếng Anh là chính, ít tùy biến layout đào tạo. |
| [`MatrixReligio/ProductVideoCreator`](https://github.com/MatrixReligio/ProductVideoCreator) | **44** | Open-source | 2026 | **Kiến trúc mẫu kết hợp Remotion + Playwright + Edge-TTS + FFmpeg + Google Fonts** để tự động tạo video hướng dẫn đa cảnh (demo + slide + phụ đề đồng bộ audio). | **Kiến trúc chuẩn mực nhất** để áp dụng và nâng cấp cho tiếng Việt & hệ thống KTN. |
| [`tandryukha/aidemo`](https://github.com/tandryukha/aidemo) | **35** | MIT | 2026-11-23 | Nhận `storyboard.json`, phát lại deterministically trên Chrome headless, tự ghép voiceover + zoom. | Còn rất mới (`v0.3`), tùy biến UI chuyên biệt cho kịch bản tư vấn 2 vai kém linh hoạt hơn Remotion trực tiếp. |
| [`AlexAnsart/demo-studio`](https://github.com/AlexAnsart/demo-studio) & [`surajshetty3416/demo-video-skill`](https://github.com/surajshetty3416/demo-video-skill) | **7 / 6** | MIT | 2026-07 / 08 | Kỹ thuật Playwright frame-by-frame + camera zoom-to-cursor kiểu Screen Studio. | Học hỏi kỹ thuật **camera zoom theo tọa độ nút bấm** đưa thẳng vào component `BrowserStage.tsx` của KTN Studio. |

### Nhóm C · Quay màn hình thủ công mã nguồn mở (Tham khảo nếu nhân sự muốn tự quay tay)

| Repo GitHub | ⭐ Stars | Giấy phép | Ghi chú |
|---|---:|---|---|
| [`CapSoftware/Cap`](https://github.com/CapSoftware/Cap) | **25,524** | Open-source | Bản thay thế Loom mã nguồn mở, chia sẻ nhanh clip quay tay. |
| [`alyssaxuu/screenity`](https://github.com/alyssaxuu/screenity) | **19,009** | GPL-3.0 | Tiện ích Chrome quay màn hình miễn phí, vẽ chú thích trực tiếp. |
| [`getopenscreen/openscreen`](https://github.com/getopenscreen/openscreen) | **7,981** | MIT | Bản thay thế **Screen Studio** mã nguồn mở chạy trên Windows/macOS/Linux (tự zoom theo chuột, không watermark, không thu phí). Khuyên dùng nếu nhân sự cần quay nhanh màn hình thủ công. |

### Nhóm D · Giọng đọc tiếng Việt & Hậu kỳ âm thanh/video

| Công cụ / Repo | ⭐ Stars | Vai trò trong KTN Video Studio |
|---|---:|---|
| [`rany2/edge-tts`](https://github.com/rany2/edge-tts) | **12,633** | Giọng đọc Neural tiếng Việt miễn phí chất lượng cao của Microsoft: **`vi-VN-HoaiMyNeural`** (Nữ — Giảng viên/Tư vấn viên) và **`vi-VN-NamMinhNeural`** (Nam — Phụ huynh/Khách hàng trong các cảnh kịch bản hội thoại), kèm mốc thời gian phụ đề chính xác từng câu/từ. |
| **FFmpeg + FFprobe** | Tiêu chuẩn công nghiệp | Chuẩn hóa âm lượng giọng đọc về **-16 LUFS** (`loudnorm`), cắt khoảng lặng thừa, xuất MP4 **H.264 `yuv420p` 1920×1080 30fps** phát mượt trên Zalo, YouTube, Windows, iPhone, Android. |

---

## 3. Kiến trúc KTN Video Studio đã cài đặt (`apps/ktn-video-studio`)

Từ kết quả nghiên cứu trên, hệ thống được cài đặt theo mô hình **4 tầng tự động hóa khép kín (Audio-First + Real-UI Capture)**:

```text
[1] Playwright Capture (scripts/capture-ktn-screens.mjs)
    ├─ Khởi chạy ktn-web-v2 nội bộ (ktnLocalWorkerPlugin — KHÔNG chạm dữ liệu thật)
    ├─ Nạp hội thoại đa kênh mẫu (Web / Zalo OA / Messenger), Cảnh báo AI, Báo cáo, Nhân sự
    ├─ Chụp giao diện thật HiDPI 2× (Desktop 1440×900 & Mobile 390×844)
    └─ Tự đo tọa độ thật (x, y, width, height) của từng nút (Bật TB máy, Nhận ca, VietQR, Thêm nhân sự...)
             │
             ▼
[2] Edge-TTS + FFmpeg Audio Engine (scripts/generate-audio.py)
    ├─ Sinh giọng đọc tiếng Việt từng cảnh & từng lượt thoại (Hoài My + Nam Minh)
    ├─ Chuẩn hóa âm lượng -16 LUFS (FFmpeg loudnorm)
    ├─ Đo chính xác thời lượng mili-giây bằng FFprobe + tách phụ đề đồng bộ
    └─ Xuất src/data/audio-manifest.json (Remotion tự co giãn đúng số frame từng cảnh)
             │
             ▼
[3] Remotion Video Engine (src/compositions + src/components)
    ├─ Font chữ thật đóng gói cục bộ: @fontsource/be-vietnam-pro + @fontsource/jetbrains-mono
    │  (Tuyệt đối KHÔNG font AI, KHÔNG lỗi dấu tiếng Việt, KHÔNG fallback Arial/Times)
    ├─ Hệ màu nhận diện Khổng Tử Nhí: Đỏ son #991B1B · Nền giấy ấm #F7F4EF · Vàng học thuật #B45309
    ├─ BrowserStage: Khung trình duyệt sạch + camera spring zoom vào đúng tọa độ nút + con trỏ mượt + vòng sóng click
    ├─ ScenarioDialogueScene: Màn hình chia đôi (Chat KTN chạy từng lượt 2 giọng + Bảng tư duy & giá chuẩn bên phải)
    └─ Xuất Full HD 1920×1080 · 30fps · H.264 yuv420p · AAC 192kbps
             │
             ▼
[4] Automated Verification (scripts/verify-videos.mjs)
    └─ Kiểm tra codec, độ phân giải, fps, kênh âm thanh, thời lượng & xuất ảnh khung hình QA
```

---

## 4. Hướng dẫn vận hành & tái tạo video tự động (1 lệnh)

Mở PowerShell tại `d:\Vibe\khongtunhi_sofl_style\apps\ktn-video-studio`:

```powershell
# Xem trước & chỉnh sửa trực quan từng khung hình trên trình duyệt (Remotion Studio)
npm run studio

# Chạy lại toàn bộ quy trình: Chụp UI thật -> Tạo giọng đọc -> Render 3 video MP4 -> Kiểm định
npm run build:all

# Hoặc chạy riêng từng bước:
npm run capture          # Chụp lại ảnh màn hình & tọa độ nút từ app ktn-web-v2
npm run audio            # Tạo lại giọng đọc tiếng Việt + phụ đề đồng bộ
npm run render:advisor   # Xuất Video 1: Hướng dẫn Tư vấn viên
npm run render:manager   # Xuất Video 2: Hướng dẫn Chủ trung tâm / Quản lý
npm run render:scenarios # Xuất Video 3: 6 Kịch bản Tư vấn Chuẩn Thực chiến
npm run verify           # Kiểm định kỹ thuật & xuất ảnh QA
```

Khi trung tâm cập nhật bảng giá hoặc thay đổi giao diện ứng dụng, chỉ cần sửa nội dung kịch bản trong `src/data/video-scripts.json` và chạy `npm run build:all` — toàn bộ video HD sẽ tự động cập nhật đồng bộ.
