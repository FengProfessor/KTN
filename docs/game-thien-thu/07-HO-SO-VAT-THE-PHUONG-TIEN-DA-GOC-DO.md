> Áp dụng làm tài liệu chuẩn hóa mô hình 3D thuật toán (`Procedural Three.js`), vị trí khay chứa bộ thủ và khung va chạm vật lý cho 9 Phương tiện Tam Giới, 6 Pháp bảo và 4 Kiến trúc của 《Thiên Thư Hộ Tự — Vạn Lý Tâm Đăng》.

# 07. HỒ SƠ VẬT THỂ & PHƯƠNG TIỆN ĐA GÓC ĐỘ (3D PROP & VEHICLE SPEC)

**Nguồn ảnh neo trong thư mục Artifact:** `prop_01_...` đến `prop_05_...` (5 bảng 16:9 nền giấy Tuyên `#FDFBF7`).  
**Quy chuẩn:** `0MB` model tải ngoài · **0% yếu tố Rồng** (đặc biệt ở mũi thuyền, mái lầu, núm con dấu và bệ bia đá).

---

## 1. Phương tiện Tam Giới (9 Mẫu Tiến hóa — Đủ góc Ngang · Trên xuống · 3/4)

| Cõi & Ảnh neo | Tên phương tiện & Giai đoạn mở | Số ô khay chữ trên boong/thùng (Chuẩn 3D) | Thành phần hình khối Three.js & Khung va chạm (`X × Y × Z`) |
|---|---|---|---|
| **Thủy Giới**<br>`prop_01_thuy_gioi_ships_angles_1796535153103.jpg` | 1. **`Đò Tre Mộc`** *(Màn 1-1)* | **3 ô** dọc trục Z | `CylinderGeometry` ghép ống tre + dây buộc `TorusGeometry`. Khung va chạm `1.8 × 0.45 × 3.2`. |
| **Thủy Giới** | 2. **`Thanh Ngọc Thuyền`** *(Cuối 1-2)* | **5 ô** dọc *(ảnh Top-Down đủ 5 ô; góc 3/4 minh họa 4 ô — code chốt 5 ô)* | Thân `ExtrudeGeometry` viền ngọc + **mũi hoa sen gỗ** + đèn tròn đuôi. Khung va chạm `1.7 × 0.8 × 3.8`. |
| **Thủy Giới** | 3. **`Khuê Văn Ngự Chu`** *(Đầu 3-1)* | **8 ô (`2×4`)** boong trước *(ảnh minh họa 4–6 ô — code chốt 8 ô)* | Khoang ngói lưu ly xanh có cửa tròn Khuê Văn + **đèn hoa sen mũi** ở mọi góc. Khung va chạm `2.1 × 1.5 × 4.6`. |
| **Lục Giới**<br>`prop_02_luc_gioi_carts_angles_1796535163321.jpg` | 4. **`Xe Trúc Nhỏ`** *(Màn 2-1)* | **3 ô** dọc | Khung thanh tre + 2 bánh `TorusGeometry`. Khung va chạm `1.6 × 1.0 × 2.8`. |
| **Lục Giới** | 5. **`Lộc Xa Tiểu Hùng`** *(Cuối 2-2)* | **5 ô** hình chữ X | Thùng đỏ chu sa + **hươu gỗ cơ khí khớp bánh răng đồng** *(quy ước xoay trục về `-Z`)*. Khung va chạm `1.8 × 1.3 × 4.0`. |
| **Lục Giới** | 6. **`Kim Các Xa`** *(Đầu 4-1)* | **8 ô (`2×4`)** | 4 trụ lầu mái vàng, phù điêu hươu gỗ trên nóc, **Cờ Lệnh đỏ viền vàng** phía sau. Khung va chạm `2.1 × 1.9 × 4.4`. |
| **Thiên Giới**<br>`prop_03_thien_gioi_flyers_angles_1796535060690.jpg` | 7. **`Diều Giấy Tuyên`** *(Màn 5-1)* | **3 ô** gắn khung | Mặt phẳng `ShapeGeometry` vẽ mây mực mặt trên, lộ nan tre mặt dưới + 2 dải đuôi. Khung va chạm `2.2 × 0.4 × 2.4`. |
| **Thiên Giới** | 8. **`Vân Đẩu Ngũ Sắc`** *(Cuối 5-2)* | **5 ô** trên bề mặt mây | Cụm `SphereGeometry` 3 màu pastel (đào–vàng–ngọc) + dải lụa `TubeGeometry`. Khung va chạm `2.0 × 1.0 × 2.2`. |
| **Thiên Giới** | 9. **`Bạch Hạc Thư Pháp`** *(Đầu 6-1)* | **8 ô** ánh sáng nối đuôi | Thân cổ cong `Tube/Lathe` + **chóp cánh & đuôi chấm mực đen**, yên đệm giữa lưng. Khung va chạm `2.6 × 0.9 × 2.8`. |

---

## 2. Pháp Bảo, Khối Chữ & Kiến Trúc Tương Tác (`prop_04` & `prop_05`)

| Nhóm & Ảnh neo | Vật thể | Chi tiết hình khối đa góc độ & Cơ chế Three.js |
|---|---|---|
| **Pháp bảo & Khối chữ**<br>`prop_04_phap_bao_va_khoi_chu_angles_1796535070560.jpg` | **Ngọn Đèn Tâm Hỏa** | 8 cánh sen đồng đối xứng quanh lõi sáng HDR (`emissiveIntensity: 2.4`), rõ cả góc nhìn Đỉnh và Ngang. |
| | **Bút Thần (`笔`)** | Cán trúc xanh chia đốt rõ ràng, ngòi lông trắng chấm mực vàng dẫn tia vẽ nét (`TubeGeometry`). |
| | **Đại Ấn Chu Sa** | Khối vuông đỏ chu sa, **núm cầm nụ sen tròn trơn** (0% chạm khắc), mặt đáy khắc triện vuông đồng tâm. |
| | **Ấn Huyền Ngọc** | Khối ngọc xanh đen thẫm viền chỉ vàng 2 tầng trên–dưới, núm cầm vát cạnh tối giản. |
| | **Khối Bộ Thủ & Khung Cửa `门`** | Khối gỗ–ngọc có **mộng ghép chữ thập 4 cạnh** để khớp Trái–Phải/Trên–Dưới, kèm khung gỗ 3 mặt mở đáy lồng chữ. |
| | **Sổ Thiên Thư & Thẻ Tre** | Cuốn sách bìa viền vàng trang kem ấm + cuộn thẻ tre thanh rời buộc dây lụa đỏ. |
| **Kiến trúc Tam Giới**<br>`prop_05_kien_truc_tam_gioi_angles_1796535081003.jpg` | **Bia Đá Trấn Giang & Cờ Lớp** | Bia đá xanh đặt trên **bệ đá hoa sen vuông chạm sóng nước** (0% bệ rùa) + cột cờ lụa đỏ bên cạnh. |
| | **Bếp Lò Đất Cụ Cẩn** | Lò đất tròn ấm có cửa lửa cam rực, nồi đất đặt trên và ống khói cong ra sau. |
| | **Cổng Thành Đá Đóng Mở** | Vòm đá xám với 2 cánh cửa gỗ bản lề mở góc `0° ↔ 85°` theo nhịp hồi trống canh. |
| | **Gác Khuê Văn Đài** | Lầu gỗ 2 tầng mái ngói hình học trơn (0% chạm khắc), tầng 2 nổi bật **vách cửa tròn tỏa 8 nan tia mặt trời**. |
