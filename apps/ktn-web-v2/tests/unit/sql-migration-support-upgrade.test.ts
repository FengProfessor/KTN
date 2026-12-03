// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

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

function readRepoSql(relativePath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

const dbsToClose: PGlite[] = [];

afterEach(async () => {
  while (dbsToClose.length > 0) {
    const db = dbsToClose.pop();
    if (db) await db.close();
  }
});

async function createDbWithChain(chain: 'minimal' | 'full' | 'live_20261120'): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  dbsToClose.push(db);

  await db.exec(ROLE_BOOTSTRAP_SQL);
  await db.exec(readRepoSql('supabase_schema.sql'));

  if (chain === 'minimal') {
    await db.exec(readRepoSql('supabase/migrations/20261114_ktn_consultations.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261115_ktn_consultation_example_capacity.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261119_ktn_zalo_oa_crm_sepay.sql'));
  } else if (chain === 'full') {
    await db.exec(readRepoSql('supabase/migrations/20261109_ktn_master_upgrade.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261114_ktn_consultations.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261115_ktn_consultation_example_capacity.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261116_ktn_scale_and_lifecycle_indexes.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261118_ktn_log_ingestion_optimization.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261118_ktn_production_scale_all_in_one.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261119_ktn_zalo_oa_crm_sepay.sql'));
  } else {
    await db.exec(readRepoSql('supabase/migrations/20261109_ktn_master_upgrade.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261118_ktn_production_scale_all_in_one.sql'));
    await db.exec(readRepoSql('supabase/migrations/20261120_ktn_web_consultation_live_all_in_one.sql'));
  }

  await db.exec(readRepoSql('supabase/migrations/20261121_ktn_consultation_support_upgrade.sql'));
  return db;
}

async function expectPgErrorCode(promise: Promise<unknown>, expectedCode: string): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  expect((caught as { code?: string }).code).toBe(expectedCode);
}

async function expectRoleDenied(db: PGlite, role: 'anon' | 'authenticated', sql: string): Promise<void> {
  await db.exec('BEGIN;');
  let caught: unknown;
  try {
    await db.exec(`SET LOCAL ROLE ${role};`);
    await db.query(sql);
    await db.exec('COMMIT;');
  } catch (err) {
    caught = err;
    await db.exec('ROLLBACK;').catch(() => undefined);
  }
  expect(caught, `Expected 42501 for role=${role} running: ${sql}`).toBeDefined();
  expect((caught as { code?: string }).code).toBe('42501');
}

describe('20261121_ktn_consultation_support_upgrade.sql', () => {
  it('applies cleanly across minimal, full prod, and 20261120 live chains', async () => {
    for (const chain of ['minimal', 'full', 'live_20261120'] as const) {
      const db = await createDbWithChain(chain);

      const cols = await db.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'ktn_consultations'`
      );
      const colNames = cols.rows.map((r) => r.column_name);
      for (const expectedCol of [
        'category',
        'ticket_code',
        'priority',
        'sla_due_at',
        'resolved_at',
        'verified_phone',
        'verified_student_code',
        'verified_at',
        'ticket_meta'
      ]) {
        expect(colNames).toContain(expectedCol);
      }
    }
  });

  it('re-runs idempotently after seeding consultation and student rows without data loss', async () => {
    const db = await createDbWithChain('full');

    await db.query(
      `INSERT INTO public.ktn_students (code, email, name, phone)
       VALUES ('20269901', '20269901@khongtunhi.com', 'Bé Minh Anh', '0988111222')`
    );

    const ins = await db.query<{ id: string }>(
      `INSERT INTO public.ktn_consultations (
        channel, external_id, customer_name, customer_phone, category, ticket_code, priority,
        verified_phone, verified_student_code, verified_at, ticket_meta
      ) VALUES (
        'web', 'web-idemp-1', 'Phụ huynh Minh Anh', '0988111222', 'hoc_bu', 'KTN-009999', 'high',
        '0988111222', '20269901', now(), '{"classCode":"YCT1-01"}'::jsonb
      ) RETURNING id`
    );

    await db.exec(readRepoSql('supabase/migrations/20261121_ktn_consultation_support_upgrade.sql'));

    const check = await db.query<{
      category: string;
      ticket_code: string;
      priority: string;
      verified_student_code: string;
      ticket_meta: Record<string, unknown>;
    }>(
      `SELECT category, ticket_code, priority, verified_student_code, ticket_meta
       FROM public.ktn_consultations WHERE id = $1`,
      [ins.rows[0].id]
    );
    expect(check.rows).toHaveLength(1);
    expect(check.rows[0].category).toBe('hoc_bu');
    expect(check.rows[0].ticket_code).toBe('KTN-009999');
    expect(check.rows[0].priority).toBe('high');
    expect(check.rows[0].verified_student_code).toBe('20269901');
    expect(check.rows[0].ticket_meta).toEqual({ classCode: 'YCT1-01' });
  });

  it('enforces defaults, CHECK constraints, unique partial ticket_code index, and ON DELETE SET NULL FK', async () => {
    const db = await createDbWithChain('minimal');

    await db.query(
      `INSERT INTO public.ktn_students (code, email, name, phone)
       VALUES ('20269902', '20269902@khongtunhi.com', 'Bé Gia Bảo', '0911222333')`
    );

    const r1 = await db.query<{
      id: string;
      category: string;
      priority: string;
      ticket_meta: Record<string, unknown>;
    }>(
      `INSERT INTO public.ktn_consultations (channel, external_id, verified_student_code)
       VALUES ('web', 'web-def-1', '20269902')
       RETURNING id, category, priority, ticket_meta`
    );
    expect(r1.rows[0].category).toBe('tuyen_sinh');
    expect(r1.rows[0].priority).toBe('normal');
    expect(r1.rows[0].ticket_meta).toEqual({});

    // Multiple NULL ticket_code rows are allowed
    await db.query(
      `INSERT INTO public.ktn_consultations (channel, external_id) VALUES ('web', 'web-def-2')`
    );

    // Invalid category and priority fail CHECK constraint 23514
    await expectPgErrorCode(
      db.query(
        `INSERT INTO public.ktn_consultations (channel, external_id, category)
         VALUES ('web', 'web-bad-cat', 'invalid_cat')`
      ),
      '23514'
    );
    await expectPgErrorCode(
      db.query(
        `INSERT INTO public.ktn_consultations (channel, external_id, priority)
         VALUES ('web', 'web-bad-prio', 'critical')`
      ),
      '23514'
    );

    // Duplicate non-null ticket_code fails unique index 23505
    await db.query(
      `INSERT INTO public.ktn_consultations (channel, external_id, ticket_code)
       VALUES ('web', 'web-t1', 'KTN-005555')`
    );
    await expectPgErrorCode(
      db.query(
        `INSERT INTO public.ktn_consultations (channel, external_id, ticket_code)
         VALUES ('web', 'web-t2', 'KTN-005555')`
      ),
      '23505'
    );

    // Deleting referenced student sets verified_student_code = NULL
    await db.query(`DELETE FROM public.ktn_students WHERE code = '20269902'`);
    const afterDelete = await db.query<{ verified_student_code: string | null }>(
      `SELECT verified_student_code FROM public.ktn_consultations WHERE id = $1`,
      [r1.rows[0].id]
    );
    expect(afterDelete.rows[0].verified_student_code).toBeNull();
  });

  it('preserves 22-column ktn_consultation_inbox and exposes 32-column ktn_consultation_support_inbox with is_overdue', async () => {
    const db = await createDbWithChain('minimal');

    const inboxCols = await db.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_consultation_inbox'
       ORDER BY ordinal_position`
    );
    expect(inboxCols.rows.map((r) => r.column_name)).toEqual([
      'id', 'channel', 'external_id', 'owner_email', 'status', 'outcome',
      'follow_up_at', 'queued_at', 'first_reply_at', 'last_customer_at',
      'last_reply_at', 'next_review_at', 'created_at', 'updated_at',
      'reply_pending', 'has_paid_pending',
      'customer_name', 'customer_phone', 'zalo_user_id', 'source_tag', 'lead_meta', 'student_code'
    ]);

    const supportCols = await db.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_consultation_support_inbox'
       ORDER BY ordinal_position`
    );
    expect(supportCols.rows).toHaveLength(32);
    expect(supportCols.rows.slice(22).map((r) => r.column_name)).toEqual([
      'category', 'ticket_code', 'priority', 'sla_due_at', 'resolved_at',
      'verified_phone', 'verified_student_code', 'verified_at', 'ticket_meta', 'is_overdue'
    ]);

    // Ticket row with NULL last_customer_at / last_reply_at still surfaces in ktn_consultation_support_inbox
    await db.query(
      `INSERT INTO public.ktn_consultations (
        channel, external_id, status, category, ticket_code, priority, sla_due_at
      ) VALUES (
        'web', 'web-ticket-only', 'waiting', 'bao_luu', 'KTN-001234', 'high', now() - interval '15 minutes'
      )`
    );

    const viewRows = await db.query<{
      ticket_code: string;
      category: string;
      is_overdue: boolean;
    }>(`SELECT ticket_code, category, is_overdue FROM public.ktn_consultation_support_inbox`);
    expect(viewRows.rows).toHaveLength(1);
    expect(viewRows.rows[0]).toEqual({
      ticket_code: 'KTN-001234',
      category: 'bao_luu',
      is_overdue: true
    });
  });

  it('supports atomic ktn_consultation_create_ticket and resolved_at lifecycle in ktn_consultation_action', async () => {
    const db = await createDbWithChain('minimal');

    await db.query(
      `INSERT INTO public.ktn_advisors (email, name, role, active)
       VALUES ('tvv1@khongtunhi.com', 'Tư vấn viên 1', 'advisor', true)`
    );

    const t1 = await db.query<{ id: string }>(
      `INSERT INTO public.ktn_consultations (channel, external_id, status)
       VALUES ('web', 'web-rpc-1', 'bot') RETURNING id`
    );
    const t2 = await db.query<{ id: string }>(
      `INSERT INTO public.ktn_consultations (channel, external_id, status)
       VALUES ('web', 'web-rpc-2', 'bot') RETURNING id`
    );

    // Invalid category / priority / missing id
    const badCat = await db.query<{ res: { ok: boolean; error: string } }>(
      `SELECT public.ktn_consultation_create_ticket($1, 'bad_cat') AS res`,
      [t1.rows[0].id]
    );
    expect(badCat.rows[0].res).toEqual({ ok: false, error: 'invalid' });

    const badPrio = await db.query<{ res: { ok: boolean; error: string } }>(
      `SELECT public.ktn_consultation_create_ticket($1, 'nghi_hoc', 'urgent_plus') AS res`,
      [t1.rows[0].id]
    );
    expect(badPrio.rows[0].res).toEqual({ ok: false, error: 'invalid' });

    const missing = await db.query<{ res: { ok: boolean; error: string } }>(
      `SELECT public.ktn_consultation_create_ticket('00000000-0000-0000-0000-000000000000', 'nghi_hoc') AS res`
    );
    expect(missing.rows[0].res).toEqual({ ok: false, error: 'not_found' });

    // Create ticket 1 with past SLA due time
    const created1 = await db.query<{
      res: { ok: boolean; ticket_code: string; conversation: Record<string, unknown> };
    }>(
      `SELECT public.ktn_consultation_create_ticket(
        $1, 'nghi_hoc', 'high', now() - interval '10 minutes', '{"summary":"Xin nghỉ 1 buổi"}'::jsonb, NULL, NULL
      ) AS res`,
      [t1.rows[0].id]
    );
    expect(created1.rows[0].res.ok).toBe(true);
    expect(created1.rows[0].res.ticket_code).toBe('KTN-001001');
    expect(created1.rows[0].res.conversation.status).toBe('waiting');
    expect(created1.rows[0].res.conversation.category).toBe('nghi_hoc');

    // Repeat call on same thread preserves ticket_code and merges ticket_meta
    const repeat1 = await db.query<{
      res: { ok: boolean; ticket_code: string; conversation: { ticket_meta: Record<string, unknown> } };
    }>(
      `SELECT public.ktn_consultation_create_ticket(
        $1, 'hoc_bu', 'urgent', NULL, '{"preferredDate":"2026-11-25"}'::jsonb, NULL, NULL
      ) AS res`,
      [t1.rows[0].id]
    );
    expect(repeat1.rows[0].res.ticket_code).toBe('KTN-001001');
    expect(repeat1.rows[0].res.conversation.ticket_meta).toEqual({
      summary: 'Xin nghỉ 1 buổi',
      preferredDate: '2026-11-25'
    });

    // Second thread gets next sequential code KTN-001002
    const created2 = await db.query<{ res: { ok: boolean; ticket_code: string } }>(
      `SELECT public.ktn_consultation_create_ticket($1, 'hoc_phi', 'normal') AS res`,
      [t2.rows[0].id]
    );
    expect(created2.rows[0].res.ticket_code).toBe('KTN-001002');

    // ticket_created events recorded
    const events = await db.query<{ kind: string }>(
      `SELECT kind FROM public.ktn_consultation_events WHERE consultation_id = $1 AND kind = 'ticket_created'`,
      [t1.rows[0].id]
    );
    expect(events.rows).toHaveLength(2);

    // Overdue before close, cleared on close
    const beforeClose = await db.query<{ is_overdue: boolean }>(
      `SELECT is_overdue FROM public.ktn_consultation_support_inbox WHERE id = $1`,
      [t1.rows[0].id]
    );
    expect(beforeClose.rows[0].is_overdue).toBe(true);

    await db.query(
      `SELECT public.ktn_consultation_action($1, 'claim', 'tvv1@khongtunhi.com', false, '{}'::jsonb)`,
      [t1.rows[0].id]
    );
    const closed = await db.query<{ res: { conversation: { status: string; resolved_at: string | null } } }>(
      `SELECT public.ktn_consultation_action($1, 'close', 'tvv1@khongtunhi.com', false, '{"outcome":"other"}'::jsonb) AS res`,
      [t1.rows[0].id]
    );
    expect(closed.rows[0].res.conversation.status).toBe('closed');
    expect(closed.rows[0].res.conversation.resolved_at).toBeTruthy();

    const afterClose = await db.query<{ is_overdue: boolean }>(
      `SELECT is_overdue FROM public.ktn_consultation_support_inbox WHERE id = $1`,
      [t1.rows[0].id]
    );
    expect(afterClose.rows[0].is_overdue).toBe(false);

    // Reopen clears resolved_at
    const reopened = await db.query<{ res: { conversation: { status: string; resolved_at: string | null } } }>(
      `SELECT public.ktn_consultation_action($1, 'reopen', 'tvv1@khongtunhi.com', false, '{}'::jsonb) AS res`,
      [t1.rows[0].id]
    );
    expect(reopened.rows[0].res.conversation.status).toBe('open');
    expect(reopened.rows[0].res.conversation.resolved_at).toBeNull();

    // Close again, then customer message reopens and clears resolved_at
    await db.query(
      `SELECT public.ktn_consultation_action($1, 'close', 'tvv1@khongtunhi.com', false, '{"outcome":"other"}'::jsonb)`,
      [t1.rows[0].id]
    );
    const custReply = await db.query<{ res: { conversation: { status: string; resolved_at: string | null } } }>(
      `SELECT public.ktn_consultation_action($1, 'customer', NULL, false, '{"body":"Em cần hỏi thêm ạ"}'::jsonb) AS res`,
      [t1.rows[0].id]
    );
    expect(custReply.rows[0].res.conversation.status).toBe('open');
    expect(custReply.rows[0].res.conversation.resolved_at).toBeNull();
  });

  it('reopens closed unassigned and assigned threads cleanly in ktn_consultation_create_ticket', async () => {
    const db = await createDbWithChain('live_20261120');

    await db.query(
      `INSERT INTO public.ktn_advisors (email, name, role, active)
       VALUES
         ('tvv1@khongtunhi.com', 'Tư vấn viên 1', 'advisor', true),
         ('tvv2@khongtunhi.com', 'Tư vấn viên 2', 'advisor', true)`
    );

    const closedUnassigned = await db.query<{ id: string }>(
      `INSERT INTO public.ktn_consultations (
         channel, external_id, status, outcome, owner_email, resolved_at, sla_due_at
       ) VALUES (
         'web', 'web-closed-unassigned', 'closed', 'registered', NULL,
         now() - interval '1 hour', now() - interval '30 minutes'
       ) RETURNING id`
    );

    const closedAssigned = await db.query<{ id: string }>(
      `INSERT INTO public.ktn_consultations (
         channel, external_id, status, outcome, owner_email, resolved_at, sla_due_at
       ) VALUES (
         'web', 'web-closed-assigned', 'closed', 'registered', 'tvv1@khongtunhi.com',
         now() - interval '1 hour', now() - interval '30 minutes'
       ) RETURNING id`
    );

    const resUnassigned = await db.query<{
      res: {
        ok: boolean;
        conversation: {
          status: string;
          outcome: string | null;
          resolved_at: string | null;
          owner_email: string | null;
          sla_due_at: string;
        };
      };
    }>(
      `SELECT public.ktn_consultation_create_ticket($1, 'hoc_phi', 'high') AS res`,
      [closedUnassigned.rows[0].id]
    );

    expect(resUnassigned.rows[0].res.ok).toBe(true);
    expect(resUnassigned.rows[0].res.conversation.status).toBe('waiting');
    expect(resUnassigned.rows[0].res.conversation.outcome).toBeNull();
    expect(resUnassigned.rows[0].res.conversation.resolved_at).toBeNull();
    expect(resUnassigned.rows[0].res.conversation.owner_email).toBeNull();
    expect(new Date(resUnassigned.rows[0].res.conversation.sla_due_at).getTime()).toBeGreaterThan(Date.now());

    const inboxUnassigned = await db.query<{ is_overdue: boolean }>(
      `SELECT is_overdue FROM public.ktn_consultation_support_inbox WHERE id = $1`,
      [closedUnassigned.rows[0].id]
    );
    expect(inboxUnassigned.rows[0].is_overdue).toBe(false);

    // Closed + assigned thread must reopen to 'open' (not unclaimable 'waiting' + owner_email)
    const resAssigned = await db.query<{
      res: {
        ok: boolean;
        conversation: {
          status: string;
          outcome: string | null;
          resolved_at: string | null;
          owner_email: string | null;
          sla_due_at: string;
        };
      };
    }>(
      `SELECT public.ktn_consultation_create_ticket($1, 'hoc_phi', 'high') AS res`,
      [closedAssigned.rows[0].id]
    );

    expect(resAssigned.rows[0].res.ok).toBe(true);
    expect(resAssigned.rows[0].res.conversation.status).toBe('open');
    expect(resAssigned.rows[0].res.conversation.outcome).toBeNull();
    expect(resAssigned.rows[0].res.conversation.resolved_at).toBeNull();
    expect(resAssigned.rows[0].res.conversation.owner_email).toBe('tvv1@khongtunhi.com');
    expect(new Date(resAssigned.rows[0].res.conversation.sla_due_at).getTime()).toBeGreaterThan(Date.now());

    const inboxAssigned = await db.query<{ is_overdue: boolean }>(
      `SELECT is_overdue FROM public.ktn_consultation_support_inbox WHERE id = $1`,
      [closedAssigned.rows[0].id]
    );
    expect(inboxAssigned.rows[0].is_overdue).toBe(false);

    // Assigned owner can immediately reply without 'conflict', and unassigned thread can be claimed
    const ownerReply = await db.query<{ res: { conversation?: { status: string }; error?: string } }>(
      `SELECT public.ktn_consultation_action($1, 'reply', 'tvv1@khongtunhi.com', false, '{"body":"Đã tiếp nhận lại yêu cầu."}'::jsonb) AS res`,
      [closedAssigned.rows[0].id]
    );
    expect(ownerReply.rows[0].res.error).toBeUndefined();
    expect(ownerReply.rows[0].res.conversation?.status).toBe('open');

    const claimUnassigned = await db.query<{ res: { conversation?: { status: string; owner_email: string }; error?: string } }>(
      `SELECT public.ktn_consultation_action($1, 'claim', 'tvv2@khongtunhi.com', false, '{}'::jsonb) AS res`,
      [closedUnassigned.rows[0].id]
    );
    expect(claimUnassigned.rows[0].res.error).toBeUndefined();
    expect(claimUnassigned.rows[0].res.conversation?.status).toBe('open');
    expect(claimUnassigned.rows[0].res.conversation?.owner_email).toBe('tvv2@khongtunhi.com');
  });

  it('enforces 42501 privilege boundary on support inbox view, sequence, and RPCs for anon and authenticated', async () => {
    const db = await createDbWithChain('minimal');

    await expectRoleDenied(db, 'anon', 'SELECT * FROM public.ktn_consultation_support_inbox LIMIT 1');
    await expectRoleDenied(db, 'authenticated', 'SELECT * FROM public.ktn_consultation_support_inbox LIMIT 1');
    await expectRoleDenied(
      db,
      'anon',
      `SELECT public.ktn_consultation_create_ticket('00000000-0000-0000-0000-000000000000', 'nghi_hoc')`
    );
    await expectRoleDenied(
      db,
      'authenticated',
      `SELECT public.ktn_consultation_create_ticket('00000000-0000-0000-0000-000000000000', 'nghi_hoc')`
    );
    await expectRoleDenied(db, 'anon', `SELECT nextval('public.ktn_consultation_ticket_seq')`);
    await expectRoleDenied(db, 'authenticated', `SELECT nextval('public.ktn_consultation_ticket_seq')`);

    const privs = await db.query<{
      anon_exec: boolean;
      auth_exec: boolean;
      svc_exec: boolean;
    }>(
      `SELECT
         has_function_privilege('anon', 'public.ktn_consultation_create_ticket(uuid,text,text,timestamptz,jsonb,text,text)', 'EXECUTE') AS anon_exec,
         has_function_privilege('authenticated', 'public.ktn_consultation_create_ticket(uuid,text,text,timestamptz,jsonb,text,text)', 'EXECUTE') AS auth_exec,
         has_function_privilege('service_role', 'public.ktn_consultation_create_ticket(uuid,text,text,timestamptz,jsonb,text,text)', 'EXECUTE') AS svc_exec`
    );
    expect(privs.rows[0]).toEqual({
      anon_exec: false,
      auth_exec: false,
      svc_exec: true
    });
  });
});
