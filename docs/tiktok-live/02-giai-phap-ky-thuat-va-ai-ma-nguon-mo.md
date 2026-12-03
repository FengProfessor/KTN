# Nghiên cứu Giải pháp Kỹ thuật Livestream Tương tác 9:16 & AI Mã nguồn mở Tự host cho KTN

> **Mục đích:** Khảo sát có kiểm chứng các dự án GitHub mã nguồn mở và giải pháp từ cộng đồng Trung Quốc phục vụ bắt bình luận/số liệu livestream theo thời gian thực, xử lý AI tiếng Việt + tiếng Trung, tổng hợp giọng nói và dựng sân khấu dọc `9:16` tối ưu cho điện thoại (`390x844` / `1080x1920`); từ đó đề xuất kiến trúc triển khai cho cả hai mô hình **Bán AI (người thật + AI)** và **100% AI Digital Human**, đồng thời ánh xạ trực tiếp vào máy dev cục bộ của KTN cho nguyên mẫu R4 (`apps/ktn-live-prototype/`).
> **Nguyên tắc cứng:** **100% mã nguồn mở / tự host cục bộ, KHÔNG dùng dịch vụ/API trả phí** (không dùng Groq, Gemini, OpenAI, ElevenLabs, HeyGen; tách bạch rõ công cụ `[100% OFFLINE]` với công cụ `[MIỄN PHÍ - CẦN INTERNET]` như `edge-tts` và ranh giới SaaS miễn phí có giới hạn của `EulerStream`).
> **Cập nhật & Phạm vi kiểm chứng:** `28/11/2026` — toàn bộ kho GitHub, số sao, giấy phép gốc (`LICENSE` / `README.md`), thông số giọng nói (`VOICES.md`) và cấu hình máy dev KTN (`[LOCAL]`) đều được xác minh trực tiếp; số liệu FPS/VRAM của các mô hình GPU nặng được trích dẫn theo tài liệu gốc của từng dự án do máy dev KTN hiện tại không có GPU NVIDIA/CUDA.

---

## 1. Kiến trúc 4 Tầng Tự host & Luồng Dữ liệu Thời gian thực

Để vừa chạy thử nghiệm ổn định trên máy tính không cần phát sóng thật, vừa sẵn sàng nối vào luồng TikTok Live thật và tuân thủ chặt **Ràng buộc An toàn R1** (`Trách nhiệm công cụ bên thứ 3`, `Redirecting Traffic`, `Non-Interactive Content`), hệ thống được thiết kế theo **4 tầng tách rời (decoupled)**:

```text
[TẦNG 1] BẮT SỰ KIỆN LIVE & GIẢ LẬP (Event Ingestion)
  ├─ Chế độ Thử nghiệm [LOCAL]: Built-in Simulator (WS/REST) bơm comment, gift, like, join
  └─ Chế độ Live Thật: TikTokLive (Python, AGPL-3.0) / TikTok-Live-Connector (Node, AGPL-3.0-only sửa đổi)
       ├─ Sign Server mặc định: EulerStream (Free: 2.500 req/ngày, 25 WS; Business $50/tháng)
       └─ Hoặc Sign Server tự host: SignTok (MIT) / 1mrnewton/tiktok-signature (MIT)
            │
            ▼ (Chuẩn hóa sự kiện JSON: comment, gift, like, follow, join)
[TẦNG 2] CỔNG KIỂM DUYỆT AN TOÀN R1 (Safety & Moderation Gate)
  ├─ Lọc từ cấm / tục tĩu / bói toán / mê tín (chặn trước khi AI/TTS đọc → tránh gậy bên thứ 3)
  ├─ Chặn SĐT, Zalo, Facebook, Telegram, link http(s), QR ngoài (chống lỗi Redirecting Traffic)
  ├─ Sàng lọc dấu hiệu trẻ vị thành niên (<18) tự xin nạp/quà → chuyển nhãn kids_screened
  └─ Chế độ Bán AI: Đẩy vào Hàng đợi Duyệt (moderation_pending → approve / reject) + Cooldown
            │
            ▼ (Chỉ sự kiện sạch / đã duyệt đi tiếp)
[TẦNG 3] BỘ NÃO AI SONG NGỮ VIỆT–TRUNG (Self-Hosted Bilingual Brain)
  ├─ Lõi suy luận tự host: Ollama / llama.cpp (Qwen2.5 / Qwen3 GGUF cục bộ)
  ├─ Đệm CPU mặc định (không cần GPU/Ollama): pypinyin + RapidFuzz + Kho tri thức KTN
  │    (214 Bộ thủ, Pinyin bài mẫu HSK1-30, bảng giá & lịch Web 7 ngày / Webinar)
  └─ Nghe giọng nói trực tiếp (tùy chọn): faster-whisper (MIT, CPU int8 / CUDA)
            │
            ▼ (Câu trả lời song ngữ VI+ZH + thẻ Pinyin/Bộ thủ + cờ AIGC)
[TẦNG 4] TỔNG HỢP GIỌNG NÓI & SÂN KHẤU DỌC 9:16 (OSS TTS & Vertical Stage)
  ├─ TTS 100% Offline: OHF-Voice/piper1-gpl (vi_VN + zh_CN) · kokoro-onnx (zh_CN CPU) · pyttsx3
  ├─ TTS Miễn phí cần Internet (tùy chọn): rany2/edge-tts (vi-VN-HoaiMyNeural / zh-CN-XiaoxiaoNeural)
  ├─ Lớp hiển thị Bán AI: Camera giáo viên toàn khung 100% (mặt 12–45%, >85% thoáng) + Linh vật góc trái dưới (15% < 25%)
  └─ Lớp hiển thị 100% AI: TalkingHead/HeadAudio (3D MIT) · Open-LLM-VTuber (2D) · LiveTalking (GPU)
```

### Phân tích Ranh giới Hạ tầng Bắt sự kiện (`EulerStream` vs. Tự host Sign Server vs. Simulator)

TikTok **không cung cấp API công khai chính thức** để đọc bình luận/quà tặng phiên LIVE cho bên thứ ba. Các thư viện mã nguồn mở phổ biến (`TikTokLive`, `TikTok-Live-Connector`) đều kết nối qua giao thức Webcast Push của TikTok và cần một máy chủ ký chữ ký truy vấn (`X-Bogus` / `X-Gnarly` Sign Server):
1. **Dùng Sign Server mặc định (`EulerStream`):** Miễn phí tầng Community tối đa **`2.500` yêu cầu/ngày** và **`25` kết nối WebSocket đám mây** (vượt ngưỡng phải dùng gói Business `$50/tháng`). Đây là dịch vụ SaaS bên ngoài, nên chỉ xem là **cổng phụ tùy chọn** khi phát live thử nghiệm quy mô nhỏ.
2. **Tự host Sign Server 100% nội bộ:** Có thể tự dựng endpoint `/signature` bằng `pablouser1/SignTok` (`MIT`, Node/JSDOM nhẹ RAM) hoặc `1mrnewton/tiktok-signature` (`MIT`, Go + Playwright-Go), hoặc `carcabot/tiktok-signature` (Puppeteer/Docker, nhưng chưa có file `LICENSE`). Lưu ý mọi thư viện không chính thức đều có thể tạm gãy khi TikTok đổi schema protobuf.
3. **Bộ giả lập nội bộ (`Simulator WS`):** Bắt buộc phải có ở Tầng 1 để kiểm thử kịch bản, đo tải bình luận, nghiệm thu bộ lọc R1 và chạy demo R4 **hoàn toàn offline 0đ** mà không phụ thuộc phòng live thật hay hạn mức EulerStream.

---

## 2. Ma trận Dự án GitHub & Giải pháp Cộng đồng Trung Quốc (Đã kiểm chứng)

Tất cả các kho GitHub dưới đây được xác minh trực tiếp ngày `28/11/2026` qua trang kho GitHub, file `LICENSE` và `README.md` gốc (`raw.githubusercontent.com`).

### Bảng 2.1 — Dự án Bắt sự kiện & Đạn mạc (Live Capture & Sign Servers)

| Dự án / Repo | URL xác minh | Stars | Giấy phép (đã kiểm chứng) | Stack & Cách hoạt động | Khả năng đáp ứng | Hạn chế kỹ thuật & Ranh giới chi phí |
|---|---|---|---|---|---|---|
| **`isaackogan/TikTokLive`** | `https://github.com/isaackogan/TikTokLive` | ~1.7k (`1,673`) | `AGPL-3.0` | Python `async`; bắt `CommentEvent`, `GiftEvent`, `LikeEvent`, `FollowEvent`, `ShareEvent`, `JoinEvent`, `RoomUserSeqEvent`, `LinkMicBattleEvent`, `PollEvent`, `CaptionEvent` qua `@unique_id` không cần đăng nhập. | Rất phù hợp tích hợp thẳng vào backend Python (`Starlette`/`FastAPI`) của KTN. | Là client reverse-engineered; mặc định gọi `EulerStream` (`2.500` req/ngày miễn phí) trừ khi trỏ `tiktok_sign_url` về sign server tự host. Giấy phép `AGPL-3.0` (copyleft mạng). |
| **`zerodytrash/TikTok-Live-Connector`** | `https://github.com/zerodytrash/TikTok-Live-Connector` | ~2.4k (`2,351`) | **`AGPL-3.0-only`** *(AGPLv3 sửa đổi — Mục 18–21, ngoại lệ Section 19 chỉ cấp riêng cho `TikFinity / STV GmBH` & `Euler Stream Inc.`; nhánh cũ 2022 `main` từng là `MIT`, nhưng nhánh mặc định `ts-rewrite`/`HEAD` v2.5.0 là `AGPL-3.0-only`)* | TypeScript / Node.js; đẩy các sự kiện `chat`, `gift`, `like`, `member`, `roomUser`, `follow`, `share`, `questionNew`; có demo `TikTok-Chat-Reader`. | Rất gọn nếu làm cầu nối Node.js hoặc plugin OBS Browser Source; dễ tùy biến `SignConfig` trỏ về server nội bộ. | **Rủi ro copyleft `AGPL-3.0-only`:** Triển khai thương mại/dịch vụ mạng phải coi là `AGPL-3.0` copyleft (không dùng như `MIT`); phụ thuộc tương tự vào Sign Server; có thể gián đoạn tạm thời khi TikTok cập nhật protobuf. |
| **`EulerStream/TikTok-Api-Sdk`** *(tên cũ `TikTok-Live-Api`)* | `https://github.com/EulerStream/TikTok-Api-Sdk` | `48` | `MIT` *(chỉ áp dụng cho code SDK)* | SDK đa ngôn ngữ (TS, Python, C#, Java, Go) nối tới hệ thống WebSocket + REST của EulerStream (kèm giải captcha). | Ổn định nhanh cho đội không muốn tự bảo trì chữ ký Webcast. | **Cảnh báo ranh giới SaaS:** Phần backend là **SaaS đóng, KHÔNG phải tự host**; miễn phí tối đa `2.500` req/ngày, `25` WS, `5` alert; vượt mức thu `$50/tháng` → không dùng làm kiến trúc cốt lõi R2. |
| **`pablouser1/SignTok`** | `https://github.com/pablouser1/SignTok` | `67` | `MIT` | Sign server tự host viết bằng Node.js + `JSDOM` (không chạy Chromium headless). | Nhẹ RAM, phù hợp tự host trên máy KTN cấu hình trung bình (15.4GB RAM) để thay thế EulerStream. | Cộng đồng nhỏ; cần cập nhật theo thay đổi JS ký gói tin của TikTok. |
| **`1mrnewton/tiktok-signature`** | `https://github.com/1mrnewton/tiktok-signature` | `19` | `MIT` | Sign server tự host bằng Go + Fiber + Playwright-Go. | Hiệu năng HTTP tốt, giấy phép `MIT` sạch cho triển khai thương mại. | Nặng hơn `SignTok` vì kéo trình duyệt Playwright; ít sao, ít người bảo trì. |
| **`carcabot/tiktok-signature`** | `https://github.com/carcabot/tiktok-signature` | ~1.1k | **Không có file `LICENSE` (`404`)** | Node.js + Puppeteer + Docker mở endpoint `/signature` trả `X-Bogus` / `X-Gnarly`. | Kho phổ biến nhất để tham khảo cơ chế tự ký. | **Thiếu file `LICENSE` rõ ràng** và tốn nhiều RAM do chạy headless Chromium; không khuyến nghị nhúng vào sản phẩm đóng gói. |
| *Bối cảnh đạn mạc Trung Quốc (`DouyinBarrageGrab` & `wxlivespy`)* | *(Tham chiếu trong README của `lipku/livestream`)* | — | — | `ape-byte/DouyinBarrageGrab` (bắt đạn mạc Douyin) và `fire4nt/wxlivespy` (bắt đạn mạc WeChat Channels / 微信视频号). | Hữu ích khi tham khảo mô hình hàng đợi đạn mạc của cộng đồng Trung Quốc. | **Không dùng được cho TikTok Live quốc tế/VN** vì khác hoàn toàn giao thức Webcast. |

### Bảng 2.2 — Hệ thống Digital Human & AI Livestream (Quốc tế & Cộng đồng Trung Quốc)

| Dự án / Repo | URL xác minh | Stars | Giấy phép | Stack & Yêu cầu phần cứng | Khả năng đáp ứng cho Live 9:16 | Hạn chế & Cảnh báo thương mại |
|---|---|---|---|---|---|---|
| **`Open-LLM-VTuber/Open-LLM-VTuber`** | `https://github.com/Open-LLM-VTuber/Open-LLM-VTuber` | ~15.0k (`15,039`) | `MIT` *(trừ mẫu nhân vật Live2D đi kèm)* | Python + Web/Desktop Live2D; hỗ trợ `Ollama`/`llama.cpp`/`vLLM`, `faster-whisper`/`sherpa-onnx`/`FunASR`, `GPT-SoVITS`/`CosyVoice`/`Edge-TTS`/`MeloTTS`. **Chạy 100% offline trên CPU** hoặc GPU nhỏ. | **Ứng cử viên số 1 cho Trợ giảng/Host cách điệu 2D**: ngắt lời bằng giọng nói, biểu cảm cảm xúc, nói chủ động, dịch TTS; dễ nhúng làm nhân vật góc dưới-trái trên OBS. | Thiết kế gốc cho trợ lý 1-kèm-1; cần viết bộ chuyển đổi WebSocket nhỏ để nhận bình luận TikTok và qua bộ lọc R1. |
| **`xszyou/Fay`** | `https://github.com/xszyou/Fay` | ~13.7k (`13,661`) | `GPL-3.0` | Python `3.12`, LLM chuẩn OpenAI (`Ollama`/Qwen), `FunASR`, `GPT-SoVITS`, MCP; bộ điều phối chạy CPU. | Có sẵn chế độ *"phát sóng tự động (giáo viên ảo, streamer ảo)"*, kho `qa.csv`, trí nhớ dài hạn và hỗ trợ đa luồng. | Tài liệu chủ yếu trên Feishu tiếng Trung; cấu hình mẫu `system.conf.bak` mặc định dùng khóa cloud Ali/Volcano (bắt buộc đổi sang `Ollama` + `FunASR` + `GPT-SoVITS` cục bộ); giấy phép `GPL-3.0`. |
| **`lipku/LiveTalking`** + **`lipku/livestream`** | `https://github.com/lipku/LiveTalking` <br> `https://github.com/lipku/livestream` | ~11.4k (`11,385`) <br> `98` | `Apache-2.0` (`LiveTalking`) <br> **Không có `LICENSE` (`404`)** (`livestream`) | Python `3.12`, PyTorch `2.9.1`, CUDA `12.8`; hỗ trợ `wav2lip`, `musetalk`, `ernerf`, `ultralight`; xuất WebRTC/RTMP/VirtualCam. **Bắt buộc NVIDIA GPU:** `wav2lip256` `>= RTX 3060` (60 FPS); `musetalk` `>= RTX 3080Ti` (42 FPS, đạt `inferfps` & `finalfps >= 25`). | Tiêu chuẩn công nghiệp mã nguồn mở Trung Quốc cho **100% AI siêu thực**: ghép video toàn thân, động tác chờ tự nhiên, ngắt lời, API `/human`, đẩy thẳng vào OBS VirtualCam/RTMP; `livestream` nối thêm kịch bản lặp + đọc đạn mạc + RAG. | **Không chạy được trên máy dev KTN hiện tại (không có CUDA).** README bắt buộc giữ **watermark LiveTalking** khi đăng video lên nền tảng CN; bản thương mại nâng cao thu phí; riêng `livestream` thiếu file `LICENSE`. |
| **`lanzhu1993/Digital-Human`** | `https://github.com/lanzhu1993/Digital-Human` | `2` | `MIT` | SSE + tùy chọn nối `LiveTalking`; kiến trúc nhẹ phục vụ người số livestream. | Tài liệu README **khuyến nghị rõ quay video chờ chuẩn dọc 9:16** (*`"竖版 9:16 最佳"`*), khớp trực tiếp định hướng màn hình điện thoại của KTN. | Phần tạo hình động siêu thực vẫn phải dựa vào `LiveTalking` + GPU NVIDIA. |
| **`Kedreamix/Linly-Talker`** & **`Linly-Talker-Stream`** | `https://github.com/Kedreamix/Linly-Talker` <br> `https://github.com/Kedreamix/Linly-Talker-Stream` | ~3.5k (`3,484`) <br> `155` | `MIT` <br> `Apache-2.0` | Python `3.10+`, Vue 3, WebRTC; `wav2lip`/`musetalk`/`ernerf`/`talkinggaussian`; Whisper/FunASR/SenseVoice; GPT-SoVITS/CosyVoice. Cần GPU NVIDIA cho dựng hình thời gian thực. | `Linly-Talker` hỗ trợ khung dọc **`1080×1920`**; nhánh `Stream` (2026) bổ sung WebRTC song công toàn phần + ngắt lời tức thì. | Bản `Stream` phụ thuộc `SpeechRecognition` trình duyệt (cần Chrome/Edge + HTTPS), VAD phía server vẫn đang TODO; cấu hình mặc định gọi DashScope (phải chuyển sang `Ollama`). |
| **`TMElyralab/MuseTalk`** | `https://github.com/TMElyralab/MuseTalk` | ~7.1k (`7,060`) | `MIT` | Python `3.10`, `sd-vae-ft-mse`, `whisper-tiny`, DWPose, SyncNet; **`30fps+` trên Tesla V100** (vùng mặt `256×256`). | Lõi khớp môi (*lip-sync*) v1.5 GAN+SyncNet độ nét cao cho tiếng Trung/Anh/Nhật. | Chỉ là mô-đun suy luận ảnh/video (không có khung chat/OBS/orchestrator), đòi hỏi GPU NVIDIA mạnh. |
| **`duixcom/Duix-Avatar`** & **`duixcom/Duix-Mobile`** | `https://github.com/duixcom/Duix-Avatar` <br> `https://github.com/duixcom/Duix-Mobile` | ~16.5k (`16,476`) <br> ~8.4k (`8,362`) | **`DUIX.COM COMMUNITY LICENSE`** *(Non-OSI)* | `Duix-Avatar`: Docker (FunASR + Fish-Speech + Duix.Avatar), cần **`>=130GB` ổ trống, `32GB` RAM, `RTX 4070+`**. `Duix-Mobile`: C++ Android/iOS `<120ms` trên Snapdragon 8 Gen 2. | Độ chân thực nhân bản khuôn mặt và giọng nói rất cao. | **Cảnh báo giấy phép:** Mục 2 giới hạn miễn phí tối đa **`<= 1.000` MAU** (người dùng hoạt động hàng tháng); `Duix-Avatar` dựng video offline (không phải luồng live đạn mạc); `Duix-Mobile` chỉ dành cho app native iOS/Android, không chạy web. |
| **`KKLL2025/AILiveVTuber-Stage`** | `https://github.com/KKLL2025/AILiveVTuber-Stage` | `10` | `MIT` | Python + Live2D + giao diện hiển thị bình luận (Danmaku UI). | Gọn nhẹ, tham khảo tốt cách bố trí sân khấu kèm bình luận chạy trực tiếp. | Dự án rất nhỏ/mới (10 sao), không nên dùng nguyên khối cho vận hành dài hạn. |
| **⚠️ `Ikaros-521/AI-Vtuber`** *(Luna AI)* | `https://github.com/Ikaros-521/AI-Vtuber` | ~4.7k (`4,659`) | `GPL-3.0` + **điều khoản thu 10% thương mại** | Python (`FastAPI` + React); đọc trực tiếp TikTok/Bilibili/Douyin/YouTube; Live2D/UE5/MuseTalk. | Tích hợp sẵn TikTok Live. | **LOẠI BỎ KHỎI KTN:** Dù gắn huy hiệu `GPL-3.0`, README ghi rõ *"本项目个人使用完全免费，商用抽成10%，如需商用请联系作者授权"* (**thu 10% doanh thu thương mại**). Không dùng cho tổ chức kinh doanh như KTN. |

### Bảng 2.3 — Lõi LLM, Nhận diện giọng nói (ASR), Tổng hợp giọng nói (TTS) & Avatar Web 9:16

| Nhóm | Dự án / Công cụ | URL xác minh | Stars | Giấy phép | Thông số vận hành & Độ trễ | Đánh giá cho Tiếng Việt + Tiếng Trung & Lưu ý |
|---|---|---|---|---|---|---|
| **LLM Tự host** | **`ollama/ollama`** | `https://github.com/ollama/ollama` | ~188.3k (`188,337`) | `MIT` | API REST chuẩn OpenAI cục bộ (`localhost:11434`); chạy Qwen2.5/Qwen3, DeepSeek, Gemma, Llama. | Phù hợp nhất để tự host AI song ngữ Việt–Trung; cần `6–16GB` VRAM (hoặc `16GB` RAM CPU với mô hình lượng tử hóa `1.5B–3B` Q4_K_M). |
| **LLM Tự host** | **`ggml-org/llama.cpp`** | `https://github.com/ggml-org/llama.cpp` | ~136.5k (`136,465`) | `MIT` | C/C++ `llama-server`; chạy mô hình siêu nhỏ (`0.8B–7B` GGUF) trên CPU/edge. | Lý tưởng cho máy chỉ có CPU như laptop dev KTN khi chạy 1 luồng chat đơn; thông lượng đồng thời thấp hơn `vLLM`. |
| **LLM Tự host** | **`vllm-project/vllm`** | `https://github.com/vllm-project/vllm` | ~97.7k (`97,720`) | `Apache-2.0` | Python/CUDA PagedAttention; phục vụ đa luồng tốc độ cao. | Cần server Linux có GPU NVIDIA; dư thừa cho 1 phòng live đơn lẻ. |
| **ASR Tự host** | **`SYSTRAN/faster-whisper`** | `https://github.com/SYSTRAN/faster-whisper` | ~27.1k (`27,074`) | `MIT` | CTranslate2 nhanh gấp 4 lần Whisper gốc; `large-v2` int8 tốn `2.9GB` VRAM, **`small` int8 CPU tốn `1.48GB` RAM**. | Nhận diện tốt cả tiếng Việt lẫn tiếng Trung (đã cài sẵn bản `1.2.1` trên máy KTN); cần ghép thêm Silero VAD nếu cắt luồng âm thanh liên tục. |
| **TTS Offline (VI+ZH)** | **`OHF-Voice/piper1-gpl`** *(kế nhiệm `rhasspy/piper`)* | `https://github.com/OHF-Voice/piper1-gpl` | ~6.4k (`6,434`) | `GPL-3.0` | C++/Python/HTTP server; chạy **100% trên CPU**, độ trễ **`<100ms`**. | **Xương sống TTS offline tiếng Việt (`vi_VN`) + tiếng Trung (`zh_CN`)** không cần GPU; giọng tự nhiên mức khá, ít biểu cảm hơn GPT-SoVITS nhưng ổn định tuyệt đối; lưu ý tính copyleft `GPL-3.0`. |
| **TTS Offline (ZH)** | **`hexgrad/kokoro`** | `https://github.com/hexgrad/kokoro` | ~10.4k (`10,426`) | `Apache-2.0` | 82M tham số; chạy nhanh trên CPU/GPU; hỗ trợ tiếng Trung Quan Thoại (`lang_code='z'`). | **KHÔNG hỗ trợ tiếng Việt.** Dùng chuyên biệt để đọc mẫu phát âm tiếng Trung/Pinyin chuẩn, ghép đôi cùng `piper1-gpl` (`vi_VN`). |
| **TTS Offline CPU (ZH)** | **`thewh1teagle/kokoro-onnx`** | `https://github.com/thewh1teagle/kokoro-onnx` | ~2.9k | `MIT` (code) + `Apache-2.0` (model) | ONNX Runtime chạy **CPU gần thời gian thực** (~300MB bản chuẩn / ~80MB lượng tử hóa). | Đối chiếu file `VOICES.md` (`https://huggingface.co/hexgrad/Kokoro-82M/raw/main/VOICES.md`): hỗ trợ 9 ngôn ngữ gồm tiếng Trung (`z`), **KHÔNG có tiếng Việt**. Đã cài sẵn `kokoro-onnx==0.4.7` trên máy KTN; khi nói tiếng Việt bắt buộc fallback sang `piper1-gpl` hoặc `pyttsx3`. |
| **TTS GPU (ZH)** | **`QwenAudio/CosyVoice`** *(tên cũ `FunAudioLLM/CosyVoice`)* | `https://github.com/QwenAudio/CosyVoice` | ~24.5k (`24,546`) | `Apache-2.0` | Python/FastAPI/vLLM; streaming 2 chiều **`150ms`**; hỗ trợ **chèn sửa phát âm Pinyin** + 18 phương ngữ Trung Quốc + zero-shot cloning. | Cực mạnh cho phần giảng phát âm tiếng Trung có Pinyin, nhưng **KHÔNG có tiếng Việt** trong 9 ngôn ngữ lõi và cần GPU để giữ độ trễ `150ms`. |
| **TTS GPU (ZH)** | **`bilibili/GPT-SoVITS`** *(tên cũ `RVC-Boss/GPT-SoVITS`)* | `https://github.com/bilibili/GPT-SoVITS` | ~64.3k (`64,291`) | `MIT` | Zero-shot 5 giây / fine-tune 1 phút; RTF **`0.028`** (RTX 4060Ti) / `0.526` (Apple M4 CPU). | Hỗ trợ gốc ZH/EN/JA/KO/Yue; tiếng Việt phải dùng bản fork cộng đồng; phát trực tiếp bắt buộc GPU. |
| **TTS Ràng buộc Giấy phép** | **`fishaudio/fish-speech`** | `https://github.com/fishaudio/fish-speech` | ~33.9k (`33,895`) | **`FISH AUDIO COMMUNITY LICENSE v1.0`** *(Non-OSI)* | Nhân bản giọng đa ngôn ngữ biểu cảm cao. | Giới hạn doanh thu năm **`< 500.000 USD`**, cấm cung cấp dạng Hosted Service nếu không xin phép riêng; riêng trọng số **S2-Pro dùng Research License** (hạn chế thương mại) → cẩn trọng khi dùng cho hệ thống bán hàng. |
| **TTS Miễn phí Cần mạng** | **`rany2/edge-tts`** | `https://github.com/rany2/edge-tts` | ~12.7k (`12,667`) | `LGPLv3` | Python CLI/lib; giọng `vi-VN-HoaiMyNeural`, `zh-CN-XiaoxiaoNeural` rất tự nhiên (KTN đã dùng trong `ktn-video-studio`). | **⚠️ `[MIỄN PHÍ - CẦN INTERNET]` — KHÔNG PHẢI tự host / KHÔNG chạy offline.** Gọi tới endpoint trực tuyến của Microsoft Edge; có rủi ro bị chặn kết nối nếu gọi tần suất lớn trên LIVE → chỉ giữ làm công tắc tùy chọn bên cạnh lõi offline (`piper1-gpl` / `kokoro-onnx` / `pyttsx3`). |
| **Avatar Web 2D** | **`guansss/pixi-live2d-display`** | `https://github.com/guansss/pixi-live2d-display` | ~1.5k (`1,520`) | `MIT` *(wrapper)* | TypeScript + PixiJS v6 + WebGL; biểu cảm, chuyển động Cubism 2/3/4. | Chỉ chạy PixiJS v6; bắt buộc nhúng thư viện đóng **`live2dcubismcore.min.js`** (Live2D Cubism SDK có điều khoản bản quyền thương mại theo bậc doanh thu). |
| **Avatar Web 3D** | **`met4citizen/TalkingHead`** (+ `HeadAudio`) | `https://github.com/met4citizen/TalkingHead` | ~1.7k (`1,718`) | `MIT` | Trình duyệt JS + Three.js/WebGL; mô hình GLB/VRM 3D; `HeadAudio` tính chuyển động môi theo sóng âm ngay trên trình duyệt (`MIT`). | Bộ text-to-viseme gốc chưa hỗ trợ VI/ZH, nên **bắt buộc dùng `HeadAudio`** phân tích âm thanh đầu ra (độ trễ ~50–100ms) để đồng bộ khẩu hình cho cả tiếng Việt lẫn tiếng Trung hoàn toàn bằng mã nguồn mở `MIT`. |

---

## 3. Công thái học Khung hình Dọc 9:16 & Vùng An toàn TikTok LIVE HUD

Trên màn hình điện thoại dọc, khung phát sóng OBS chuẩn `9:16` là **`1080x1920`** (tỷ lệ `0,5625`), còn vỏ giả lập mobile CSS trên nguyên mẫu R4 là **`390x844`** (tỷ lệ `0,4621`, ~`9:19,48` — sân khấu video `9:16` đặt lọt/căn giữa trong vỏ mobile và giữ cùng tọa độ phần trăm vùng mặt). Giao diện ứng dụng TikTok đè trực tiếp các cụm nút hệ thống lên trên **nền video giáo viên phủ toàn khung `100%`**: nếu đặt thẻ chữ Hán, Pinyin hay linh vật vào **vùng chết (Dead Zones)** hoặc đè lên mặt giáo viên, người xem sẽ bị che khuất và dễ vướng lỗi `Non-Interactive Content`. Về diện tích: vùng an toàn không vướng HUD TikTok (`12%–65% H × 0%–85% W`) chiếm **`45,05%`** tổng khung hình; lớp phủ tương tác góc dưới-trái (`45%–65% H × 0%–75% W`) chiếm **`15,00%`** (`< 25%`) nằm đè lên phần ngực/bàn, nên vùng mặt/khẩu hình phía trên (`12%–45% H × 0%–85% W`, `28,05%` tổng khung / `33%` chiều cao) luôn thoáng hoàn toàn, đồng thời **hơn `85%` diện tích video người thật toàn khung không bị ảnh tĩnh che khuất** (`< 50%` lớp phủ tĩnh theo chuẩn TikTok).

```text
+------------------------------------------+  0%   [Nền video giáo viên 100% toàn khung]
| [Host Pill KTN]              [Top View]  |  <- 0–12%: Thanh tên kênh & số người xem
|------------------------------------------| 12%
|                                          |
|   VÙNG MẶT & KHẨU HÌNH THOÁNG (12–45%)   |  <- 12–45% H × 0–85% W (không bị thẻ che)
|   Giáo viên 18+ (hoặc Host 100% AI+AIGC) |     Mặt, khẩu hình phát âm Pinyin,        [Nút]
|   + Bảng chữ Hán (vùng an toàn 45,05%)   |     bảng trắng rõ nét                   [Tim]
|-----------------------+------------------| 45%                                     [Share]
| [Tiểu Khổng Tử 15%]   |                  |  <- 45–65% H × 0–75% W = 15,00% (<25%):   [Quà ]
| [Thẻ Pinyin / Bộ thủ] |  (Thoáng)        |     Linh vật + Thẻ Bộ thủ tối đa 3 lớp  [~15%]
|-----------------------+------------------| 65%
|                                          |
|  [Cuộn bình luận trực tiếp]              |  <- 65–100% (Đáy ~35%) & Cạnh phải ~15%:
|  [Thẻ thông báo quà / Vùng gõ bình luận] |     VÙNG CHẾT HUD TIKTOK — CẤM ĐẶT CHỮ/NÚT
+------------------------------------------+ 100% (Khung 9:16 1080x1920 / Vỏ CSS 390x844)
```

### Bảng 3.1 — Quy chuẩn Tọa độ, Tỷ lệ & Thiết kế UI Mobile (`1080x1920` `9:16` / Vỏ `390x844`) cho KTN

| Khu vực trên khung `9:16` | Tọa độ ước lượng | Tỷ lệ & Thành phần hiển thị | Quy tắc Tuân thủ R1 & UX KTN (`thiet-ke-app-mobile` + `du-an-ktn`) |
|---|---|---|---|
| **1. Dải đầu màn hình (`Top HUD`)** | `0% – 12%` chiều cao | Logo KTN nhỏ + Tên phiên học tiếng Việt thuần tự nhiên | Giữ thoáng, không nhồi chữ để tránh đè lên thanh trạng thái người xem & số mắt xem của TikTok. |
| **2. Sân khấu chính (`Full-Bleed Teacher Canvas & Face Safe Zone`)** | **Video nền `100%` khung**; vùng mặt thoáng `12% – 45%` H × `0% – 85%` W *(tổng vùng an toàn không vướng HUD `12%–65% H × 0%–85% W = 45,05%`)* | **Bán AI:** Video giáo viên thật `18+` phủ toàn khung `100%` (mặt/khẩu hình gọn trong `12%–45%` H). <br> **100% AI:** Avatar `3D/2D` hoặc `LiveTalking` + nhãn `AIGC` (nếu siêu thực). | Video người thật chạy nền `100%` (diện tích không bị thẻ tĩnh che **`> 85%`** toàn khung, vượt xa ngưỡng **>50%**; toàn bộ dải `12%–45%` H không có bất kỳ thẻ nào che mặt — `Non-Interactive Content` `6837787798488834`). |
| **3. Vùng Tương tác Góc dưới-trái (`Interactive Zone`)** | `45% – 65%` chiều cao × `0% – 75%` chiều rộng (**`15,00%`** diện tích khung, `< 25%`) | Linh vật **"Tiểu Khổng Tử"** + **Thẻ Pinyin / 214 Bộ thủ bật nổi** (`radicals214.ts`) | Nằm đè lên phần ngực/bàn dưới của video nền `100%` (không đè vùng mặt `12%–45%`), chiếm **`15%` (`< 25%`)** nên tổng lớp phủ tĩnh luôn **`< 50%`** khung; tối đa **3 lớp thẻ** (`max 3 card layers`), tối đa 3 dòng chữ tĩnh liên tiếp; font `Be Vietnam Pro` + `Noto Serif SC`; bảng màu Học viện Đạo Nho (`#CB3D30` / `#991B1B`, `#D97706`, `#FDFBF7`, `#1F2937`). |
| **4. Vùng chết HUD TikTok (`Dead Zones`)** | Đáy `65% – 100%` (`~35%`) & Cạnh phải `85% – 100%` (`~15%`) | Cuộn bình luận thật, quà tặng, thanh nhập chat của TikTok và cột nút Tim/Chia sẻ/Quà bên phải | **CẤM đặt thẻ Pinyin, câu trả lời AI hoặc nút bấm tương tác vào hai vùng này.** Trên nguyên mẫu R4 (`390x844`), đặt ngăn kéo đăng ký học thử 7 ngày / webinar vào vùng ngón tay cái mở theo yêu cầu (tách lớp nổi `Overlay Separation`, không che chữ chính). |
| **5. Chuẩn thao tác trên nguyên mẫu Mobile (`390x844`)** | Toàn bộ nút bấm Web | Nút chạm `38px – 44px`, định dạng `Icon + Động từ 1–3 từ`, `scrollWidth <= clientWidth` | Cấm dùng `overflow-x: hidden` để che lỗi tràn ngang; **0% thuật ngữ kỹ thuật** trên màn hình người xem (không ghi `API`, `WS`, `LLM`, `TTS`, `SKU`, `LMS`, `[AI]`). |

---

## 4. So sánh & Phương án Triển khai: Bán AI (Semi-AI) vs. 100% AI Digital Human

### Bảng 4.1 — Ma trận So sánh Hai Mô hình trên Khung hình Dọc 9:16

| Tiêu chí đánh giá | Phương án A: Bán AI (Giáo viên thật + Trợ lý AI) | Phương án B: 100% AI Digital Human (Nhánh B1 Siêu thực / Nhánh B2 Cách điệu) |
|---|---|---|
| **1. Stack OSS/Tự host đề xuất** | Camera Giáo viên 18+ (`>50%`) + Trợ lý Web/OBS góc trái dưới (`TalkingHead`+`HeadAudio` `MIT` hoặc Canvas/SVG linh vật KTN) + `TikTokLive`/`TikTok-Live-Connector` (+ Simulator) + Bộ lọc R1 + Hàng đợi duyệt + `Ollama` (hoặc `pypinyin+RapidFuzz`) + `piper1-gpl` (`vi_VN`) & `kokoro-onnx` (`zh_CN`). | **B1 (Siêu thực):** `LiveTalking` (`Apache-2.0`) + `MuseTalk` (`MIT`) + `CosyVoice`/`GPT-SoVITS` + `Ollama` → OBS `9:16`. <br> **B2 (Cách điệu 2D/3D):** `Open-LLM-VTuber` (`MIT`) hoặc `TalkingHead` (`MIT`) + `piper1-gpl`/`kokoro` + `Ollama` trên khung `9:16`. |
| **2. Rủi ro Chính sách TikTok 2026** | **THẤP** — Giáo viên thật hiện diện và nói liên tục đáp ứng chuẩn **Non-Interactive Content**; linh vật 2D/3D + TTS phổ thông được miễn nhãn AIGC; hàng đợi duyệt chặn đứng lỗi **Trách nhiệm công cụ bên thứ 3**. | **CAO (B1) / TRUNG BÌNH-CAO (B2)** — Không có tiếng người thật đối đáp liên tục rất dễ ăn gậy **Non-Interactive Content** (`20/11/2026`); B1 bắt buộc gắn nhãn **AIGC** (`24/09/2026`); để chạy tự động không người trông dễ bị bóp FYF hoặc dính phạt khi bot đọc/trả lời câu troll. |
| **3. Độ tin cậy với Phụ huynh KTN** | **CAO** — Phụ huynh trả học phí `2.500k–5.000k` cho con 5–18 tuổi cần thấy **giáo viên thật uốn khẩu hình Pinyin/thanh điệu**, kết hợp AI giúp buổi học sinh động (bật thẻ Bộ thủ, chấm nhanh câu hỏi phụ huynh). | **THẤP cho chuyển đổi Phụ huynh** — Phụ huynh dễ đánh đồng 100% AI với kênh spam/lùa gà; chỉ hợp làm khung giờ demo từ vựng ban đêm hoặc thu hút người lớn tự học tò mò công nghệ. |
| **4. Công thái học 9:16** | Video giáo viên phủ toàn khung `100%` (vùng mặt & bảng chữ giữ thoáng ở `12%–45%` H); góc trái dưới `45%–65% H × 0%–75% W` chiếm `15%` (`<25%`) là "Tiểu Khổng Tử" & thẻ Bộ thủ/Pinyin — giữ `>85%` video thoáng và `<50%` lớp phủ tĩnh phía trên vùng chat `35%`. | Nhân vật AI chiếm gần trọn khung dọc; nếu dùng `MuseTalk` chỉ inpaint vùng mặt `256×256` nên phải dựng video thân nền khớp sáng phức tạp (`LiveTalking`). |
| **5. Độ trễ phản hồi (End-to-End)** | Chủ động kiểm soát: giáo viên đối đáp tức thì `0ms`; thẻ Pinyin/AI hiện sau `0.3–1.5s` sau khi bấm duyệt. | **B1:** `1.5–4.0s` (ASR/LLM + TTS + Render lip-sync GPU). <br> **B2:** `0.8–2.5s` trên CPU/GPU nhẹ. |
| **6. Phần cứng yêu cầu** | **CPU hoặc GPU phổ thông** — chạy mượt ngay trên laptop hiện tại của KTN (`Ryzen 5 4600H / 15.4GB RAM`). | **B1:** Server GPU chuyên dụng `RTX 3080Ti / 4070+ (12–16GB+ VRAM)`, `32GB RAM`, `130GB+ SSD`. <br> **B2:** CPU hoặc GPU phổ thông. |
| **7. Mức độ kiểm duyệt bắt buộc** | Hàng đợi `approve`/`reject` 1 chạm cho trợ giảng/giáo viên + bộ lọc R1 tự động. | Bộ lọc R1 cực gắt + **bộ đếm chống lặp câu / cảnh báo im lặng `>120s`** + bắt buộc **1 nhân sự trực điều phối** theo dõi thời gian thực. |

### 4.1. Phương án A — Bán AI (Khuyến nghị Ưu tiên Số 1 cho KTN)

1. **Cơ chế vận hành:** Giáo viên `18+` (đã xác thực CCCD) giảng trực tiếp bài Pinyin, 214 Bộ thủ hoặc hội thoại đi làm trên nền video toàn khung `100%` (mặt rõ ở vùng thoáng `12%–45%`, tổng lớp phủ tĩnh `<50%`). Khi bình luận của phụ huynh/người học đổ về qua `TikTokLive` (hoặc `Simulator`), Tầng 2 tự động loại bỏ bình luận chứa SĐT/Zalo/link/từ tục/dấu hiệu trẻ em xin quà. Các câu hỏi hợp lệ được AI Tầng 3 soạn sẵn câu trả lời ngắn gọn + thẻ chữ Hán/Pinyin tương ứng và xếp vào **Hàng đợi duyệt (`moderation_pending`)**.
2. **Hành động 1 chạm:** Giáo viên hoặc trợ giảng bấm **`Duyệt (Approve)`** (hoặc bật tự duyệt riêng cho các thẻ tra cứu bộ thủ an toàn) → linh vật **"Tiểu Khổng Tử"** ở góc trái dưới nhấp nháy khẩu hình theo biên độ sóng âm (`piper1-gpl` tiếng Việt + `kokoro-onnx` tiếng Trung), đồng thời bật thẻ Pinyin/Bộ thủ minh họa. Nhờ vậy, giáo viên không bị ngắt mạch giảng mà mọi phản hồi vẫn 100% sạch về pháp lý và chính sách.

### 4.2. Phương án B — 100% AI Digital Human (Hai nhánh triển khai có kiểm soát)

- **Nhánh B1 — 100% AI Siêu thực (`Photorealistic`):** Ghép `lipku/LiveTalking` (`Apache-2.0`) + `TMElyralab/MuseTalk` (`MIT`) + `QwenAudio/CosyVoice` (cho đoạn phát âm ZH/Pinyin) / `piper1-gpl` (cho đoạn thuyết minh VI) + `ollama/ollama` trên máy chủ `RTX 3080Ti/4070+`, quay video mẫu dọc `9:16` (`1080×1920`). **Điều kiện bắt buộc:** bật nhãn **AIGC** của TikTok, thiết lập bộ đếm chống lặp câu/ngưng tương tác quá 2 phút, và bố trí trực vận hành để giữ quyền PAUSE/can thiệp giọng thật khi cần (tránh án *Non-Interactive Content*).
- **Nhánh B2 — 100% AI Cách điệu 2D/3D (`Stylized`):** Dùng `Open-LLM-VTuber` (`MIT`) hoặc `met4citizen/TalkingHead + HeadAudio` (`MIT`) + `piper1-gpl` + `kokoro-onnx` + `Ollama`. Theo `Integrity & Authenticity` (`24/09/2026`), phong cách hoạt hình cách điệu + TTS phổ thông **được miễn nhãn AIGC**; tuy nhiên vẫn **phải có người trực luồng và kịch bản tương tác động** (cập nhật câu hỏi/thẻ Bộ thủ liên tục theo comment) để không bị đánh lỗi khung hình tĩnh hoặc nội dung lặp.

---

## 5. Phân cấp Phần cứng & Ánh xạ Trực tiếp vào Máy Dev Cục bộ KTN (R4)

### Bảng 5.1 — Phân cấp 3 Tầng Phần cứng Tự host (0đ Chi phí API)

| Tầng phần cứng | Cấu hình máy thực tế / Mục tiêu | Thành phần phần mềm chạy được | Mô hình Live áp dụng & Độ trễ kỳ vọng |
|---|---|---|---|
| **Tầng 1 — Máy dev cục bộ KTN hiện tại (`[LOCAL]` đã kiểm chứng)** | **CPU:** `AMD Ryzen 5 4600H` (6C/12T) <br> **RAM:** `15.4 GB` <br> **GPU:** `Radeon RX 5300M` (~3 GB VRAM) + Radeon tích hợp — **KHÔNG có NVIDIA/CUDA, chưa cài Ollama** <br> **Môi trường có sẵn:** `Python 3.14.3` (`starlette==1.6.0`, `uvicorn==0.53.0`, `websockets==16.1.1`, `kokoro-onnx==0.4.7`, `pyttsx3==2.99`, `faster-whisper==1.2.1`, `pypinyin==0.55.0`, `RapidFuzz==3.14.6`, `edge-tts==7.3.1` *[cần internet]*), `Node v24.14.0`, `ffmpeg`. *(Cổng `5173` đang bận cho `ktn-web-v2`).* | - Backend WS/REST (`Starlette + Uvicorn` trên cổng **`8000`**) <br> - Frontend 9:16 (`Vite + React + Tailwind` trên cổng **`5174`**) <br> - Bộ não CPU mặc định (`pypinyin` + `RapidFuzz` + kho KTN) <br> - TTS offline (`kokoro-onnx` ZH / `pyttsx3` VI) + tùy chọn `edge-tts` `[MIỄN PHÍ - CẦN INTERNET]` <br> - `Simulator WS` + tùy chọn `TikTokLive` | Chạy mượt **Phương án A (Bán AI)** và **Nhánh B2 (2D/SVG/TalkingHead nhẹ)** ở mức `50–300ms` cho tra cứu Pinyin/Bộ thủ & Q&A chuẩn hóa. **Không chạy được `LiveTalking/MuseTalk`** (do thiếu CUDA). |
| **Tầng 2 — Nâng cấp nhẹ trên CPU / GPU phổ thông (`16GB RAM` hoặc `RTX 3060 12GB`)** | Cài thêm trên máy dev hiện tại hoặc PC văn phòng KTN: cài `Ollama` (`qwen2.5:1.5b` / `3b` Q4_K_M) hoặc `llama.cpp`, `OHF-Voice/piper1-gpl` (`vi_VN`), `hexgrad/kokoro` (`zh_CN`), `pip install TikTokLive`, và `pablouser1/SignTok` (nếu cần). | Toàn bộ Tầng 1 + **LLM cục bộ `Ollama`** suy luận tự do theo ngữ cảnh KTN + **TTS `piper1-gpl` tiếng Việt chất lượng cao offline** + bắt bình luận live thật qua `TikTokLive`. | Chạy hoàn chỉnh **Bán AI** hoặc **2D `Open-LLM-VTuber`** hoàn toàn offline (`1–2.5s`/lượt trả lời LLM). |
| **Tầng 3 — Server GPU chuyên dụng (Sản xuất 100% AI Siêu thực)** | **`NVIDIA RTX 3080Ti / 4070+` (`12–16GB+ VRAM`)**, `32GB RAM`, `130GB+ SSD`, Ubuntu/Windows + CUDA 12.8. | `Ollama` (`7B–14B`) + `faster-whisper` (`large-v2` int8) + `QwenAudio/CosyVoice` (`150ms` ZH) + `piper1-gpl` (VI) + `lipku/LiveTalking` (`MuseTalk` `>= 25–42 FPS`). | Vận hành **Nhánh B1 (100% AI Siêu thực)** song song khung dọc `1080×1920` với độ trễ hội thoại `1.5–3.5s` (bắt buộc gắn nhãn AIGC và người giám sát). |

### 5.2. Ánh xạ Kiến trúc vào Nguyên mẫu R4 (`apps/ktn-live-prototype/`)

Để đảm bảo nguyên mẫu R4 khởi chạy ngay lập tức bằng 1 lệnh trên máy dev cục bộ KTN (`Ryzen 5 4600H / 15.4GB RAM / không CUDA / không Ollama`) mà **tuyệt đối không chạm vào mã nguồn production** (`apps/ktn-web-v2/`, `index.html`, `cloudflare-worker-sw-proxy.js`, cổng `5173`), các lớp nghiên cứu từ R2 ánh xạ trực tiếp sang cấu trúc kỹ thuật của M3 & M4 như sau:

| Lớp trong R2 | Thành phần trong `apps/ktn-live-prototype/` (M3 Backend `8000` & M4 Frontend `5174`) | Ghi chú cô lập & Tài nguyên KTN tái sử dụng |
|---|---|---|
| **Tầng 1 (Ingestion)** | `Simulator` WebSocket + REST (`/api/simulate` hỗ trợ comment, gift, like, follow, join, kịch bản mẫu) + adapter tùy chọn `TikTokLive` (an toàn khi chưa `pip install TikTokLive`). | Mặc định chạy `Simulator` offline, không phụ thuộc hạn mức `2.500` req/ngày của `EulerStream`. |
| **Tầng 2 (R1 Safety Gate)** | Bộ lọc tiền kiểm chặn từ cấm, SĐT, Zalo/FB, link/QR (`Redirecting Traffic`), gắn nhãn trẻ em (`kids_screened`), và hàng đợi duyệt Bán AI (`/api/moderation/{id}/decision`). | Tuân thủ 100% Checklist §6.2 của tài liệu R1 (`01-chinh-sach-tiktok-live-va-phap-ly-vn.md`). |
| **Tầng 3 (Bilingual AI Brain)** | Adapter cắm rút `Ollama` (`localhost:11434` nếu có) **+** động cơ CPU chạy sẵn bằng `pypinyin` + `RapidFuzz` + tri thức KTN chuẩn hóa (`Pinyin`, `214 Bộ thủ`, `HSK1-30`, bảng giá & gói Web 7 ngày / Webinar). | Tái sử dụng dữ liệu từ `apps/ktn-web-v2/src/features/radicals/data/` (chỉ đọc/tham chiếu, không sửa file gốc) và `consultation-knowledge.mjs` (0% dùng Groq/Gemini). |
| **Tầng 4 (OSS TTS & 9:16 Stage)** | Mô-đun TTS hỗ trợ `kokoro-onnx` / `pyttsx3` (100% offline) + công tắc tùy chọn `edge-tts` (`[MIỄN PHÍ - CẦN INTERNET]`), xuất biên độ sóng âm để nhấp nháy khẩu hình linh vật trên sân khấu `9:16` trong vỏ mobile `390x844`. | Bảng màu Đạo Nho (`#CB3D30`, `#D97706`, `#FDFBF7`, `#1F2937`), ảnh linh vật KTN (`assets/logo.png`, `apps/ktn-web-v2/src/features/games/assets/*.webp` — chỉ đọc/tham chiếu sang `ktn-live-prototype/frontend/`), vùng an toàn TikTok HUD, **0% từ kỹ thuật** phía người xem, tách biệt bảng điều khiển vận hành (Operator Console) và `/api/lead-preview` (không ghi DB production). |
