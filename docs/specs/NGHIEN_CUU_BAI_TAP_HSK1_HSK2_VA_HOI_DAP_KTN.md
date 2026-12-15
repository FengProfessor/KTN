# Nghiên cứu & Chuẩn hóa Hệ thống Bài tập SBT HSK 1–HSK 2 & Hỏi đáp Học viên (KTN)

> **Phạm vi:** Rà soát thực tế dữ liệu khóa **New HSK 1 (3.0)** (`6adadba969897b0002482ca5`), **New HSK 2 (3.0)** (`6af2d9719a8b000002ad4bc0`), **PDF Hướng dẫn làm SBT HSK chuẩn (6 trang)** và luồng **Bài tập ↔ Hỏi đáp bài học** trên ứng dụng Web V2 (`apps/ktn-web-v2`).

---

## 1. Kết quả Audit Hiện trạng (Trước khi nâng cấp)

| Hạng mục | Hiện trạng phát hiện trong hệ thống | Sai lệch so với PDF SBT chuẩn | Tác động tới học viên & giáo viên |
|---|---|---|---|
| **HSK 1 — Số trang SBT (`sbtPage`)** | `HSK1_LESSON_META` đang trỏ trang `11, 17, 23, 29, ..., 123`. | Lệch hoàn toàn so với trang thực tế trong SBT HSK 1 (`04`, `08`, `11–12`, `15–21`, `23–30`, `32–38`, `42–47`, `50–56`, `58–65`, `67–74`, `76–83`, `85–92`, `95–101`, `103–110`, `113–119`). | Học viên bấm `Xem bài tập` bị mở sai trang, mất thời gian dò mục lục. |
| **HSK 1 — Phân tách nhiệm vụ theo kỹ năng** | Mới gộp chung thành 1 đoạn văn chung chung *"Thu âm đọc bài khóa hoặc chụp ảnh SBT..."*. | Chưa tách rõ từng bước theo PDF: **Luyện viết chữ Hán (trang/bài)** · **File 1 `听读练`** · **File 2 `模拟测练`** · **Phần Đọc hiểu** · **Bài thi mô phỏng trang 122**. | Học viên không biết phải nghe file nào trước (`听读练` vs `模拟测练`), làm từ bài nào tới trang nào. |
| **HSK 1 — Tiêu đề Bài 4** | Video bài giảng cũ đang để `这是我的一家 (Đây là gia đình của tôi)`. | PDF SBT Bài 4 là `我有两个孩子`. | Cần giữ tên video để khớp bài giảng, đồng thời ghi chú song song tên SBT `我有两个孩子` để học viên nhận diện 100%. |
| **HSK 1 — Đề mô phỏng & File nghe `模拟测试`** | Chưa có thẻ **Bài thi mô phỏng HSK cấp 1** ở Bài 15; trên CloudFront `.../hsk1-3.0/audio/sbt/模拟测试.mp3` trả về **`403`** (chưa upload lên CDN). | Thiếu bước tổng kết làm **Bài thi mô phỏng HSK cấp 1 từ trang 122 (file nghe `模拟测试`)**. | Cần bổ sung hướng dẫn ngay trong Bài 15 trên App và upload file nghe `模拟测试.mp3` lên CloudFront/S3. |
| **HSK 1 — Lỗi đánh số ở PDF gốc (Bài 15)** | PDF trang 2–3 đánh số Bài 15 là `4, 5, 6`. | Thực tế là `1, 2, 3`. | App tự chuẩn hóa thành bước `1, 2, 3` dễ hiểu. |
| **HSK 2 — Toàn bộ 15 bài (`6af2d9719a8b000002ad4bc0`)** | 100% các bài đang trả về *"Chưa có bài tập cần nộp cho bài này."* (`assigned: false` với bài không có `COURSE_UNIT_MAP`), thiếu tên tiếng Trung/Việt từng bài và chưa có cấu hình trang SBT `03–150` + Đề mô phỏng trang `152`. | Chưa có bộ **File 1–File 15** nghe hiểu + phần Đọc + phần Viết theo PDF; kiểm tra `hsk2-3.0/docs/HSK2_SBT.pdf` trên CloudFront hiện **`403`** (chưa upload bộ PDF/MP3 HSK 2 lên CDN). | Cần kích hoạt toàn bộ **15 bài SBT chuẩn + Đề mô phỏng HSK 2** ngay trong hệ thống, và bàn giao checklist file PDF/MP3 cần upload lên CloudFront. |
| **HSK 2 — Lỗi đánh máy ở PDF gốc (Bài 15)** | PDF trang 5 ghi *"Bài 15: Nghe file 14, làm bài tập trang 143-145"*. | Đây là lỗi đánh máy lặp chữ "file 14" từ Bài 14 → đúng phải là **file nghe Bài 15** (`File 15`). | Hiển thị rõ **File 15** kèm ghi chú tránh học viên mở nhầm file Bài 14. |
| **Liên thông Bài tập ↔ Hỏi đáp** | Học viên làm SBT gặp câu khó phải tự bấm chuyển sang tab `Hỏi đáp`, tự gõ lại tên bài, số trang SBT và loại kỹ năng. | Thiếu cầu nối 1 chạm từ từng dòng bài tập SBT sang Hỏi đáp. | Tăng ma sát, giáo viên thiếu ngữ cảnh *"học viên đang hỏi câu nào trang nào trong SBT"*. |

---

## 2. Bộ Giáo trình Bài tập SBT Chuẩn (30 Bài + 2 Đề Mô phỏng)

### 2A. New HSK 1 (3.0) — 15 Bài + Bài thi mô phỏng cấp 1

| Bài | Tiêu đề chuẩn (SBT) | Nhiệm vụ chi tiết theo đúng thứ tự | Trang SBT | File nghe tương ứng | Đề mô phỏng |
|---|---|---|---|---|---|
| **1** | `AI 小语，你好！` | 1. Nghe file 1 `听读练`, làm bài tập `1–5` | `04` | File 1: `听读练` (+ `语音`) | — |
| **2** | `我叫李文` | 1. Nghe file 1 `听读练`, làm bài tập `1–4` | `08` | File 1: `听读练` (+ `语音`) | — |
| **3** | `我是中国人` | 1. Nghe file 1 `听读练`, làm bài tập `1–4` | `11, 12` | File 1: `听读练` (+ `语音`) | — |
| **4** | `我有两个孩子` *(Video: 这是我的一家)* | 1. Nghe file 1 `听读练` (`1–4`) · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `15` · `16–18` · `19–21` | File 1 `听读练` · File 2 `模拟测练` | — |
| **5** | `今天我休息` | 1. Nghe file 1 `听读练` (`1–3`) · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `23, 24` · `25–27` · `28–30` | File 1 `听读练` · File 2 `模拟测练` | — |
| **6** | `你的手机号是多少？` | 1. Nghe file 1 `听读练` (`1–2`) · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `32` · `33–35` · `36–38` | File 1 `听读练` · File 2 `模拟测练` | — |
| **7** | `我晚上六点半下班` | 1. Nghe file 2 `模拟测练` · 2. Phần đọc | `42–44` · `45–47` | File 2 `模拟测练` | — |
| **8** | `我爸爸也在医院工作` | 1. Luyện viết chữ Hán bài `2–4` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `50` · `51–53` · `54–56` | File 2 `模拟测练` | — |
| **9** | `我明天上午在学校学习` | 1. Luyện viết chữ Hán bài `1–3` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `58, 59` · `60–62` · `63–65` | File 2 `模拟测练` | — |
| **10** | `这儿的苹果真便宜` | 1. Luyện viết chữ Hán bài `1–3` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `67, 68` · `69–71` · `72–74` | File 2 `模拟测练` | — |
| **11** | `我读大学呢` | 1. Luyện viết chữ Hán bài `1–3` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `76, 77` · `78–80` · `81–83` | File 2 `模拟测练` | — |
| **12** | `昨天下雪了` | 1. Luyện viết chữ Hán bài `1–3` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `85, 86` · `87–89` · `90–92` | File 2 `模拟测练` | — |
| **13** | `请给我一杯茶` | 1. Luyện viết chữ Hán bài `2, 3` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `95` · `96–98` · `99–101` | File 2 `模拟测练` | — |
| **14** | `我看了一个电影` | 1. Luyện viết chữ Hán bài `1, 2` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `103, 104` · `105–107` · `108–110` | File 2 `模拟测练` | — |
| **15** | `大兴机场见` | 1. Luyện viết chữ Hán bài `2` · 2. Nghe file 2 `模拟测练` · 3. Phần đọc | `113` · `114–116` · `117–119` | File 2 `模拟测练` + `模拟测试` | **Trang 122** |

### 2B. New HSK 2 (3.0) — 15 Bài + Bài thi mô phỏng cấp 2

Cấu trúc chuẩn đều cả 15 bài gồm **3 chặng**: **(1) Nghe file tương ứng (`03–05` … `143–145`) → (2) Phần đọc (`06–09` … `146–149`) → (3) Phần viết (`10` … `150`)**, riêng **Bài 15** mở thêm **Bài thi mô phỏng HSK cấp 2 từ trang 152 (file nghe `模拟测试`)** và chuẩn hóa tên file nghe của Bài 15 thành **File 15** *(thay cho lỗi gõ nhầm "file 14" trên bản PDF gốc)*.

| Bài | Tiêu đề chuẩn (HSK 2) | Nghe (File & Trang) | Đọc hiểu (Trang) | Phần viết (Trang) |
|---|---|---|---|---|
| **1** | `她请我们吃了北京烤鸭` | File 1 · `03–05` | `06–09` | `10` |
| **2** | `还是打车去北大吧` | File 2 · `13–15` | `16–19` | `20` |
| **3** | `我想西安旅游` | File 3 · `23–25` | `26–29` | `30` |
| **4** | `你穿红色的很好看` | File 4 · `33–35` | `36–39` | `40` |
| **5** | `第一次去中国朋友家` | File 5 · `43–45` | `46–49` | `50` |
| **6** | `小雪生日快乐` | File 6 · `53–55` | `56–59` | `60` |
| **7** | `他篮球打得很好` | File 7 · `63–65` | `66–69` | `70` |
| **8** | `虽然你忘了，但是我记得` | File 8 · `73–75` | `76–79` | `80` |
| **9** | `我去买杯奶茶` | File 9 · `83–85` | `86–89` | `90` |
| **10** | `就要考试了` | File 10 · `93–95` | `96–99` | `100` |
| **11** | `我最喜欢吃中国菜` | File 11 · `103–105` | `106–109` | `110` |
| **12** | `这里比北京冷多了` | File 12 · `113–115` | `116–119` | `120` |
| **13** | `我们爱上中文课` | File 13 · `123–125` | `126–129` | `130` |
| **14** | `一个人过年多没意思啊` | File 14 · `133–135` | `136–139` | `140` |
| **15** | `我想再去一次中国` | File 15 *(bản in ghi file 14)* · `143–145` | `146–149` | `150` + **Đề mô phỏng trang 152** |

---

## 3. Nghiên cứu Hệ thống Hỏi đáp Khép kín theo SBT (Homework ↔ Q&A Loop)

### 3.1. Vấn đề cần giải quyết
Với học viên học qua video (nhất là học sinh nhỏ tuổi học HSK 1–2):
1. **Điểm nghẽn phổ biến nhất xảy ra lúc làm SBT:** Không nghe kịp đoạn `模拟测练`, nhầm thứ tự nét viết chữ Hán (từ Bài 8 HSK 1 trở đi), hoặc không hiểu vì sao đáp án Đọc/Viết lại sai.
2. Nếu tab **Bài tập** và tab **Hỏi đáp** tách rời hoàn toàn, học viên dễ bỏ cuộc hoặc nhắn rời rạc vào chat lớp khiến giáo viên không biết thuộc trang SBT nào.

### 3.2. Thiết kế Vòng lặp Khép kín 4 Bước
1. **Làm SBT từng chặng ngay trong tab `Bài tập`:** Hiển thị danh sách việc cần làm được đánh số `1 → 2 → 3` kèm số trang, tên file nghe (`File 1 听读练`, `File 2 模拟测练`) và nút **`Nghe file`** mở thẳng sang `Học liệu`.
2. **Nút 1 chạm `Hỏi` ngay cạnh từng mục SBT (và nút `Hỏi giáo viên bài tập này`):** Tự động mở tab **`Hỏi đáp`**, mở sẵn khung đặt câu hỏi và điền trước ngữ cảnh chuẩn (VD: `"[Nghe SBT] Bài 4 · Trang 16-18 (File 2 模拟测练): "`), chọn sẵn thẻ chủ đề (`Nghe SBT` / `Đọc · Viết SBT` / `Phát âm` / `Bài giảng`).
3. **Giáo viên nhận câu hỏi & chấm chữa đa phương tiện:** Trong `Hỏi đáp` (mục Giáo viên), thầy/cô thấy ngay học viên vướng phần `Nghe SBT` hay `Đọc · Viết SBT`, mở đúng trang SBT kiểm tra và trả lời bằng **chữ giải thích + `Ghi âm (+2đ)` + `Video (+5đ)`**, hưởng trọn cơ chế thi đua điểm (`+5đ` trả lời đầu, `+3đ < 2h`, `+10đ Đã hiểu bài`).
4. **Hoàn tất bài tập SBT:** Sau khi bấm **`Đã hiểu bài`**, học viên quay lại tab **`Bài tập`** chụp ảnh trang SBT/vở viết hoặc thu âm đọc bài để nộp cho giáo viên chấm điểm.

### 3.3. Danh sách Tài nguyên CDN cần bổ sung thêm để đồng bộ 100% Live
- **HSK 1:** File nghe đề mô phỏng **`模拟测试.mp3`** đặt tại `resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/hsk1-3.0/audio/sbt/模拟测试.mp3` (hiện đang `403` trên CloudFront).
- **HSK 2:** Bộ tài liệu PDF (`HSK2_SGK.pdf`, `HSK2_SBT.pdf`) và 16 file nghe (`File 1..15` + `模拟测试.mp3`) dưới `hsk2-3.0/docs/` và `hsk2-3.0/audio/sbt/` khi sẵn sàng phát hành bản đọc trực tuyến trên app.
