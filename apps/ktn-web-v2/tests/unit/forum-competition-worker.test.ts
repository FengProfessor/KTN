// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import {
  FORUM_COMPETITION_CONFIG,
  applyDailyDirectPointsCap,
  buildForumCompetitionReport,
  buildRevokeEventForHiddenAnswer,
  computeBusinessElapsedMinutesVn,
  computeQuestionSlaMeta,
  getVnDateKey,
  getVnMonthKey,
  getVnWeekWindow,
  isQuestionClaimExpired,
  isVerifiedForumMediaUrl,
  runForumSlaAndClaimCron,
// @ts-ignore Root ESM module
} from '../../../../forum-competition-worker.mjs';

describe('Forum Competition Worker Engine (VN Time, SLA, Anti-Gaming, Cron)', () => {
  it('computes Vietnam timezone month/date/week boundaries accurately (GMT+7 vs UTC)', () => {
    // 2026-11-30T18:30:00Z = 2026-12-01T01:30:00+07:00 (Dec in VN, Nov in UTC!)
    const ts = Date.parse('2026-11-30T18:30:00.000Z');
    expect(getVnMonthKey(ts)).toBe('2026-12');
    expect(getVnDateKey(ts)).toBe('2026-12-01');

    // 2026-12-02 is Wednesday in VN -> week starts Mon 2026-11-30 .. Sun 2026-12-06
    const wedMs = Date.parse('2026-12-02T10:00:00+07:00');
    const week = getVnWeekWindow(wedMs);
    expect(week.startDate).toBe('2026-11-30');
    expect(week.endDate).toBe('2026-12-06');
  });

  it('calculates business elapsed minutes strictly inside 08:00-22:00 VN hours', () => {
    // Student asks at 23:00 VN on Dec 1; teacher replies at 09:15 VN on Dec 2 -> 75 business minutes
    const startMs = Date.parse('2026-12-01T23:00:00+07:00');
    const endMs = Date.parse('2026-12-02T09:15:00+07:00');
    expect(computeBusinessElapsedMinutesVn(startMs, endMs)).toBe(75);

    // Daytime reply: 10:00 -> 11:45 = 105 business minutes (under 120m fast SLA)
    expect(
      computeBusinessElapsedMinutesVn(
        '2026-12-02T10:00:00+07:00',
        '2026-12-02T11:45:00+07:00'
      )
    ).toBe(105);
  });

  it('verifies real KTN storage media URLs and blocks external/blob/data URLs', () => {
    expect(
      isVerifiedForumMediaUrl(
        'https://d21acfi38wn3iy.cloudfront.net/resource/forum/v1/guide.mp4',
        'video'
      )
    ).toBe(true);
    expect(
      isVerifiedForumMediaUrl(
        'https://d21acfi38wn3iy.cloudfront.net/resource/forum/v1/sample.webm',
        'audio'
      )
    ).toBe(true);
    expect(isVerifiedForumMediaUrl('https://evil.example.com/fake.mp4', 'video')).toBe(false);
    expect(isVerifiedForumMediaUrl('blob:http://localhost/123', 'video')).toBe(false);
    expect(isVerifiedForumMediaUrl('data:audio/wav;base64,AAAA', 'audio')).toBe(false);
  });

  it('expires claims after 60 minutes and computes 2h / 12h SLA flags', () => {
    const nowMs = Date.parse('2026-12-02T15:00:00+07:00');
    const claimed70mAgo = {
      id: 'q1',
      status: 'claimed',
      claimed_at: new Date(nowMs - 70 * 60 * 1000).toISOString(),
      created_at: new Date(nowMs - 3 * 3600 * 1000).toISOString(),
    };
    expect(isQuestionClaimExpired(claimed70mAgo, nowMs)).toBe(true);

    const slaWarn2h = computeQuestionSlaMeta(
      { id: 'q2', status: 'open', created_at: '2026-12-02T12:30:00+07:00' },
      nowMs,
      []
    );
    expect(slaWarn2h.slaStatus).toBe('warn_2h');

    const slaOverdue12h = computeQuestionSlaMeta(
      { id: 'q3', status: 'open', created_at: '2026-12-02T01:00:00+07:00' },
      nowMs,
      []
    );
    expect(slaOverdue12h.slaStatus).toBe('overdue_12h');
  });

  it('enforces daily direct points cap (50/day VN) and idempotent answer-hidden revocation', () => {
    const existing = [
      {
        event_id: 'e1',
        teacher_email: 'gv1@khongtunhi.com',
        answer_id: 'a1',
        event_type: 'answer_created',
        points_delta: 45,
        created_at: '2026-12-02T09:00:00+07:00',
      },
    ];
    const capRes = applyDailyDirectPointsCap(
      existing,
      'gv1@khongtunhi.com',
      '2026-12-02',
      10,
      FORUM_COMPETITION_CONFIG.DAILY_DIRECT_POINTS_CAP
    );
    expect(capRes.awardedDelta).toBe(5);
    expect(capRes.capped).toBe(true);
    expect(capRes.usedAfter).toBe(50);

    const revokeEv = buildRevokeEventForHiddenAnswer(
      existing,
      { id: 'a1', question_id: 'q1', author_email: 'gv1@khongtunhi.com', author_name: 'Cô A' },
      { email: 'admin@khongtunhi.com' },
      'Vi phạm chất lượng',
      '2026-12-02T10:00:00+07:00'
    );
    expect(revokeEv?.points_delta).toBe(-45);
    expect(revokeEv?.event_type).toBe('answer_hidden_revoke');

    // Second revoke call is idempotent (returns null)
    const secondRevoke = buildRevokeEventForHiddenAnswer(
      [...existing, revokeEv],
      { id: 'a1', question_id: 'q1', author_email: 'gv1@khongtunhi.com', author_name: 'Cô A' },
      { email: 'admin@khongtunhi.com' }
    );
    expect(secondRevoke).toBeNull();
  });

  it('filters leaderboard metrics strictly by period (month vs week) and respects locked snapshot', () => {
    const nowMs = Date.parse('2026-12-02T15:00:00+07:00');
    const teachers = [
      { id: 'GV1', code: 'GV1', email: 'gv1@khongtunhi.com', name: 'Cô Linh', active: true },
    ];
    const allEvents = [
      {
        event_id: 'ev-nov',
        teacher_email: 'gv1@khongtunhi.com',
        event_type: 'answer_created',
        points_delta: 5,
        created_at: '2026-11-20T10:00:00+07:00',
      },
      {
        event_id: 'ev-dec',
        teacher_email: 'gv1@khongtunhi.com',
        event_type: 'accepted_answer',
        points_delta: 10,
        created_at: '2026-12-02T10:00:00+07:00',
      },
    ];
    const allAnswers = [
      {
        id: 'a-nov',
        question_id: 'q-nov',
        author_email: 'gv1@khongtunhi.com',
        author_role: 'teacher',
        is_accepted: false,
        video_verified: true,
        video_url: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/v.mp4',
        created_at: '2026-11-20T10:00:00+07:00',
      },
      {
        id: 'a-dec',
        question_id: 'q-dec',
        author_email: 'gv1@khongtunhi.com',
        author_role: 'teacher',
        is_accepted: true,
        created_at: '2026-12-02T10:00:00+07:00',
      },
    ];

    const decReport = buildForumCompetitionReport({
      teachers,
      allEvents,
      allAnswers,
      allQuestions: [],
      periodType: 'month',
      monthKey: '2026-12',
      nowMs,
    });
    expect(decReport.leaderboard[0].periodPoints).toBe(10);
    expect(decReport.leaderboard[0].answersCount).toBe(1);
    expect(decReport.leaderboard[0].videoGuidesCount).toBe(0);
    expect(decReport.leaderboard[0].acceptedAnswersCount).toBe(1);
    expect(decReport.leaderboard[0].totalPoints).toBe(15);

    const lockedReport = buildForumCompetitionReport({
      teachers,
      allEvents,
      allAnswers,
      allQuestions: [],
      periodType: 'month',
      monthKey: '2026-12',
      nowMs,
      periodLockRecord: {
        month_key: '2026-12',
        status: 'locked',
        locked_at: '2026-12-31T20:00:00+07:00',
        snapshot_leaderboard: [{ ...decReport.leaderboard[0], periodPoints: 99 }],
      },
    });
    expect(lockedReport.periodLock.locked).toBe(true);
    expect(lockedReport.leaderboard[0].periodPoints).toBe(99);
  });

  it('releases expired claims and sends deduplicated 2h/12h reminders in cron', async () => {
    const nowMs = Date.parse('2026-12-02T15:00:00+07:00');
    const savedQuestions: any[] = [];
    const pushed: any[] = [];
    const dedupAlerts: any[] = [];

    const deps = {
      supabaseRequest: vi.fn(async (_env: any, reqPath: string) => {
        if (reqPath.startsWith('ktn_dlp_alerts?room_id=eq.FORUM_SLA_REMINDER_LOG')) {
          return { ok: true, data: dedupAlerts };
        }
        return { ok: true, data: [] };
      }),
      normalizeEmail: (s: string) => String(s || '').trim().toLowerCase(),
      loadTeacherDirectory: vi.fn(async () => [
        { id: 'GV1', email: 'gv1@khongtunhi.com', name: 'Cô Linh', active: true, assigned_courses: ['c1'] },
      ]),
      loadAllForumQuestions: vi.fn(async () => [
        {
          id: 'q-claimed-expired',
          course_id: 'c1',
          lesson_num: 1,
          student_name: 'Bé Na',
          title: 'Hỏi bài 1',
          status: 'claimed',
          claimed_at: new Date(nowMs - 90 * 60 * 1000).toISOString(),
          created_at: new Date(nowMs - 3 * 3600 * 1000).toISOString(),
        },
        {
          id: 'q-overdue-12h',
          course_id: 'c1',
          lesson_num: 2,
          student_name: 'Bé An',
          title: 'Câu hỏi tồn lâu',
          status: 'open',
          created_at: new Date(nowMs - 14 * 3600 * 1000).toISOString(),
        },
      ]),
      loadAllForumAnswers: vi.fn(async () => []),
      saveForumQuestion: vi.fn(async (_env: any, q: any) => {
        savedQuestions.push(q);
        return { ok: true, question: q };
      }),
      upsertStructuredAlertRecord: vi.fn(async (_env: any, rec: any) => {
        dedupAlerts.push({ id: rec.id });
        return { ok: true };
      }),
      dispatchWebPushForQuery: vi.fn(async (_env: any, _q: any, payload: any, meta: any) => {
        pushed.push({ payload, meta });
        return { ok: true };
      }),
      invalidateUsersNotifSummaryCache: vi.fn(async () => undefined),
      getAcademicSupportAdminEmails: () => ['admin@khongtunhi.com'],
      shortPersonName: (n: string) => n,
      smartTruncate: (s: string, l: number) => s.slice(0, l),
      shortCoursePushLabel: () => 'HSK 1',
      COURSE_CHAT_ALIASES: {},
    };

    const run1 = await runForumSlaAndClaimCron({}, deps, { nowMs });
    expect(run1.releasedCount).toBe(1);
    expect(run1.reminded2hCount).toBe(1);
    expect(run1.reminded12hCount).toBe(1);
    expect(savedQuestions.some((q) => q.id === 'q-claimed-expired' && q.status === 'open')).toBe(true);
    expect(pushed.length).toBe(2);

    // Second run with same dedupAlerts does not spam duplicate reminders
    const run2 = await runForumSlaAndClaimCron({}, deps, { nowMs });
    expect(run2.reminded2hCount).toBe(0);
    expect(run2.reminded12hCount).toBe(0);
  });
});
