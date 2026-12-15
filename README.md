# Học Viện Khổng Tử Nhí (KTN) — Edge-Native K12 LMS & Electronic Contact Book Platform

[![KTN CI Quality Gate](https://github.com/FengProfessor/KTN/actions/workflows/ci-quality-gate.yml/badge.svg)](https://github.com/FengProfessor/KTN/actions/workflows/ci-quality-gate.yml)
[![Flashcards Quality Gate](https://github.com/FengProfessor/KTN/actions/workflows/flashcards-ci.yml/badge.svg)](https://github.com/FengProfessor/KTN/actions/workflows/flashcards-ci.yml)
[![Release](https://img.shields.io/badge/release-v3.12.1-CB3D30.svg)](https://github.com/FengProfessor/KTN/releases/tag/v3.12.1)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20DO-F38020.svg)](https://workers.cloudflare.com/)

Nền tảng học tiếng Trung trực tuyến kết hợp **LMS**, **Sổ Liên Lạc Điện Tử (V2)**, **214 Bộ Thủ & Arena**, **Blog/Video Studio** và **Web Consultation CRM + VietQR** vận hành thực tế tại [`https://khongtunhi.com`](https://khongtunhi.com).

> **Portfolio Note (English Summary):** Production monorepo for an edge-native K12 EdTech platform serving 4 distinct user roles (`Student`, `Teacher`, `Ops Manager`, `Senior Admin`) on **Cloudflare Workers + Durable Objects**, **Supabase PostgreSQL**, **React 18 + TypeScript + Vite**, and **AWS CloudFront / S3 / Cognito (izTeach)**. Engineered for zero-idle-server cost, strict RBAC/DLP boundaries, sub-500 KiB JS chunks (~11.01 MB total web dist), and automated offline/CI quality gates using PGlite, Vitest, and Node Test Runner.

---

## Kiến trúc tổng thể (System Architecture)

```mermaid
flowchart TB
  Browser["Trình duyệt / PWA<br/>(khongtunhi.com · React 18 SPA + SW)"] --> Edge["Cloudflare Worker BFF<br/>(consultation-worker-entry.mjs + 27 ESM modules)"]
  Edge -->|WebSocket / Voice| DO_AI["Durable Object<br/>KtnGeminiRelayDO"]
  Edge -->|Realtime Match + Alarm TTL| DO_Arena["Durable Object<br/>KtnArenaMatchDO"]
  Edge -->|Rate Limit + HMAC Session + DLP| Supa["Supabase PostgreSQL<br/>(31 Migrations + RLS)"]
  Edge -->|Media Upload Stream & Cleanup| R2["Cloudflare R2<br/>(KTN_MEDIA_R2)"]
  Edge -->|Auth, HLS & S3 Presign| AWS["izTeach / AWS CloudFront CDN<br/>& S3 Homework Storage"]
  Cron["Cloudflare Cron<br/>(*/5 min Reminder · 03:00 UTC Maintenance)"] --> Edge
```

---

## Chỉ số kỹ thuật nổi bật (Verified Engineering Metrics)

| Hạng mục | Quy mô thực tế trong repo |
|---|---|
| **Frontend Web V2 (`apps/ktn-web-v2`)** | React 18, TypeScript, Vite 5, Tailwind CSS, Zustand, TanStack Query |
| **Dung lượng Production Dist** | **~11.01 MB** total dist (giảm từ ~106 MB bằng route splitting & pilot gating), mọi JS chunk **< 380 KiB** |
| **Edge Backend (`Cloudflare Workers`)** | Entrypoint ESM + **27 module tách miền** (`attendance`, `tuition`, `consultation`, `r2-media`, `arena`, `dlp-maintenance`, `blog`, `forum`) + **2 Durable Objects** |
| **Database & Schema (`Supabase`)** | **31 SQL migrations** có kiểm soát RLS, index tối ưu DLP & `ktn_ephemeral_kv` |
| **Kiểm thử tự động (Testing)** | **22 bộ Vitest CI cốt lõi** (`99` file unit test tại `apps/ktn-web-v2/tests/unit/`) + **12 PGlite/Node E2E suites** (`tests/e2e-zalo-crm/`) + Flashcards asset & E2E verification |
| **Phân quyền 4 vai trò (RBAC)** | Học sinh · Giáo viên (2 bậc) · Quản lý vận hành (`ops_manager`) · Quản lý cấp cao (`senior_admin`) |

---

## Tính năng cốt lõi

1. **Web Consultation CRM & VietQR Checkout (`/tu-van`)**: Chatbot tư vấn lộ trình học (bao gồm YCT & HSK 3), tạo đơn mã `ORD-*` kèm VietQR động (`MBBank`) hỗ trợ duyệt đơn đối soát sao kê thủ công hoặc webhook ký HMAC.
2. **Sổ Liên Lạc & Phòng Học Video (Student LMS)**: Xem bài giảng HLS, tra cứu 214 Bộ thủ trực quan, Flashcards SRS 7 lộ với phát âm chuẩn & thứ tự nét offline, nộp bài tập ảnh/audio trực tiếp lên R2/S3.
3. **Không gian Giáo viên (Teacher Workspace)**: Chấm bài tập, báo cáo BTVN phụ huynh, điểm danh đồng bộ ngày buổi học (`attendance-worker.mjs`), tính bảng lương 3 vai trò (`Chính / Dạy thay / Đồng giảng`) kèm xuất Excel tháng và chat lớp lọc DLP an toàn.
4. **Cổng Quản Lý 2 Cấp (Admin Workspace)**: Quản lý cấp cao & Quản lý vận hành ưu tiên xử lý **Tư vấn #1**, duyệt đơn, quản trị vòng đời đóng/mở lớp bảo toàn 100% công dạy, lọc lớp `>=80%` kèm xuất báo cáo Excel/Zalo tuần, thu học phí đa luồng & quản trị Blog Pro.

---

## Cấu trúc thư mục (Repository Layout)

```text
.
├─ apps/
│  ├─ ktn-web-v2/               # React 18 + TS + Vite SPA (Student, Teacher, Ops/Senior Admin)
│  ├─ ktn-live-prototype/       # Backend/prototype legacy & tài nguyên thử nghiệm nội bộ
│  ├─ ktn-desktop/              # Wrapper desktop nội bộ
│  └─ ktn-video-studio/         # Pipeline render video demo & audio Remotion/Python
├─ flashcards/                  # PWA Flashcards 7 Lộ & viết Hán tự offline + kiểm thử riêng
├─ supabase/
│  └─ migrations/               # 31 PostgreSQL migrations (schema, RLS, indexes, seed)
├─ tests/
│  ├─ e2e-zalo-crm/             # Backend E2E 4-tier (PGlite in-memory Postgres + Mock Worker)
│  └─ ktn_*.{cjs,mjs}           # Bộ kiểm thử tích hợp & benchmark hiệu năng
├─ docs/
│  ├─ README.md                 # Danh mục toàn bộ tài liệu dự án
│  ├─ ARCHITECTURE.md           # Sơ đồ kiến trúc chi tiết, Durable Objects, R2 streaming, RBAC
│  ├─ DEPLOYMENT.md             # Quy trình build, kiểm tra cổng an toàn và phát hành Live
│  ├─ operations/               # Sổ tay vận hành, thu học phí, phân quyền & kịch bản CSKH
│  └─ specs/                    # Đặc tả API izTeach, Notification Push, SRS & nghiên cứu chuyên sâu
├─ .github/workflows/           # CI pipelines (Worker/Security, Web V2, PGlite E2E, Flashcards)
├─ consultation-worker-entry.mjs # Cloudflare Worker entrypoint (Fetch + Scheduled + DO exports)
├─ cloudflare-worker-sw-proxy.js # Lõi BFF Router, HMAC Auth, Rate Limit, Push & DLP
└─ *-worker.mjs                 # Các module Worker chuyên biệt theo domain
```

---

## Bắt đầu nhanh (Quick Start — 1 Lệnh)

### Yêu cầu môi trường
- **Node.js `>= 20`** (`npm >= 10`)
- File cấu hình `.env` (copy từ [`.env.example`](./.env.example), **không bao giờ commit `.env`**)

```bash
# 1. Cài dependencies cho Web V2
npm --prefix apps/ktn-web-v2 ci

# 2. Chạy môi trường phát triển Local (Vite + Local Worker Harness)
npm run dev
```

### Các lệnh kiểm thử & đóng gói chuẩn

```bash
npm run check:worker       # Kiểm tra cú pháp toàn bộ Worker ESM & script deploy
npm run check:security     # Kiểm tra parity sw.js, chặn rò rỉ .env/PII và DDL an toàn
npm run typecheck          # Kiểm tra TypeScript Web V2 (tsc --noEmit)
npm run test:unit:ci       # Chạy 22 bộ Vitest lõi bảo vệ các luồng production
npm run verify:migrations  # Kiểm thử PGlite idempotent cho index DLP & ktn_ephemeral_kv
npm run verify:flashcards  # Kiểm tra toàn vẹn dữ liệu & audio Flashcards
npm run build              # Build production Web V2 (~11 MB dist, mọi chunk <500 KiB)
npm run deploy:web:dry     # Dry-run kiểm tra kích thước chunk trước khi đẩy lên CloudFront
```

---

## Bảo mật & Quyền riêng tư (Security & Privacy Notice)

- **Zero Secrets in Repo**: Toàn bộ khóa bí mật (`SUPABASE_SERVICE_ROLE_KEY`, `SESSION_HMAC_SECRET`, `IZTEACH_ADMIN_PASSWORD`, `VAPID_PRIVATE_KEY`, R2 keys) được quản lý qua biến môi trường Cloudflare/GitHub Secrets hoặc `.env` bị chặn bởi `.gitignore`.
- **PII Sanitization**: Dữ liệu mẫu, file kiểm thử (`KTN_CENTER_SAMPLE_CSV`) và `.env.example` đều dùng dữ liệu tổng hợp (`0900000xxx`, `@example.com`). Các file CSV danh sách vận hành thực tế trong `docs/data/` đã bị loại khỏi Git index (`.gitignore`).
- **DLP & Isolation**: Lớp Worker lọc DLP chặn chia sẻ SĐT/Zalo trái phép trong chat học viên; trang `/custom-page/so-lien-lac` V1 được giữ cách ly nghiêm ngặt theo [`static_safety.test.mjs`](./tests/e2e-zalo-crm/suites/static_safety.test.mjs).
- Xem thêm chi tiết tại [`CHANGELOG.md`](./CHANGELOG.md), [`docs/README.md`](./docs/README.md), [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) và [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md).
