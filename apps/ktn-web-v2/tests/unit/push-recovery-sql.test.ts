// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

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
`;

describe('KTN PWA Push Recovery — PostgreSQL Migration & RLS', () => {
  const dbsToClose: PGlite[] = [];

  afterEach(async () => {
    while (dbsToClose.length > 0) {
      const db = dbsToClose.pop();
      if (db) await db.close();
    }
  });

  it('executes 20261122_ktn_push_delivery_logs.sql idempotently on PostgreSQL/PGlite with RLS and CHECK constraints', async () => {
    const db = new PGlite({ extensions: { pg_trgm } });
    dbsToClose.push(db);

    await db.exec(ROLE_BOOTSTRAP_SQL);
    await db.exec(fs.readFileSync(path.join(REPO_ROOT, 'supabase_schema.sql'), 'utf8'));
    const migrationSql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261122_ktn_push_delivery_logs.sql'),
      'utf8'
    );
    await db.exec(migrationSql);
    await db.exec(migrationSql);

    await db.query(
      `INSERT INTO public.ktn_push_subscriptions (user_email, user_role, endpoint, p256dh, auth)
       VALUES ('tuvan@khongtunhi.com', 'advisor', 'https://fcm.googleapis.com/fcm/send/adv1', 'p256', 'auth')`
    );

    await db.query(
      `INSERT INTO public.ktn_push_delivery_logs (id, event_id, event_type, user_email, endpoint_hash, status)
       VALUES ('evt1::hash1', 'evt1', 'self_test_push', 'hs@khongtunhi.com', 'hash1', 'SENT')`
    );

    let invalidStatusCode = '';
    try {
      await db.query(
        `INSERT INTO public.ktn_push_delivery_logs (id, event_id, event_type, user_email, endpoint_hash, status)
         VALUES ('evt2::hash2', 'evt2', 'self_test_push', 'hs@khongtunhi.com', 'hash2', 'INVALID_STATUS')`
      );
    } catch (err) {
      invalidStatusCode = String((err as { code?: string }).code || '');
    }
    expect(invalidStatusCode).toBe('23514');

    await db.exec('BEGIN;');
    let anonErr = '';
    try {
      await db.exec('SET LOCAL ROLE anon;');
      await db.query('SELECT * FROM public.ktn_push_delivery_logs;');
    } catch (err) {
      anonErr = String((err as { code?: string }).code || '');
    } finally {
      await db.exec('ROLLBACK;');
    }
    expect(anonErr).toBe('42501');
  });
});
