// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const ROLE_BOOTSTRAP_SQL = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
`;

function readRepoSql(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('KTN Notifications, Push & DB Boost Migration (20261126) — Real PostgreSQL / PGlite', () => {
  const dbsToClose: PGlite[] = [];

  afterEach(async () => {
    while (dbsToClose.length > 0) {
      const db = dbsToClose.pop();
      if (db) await db.close();
    }
  });

  async function bootFullDb(): Promise<PGlite> {
    const db = new PGlite({ extensions: { pg_trgm } });
    dbsToClose.push(db);
    await db.exec(ROLE_BOOTSTRAP_SQL);
    await db.exec(readRepoSql('supabase_schema.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261109_ktn_master_upgrade.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261118_ktn_production_scale_all_in_one.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261122_ktn_push_delivery_logs.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261123_ktn_teacher_lms_v3.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261124_ktn_course_pricing_and_hsk_mini.sql'));
    const boostSql = readRepoSql('supabase/migrations/20261126_ktn_notifications_and_db_boost.sql');
    // Run twice to prove strict idempotency
    await db.exec(boostSql);
    await db.exec(boostSql);
    return db;
  }

  it('aligns ktn_canonical_course_id (+HSK_MINI), builds all composite/GIN/partial indexes, and enforces service_role privilege lockdown', async () => {
    const db = await bootFullDb();

    const courseCheck = await db.query<{ c1: string; c2: string; c3: string; jValid: string | null; jBad: string | null }>(
      `SELECT
         public.ktn_canonical_course_id('hsk-mini') AS c1,
         public.ktn_canonical_course_id('HSK_MINI') AS c2,
         public.ktn_canonical_course_id('hsk1') AS c3,
         (public.ktn_try_parse_jsonb('{"ok":true}')->>'ok') AS "jValid",
         public.ktn_try_parse_jsonb('not-valid-json{')::text AS "jBad"`
    );
    expect(courseCheck.rows[0]).toEqual({
      c1: 'HSK_MINI',
      c2: 'HSK_MINI',
      c3: '6adadba969897b0002482ca5',
      jValid: 'true',
      jBad: '{}',
    });

    const idxRes = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`
    );
    const idxNames = new Set(idxRes.rows.map((r) => r.indexname));
    for (const expectedIdx of [
      'idx_ktn_dlp_alerts_room_norm_sender_created',
      'idx_ktn_dlp_alerts_room_reason_created',
      'idx_ktn_dlp_alerts_retention_cleanup',
      'idx_ktn_students_aliases_gin',
      'idx_ktn_students_enrolled_classes_gin',
      'idx_ktn_messages_student_priv_created',
      'idx_ktn_messages_active_attachments_created',
      'idx_ktn_messages_active_videos_created',
      'idx_ktn_homeworks_norm_student_updated',
      'idx_ktn_homeworks_norm_class_status_submitted',
      'idx_ktn_class_sessions_norm_class_updated',
      'idx_ktn_push_delivery_logs_queued_at',
      'idx_ktn_push_delivery_logs_event_status',
      'idx_ktn_push_subs_user_updated',
      'idx_ktn_push_subs_updated',
    ]) {
      expect(idxNames.has(expectedIdx), `Missing index ${expectedIdx}`).toBe(true);
    }

    // Verify anon cannot execute ktn_get_notification_bundle or ktn_mark_notifications_read
    await db.exec('BEGIN;');
    let anonErr = '';
    try {
      await db.exec('SET LOCAL ROLE anon;');
      await db.query(`SELECT public.ktn_get_notification_bundle('a@b.com', 'student')`);
    } catch (err) {
      anonErr = String((err as { code?: string }).code || '');
    } finally {
      await db.exec('ROLLBACK;');
    }
    expect(anonErr).toBe('42501');

    await db.exec('BEGIN;');
    let anonReadErr = '';
    try {
      await db.exec('SET LOCAL ROLE anon;');
      await db.query(`SELECT public.ktn_mark_notifications_read('a@b.com', ARRAY['N1'])`);
    } catch (err) {
      anonReadErr = String((err as { code?: string }).code || '');
    } finally {
      await db.exec('ROLLBACK;');
    }
    expect(anonReadErr).toBe('42501');

    // Verify PostgreSQL planner can use partial index idx_ktn_messages_active_videos_created
    await db.exec('BEGIN;');
    await db.exec('SET LOCAL enable_seqscan = off;');
    const explainRes = await db.query<{ 'QUERY PLAN': string }>(
      `EXPLAIN
       SELECT id, created_at, attachment_url
       FROM public.ktn_messages
       WHERE created_at < '2026-09-27T00:00:00Z'::timestamptz
         AND attachment_url IS NOT NULL
         AND attachment_url <> ''
         AND attachment_url NOT LIKE '#%'
         AND (
           attachment_url ILIKE '%kind=video%'
           OR attachment_url ILIKE '%mime=video%'
           OR attachment_url ILIKE '%.mp4%'
           OR attachment_url ILIKE '%.mov%'
           OR attachment_url ILIKE '%.m4v%'
         )
       ORDER BY created_at ASC, id ASC
       LIMIT 200`
    );
    await db.exec('ROLLBACK;');
    const planText = explainRes.rows.map((r) => r['QUERY PLAN']).join('\n');
    expect(planText).toContain('idx_ktn_messages_active_videos_created');
  });

  it('protects ktn_push_delivery_logs against ACK downgrade race via BEFORE UPDATE trigger (SENT, QUEUED, FAILED)', async () => {
    const db = await bootFullDb();

    await db.query(
      `INSERT INTO public.ktn_push_delivery_logs
         (id, event_id, event_type, user_email, endpoint_hash, status, queued_at)
       VALUES
         ('evt-race::ep1', 'evt-race', 'homework_graded', 'hs@khongtunhi.com', 'ep1', 'QUEUED', NOW())`
    );

    // Fast device ACK arrives BEFORE final batch SENT upsert
    await db.query(
      `UPDATE public.ktn_push_delivery_logs
       SET status = 'DELIVERED_ACK', acked_at = '2026-11-26T08:00:05Z'::timestamptz, updated_at = '2026-11-26T08:00:05Z'::timestamptz
       WHERE id = 'evt-race::ep1'`
    );

    // Late merge-duplicates upsert attempts to write SENT + acked_at = NULL
    await db.query(
      `INSERT INTO public.ktn_push_delivery_logs
         (id, event_id, event_type, user_email, endpoint_hash, status, http_status, sent_at, acked_at, updated_at)
       VALUES
         ('evt-race::ep1', 'evt-race', 'homework_graded', 'hs@khongtunhi.com', 'ep1', 'SENT', 201, '2026-11-26T08:00:06Z'::timestamptz, NULL, '2026-11-26T08:00:04Z'::timestamptz)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         http_status = EXCLUDED.http_status,
         sent_at = EXCLUDED.sent_at,
         acked_at = EXCLUDED.acked_at,
         updated_at = EXCLUDED.updated_at`
    );

    // Late FAILED overwrite must ALSO be rejected once DELIVERED_ACK is recorded
    await db.query(
      `UPDATE public.ktn_push_delivery_logs
       SET status = 'FAILED', gateway_error = 'STALE_TIMEOUT', acked_at = NULL
       WHERE id = 'evt-race::ep1'`
    );

    const check = await db.query<{
      status: string;
      http_status: number;
      gateway_error: string;
      acked_at: string | null;
      sent_at: string | null;
    }>(
      `SELECT status, http_status, gateway_error, acked_at::text, sent_at::text
       FROM public.ktn_push_delivery_logs
       WHERE id = 'evt-race::ep1'`
    );
    expect(check.rows[0].status).toBe('DELIVERED_ACK');
    expect(check.rows[0].http_status).toBe(201);
    expect(check.rows[0].gateway_error).toBe('');
    expect(check.rows[0].acked_at).toBeTruthy();
    expect(check.rows[0].sent_at).toBeTruthy();
  });

  it('ktn_get_notification_bundle restores missing fields, skips wasted scans, scopes student forum answers, and includes multi-class students for teachers', async () => {
    const db = await bootFullDb();

    // Seed:
    // 1. Live-class-only student (minhkhang@khongtunhi.com in YCT2-04, 0 online courses)
    // 2. Multi-class student whose primary class_code is YCT3-02 but aliases includes __class:YCT2-04
    await db.query(
      `INSERT INTO public.ktn_students (code, email, name, class_code, has_live_class, has_online_courses, online_courses, aliases)
       VALUES ('KTN-MULTI-1', 'multi@khongtunhi.com', 'Bé Đa Lớp', 'YCT3-02', true, true, '[{"id":"HSK_MINI"}]'::jsonb, '["__class:YCT2-04"]'::jsonb)
       ON CONFLICT (code) DO NOTHING`
    );

    // Seed graded homework with teacher_feedback + order with course_id
    await db.query(
      `INSERT INTO public.ktn_homeworks
         (id, student_code, student_email, student_name, class_code, course_id, lesson_num, lesson_title, file_url, status, score, teacher_feedback, graded_at)
       VALUES
         ('HW-FB-1', 'KTN-2026-102', 'minhkhang@khongtunhi.com', 'Bé Trần Minh Khang', 'YCT2-04', 'CLASS_YCT2-04', 101, 'Bài tập Buổi 1', 'https://cdn.example/a.jpg', 'graded', 9.5, 'Phát âm thanh 4 rất chuẩn!', NOW())`
    );
    await db.query(
      `INSERT INTO public.ktn_orders
         (order_id, student_name, student_email, phone, course_id, course_name, amount, approval_status)
       VALUES
         ('ORD-BOOST-1', 'Bé Test', 'betest@khongtunhi.com', '0912345678', 'HSK_MINI', 'HSK Mini', 360000, 'pending')`
    );

    // Seed 2 forum questions + answers (1 owned by multi@khongtunhi.com, 1 by another student)
    await db.query(
      `INSERT INTO public.ktn_forum_questions (id, course_id, unit_id, lesson_num, student_id, student_email, student_name, title, content, status)
       VALUES
         ('FQ-OWN', 'hsk-mini', 'UNIT-1', 1, 'KTN-MULTI-1', 'multi@khongtunhi.com', 'Bé Đa Lớp', 'Hỏi thanh điệu', 'Cách đọc thanh 3?', 'answered'),
         ('FQ-OTHER', 'hsk-mini', 'UNIT-2', 2, 'KTN-OTHER-1', 'other@khongtunhi.com', 'Bé Khác', 'Hỏi bộ thủ', 'Bộ thủy là gì?', 'answered')`
    );
    await db.query(
      `INSERT INTO public.ktn_forum_answers (id, question_id, author_id, author_email, author_name, author_role, content, status)
       VALUES
         ('FA-OWN', 'FQ-OWN', 'GV-KTN-08', 'linh.lam@khongtunhi.com', 'Cô Linh', 'teacher', 'Con đọc xuống rồi lên nhé!', 'visible'),
         ('FA-OTHER', 'FQ-OTHER', 'GV-KTN-08', 'linh.lam@khongtunhi.com', 'Cô Linh', 'teacher', 'Bộ thủy có 3 chấm nước', 'visible')`
    );

    // 1. Live-class-only student (0 online courses, no private teacher messages):
    //    - Must get teacher_feedback in homeworks
    //    - Must skip forum_questions_tbl, teachers, courses (all empty [])
    const stuRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('minhkhang@khongtunhi.com', 'student') AS bundle`
    );
    const stuBundle = stuRes.rows[0].bundle;
    expect(stuBundle.homeworks[0].teacher_feedback).toBe('Phát âm thanh 4 rất chuẩn!');
    expect(stuBundle.forum_questions_tbl).toEqual([]);
    expect(stuBundle.teachers).toEqual([]);
    expect(stuBundle.courses).toEqual([]);

    // 2. Multi-class student with HSK_MINI online course:
    //    - Forum answers must be strictly scoped to FQ-OWN (never leak FA-OTHER!)
    const multiStuRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('multi@khongtunhi.com', 'student') AS bundle`
    );
    const multiBundle = multiStuRes.rows[0].bundle;
    const ansIds = (multiBundle.forum_answers_tbl || []).map((a: any) => a.id);
    expect(ansIds).toContain('FA-OWN');
    expect(ansIds).not.toContain('FA-OTHER');

    // 3. Teacher of YCT2-04 (linh.lam@khongtunhi.com):
    //    - Must include multi@khongtunhi.com in class_students via aliases __class:YCT2-04!
    const teaRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('linh.lam@khongtunhi.com', 'teacher') AS bundle`
    );
    const teaBundle = teaRes.rows[0].bundle;
    const teaStuEmails = (teaBundle.class_students || []).map((s: any) => String(s.email).toLowerCase());
    expect(teaStuEmails).toContain('multi@khongtunhi.com');

    // 4. Admin bundle:
    //    - Orders must include course_id ('HSK_MINI')
    //    - Homeworks must include course_id, score, teacher_feedback
    const admRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('quanly@khongtunhi.com', 'admin') AS bundle`
    );
    const admBundle = admRes.rows[0].bundle;
    const boostOrder = (admBundle.orders || []).find((o: any) => o.order_id === 'ORD-BOOST-1');
    expect(boostOrder?.course_id).toBe('HSK_MINI');
    const boostHw = (admBundle.homeworks || []).find((h: any) => h.id === 'HW-FB-1');
    expect(boostHw?.course_id).toBe('CLASS_YCT2-04');
    expect(Number(boostHw?.score)).toBe(9.5);
    expect(boostHw?.teacher_feedback).toBe('Phát âm thanh 4 rất chuẩn!');

    // 5. Strict Role Guard: advisor or unknown roles must NEVER fall through into Admin data!
    const advRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('advisor@khongtunhi.com', 'advisor') AS bundle`
    );
    const advBundle = advRes.rows[0].bundle;
    expect(advBundle.error).toBe('UNSUPPORTED_ROLE');
    expect(advBundle.role).toBe('advisor');
    expect(advBundle.orders).toBeUndefined();
    expect(advBundle.homeworks).toBeUndefined();
    expect(advBundle.messages).toBeUndefined();
  });

  it('prevents >200 notifications from evicting NOTIF_PREFS / NOTIF_READ_STATE, skips course_priv_messages for class-only teachers, and executes atomic ktn_mark_notifications_read', async () => {
    const db = await bootFullDb();

    // Seed old NOTIF_PREFS + old legacy NOTIF_READ_STATE + 210 newer lifecycle notifications
    await db.query(
      `INSERT INTO public.ktn_dlp_alerts (id, room_id, sender_email, sender_name, sender_role, blocked_content, reason, created_at)
       VALUES
         ('NPREF_minhkhang@khongtunhi.com', 'NOTIF_PREFS', 'minhkhang@khongtunhi.com', 'Khang', 'student', '{"chat":false,"schedule":true}', 'USER_NOTIFICATION_PREFERENCES', '2026-01-01T00:00:00Z'::timestamptz),
         ('LEGACY_READ_1', 'NOTIF_READ_STATE', 'minhkhang@khongtunhi.com', 'Khang', 'student', '["OLD-READ-1"]', 'NOTIFICATION_READ_STATE', '2026-01-02T00:00:00Z'::timestamptz)`
    );
    await db.query(
      `INSERT INTO public.ktn_dlp_alerts (id, room_id, sender_email, sender_name, sender_role, blocked_content, reason, created_at)
       SELECT
         'LIFE-VOL-' || g,
         'KTN_LIFECYCLE_NOTIFICATION',
         'minhkhang@khongtunhi.com',
         'YCT2-04',
         'system',
         jsonb_build_object('id', 'LIFE-VOL-' || g, 'type', 'homework_reminder', 'classCode', 'YCT2-04')::text,
         'homework_reminder',
         '2026-06-01T00:00:00Z'::timestamptz + (g * interval '1 minute')
       FROM generate_series(1, 210) AS g`
    );

    const volRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('minhkhang@khongtunhi.com', 'student') AS bundle`
    );
    const userAlerts: any[] = volRes.rows[0].bundle.user_alerts || [];
    expect(userAlerts.some((r) => r.room_id === 'NOTIF_PREFS')).toBe(true);
    expect(userAlerts.some((r) => r.room_id === 'NOTIF_READ_STATE')).toBe(true);

    // Seed ktn_notifications row and test atomic ktn_mark_notifications_read merging legacy + new IDs
    await db.query(
      `INSERT INTO public.ktn_notifications (id, event_id, recipient_email, recipient_role, type, title, body, read)
       VALUES ('NEW-READ-A', 'NEW-READ-A', 'minhkhang@khongtunhi.com', 'student', 'homework_reminder', 'Nhắc BTVN', 'Nộp bài', false)`
    );
    const mr1 = await db.query<{ res: Record<string, any> }>(
      `SELECT public.ktn_mark_notifications_read('minhkhang@khongtunhi.com', ARRAY['NEW-READ-A'], 'Khang', 'student') AS res`
    );
    const mr2 = await db.query<{ res: Record<string, any> }>(
      `SELECT public.ktn_mark_notifications_read('minhkhang@khongtunhi.com', ARRAY['NEW-READ-B'], 'Khang', 'student') AS res`
    );
    expect(mr1.rows[0].res.ok).toBe(true);
    expect(mr2.rows[0].res.ok).toBe(true);
    expect(mr2.rows[0].res.total_read_count).toBe(3);

    const nreadRow = await db.query<{ blocked_content: string }>(
      `SELECT blocked_content FROM public.ktn_dlp_alerts WHERE id = 'NREAD_minhkhang@khongtunhi.com'`
    );
    const persistedIds = JSON.parse(nreadRow.rows[0].blocked_content);
    expect(persistedIds).toEqual(['OLD-READ-1', 'NEW-READ-A', 'NEW-READ-B']);

    const notifSync = await db.query<{ read: boolean }>(
      `SELECT read FROM public.ktn_notifications WHERE id = 'NEW-READ-A'`
    );
    expect(notifSync.rows[0].read).toBe(true);

    // Class-only teacher (explicitly empty assigned_courses & aliases with no __course:) skips global course_priv_messages scan
    await db.query(
      `INSERT INTO public.ktn_teachers (code, email, name, active, aliases, assigned_courses)
       VALUES ('GV-CLSONLY', 'classonly@khongtunhi.com', 'Cô Lớp Offline', true, '[]'::jsonb, '[]'::jsonb)
       ON CONFLICT (code) DO NOTHING`
    );
    await db.query(
      `INSERT INTO public.ktn_messages (id, room_id, sender_email, sender_name, sender_role, content)
       VALUES ('MSG-UNREL-PRIV', 'student:unrelated@khongtunhi.com', 'unrelated@khongtunhi.com', 'Bé Lạ', 'student', 'Chào cô')`
    );
    const clsTeaRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('classonly@khongtunhi.com', 'teacher') AS bundle`
    );
    expect(clsTeaRes.rows[0].bundle.course_priv_messages).toEqual([]);
  });

  it('ktn_mark_notifications_read preserves newly re-marked IDs at the 500-item cap (MAX(seq)) and compacts legacy duplicate NOTIF_READ_STATE rows', async () => {
    const db = await bootFullDb();
    const email = 'captest@khongtunhi.com';

    // Seed 2 legacy rows (IDs 1..200 and 201..400) + deterministic NREAD row (IDs 401..500) = 500 total read IDs
    const batch1 = Array.from({ length: 200 }, (_, i) => `READ-${String(i + 1).padStart(4, '0')}`);
    const batch2 = Array.from({ length: 200 }, (_, i) => `READ-${String(i + 201).padStart(4, '0')}`);
    const batch3 = Array.from({ length: 100 }, (_, i) => `READ-${String(i + 401).padStart(4, '0')}`);

    await db.query(
      `INSERT INTO public.ktn_dlp_alerts (id, room_id, sender_email, sender_name, sender_role, blocked_content, reason, created_at)
       VALUES
         ('LEGACY_READ_A', 'NOTIF_READ_STATE', $1, 'Cap User', 'student', $2, 'NOTIFICATION_READ_STATE', '2026-01-01T00:00:00Z'::timestamptz),
         ('LEGACY_READ_B', 'NOTIF_READ_STATE', $1, 'Cap User', 'student', $3, 'NOTIFICATION_READ_STATE', '2026-01-02T00:00:00Z'::timestamptz),
         ('NREAD_' || $1, 'NOTIF_READ_STATE', $1, 'Cap User', 'student', $4, 'NOTIFICATION_READ_STATE', '2026-01-03T00:00:00Z'::timestamptz)`,
      [email, JSON.stringify(batch1), JSON.stringify(batch2), JSON.stringify(batch3)]
    );

    // Re-mark the oldest item (READ-0001) together with a brand new item (READ-0501).
    // MAX(seq) must move READ-0001 to the newest end (never evict it) and evict READ-0002 instead.
    const markRes = await db.query<{ res: Record<string, any> }>(
      `SELECT public.ktn_mark_notifications_read($1, ARRAY['READ-0001', 'READ-0501'], 'Cap User', 'student') AS res`,
      [email]
    );
    expect(markRes.rows[0].res.ok).toBe(true);
    expect(markRes.rows[0].res.total_read_count).toBe(500);

    // All legacy duplicate rows must have been compacted into the single NREAD_<email> row
    const rowsAfter = await db.query<{ id: string; blocked_content: string }>(
      `SELECT id, blocked_content
       FROM public.ktn_dlp_alerts
       WHERE room_id = 'NOTIF_READ_STATE'
         AND LOWER(BTRIM(COALESCE(sender_email, ''))) = $1`,
      [email]
    );
    expect(rowsAfter.rows.length).toBe(1);
    expect(rowsAfter.rows[0].id).toBe(`NREAD_${email}`);

    const persistedIds: string[] = JSON.parse(rowsAfter.rows[0].blocked_content);
    expect(persistedIds.length).toBe(500);
    expect(persistedIds).toContain('READ-0001');
    expect(persistedIds).toContain('READ-0501');
    expect(persistedIds).not.toContain('READ-0002');
    // Most recently marked items sit at the tail
    expect(persistedIds.slice(-2)).toEqual(['READ-0001', 'READ-0501']);
  });

  it('ktn_get_notification_bundle includes enrolled_classes students for teachers, skips schedule_events for inactive teachers, and tie-breaks NPREF_<email> over equal-timestamp legacy prefs', async () => {
    const db = await bootFullDb();

    // 1. Multi-class student enrolled in YCT2-04 via enrolled_classes JSONB ONLY (primary class_code = YCT3-02, aliases = [])
    await db.query(
      `INSERT INTO public.ktn_students (code, email, name, class_code, has_live_class, has_online_courses, online_courses, aliases, enrolled_classes)
       VALUES ('KTN-ENRC-1', 'enrolled.cls@khongtunhi.com', 'Bé Enrolled', 'YCT3-02', true, false, '[]'::jsonb, '[]'::jsonb, '["YCT3-02","YCT2-04"]'::jsonb)
       ON CONFLICT (code) DO NOTHING`
    );

    // 2. Inactive teacher + seeded CLASS_SCHEDULE_EVENT
    await db.query(
      `INSERT INTO public.ktn_teachers (code, email, name, active, aliases, assigned_courses)
       VALUES ('GV-INACT', 'inactive.tea@khongtunhi.com', 'Cô Tạm Khóa', false, '[]'::jsonb, '[]'::jsonb)
       ON CONFLICT (code) DO NOTHING`
    );
    await db.query(
      `INSERT INTO public.ktn_dlp_alerts (id, room_id, sender_email, sender_name, sender_role, blocked_content, reason, created_at)
       VALUES ('SCH-EVT-1', 'CLASS_SCHEDULE_EVENT', 'quanly@khongtunhi.com', 'YCT2-04', 'admin', '{"id":"SCH-EVT-1","classCode":"YCT2-04"}', 'schedule_changed', '2026-11-26T05:00:00Z'::timestamptz)`
    );

    // 3. Equal-timestamp legacy NOTIF_PREFS vs deterministic NPREF_<email> (with blank sender_email on NPREF row)
    await db.query(
      `INSERT INTO public.ktn_dlp_alerts (id, room_id, sender_email, sender_name, sender_role, blocked_content, reason, created_at)
       VALUES
         ('LEGACY_TIE_PREF', 'NOTIF_PREFS', 'minhkhang@khongtunhi.com', 'Khang', 'student', '{"chat":false}', 'USER_NOTIFICATION_PREFERENCES', '2026-04-01T12:00:00Z'::timestamptz),
         ('NPREF_minhkhang@khongtunhi.com', 'NOTIF_PREFS', '', 'Khang', 'student', '{"chat":true,"schedule":false}', 'USER_NOTIFICATION_PREFERENCES', '2026-04-01T12:00:00Z'::timestamptz)`
    );

    // Teacher of YCT2-04 must see enrolled.cls@khongtunhi.com in class_students
    const teaRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('linh.lam@khongtunhi.com', 'teacher') AS bundle`
    );
    const teaStuEmails = (teaRes.rows[0].bundle.class_students || []).map((s: any) => String(s.email).toLowerCase());
    expect(teaStuEmails).toContain('enrolled.cls@khongtunhi.com');

    // Inactive teacher must skip CLASS_SCHEDULE_EVENT (empty [])
    const inactRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('inactive.tea@khongtunhi.com', 'teacher') AS bundle`
    );
    expect(inactRes.rows[0].bundle.teacher_active).toBe(false);
    expect(inactRes.rows[0].bundle.schedule_events).toEqual([]);

    // Equal-timestamp NOTIF_PREFS: deterministic NPREF_<email> must sort FIRST even with blank sender_email
    const tieRes = await db.query<{ bundle: Record<string, any> }>(
      `SELECT public.ktn_get_notification_bundle('minhkhang@khongtunhi.com', 'student') AS bundle`
    );
    const prefRows = (tieRes.rows[0].bundle.user_alerts || []).filter((r: any) => r.room_id === 'NOTIF_PREFS');
    expect(prefRows.length).toBe(2);
    expect(prefRows[0].id).toBe('NPREF_minhkhang@khongtunhi.com');
  });
});
