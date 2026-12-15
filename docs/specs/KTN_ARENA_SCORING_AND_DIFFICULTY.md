# Nghiên Cứu Hệ Thống Tính Điểm Công Bằng, Độ Khó 5 Tầng & Đấu Trường WordCrush Hán Tự — Khổng Tử Nhí (KTN)

> Tài liệu thiết kế chuẩn cho **Đấu Trường Tiếng Trung Khổng Tử Nhí (`ktn-web-v2`)**: Bảng Xếp Hạng Online **Ngày / Tuần / Tháng / Quý / Năm**, Công thức Tính điểm Công bằng 2 Trục, Độ khó Nhận thức 5 Tầng cho HSK 1–6 & YCT 1–7, **8 Trò chơi Tự luyện**, và **Đấu trường WordCrush Hán Tự PvP 1v1** (Người vs Người hoặc Bot AI 5 cấp).

---

## 1. Khung Độ Khó Nhận Thức 5 Tầng (5-Tier Chinese Cognitive Difficulty)

Thay vì chỉ thay đổi vài giây đồng hồ, 5 tầng độ khó của Khổng Tử Nhí tác động trực tiếp vào **5 trục nhận thức Hán ngữ**:

1. **Hiển thị hỗ trợ âm đọc (Pinyin & Hán-Việt Scaffolding)**:
   - Tầng 1–2 hiển thị Pinyin (Tầng 1 kèm Hán-Việt) giúp học viên mới ánh xạ âm – hình.
   - Tầng 3 **ẩn Pinyin** (buộc nhận diện trực tiếp mặt chữ Hán).
   - Tầng 4–5 **ẩn cả Pinyin lẫn Hán-Việt**, đồng thời siết thời gian và dùng nhiễu cận hình/đồng âm.
2. **Độ tương đồng của đáp án nhiễu (Confusable Hanzi & Pinyin Distractors)**:
   - Tầng 1: nhiễu khác hoàn toàn bộ thủ và thanh điệu.
   - Tầng 2: nhiễu cùng cấp độ HSK/YCT.
   - Tầng 3: nhiễu cùng chữ Hán thành phần hoặc cùng vận mẫu/thanh mẫu.
   - Tầng 4–5: nhiễu cận hình (ví dụ `买 / 卖`, `已 / 己`, `晴 / 睛`) hoặc đồng âm khác thanh điệu (`zh / z`, `ch / c`, `sh / s`, thanh 1–4).
3. **Áp lực thời gian & Cơ chế sinh tồn (TBRS Time Pressure & Lives)**:
   - Tầng 1–4: thời gian chuẩn rút dần (`75s → 65s → 55s → 50s`).
   - Tầng 5 (*Trạng Nguyên*): thời gian gắt `45s` kèm **3 mạng sinh tử (`❤️❤️❤️`)**.
4. **Lưới & Chướng ngại WordCrush Hán Tự**:
   - Lưới mở rộng từ `5×5` (4 hướng, hiện Pinyin trên từng ô ngọc) → `8×8` (8 hướng chéo, ẩn Pinyin, có **Ô Băng `❄️`** và **Ô Bom đếm ngược `💣`**).

| Tầng | Danh hiệu tầng | Hệ số AP | Pinyin / Hán-Việt | WordCrush Hán Tự | Chướng ngại | Gợi ý | Chiến lược nhiễu |
|---|---|---|---|---|---|---|---|
| **1** | **Nhập Môn** | `×1.00` | Hiện Pinyin + Hán-Việt | `5×5` · 4 hướng · có Pinyin | Không | 2 lần | Nhiễu khác nghĩa & khác chữ |
| **2** | **Thông Thạo** | `×1.35` | Hiện Pinyin | `6×6` · 4 hướng · có Pinyin | Không | 1 lần | Nhiễu cùng cấp độ |
| **3** | **Tinh Thông** | `×1.75` | **Ẩn Pinyin** | `7×7` · **8 hướng chéo** | Chữ nhiễu | 1 lần | Chung chữ Hán / gần Pinyin |
| **4** | **Cao Thủ** | `×2.25` | **Ẩn Pinyin & Hán-Việt** | `7×8` · 8 hướng chéo | **Ô Băng (`❄️`)** | 0 lần | Đồng âm / cận hình |
| **5** | **Trạng Nguyên** | `×3.00` | **Ẩn toàn bộ** + 3 mạng | `8×8` · 8 hướng chéo | **Ô Băng + Ô Bom (`💣`)** | 0 lần | Nhiễu đối kháng & sinh tử |

---

## 2. Hệ Thống Tính Điểm Công Bằng 2 Trục (Dual-Track Fair Scoring)

### Trục A: PvP Skill Rating (`MMR` Glicko-2 / Dynamic Elo) & Khoa Bảng
- Khởi điểm `MMR = 1000`, `RD = 200`.
- **7 Bậc Khoa Bảng Khổng Tử Nhí**:
  - `Đồng Sinh` (`< 1000`) · `Tú Tài` (`1000–1199`) · `Cử Nhân` (`1200–1399`) · `Cống Sĩ` (`1400–1599`) · `Tiến Sĩ` (`1600–1799`) · `Bảng Nhãn` (`1800–1999`) · `Trạng Nguyên` (`2000+`).
- **Luật Chống Bắt Nạt (Bully Rule)**: Nếu `myMMR - oppMMR > 400`, thắng chỉ cộng tối đa `+2 MMR`.

### Trục B: Điểm Sân Chơi (`Arena Points - AP`) theo Ngày / Tuần / Tháng / Quý / Năm
- Mọi kỳ tổng hợp theo múi giờ **`Asia/Ho_Chi_Minh` (UTC+7)**.
- **Tự luyện (8 Trò chơi)**:
  $$\text{AP}_{\text{solo}} = \text{round}\Big(\text{BaseNorm} \times M_{\text{diff}} \times \text{Accuracy}^{1.5} \times F_{\text{speed}} \times F_{\text{combo}} \times F_{\text{fatigue}} \times F_{\text{smurf}}\Big)$$
  - `Accuracy < 50%` → **0 AP** (chống bấm bừa cày điểm).
  - **Giảm dần chống cày trong ngày**: Ván 1–10 nhận `100%`, ván 11–20 nhận `60%`, ván 21–30 nhận `30%`, ván 31+ nhận `10%`.
  - **Chống cày cấp dễ (`Smurf Dampener`)**: Người có MMR cao chơi lại tầng thấp (`<= T_rank - 2`) chỉ nhận `45%` AP.
- **Đối kháng WordCrush Hán Tự PvP (`VS Người / Bot 5 cấp`)**:
  - **Thắng**: Cộng `+AP` (thắng đối thủ mạnh hơn thưởng tới `1.35×`, thắng Bot nhận `0.85×` so với thắng Người thật) + Cộng `+MMR`.
  - **Thua**: **Trừ `-AP` thật trên BXH** + Trừ `-MMR` (nếu thua sát nút `≥ 85%` điểm đối thủ được giảm `25%` mức phạt; bỏ trận giữa chừng bị phạt `1.25×`).

---

## 3. Danh Mục 8 Trò Chơi Đa Dạng Tại Khổng Tử Nhí

1. **WordCrush Hán Tự (Tự luyện & PvP 1v1)** *(Mới)*: Nối chuỗi ngọc Hán tự tạo từ 2–4 chữ đúng nghĩa/mục tiêu + từ thưởng, kích nổ ô Sét / Vàng / phá Băng / gỡ Bom.
2. **Bắt Thanh Điệu & Pinyin (`tone-master`)** *(Mới)*: Nghe âm bản xứ và phân biệt 4 thanh điệu + các cặp âm dễ nhầm (`zh/z, ch/c, sh/s, b/p, d/t`).
3. **Rồng Hán Tự (`hanzi-chain` — 词语接龙)** *(Mới)*: Nối đuôi từ vựng nơi chữ Hán cuối là chữ đầu của từ tiếp theo (ví dụ `中国 → 国家 → 家人 → 人民`).
4. **Ghép Chữ Tạo Từ (`hanzi-craft`)** *(Mới)*: Lắp ghép các mảnh Hán tự thành từ ghép đúng, có chữ mồi nhử ở Tầng 3–5.
5. **Lật Thẻ Trí Nhớ (`memory-flip`)** *(Nâng cấp 5 tầng)*.
6. **Chớp Nhoáng (`speed-blitz`)** *(Nâng cấp 5 tầng — ẩn Pinyin ở Tầng 3–5, nhiễu cận hình)*.
7. **Bắn Bóng Bay (`balloon-pop`)** *(Nâng cấp 5 tầng — tốc độ & nhiễu thông minh)*.
8. **Bắn Zombie (`zombie-defender`)** *(Nâng cấp 5 tầng — phòng thủ 3 làn với tốc độ và Pinyin theo tầng)*.
