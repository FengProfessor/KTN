// @vitest-environment node
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
// @ts-ignore Root E2E harness ESM module
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-v31440-worker-test.supabase.co';
const SESSION_SECRET = 'ktn-v31440-session-secret-2026';
const HSK1_COURSE_ID = '6adadba969897b0002482ca5';

function signJwt(payload: Record<string, unknown>, secret = SESSION_SECRET): string {
  const nowMs = Date.now();
  const bodyB64 = Buffer.from(
    JSON.stringify({
      ...payload,
      jti: `sess_${nowMs}_${Math.random().toString(36).slice(2, 10)}`,
      authTime: nowMs,
      iat: nowMs,
      exp: nowMs + 3600_000,
    }),
    'utf8'
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function createInMemorySupabaseWorld() {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    ktn_students: [
      {
        code: 'KTN-V31440-HS1',
        email: 'hs1.v31440@khongtunhi.com',
        name: 'Bé Test v31440',
        account_status: 'active',
        has_online_courses: true,
        online_courses: [
          {
            id: HSK1_COURSE_ID,
            code: 'HSK1-30',
            title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
          },
        ],
      },
    ],
    ktn_teachers: [
      {
        code: 'GV-V31440-01',
        email: 'gv1.v31440@khongtunhi.com',
        name: 'Cô Test Một',
        active: true,
        status: 'active',
        assigned_classes: [],
        assigned_courses: [HSK1_COURSE_ID],
        aliases: [],
      },
      {
        code: 'GV-V31440-02',
        email: 'gv2.v31440@khongtunhi.com',
        name: 'Cô Test Hai',
        active: true,
        status: 'active',
        assigned_classes: [],
        assigned_courses: [HSK1_COURSE_ID],
        aliases: [],
      },
    ],
    ktn_courses: [
      {
        course_id: HSK1_COURSE_ID,
        title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
        active: true,
      },
    ],
    ktn_homeworks: [],
    ktn_forum_questions: [],
    ktn_forum_answers: [],
    ktn_forum_follows: [],
    ktn_teacher_contribution_events: [],
    ktn_forum_competition_periods: [],
    ktn_dlp_alerts: [],
    ktn_notifications: [],
    ktn_push_subscriptions: [],
  };

  const matches = (row: Record<string, unknown>, params: URLSearchParams) => {
    for (const [k, raw] of params.entries()) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      if (k === 'or') continue;
      if (raw.startsWith('eq.')) {
        if (String(row[k] ?? '') !== raw.slice(3)) return false;
      } else if (raw.startsWith('neq.')) {
        if (String(row[k] ?? '') === raw.slice(4)) return false;
      } else if (raw.startsWith('in.(') && raw.endsWith(')')) {
        const items = raw
          .slice(4, -1)
          .split(',')
          .map((s) => s.replace(/^"|"$/g, ''));
        if (!items.includes(String(row[k] ?? ''))) return false;
      } else if (raw.startsWith('gte.')) {
        if (String(row[k] ?? '') < raw.slice(4)) return false;
      } else if (raw.startsWith('is.')) {
        const target = raw.slice(3);
        if (target === 'null' && row[k] !== null && row[k] !== undefined) return false;
        if (target === 'true' && row[k] !== true) return false;
        if (target === 'false' && row[k] !== false) return false;
      }
    }
    return true;
  };

  const keyForTable = (table: string) => {
    if (table === 'ktn_teacher_contribution_events') return 'event_id';
    if (table === 'ktn_forum_competition_periods') return 'month_key';
    if (table === 'ktn_courses') return 'course_id';
    if (table === 'ktn_students' || table === 'ktn_teachers') return 'email';
    return 'id';
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const u = new URL(urlStr);

    if (u.origin === SB_ORIGIN && u.pathname.startsWith('/rest/v1/')) {
      const table = u.pathname.slice('/rest/v1/'.length);
      const rows = tables[table] || (tables[table] = []);
      if (method === 'GET') {
        let out = rows.filter((r) => matches(r, u.searchParams));
        const limit = Number(u.searchParams.get('limit') || 0);
        if (limit > 0) out = out.slice(0, limit);
        return new Response(JSON.stringify(out), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const items = Array.isArray(body) ? body : [body];
        const pk = u.searchParams.get('on_conflict') || keyForTable(table);
        const saved: Array<Record<string, unknown>> = [];
        for (const item of items) {
          const idx = rows.findIndex(
            (r) => item[pk] !== undefined && String(r[pk]) === String(item[pk])
          );
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
            saved.push(rows[idx]);
          } else {
            const copy = { ...item };
            rows.push(copy);
            saved.push(copy);
          }
        }
        return new Response(JSON.stringify(saved), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'PATCH') {
        const patch = init?.body ? JSON.parse(String(init.body)) : {};
        const updated: Array<Record<string, unknown>> = [];
        for (let i = 0; i < rows.length; i += 1) {
          if (matches(rows[i], u.searchParams)) {
            rows[i] = { ...rows[i], ...patch };
            updated.push(rows[i]);
          }
        }
        return new Response(JSON.stringify(updated), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'DELETE') {
        tables[table] = rows.filter((r) => !matches(r, u.searchParams));
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return { tables, fetchImpl };
}

describe('v3.14.40 Worker homework grade points regression', () => {
  it('awards canonical points (+8 first+fast, +10 with audio), blocks duplicates, awards +2 follow-up to GV2, and honors locked period', async () => {
    const world = createInMemorySupabaseWorld();
    const nowIso = new Date().toISOString();
    const hwId1 = `HW-hs1.v31440@khongtunhi.com-${HSK1_COURSE_ID}-L3`;
    const fqId1 = 'FQ-HW-V31440-L3';
    const hwId2 = `HW-hs1.v31440@khongtunhi.com-${HSK1_COURSE_ID}-L4`;
    const fqId2 = 'FQ-HW-V31440-L4';
    const hwId3 = `HW-hs1.v31440@khongtunhi.com-${HSK1_COURSE_ID}-L5`;
    const fqId3 = 'FQ-HW-V31440-L5';

    world.tables.ktn_homeworks.push(
      {
        id: hwId1,
        student_code: 'KTN-V31440-HS1',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        course_id: HSK1_COURSE_ID,
        lesson_num: 3,
        lesson_title: 'Bài 3: Tôi là người Trung Quốc',
        file_url: '',
        file_type: 'text',
        status: 'pending',
        workbook_answers: { _forumQuestionId: fqId1, textAnswer: 'Nộp bài 3' },
        submitted_at: nowIso,
      },
      {
        id: hwId2,
        student_code: 'KTN-V31440-HS1',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        course_id: HSK1_COURSE_ID,
        lesson_num: 4,
        lesson_title: 'Bài 4: Cô ấy là giáo viên tiếng Trung',
        file_url: '',
        file_type: 'text',
        status: 'pending',
        workbook_answers: { _forumQuestionId: fqId2, textAnswer: 'Nộp bài 4' },
        submitted_at: nowIso,
      },
      {
        id: hwId3,
        student_code: 'KTN-V31440-HS1',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        course_id: HSK1_COURSE_ID,
        lesson_num: 5,
        lesson_title: 'Bài 5: Năm nay con gái cô 20 tuổi',
        file_url: '',
        file_type: 'text',
        status: 'pending',
        workbook_answers: { _forumQuestionId: fqId3, textAnswer: 'Nộp bài 5' },
        submitted_at: nowIso,
      }
    );

    world.tables.ktn_forum_questions.push(
      {
        id: fqId1,
        course_id: HSK1_COURSE_ID,
        lesson_num: 3,
        lesson_title_snapshot: 'Bài 3: Tôi là người Trung Quốc',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        title: '[Chấm bài tập] Bài 3',
        content: 'Nhờ cô chấm bài 3',
        status: 'open',
        entry_type: 'homework_submission',
        homework_id: hwId1,
        homework_status: 'pending',
        answer_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: fqId2,
        course_id: HSK1_COURSE_ID,
        lesson_num: 4,
        lesson_title_snapshot: 'Bài 4: Cô ấy là giáo viên tiếng Trung',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        title: '[Chấm bài tập] Bài 4',
        content: 'Nhờ cô chấm bài 4',
        status: 'open',
        entry_type: 'homework_submission',
        homework_id: hwId2,
        homework_status: 'pending',
        answer_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: fqId3,
        course_id: HSK1_COURSE_ID,
        lesson_num: 5,
        lesson_title_snapshot: 'Bài 5: Năm nay con gái cô 20 tuổi',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test v31440',
        title: '[Chấm bài tập] Bài 5',
        content: 'Nhờ cô chấm bài 5',
        status: 'open',
        entry_type: 'homework_submission',
        homework_id: hwId3,
        homework_status: 'pending',
        answer_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      }
    );

    const worker = loadWorkerInstance({ fetchImpl: world.fetchImpl });
    const env = {
      KTN_SESSION_SECRET: SESSION_SECRET,
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31440',
    };
    const gv1Token = signJwt({
      email: 'gv1.v31440@khongtunhi.com',
      name: 'Cô Test Một',
      code: 'GV-V31440-01',
      role: 'teacher',
      assignedCourses: [HSK1_COURSE_ID],
    });
    const gv2Token = signJwt({
      email: 'gv2.v31440@khongtunhi.com',
      name: 'Cô Test Hai',
      code: 'GV-V31440-02',
      role: 'teacher',
      assignedCourses: [HSK1_COURSE_ID],
    });
    const ctx = { waitUntil: () => {} };

    const grade1Res = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv1Token}` },
        body: JSON.stringify({
          id: hwId1,
          score: 9,
          status: 'graded',
          teacherFeedback: 'Bài 3 làm rất tốt, phát âm rõ ràng!',
          skipIzTeachSync: true,
        }),
      }),
      env,
      ctx
    );
    expect(grade1Res.status).toBe(200);
    const grade1Json = await grade1Res.json();
    expect(grade1Json.pointsAwarded).toBe(8);
    expect(
      grade1Json.awardedEvents.map((e: { event_type: string; points_delta: number }) => ({
        t: e.event_type,
        p: e.points_delta,
      }))
    ).toEqual([
      { t: 'answer_created', p: 5 },
      { t: 'fast_response', p: 3 },
    ]);

    const regrade1Res = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv1Token}` },
        body: JSON.stringify({
          id: hwId1,
          score: 9.5,
          status: 'graded',
          teacherFeedback: 'Cập nhật lại điểm 9.5 cho con nhé!',
          skipIzTeachSync: true,
        }),
      }),
      env,
      ctx
    );
    expect(regrade1Res.status).toBe(200);
    expect((await regrade1Res.json()).pointsAwarded).toBe(0);

    const grade2Res = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv1Token}` },
        body: JSON.stringify({
          id: hwId2,
          score: 9,
          status: 'graded',
          teacherFeedback: 'Cô gửi thêm ghi âm đọc mẫu cho bài 4 nhé!',
          teacherAudioUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/sample.mp3',
          skipIzTeachSync: true,
        }),
      }),
      env,
      ctx
    );
    expect(grade2Res.status).toBe(200);
    expect((await grade2Res.json()).pointsAwarded).toBe(10);

    const gv2ReplyRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/forum/answers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv2Token}` },
        body: JSON.stringify({
          questionId: fqId1,
          content: 'Cô Hai bổ sung thêm mẹo nhớ chữ 国 cực nhanh cho con nhé!',
        }),
      }),
      env,
      ctx
    );
    expect(gv2ReplyRes.status).toBe(200);
    expect((await gv2ReplyRes.json()).pointsAwarded).toBe(2);

    const vnMonthKey = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
    const lbRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/forum/leaderboard?month=${vnMonthKey}`, {
        headers: { Authorization: `Bearer ${gv1Token}` },
      }),
      env,
      ctx
    );
    expect(lbRes.status).toBe(200);
    const lbJson = await lbRes.json();
    expect(lbJson.leaderboard[0].teacherEmail).toBe('gv1.v31440@khongtunhi.com');
    expect(lbJson.leaderboard[0].periodPoints).toBe(18);
    expect(lbJson.leaderboard[1].teacherEmail).toBe('gv2.v31440@khongtunhi.com');
    expect(lbJson.leaderboard[1].periodPoints).toBe(2);
    expect(
      lbJson.eventDetails.some(
        (ev: { eventType: string; pointsDelta: number }) =>
          ev.eventType === 'forum_answer' || ev.pointsDelta === 0
      )
    ).toBe(false);

    world.tables.ktn_forum_competition_periods.push({
      month_key: vnMonthKey,
      status: 'locked',
      locked_at: nowIso,
    });
    const gradeLockedRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv1Token}` },
        body: JSON.stringify({
          id: hwId3,
          score: 8.5,
          status: 'graded',
          teacherFeedback: 'Chấm bài 5 trong kỳ đã chốt sổ.',
          skipIzTeachSync: true,
        }),
      }),
      env,
      ctx
    );
    expect(gradeLockedRes.status).toBe(200);
    expect((await gradeLockedRes.json()).pointsAwarded).toBe(0);
  });
});
