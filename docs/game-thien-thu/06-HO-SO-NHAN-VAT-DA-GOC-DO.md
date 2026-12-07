> Áp dụng làm tài liệu chuẩn hóa mô hình 3D, tỷ lệ chiều cao, hệ khớp chuyển động (`THREE.Group`) và kiểm định góc nhìn 360 độ cho toàn bộ nhân vật của 《Thiên Thư Hộ Tự — Vạn Lý Tâm Đăng》.

# 06. HỒ SƠ NHÂN VẬT ĐA GÓC ĐỘ (3D TURNAROUND SPEC)

**Nguồn ảnh neo trong thư mục Artifact:** `char_01_...` đến `char_06b_...` (7 bảng 16:9 nền giấy Tuyên `#FDFBF7`).  
**Quy chuẩn dựng hình:** Bo cạnh mềm phong cách *Toybox Diorama*, không gai nhọn/răng nanh dọa trẻ em, **0% yếu tố Rồng**.

---

## 1. Bảng Thông Số Tỷ Lệ & Hệ Khớp Xoay 3D Toàn Dàn Nhân Vật

| Nhân vật | Ảnh neo đa góc độ | Tỷ lệ chiều cao (`1.00 = 1m` quy ước) | Điểm nhận diện chính ở 4 góc (`Chính diện · 3/4 · Ngang · Sau`) | Hệ khớp `THREE.Group` phục vụ hoạt ảnh |
|---|---|---|---|---|
| **Tiểu Thư Đồng** | `char_01_tieu_thu_dong_angles_1796535060709.jpg` | `1.00` | Búi tóc buộc đỏ, áo lam nhạt viền chu sa `#CB3D30`, tay nâng Đèn hoa sen đồng, **sau lưng đeo chéo ống trúc Bút Thần `笔`**. | `rootGroup` → `torsoGroup` (`backBrushTube` bật từ Ch.3) → `headPivot` + `armsHoldLantern`. |
| **Tiểu Hùng** | `char_02_tieu_hung_angles_1796535069388.jpg` | `0.90` | Gấu trúc mũm mĩm áo chàm viền trắng, mũ nho sinh đính ngọc bích, túi vải sọc bánh gạo, **sau lưng lộ đuôi tròn nhỏ**. | `torsoGroup` (xoay lưng 180° chắn gió bảo vệ Đèn Tâm Hỏa) + `earLeft/Right` (cụp khi hoàng hôn) + `satchelSwing`. |
| **Thỏ Ngọc** | `char_03_tho_ngoc_angles_1796535105893.jpg` | `0.85` *(gồm tai)* | Thỏ trắng tai hồng dựng đứng, khăn lụa chu sa thắt nơ sau gáy, hông trái đeo **Sổ Thiên Thư bìa vàng**, **đuôi bông tròn**. | `earCompassPivot` (xoay chỉ hướng bộ thủ quý) + `scarfRibbonWave` + `hindLegTap` (gõ nhịp 10s cuối ngày). |
| **Mặc Chủ (2 Hình thái)** | `char_04_mac_chu_2_forms_angles_1796535166312.jpg` | `1.02` | **Trái:** Áo choàng chàm trùm mũ hiền hòa, ngực gắn cửa gỗ chữ `门` hé lộ tim sáng hồng (`心`). **Phải:** Cậu bé áo vải mộc kem, ngón trỏ chấm mực nhỏ. | `cloakGroup` + `chestDoorLeft/RightPivot` (mở dần từ `15° → 110°` khi ghép chữ `间`) + `heartGlowMesh`. |
| **Mặc Thực (4 loài)** | `char_05_mac_thuc_quai_angles_1796535365067.jpg` | `0.38` – `0.85` | 4 cột × 3 góc (`Chính diện · Ngang · Trên xuống`): *Mực Bùn* (`0.38`), *Mực Băng* (`0.50`), *Mực Cánh Dơi* (`0.48`), *Tướng Giáp Mực* (`0.85` có giáp vai & khiên cửa đóng). | `squashStretchBody` + `eyeLookTarget` + `wingFlapPivot` (loài Mây) + `doorShieldPivot` (Tướng Giáp). |
| **Mẹ Tần (Ch.1)** | `char_06a_dan_lang_ch1_2_3_angles_1796535094857.jpg` | `1.32` | Khăn nâu vấn tóc, **áo tơi lá cọ đan lớp dày sau lưng**, tay cầm đèn lồng giấy. | `headNod` + `lanternSwing` + `handsPrayerThanks` (chắp tay cảm ơn khi màn chữa lành). |
| **Cụ Cẩn (Ch.2)** | `char_06a_dan_lang_ch1_2_3_angles_1796535094857.jpg` | `1.35` | Tạp dề da nâu buộc dây chéo sau lưng, tay cầm búa rèn nhỏ. *(Khi dựng 3D chính thức, thêm áo vải nâu nhạt mỏng mặc bên trong tạp dề cho kín đáo, ấm áp).* | `torsoSitPose` (tựa cây `休`) + `armHammerLift` + `cheerBounce`. |
| **Bé Tiểu Anh (Ch.3)** | `char_06a_dan_lang_ch1_2_3_angles_1796535094857.jpg` | `0.95` | Áo chàm gọn, **hai bím tóc tết buộc dây sau lưng**, hai tay ôm nghiên mực đá vỡ. | `headShyLookDown` → `headLiftSmile` (ngẩng mặt cười khi đúc `清` & `谢`). |
| **Chú Tín Già (Ch.4)** | `char_06b_dan_lang_ch4_5_6_angles_1796535061749.jpg` | `1.32` | Kính tròn đồng, **gùi mây vuông sau lưng đầy phong thư buộc nơ đỏ**. | `backpackLettersGroup` + `armKnockDoor` (gõ cửa `问`). |
| **Lão Vọng Đăng (Ch.5)** | `char_06b_dan_lang_ch4_5_6_angles_1796535061749.jpg` | `1.40` | Râu tóc bạc búi cao, áo xám mây thanh thoát, que đồng châm đèn. | `armRaiseLampRod` + `robeSway`. |
| **Thầy Nghiêm (Ch.6)** | `char_06b_dan_lang_ch4_5_6_angles_1796535061749.jpg` | `1.36` | Áo dài thâm, tóc bạc hiền từ, hai tay nâng ấm trà đất nung. | `kneelOfferPaper` → `sitPourTeaPose` (`坐` · `茶`). |
