// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// @ts-expect-error Worker ESM module without .d.ts
import * as sharedUtils from '../../../../worker-shared-utils.mjs';
// @ts-expect-error Worker ESM module without .d.ts
import * as zaloModule from '../../../../consultation-zalo.mjs';
// @ts-expect-error Worker ESM module without .d.ts
import * as attendanceModule from '../../../../teacher-attendance-worker.mjs';
// @ts-expect-error Worker ESM module without .d.ts
import * as forumModule from '../../../../forum-competition-worker.mjs';
import { formatYmdToDdMmYyyy } from '../../src/lib/utils';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

describe('Đợt 4 Consolidation, Copy Hygiene & Repo Hygiene Suite', () => {
  it('1. Keeps worker-shared-utils.mjs pure ES2022 Worker-compatible and preserves phone/email/class/time contracts', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'worker-shared-utils.mjs'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]node:/);
    expect(src).not.toContain('process.env');
    expect(src).not.toMatch(/\brequire\s*\(/);

    expect(sharedUtils.normalizeEmail('  TeAcHeR@KhongTuNhi.COM ')).toBe('teacher@khongtunhi.com');
    expect(sharedUtils.normalizeClassCode('  yct2-04  ')).toBe('YCT2-04');
    expect(sharedUtils.constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(sharedUtils.constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(sharedUtils.constantTimeEqual('', '')).toBe(false);

    // Strict mode (consultation-worker compatible)
    expect(sharedUtils.normalizeVnPhone('+84 901.234-567', { strictZeroPrefix: true })).toBe('0901234567');
    expect(sharedUtils.normalizeVnPhone('840901234567', { strictZeroPrefix: true })).toBe('0901234567');
    expect(sharedUtils.normalizeVnPhone('12345', { strictZeroPrefix: true })).toBe('');
    expect(sharedUtils.maskVnPhone('+84901234567')).toBe('090***4567');

    // Standard mode (consultation-zalo compatible)
    expect(zaloModule.normalizeVnPhone('+84901234567')).toBe('+84901234567');
    expect(zaloModule.normalizeVnPhone('84901234567')).toBe('0901234567');
    expect(zaloModule.normalizeVnPhone('+840901234567')).toBe('+84901234567');
    expect(zaloModule.normalizeVnPhone('invalid')).toBeUndefined();

    // VN date parts consistency across attendance & forum workers
    const sampleMs = Date.parse('2026-12-03T01:30:00Z'); // 08:30 VN
    const sharedParts = sharedUtils.getVnDateParts(sampleMs);
    expect(sharedParts.dateKey).toBe('2026-12-03');
    expect(sharedParts.timeStr).toBe('08:30');
    expect(attendanceModule.getVnDateTimeParts(sampleMs)).toMatchObject({
      year: 2026,
      month: 12,
      day: 3,
      hours: 8,
      minutes: 30,
      dateStr: '2026-12-03',
      timeStr: '08:30'
    });
    expect(forumModule.getVnDateParts(sampleMs)).toMatchObject({
      year: 2026,
      month: 12,
      day: 3,
      hour: 8,
      minute: 30,
      monthKey: '2026-12',
      dateKey: '2026-12-03'
    });
  });

  it('2. Deduplicates fetchGeminiWithRelay in consultation-worker.mjs and shared imports across satellite workers', () => {
    const consultWorkerSrc = fs.readFileSync(path.join(REPO_ROOT, 'consultation-worker.mjs'), 'utf8');
    expect(consultWorkerSrc).toContain('fetchGeminiWithRelay');
    expect(consultWorkerSrc).toContain("from './consultation-ai.mjs'");
    expect(consultWorkerSrc).not.toMatch(/async\s+function\s+fetchGeminiWithRelay\s*\(/);
    expect(consultWorkerSrc).toContain("from './worker-shared-utils.mjs'");

    for (const file of ['consultation-zalo.mjs', 'teacher-attendance-worker.mjs', 'forum-competition-worker.mjs']) {
      const src = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
      expect(src, file).toContain("from './worker-shared-utils.mjs'");
    }
  });

  it('3. Consolidates FE YYYY-MM-DD -> DD/MM/YYYY formatting into formatYmdToDdMmYyyy across admin panels', () => {
    expect(formatYmdToDdMmYyyy('2026-12-03')).toBe('03/12/2026');
    expect(formatYmdToDdMmYyyy('2026-12-03T10:15:00Z')).toBe('03/12/2026');
    expect(formatYmdToDdMmYyyy('')).toBe('—');
    expect(formatYmdToDdMmYyyy('', 'Chưa có')).toBe('Chưa có');

    const assignSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/components/TeacherAssignmentsPanel.tsx'),
      'utf8'
    );
    expect(assignSrc).toContain('formatYmdToDdMmYyyy');
    expect(assignSrc).not.toMatch(/function\s+formatDateVi\s*\(/);

    const attendanceSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/components/TeacherMonthlyAttendancePanel.tsx'),
      'utf8'
    );
    expect(attendanceSrc).toContain('formatYmdToDdMmYyyy');
    expect(attendanceSrc).not.toMatch(/function\s+formatDateDdMmYyyy\s*\(/);
  });

  it('4. Removes technical jargon from cleaned UI & Worker messages and keeps .gitignore clean', () => {
    const blogMediaSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/blog/components/BlogMediaLibraryModal.tsx'),
      'utf8'
    );
    const blogTrackingSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/blog/components/BlogTrackingLinksPanel.tsx'),
      'utf8'
    );
    const quickShareSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/blog/components/QuickShareLinkModal.tsx'),
      'utf8'
    );
    const proofModalSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/teacher/components/TeacherCompletionProofModal.tsx'),
      'utf8'
    );
    expect(blogMediaSrc).not.toContain('SQL kho ảnh');
    expect(blogTrackingSrc).not.toContain('file SQL cập nhật');
    expect(quickShareSrc).not.toContain('cập nhật SQL chưa');
    expect(proofModalSrc).not.toContain('Link record buổi học');

    const blogWorkerSrc = fs.readFileSync(path.join(REPO_ROOT, 'blog-worker.mjs'), 'utf8');
    const proxySrc = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8');
    expect(blogWorkerSrc).not.toContain('file SQL cập nhật');
    expect(proxySrc).not.toContain('kho lưu trữ S3');
    expect(proxySrc).not.toContain('Endpoint API không tồn tại');
    expect(proxySrc).not.toContain('vào cơ sở dữ liệu Supabase');
    expect(proxySrc).not.toContain('từ cơ sở dữ liệu Supabase');
    expect(proxySrc).not.toContain('trên cơ sở dữ liệu Supabase');

    const gitignoreSrc = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    expect(gitignoreSrc).toContain('audit_*.cjs');
    expect(gitignoreSrc).toContain('TEST_READY.md');
    expect(gitignoreSrc).toContain('apps/ktn-live-prototype/tests/e2e/artifacts/');
  });
});
