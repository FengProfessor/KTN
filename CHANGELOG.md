# Changelog

All notable production releases of **Học Viện Khổng Tử Nhí (KTN)** are documented in this file.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning.

## [3.12.2] - 2026-12-16

### Fixed
- **New Class Creation & Multi-Class Add-Student Reliability (`LOPTHUPHAP`)**:
  - Fixed multi-isolate `__ktnActiveClassesCache` race in `getTeacherAssignedClassCodes()` so newly created classes are verified against `ktn_classes` instead of stripped from teacher scope (`403 TEACHER_CLASS_SCOPE_FORBIDDEN`), and bypassed cache on write/class-sheet checks.
  - Guarded `POST /api/ktn/classes` post-write schedule, teacher sync, and Web Push dispatches with `try/catch` to prevent partial-commit failures while resetting `CLASS_LIFECYCLE_<CODE>` when recreating closed class codes.
  - Updated Postgres trigger `ktn_students_update_search_fields()` (`20261216_fix_student_search_enrolled_classes.sql`) and Worker search (`buildStudentSearchText`, `filterAndRankStudents`, PostgREST fallback) to index all `enrolled_classes`, plus fixed `23505` email-conflict fallback, secondary-class `class_joined` notifications, and `student_class_assign_rejected` sync logs.
  - Stabilized `StudentDetailDrawer` multi-class checkboxes across background refetches, stripped archived primary classes on save, added quick class search + newest-first ordering, and added `+ Thêm học viên ngay` CTA on `AdminWorkspace` class creation banner.
- **CI Regression Coverage**: Added `new-class-student-add-hardening.test.ts` and `new-class-student-add-ui.test.tsx` to `test:unit:ci` (24 suites) and aligned `admin-class-inline-roster.test.tsx` `TEST_CLASSES` fixture.

---

## [3.12.1] - 2026-12-15

### Added
- **Class Lifecycle & `>=80%` Progress Export**:
  - Added class close request / review / direct close / reopen workflows preserving **100%** of historical teacher payroll, attendance, and homework records.
  - Added integer-exact `>=80%` near-completion and `>=100%` completed-lesson filters across AdminWorkspace, plus formatted Excel (`.xlsx`) and Zalo weekly summary exports (`classProgressExport.ts`).
- **Ops Manager Consultation CRM**: Opened Consultation CRM and web/QR pipeline controls to `ops_manager` alongside `senior_admin`.
- **CI Quality Gate Coverage**: Expanded `test:unit:ci` from 15 to **22 core Vitest suites**, adding regression coverage for class close lifecycle, progress export, multi-role tuition UI, and Dec 15 hot-flow hardening.

### Fixed
- **P0 Scheduling & Attendance Integrity**: Prevented single-session overrides (`teacherWeeklyUpdate: false`) from triggering `TEACHER_WEEKLY_SCHEDULE_LOCKED`; enforced `ktn_attendance.date === ktn_class_sessions.session_date` across all 6 write/edit/reschedule paths; preserved multi-class `enrolled_classes` without re-injecting archived classes; kept `reopen` `effectiveFrom` current.
- **P0/P1 DLP & Cron Stability**: Ignored URL substrings before DLP mobile phone checks (preserving document/meeting links while still blocking phones and social links); cut reminder noise via 7-day default lookback, completed-class skip, startTime-independent dedup, and TTL alignment (`PUSH_EVENT_DEDUP: 3d`, `CLASS_REMINDER_LOG: 8d`, `KTN_LIFECYCLE_NOTIFICATION: 45d`); auto-closed >24h empty web consultations; routed notification `actionUrl`s cleanly to `/custom-page/so-lien-lac-test#...`.
- **P2 Chat, Homework & Co-Teaching**: Fixed `GET /api/ktn/messages?before=` SQL cursor pagination past 500 messages, normalized client upload limits (10 MB image / 20 MB audio / 50 MB doc) with 90s timeout + retries, locked past-month sessions regardless of status, blocked self-assistant assignments, and backfilled `ktn_class_sessions` when approving `native_teacher` with `replacesPrimaryCredit: true`.

---

## [3.11.0] - 2026-12-14

### Added
- **Teacher Timekeeping, Attendance & Parent BTVN Reports**:
  - Strengthened monthly teacher payroll calculations across primary, substitute, native teacher, and teaching assistant roles with Excel export (`TeacherMonthlyAttendancePanel`).
  - Added chronological session renumbering, proof-image upload validation, homework link attachments, and parent BTVN summary reports.

---

## [3.10.0] - 2026-12-13

### Added
- **Edge Modularization & Automated Maintenance**: Extracted [`attendance-worker.mjs`](./attendance-worker.mjs), [`dlp-maintenance-worker.mjs`](./dlp-maintenance-worker.mjs), and [`r2-media-worker.mjs`](./r2-media-worker.mjs) (`ReadableStream` uploads > 4 MiB); added Durable Object `alarm()` cleanup in [`arena-match-do.mjs`](./arena-match-do.mjs) and SQL migration `20261213_ktn_dlp_alerts_indexes_and_kv_prep.sql`.
- **Portfolio CI & Documentation**: Added root `package.json`, `check-security-gate.mjs`, `verify-dlp-migration-pglite.mjs`, and GitHub Actions CI gates.

### Changed
- **90% Bundle Size Reduction**: Reduced Web V2 production `dist/` from ~106 MB to ~11.01 MB local (~9.53 MB CloudFront, max chunk `< 380 KiB`) via `manualChunks` and pilot feature gating.

### Security
- **Comprehensive PII Purge**: Replaced live contact samples with synthetic `0900000xxx` / `@example.com` fixtures across source, CSV templates, and `.env.example`.
