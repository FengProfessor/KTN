# Tài liệu Hệ thống Học Viện Khổng Tử Nhí (KTN Documentation Index)

Kho tài liệu kỹ thuật, đặc tả nghiệp vụ và sổ tay vận hành cho hệ sinh thái **`khongtunhi.com`**.

---

## 1. Tài liệu Nền tảng (Core Docs)

| Tài liệu | Nội dung chính |
|---|---|
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Kiến trúc Edge BFF (Cloudflare Workers + 2 Durable Objects), R2 streaming, phân quyền 2 cấp (`senior_admin` / `ops_manager`), chiến lược tách chunk `< 500 KiB` và kiểm thử PGlite |
| [`DEPLOYMENT.md`](./DEPLOYMENT.md) | Biến môi trường, pre-deploy gates, quy trình phát hành Cloudflare Worker + CloudFront + Custom Page và rollback manifest |

---

## 2. Phân mục Tài liệu

| Thư mục | Mục đích | Tài liệu tiêu biểu |
|---|---|---|
| [`operations/`](./operations/) | Sổ tay vận hành hàng ngày cho Quản lý, Giáo vụ, Tư vấn viên & Giáo viên | [Vận hành hệ thống](./operations/HUONG_DAN_VAN_HANH_HE_THONG.md), [Cấp tài khoản & phân lớp](./operations/HUONG_DAN_CAP_TAI_KHOAN_VA_PHAN_LOP.md), [Thu học phí đa luồng](./operations/HUONG_DAN_THU_HOC_PHI_DA_LUONG_KTN.md), [Vận hành tư vấn & App](./operations/HUONG_DAN_TU_VAN_BAN_TU_DONG_VA_APP_KTN.md), [Cài đặt giá & khóa học](./operations/HUONG_DAN_CAI_DAT_GIA_VA_KHOA_HOC_KTN.md), [Kịch bản chấm công GV](./operations/KICH_BAN_HUONG_DAN_CHAM_CONG_GIAO_VIEN_KTN.md) |
| [`specs/`](./specs/) | Đặc tả kỹ thuật, nghiên cứu bài toán & SRS hệ thống | [SRS KTN LMS](./specs/SRS_KHONGTUNHI_LMS.md), [izTeach Backend API Spec](./specs/IZTEACH_BACKEND_API_SPEC.md), [Notification System Spec](./specs/NOTIFICATION_SYSTEM_SPEC.md), [Nghiên cứu chấm công & kế toán](./specs/NGHIEN_CUU_CHAM_CONG_KE_TOAN_KTN.md), [Arena Scoring](./specs/KTN_ARENA_SCORING_AND_DIFFICULTY.md), [Web Readiness Audit](./specs/WEB_APP_READINESS_AUDIT.md) |
| [`ui-v2/`](./ui-v2/) | Thiết kế & kiến trúc Sổ Liên Lạc V2 (`apps/ktn-web-v2`) | [Design System](./ui-v2/DESIGN_SYSTEM.md), [UI V2 Architecture](./ui-v2/ARCHITECTURE.md), [Chat Architecture](./ui-v2/CHAT_ARCHITECTURE.md), [API Compatibility](./ui-v2/API_COMPATIBILITY.md) |
| [`drm/`](./drm/) | Bảo vệ video HLS AES-128 & watermark chống quay màn hình | [Multi-DRM Architecture](./drm/KTN-MULTI-DRM-ARCHITECTURE-AND-VERIFICATION.md) |
| [`game-thien-thu/`](./game-thien-thu/) | Thiết kế học cụ 3D & ma trận sư phạm Thiên Thư *(pilot-gated trên production)* | [Tổng quan thế giới & nhân vật](./game-thien-thu/00-TONG-QUAN-THE-GIOI-VA-NHAN-VAT.md) · [Ma trận sư phạm Hán tự](./game-thien-thu/01-MA-TRAN-SU-PHAM-CHU-HAN.md) |
| [`tiktok-live/`](./tiktok-live/) | Kịch bản truyền thông & phễu dẫn lead TikTok Live | [Chính sách & pháp lý VN](./tiktok-live/01-chinh-sach-tiktok-live-va-phap-ly-vn.md) · [Kế hoạch triển khai & phễu lead](./tiktok-live/03-ke-hoach-trien-khai-va-pheu-lead-ktn.md) |
