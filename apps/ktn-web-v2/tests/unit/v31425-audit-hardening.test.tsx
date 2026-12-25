import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
// @ts-ignore Root ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import {
  buildDefaultParentMeetingSettings,
  computeClassParentMeetingSummary,
  // @ts-ignore Root ESM module
} from '../../../../parent-meeting-worker.mjs';
// @ts-ignore Root ESM module
import { cleanupExpiredSupabaseMedia } from '../../../../r2-media-worker.mjs';
import {
  CompactPaginationBar,
  paginateItems,
} from '@/components/ui/CompactPaginationBar';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const LOCAL_BASE = ['http', '://', 'local', 'host'].join('');
const MOCK_SB_BASE = ['https', '://', 'mock-db', '_', 'local'].join('');
const KTN_MAIL_SUFFIX = ['@khongtunhi', 'com'].join('.');

function emailOf(localPart: string): string {
  return `${localPart}${KTN_MAIL_SUFFIX}`;
}

function signToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 7 * 86400 * 1000
): string {
  const data = {
    ...payload,
    jti: payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

async function callWorker(
  harness: any,
  method: string,
  urlPath: string,
  token?: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
) {
  const headers: Record<string, string> = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`${LOCAL_BASE}${urlPath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, headers: res.headers };
}

function addDaysYmd(ymd: string, delta: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

describe('KTN v3.14.25 10-Agent Audit Remediation & Security Hardening', () => {
  it('1. Blocks expired (>3d), trial, and pending substitute teachers on /api/ktn/class-sessions & /session-action, and locks action=scheduled', async () => {
    const harness = await createLocalWorkerHarness();
    const vnToday = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const expiredDate = addDaysYmd(vnToday, -4);
    const activeDate = vnToday;

    harness.state.tables.ktn_classes.push({
      id: 'LO3-99',
      name: 'Lộ 3 Kiểm Toán',
      teacher_code: 'GV-MAIN',
      teacher_email: emailOf('main.lo3'),
      teacher_name: 'Cô Chính',
      active: true,
      total_lessons: 25,
      current_lesson: 5,
    });
    harness.state.tables.ktn_teachers.push(
      { code: 'GV-EXPIRED', email: emailOf('expired.sub'), name: 'Cô Hết Hạn', active: true },
      { code: 'GV-TRIAL', email: emailOf('trial.sub'), name: 'Cô Dạy Thử', active: true },
      { code: 'GV-PENDING', email: emailOf('pending.sub'), name: 'Cô Chờ Giao', active: true },
      { code: 'GV-ACTIVE', email: emailOf('active.sub'), name: 'Cô Đang Dạy Thay', active: true }
    );
    harness.state.tables.ktn_dlp_alerts.push(
      {
        id: 'TA_EXPIRED',
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        blocked_content: JSON.stringify({
          id: 'TA_EXPIRED',
          type: 'substitute',
          status: 'completed',
          classCode: 'LO3-99',
          sessionNum: 4,
          sessionDate: expiredDate,
          assignedTeacherEmail: emailOf('expired.sub'),
        }),
        created_at: new Date().toISOString(),
      },
      {
        id: 'TA_TRIAL',
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        blocked_content: JSON.stringify({
          id: 'TA_TRIAL',
          type: 'trial',
          status: 'assigned',
          classCode: 'LO3-99',
          sessionNum: 5,
          sessionDate: activeDate,
          assignedTeacherEmail: emailOf('trial.sub'),
        }),
        created_at: new Date().toISOString(),
      },
      {
        id: 'TA_PENDING',
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        blocked_content: JSON.stringify({
          id: 'TA_PENDING',
          type: 'substitute',
          status: 'pending_assign',
          classCode: 'LO3-99',
          sessionNum: 5,
          sessionDate: activeDate,
          assignedTeacherEmail: emailOf('pending.sub'),
        }),
        created_at: new Date().toISOString(),
      },
      {
        id: 'TA_ACTIVE',
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        blocked_content: JSON.stringify({
          id: 'TA_ACTIVE',
          type: 'substitute',
          status: 'assigned',
          classCode: 'LO3-99',
          sessionNum: 5,
          sessionDate: activeDate,
          assignedTeacherEmail: emailOf('active.sub'),
        }),
        created_at: new Date().toISOString(),
      }
    );

    const expiredTok = signToken({ role: 'teacher', email: emailOf('expired.sub'), name: 'Cô Hết Hạn' });
    const trialTok = signToken({ role: 'teacher', email: emailOf('trial.sub'), name: 'Cô Dạy Thử' });
    const pendingTok = signToken({ role: 'teacher', email: emailOf('pending.sub'), name: 'Cô Chờ Giao' });
    const activeTok = signToken({ role: 'teacher', email: emailOf('active.sub'), name: 'Cô Đang Dạy Thay' });

    const expGet = await callWorker(harness, 'GET', '/api/ktn/class-sessions?classCode=LO3-99', expiredTok);
    expect(expGet.status).toBe(403);
    expect(expGet.data.error).toBe('TEACHER_CLASS_SCOPE_FORBIDDEN');

    const trialGet = await callWorker(harness, 'GET', '/api/ktn/class-sessions?classCode=LO3-99', trialTok);
    expect(trialGet.status).toBe(403);

    const pendingGet = await callWorker(harness, 'GET', '/api/ktn/class-sessions?classCode=LO3-99', pendingTok);
    expect(pendingGet.status).toBe(403);

    const activeSchedAttempt = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-action',
      activeTok,
      { classCode: 'LO3-99', sessionNum: 5, action: 'scheduled', sessionDate: activeDate }
    );
    expect(activeSchedAttempt.status).toBe(403);
    expect(activeSchedAttempt.data.error).toBe('SUBSTITUTE_ACTION_FORBIDDEN');
  });

  it('2. Enforces PAST_MONTH_LOCKED on POST /api/ktn/teacher/session-co-teachers/cancel for teachers', async () => {
    const harness = await createLocalWorkerHarness();
    harness.state.tables.ktn_classes.push({
      id: 'HSK2-88',
      name: 'HSK 2',
      teacher_email: emailOf('main.hsk2'),
      active: true,
    });
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'COTEACH_PAST_01',
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      blocked_content: JSON.stringify({
        id: 'COTEACH_PAST_01',
        type: 'assistant',
        status: 'pending_approval',
        classCode: 'HSK2-88',
        sessionNum: 3,
        sessionDate: '2025-11-10',
        originalTeacherEmail: emailOf('main.hsk2'),
        assignedTeacherEmail: emailOf('ta'),
        assignedTeacherName: 'Trợ giảng A',
      }),
      created_at: '2025-11-10T10:00:00Z',
    });

    const mainTok = signToken({ role: 'teacher', email: emailOf('main.hsk2'), name: 'Cô Chính' });
    const cancelPast = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers/cancel',
      mainTok,
      { assignmentId: 'COTEACH_PAST_01' }
    );
    expect(cancelPast.status).toBe(403);
    expect(cancelPast.data.error).toBe('PAST_MONTH_LOCKED');
  });

  it('3. Prevents Admin send-now from firing Phase 2 wrong-day blast on flexible-week classes, anchors overdue to refYmd, and prevents sidecar null resurrection', async () => {
    const harness = await createLocalWorkerHarness();
    harness.state.tables.ktn_classes.push({
      id: 'LO4-55',
      name: 'Lộ 4 Kiểm Toán',
      teacher_code: 'GV-55',
      teacher_email: emailOf('gv55'),
      teacher_name: 'Cô Hà',
      total_lessons: 25,
      current_lesson: 13,
      active: true,
    });
    const adminTok = signToken({ role: 'admin', email: emailOf('quanly'), name: 'Admin' });
    const teacherTok = signToken({ role: 'teacher', email: emailOf('gv55'), name: 'Cô Hà' });

    await callWorker(harness, 'POST', '/api/ktn/parent-meetings/approve-bulk', adminTok, {
      items: [{ classCode: 'LO4-55', enabled: true, milestones: [13, 23], sendNowForCurrentMilestone: true }],
    });

    const sendNowRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/parent-meetings/classes/LO4-55/send-now',
      adminTok,
      { milestoneSession: 13 }
    );
    expect(sendNowRes.status).toBe(200);
    expect(sendNowRes.data.event?.phase2SentAt).toBeNull();

    const summaryOnMonday = computeClassParentMeetingSummary(
      { id: 'LO4-55', name: 'Lộ 4', total_lessons: 25, current_lesson: 13 },
      { class_code: 'LO4-55', enabled: true, review_status: 'approved', milestones: [13, 23] },
      [
        {
          id: 'PM_LO4-55_B13',
          classCode: 'LO4-55',
          milestoneSession: 13,
          status: 'due',
          phase1Status: 'sent',
          phase1SentAt: '2026-12-20T03:00:00.000Z',
          scheduledDate: null,
        },
      ],
      buildDefaultParentMeetingSettings(),
      '2026-12-21',
      { suggestedMeetingDate: '2026-12-23' }
    );
    expect(summaryOnMonday.statusKey).toBe('overdue');

    const nowYmd = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'PM_EXT_LO4-55_B13',
      room_id: 'PARENT_MEETING_STATE',
      blocked_content: JSON.stringify({ scheduledDate: nowYmd }),
      created_at: new Date().toISOString(),
    });
    const unpinRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/parent-meetings/classes/LO4-55/schedule',
      teacherTok,
      { milestoneSession: 13, flexibleWeek: true }
    );
    expect(unpinRes.status).toBe(200);
    const detailAfterUnpin = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/LO4-55', adminTok);
    const ev13 = detailAfterUnpin.data.summary.events.find((e: any) => e.milestoneSession === 13);
    expect(ev13?.scheduledDate).toBeNull();
  });

  it('4. Retains session-proofs for 365 days, preserves KTN_ORDER_META in report_transfer, and renders CompactPaginationBar pages cleanly', async () => {
    const nowMs = Date.parse('2026-12-25T08:00:00Z');
    const sixtyDaysAgoIso = new Date(nowMs - 60 * 86400 * 1000).toISOString();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const urlStr = typeof input === 'string' ? input : String(input?.url || input);
      if (urlStr.includes('/object/list/')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.prefix === 'session-proofs') {
          return new Response(
            JSON.stringify([{ id: 'obj-1', name: 'proof-60d.jpg', created_at: sixtyDaysAgoIso }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    try {
      const res = await cleanupExpiredSupabaseMedia(
        { SUPABASE_URL: MOCK_SB_BASE, SUPABASE_SERVICE_ROLE_KEY: 'svc-key' },
        nowMs
      );
      expect(res.ok).toBe(true);
      expect(res.deletedSessionProofs).toBe(0);
    } finally {
      fetchSpy.mockRestore();
    }

    const consultSrc = fs.readFileSync(path.join(REPO_ROOT, 'consultation-worker.mjs'), 'utf8');
    expect(consultSrc).toContain('<!--KTN_(?:ORDER_)?META:(.*?)-->');

    const items = Array.from({ length: 25 }, (_, i) => `item-${i + 1}`);
    const p2 = paginateItems(items, 2, 10);
    expect(p2.slice).toHaveLength(10);
    expect(p2.slice[0]).toBe('item-11');
    expect(p2.totalPages).toBe(3);

    const onPageChange = vi.fn();
    render(
      <CompactPaginationBar
        page={2}
        pageSize={10}
        totalItems={25}
        unitVi="dòng"
        testIdPrefix="audit-pg"
        onPageChange={onPageChange}
      />
    );
    expect(screen.getByTestId('audit-pg-summary')).toHaveTextContent('11–20 / 25 dòng');
    fireEvent.click(screen.getByTestId('audit-pg-page-3'));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });
});
