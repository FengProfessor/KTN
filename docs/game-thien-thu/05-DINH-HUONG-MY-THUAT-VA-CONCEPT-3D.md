> Áp dụng khi dựng hệ thống hình ảnh 3D, bảng màu Ngày/Đêm, góc Camera và bố cục cảm ứng di động cho 《Thiên Thư Hộ Tự — Vạn Lý Tâm Đăng》 bằng Three.js thuần thuật toán (`0MB model ngoài`).

# 05. ĐỊNH HƯỚNG MỸ THUẬT & BỘ VISUAL ANCHORS 3D

**Phong cách chốt:** **Đạo Nho Thủy Mặc × 3D Toybox Diorama** (lấy cảm hứng từ hình khối gỗ/gốm bo mềm kiểu *Tunic* / *Link's Awakening* kết hợp bảng màu bột Gouache ấm áp kiểu *Xưởng phim Mỹ thuật Thượng Hải*).  
**Ranh giới bắt buộc:** **0% yếu tố Rồng** (không đầu rồng, không họa tiết rồng trên thuyền, mái nhà hay con dấu) · **0% chữ kỹ thuật** trên màn chơi · **0đ chi phí file 3D/âm thanh ngoài**.

---

## 1. Danh mục 6 Khung Hình Neo (Visual Anchors Đã Kiểm Định Bằng Mắt)

| Mã khung hình | Tên file trong thư mục Artifact phiên thiết kế | Vai trò chuẩn hóa khi lập trình Three.js |
|---|---|---|
| **Concept 01** | `concept_01_nhan_vat_va_mac_chu_1796534618562.jpg` | Chuẩn hóa tỷ lệ đầu–thân chibi ấm áp và bảng màu trang phục của 4 nhân vật: Tiểu Thư Đồng, Tiểu Hùng, Thỏ Ngọc, Mặc Chủ (cửa gỗ hé sáng trái tim hồng, không tạo hình quái dị). |
| **Concept 02** | `concept_02_thuy_gioi_mobile_1796534587441.jpg` | Chuẩn hóa khung dọc `9:16` (`390x844`): góc camera `40°`, thuyền gắn mũi hoa sen & đèn tròn, quầng sáng khối `明` xua sương, khiên bảo vệ nhà dân làng, vùng kéo ngón tay thoáng ở nửa dưới. |
| **Concept 03** | `concept_03_luc_gioi_diorama_v2_1796534640695.jpg` | Chuẩn hóa Lục Giới hoàng hôn `#D97706`: 3 tầng ruộng bậc thang, rừng trúc, cầu gỗ qua suối, cổng thành đá và cỗ **Lộc Xa** do hươu gỗ cơ khí kéo. |
| **Concept 04** | `concept_04_thien_gioi_bach_hac_1796534583784.jpg` | Chuẩn hóa Thiên Giới: biển mây hồng đào–ngọc bích, đảo đá nổi nối bằng Ống Phong Đạo lốc hoa đào, **Bạch Hạc** chóp cánh chấm mực đen, và **Đại Ấn Chu Sa** tỏa hào quang Sao Khuê 8 cánh. |
| **Concept 05** | `concept_05_tranh_cuon_mo_man_1796534628716.jpg` | Chuẩn hóa bố cục và chất liệu tranh bột giấy Tuyên cho 18 Khung Tranh Cuộn mở chương (trục gỗ cẩm lai hai bên, ánh sáng tương phản lạnh–ấm kể chuyện không lời). |
| **Concept 06** | `concept_06_dai_ket_cuc_tra_am_1796534594031.jpg` | Chuẩn hóa kiến trúc Đỉnh Khuê Văn Đài (mái ngói hình học thanh tao, ô cửa tròn mặt trời, không chạm khắc rồng) và khung cảnh sum vầy bên chén trà ấm (`坐`, `茶`, `星`). |

---

## 2. Thông số Kỹ thuật Dựng Cảnh Three.js (Ánh xạ Trực tiếp từ Concept)

### 2.1. Camera, Vật liệu & Ánh sáng
- **Camera:** `PerspectiveCamera` với `FOV = 38°`, góc nghiêng chếch từ trên cao `38°–42°`, kẹp tỷ lệ rõ cho cả Desktop (`1366x860`) và Mobile (`390x844`).
- **Hình khối thu gọn 100% Procedural:**
  - Thân đò, mái đình, khối chữ, cánh diều: `ExtrudeGeometry` bo vát cạnh (`bevelEnabled: true`).
  - Đèn lồng, chum trà, thân bếp đất: `LatheGeometry`.
  - Ống Phong Đạo, vệt mực vàng Bạch Hạc: `TubeGeometry`.
  - Bông lúa, thân trúc, mây tầng, cánh hoa đào: `InstancedMesh` (gộp 1 lần vẽ duy nhất cho hàng trăm vật thể).
- **Vật liệu & Ánh sáng Studio 0MB:**
  - Nướng ánh sáng phản xạ môi trường bằng `PMREMGenerator` + `RoomEnvironment` ngay lúc khởi động.
  - Phối `MeshStandardMaterial` lì ấm (`roughness: 0.72–0.85`, `metalness: 0.05`) cho gỗ/đất/vải, kết hợp vật liệu phát sáng HDR (`emissiveIntensity: 1.8–2.6`) riêng cho nét chữ Hán, Ngọn Đèn Tâm Hỏa và Đại Ấn Chu Sa.
- **Hậu kỳ Chọn lọc:** `EffectComposer` với `WebGLRenderTarget` chuẩn `HalfFloatType` + `UnrealBloomPass` (`threshold: 1.05`, `strength: 0.35`, `radius: 0.28`). Trên thiết bị di động: khóa `DPR <= 1.5`, tắt bóng đổ thừa, giữ ngân sách **<= 150 draw calls** và **<= 300.000 triangles**.

### 2.3. Bảng Mã Màu Cảm Xúc (Color Script)
| Cõi & Thời điểm | Màu nền chủ đạo (Trời / Đất / Nước) | Màu phát sáng & Điểm nhấn tương tác |
|---|---|---|
| **Thủy Giới (Ch.1 & Ch.3)** | Sông đêm `#172554` · Sương dịu `#475569` · Băng `#BAE6FD` | Đèn hoa sen & `明` `#F59E0B` · Viền ngọc `#0D9488` · Đèn bờ `#CB3D30` |
| **Lục Giới (Ch.2 & Ch.4)** | Hoàng hôn `#D97706` · Đất ấm `#92400E` · Trúc `#16A34A` · Đá `#78716C` | Lộc Xa `#CB3D30` · Khối chữ `#FBBF24` · Giấy Tuyên `#FDFBF7` |
| **Thiên Giới (Ch.5 & Ch.6)** | Mây đào `#FBCFE8` · Bầu trời `#0891B2` · Đêm Sao Khuê `#0F172A` | Bạch Hạc `#FDFBF7` (chóp `#1F2937`) · Đại Ấn `#CB3D30` · Sao Khuê `#FDE047` |

### 2.4. An toàn Cảm ứng & Chống Đè Lớp Nổi KTN (`390x844`)
- Nửa dưới khung hình dành trọn cho vùng kéo điều khiển `touch-action: none` (nhận `pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `lostpointercapture`).
- Các vùng phủ giao diện (`HUD` trên cùng) đặt `pointer-events: none`, chỉ bật `pointer-events: auto` đúng tại nút bấm (`Nghe lại`, `Tạm dừng`, `Đúc chữ`, `Tách chữ`) để không nuốt thao tác vuốt trên canvas 3D, đồng thời chừa khoảng an toàn tránh đè `ToastViewport`, Banner cài App và nút Tư vấn của `ktn-web-v2`.
