#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgRequire = createRequire(path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'package.json'));
const { PGlite } = pkgRequire('@electric-sql/pglite');
const pgTrgmCjsPath = path.join(
  path.dirname(pkgRequire.resolve('@electric-sql/pglite')),
  'contrib',
  'pg_trgm.cjs'
);
const { pg_trgm } = pkgRequire(pgTrgmCjsPath);

const db = new PGlite({ extensions: { pg_trgm } });
try {
  await db.exec(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    END $$;
  `);

  const baseSchemaSql = fs.readFileSync(path.join(ROOT_DIR, 'supabase_schema.sql'), 'utf8');
  await db.exec(baseSchemaSql);

  const migPath = path.join(ROOT_DIR, 'supabase', 'migrations', '20261213_ktn_dlp_alerts_indexes_and_kv_prep.sql');
  const migSql = fs.readFileSync(migPath, 'utf8');
  // Apply twice to verify strict idempotency
  await db.exec(migSql);
  await db.exec(migSql);

  const idxRes = await db.query(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'ktn_dlp_alerts' AND indexname = 'idx_ktn_dlp_alerts_room_created'
  `);
  assert.equal(idxRes.rows.length, 1, 'Missing index idx_ktn_dlp_alerts_room_created');

  const tblRes = await db.query(`
    SELECT rowsecurity FROM pg_tables
    WHERE schemaname = 'public' AND tablename = 'ktn_ephemeral_kv'
  `);
  assert.equal(tblRes.rows.length, 1, 'Missing public.ktn_ephemeral_kv table');
  assert.equal(tblRes.rows[0].rowsecurity, true, 'RLS must be enabled on public.ktn_ephemeral_kv');

  const polRes = await db.query(`
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'ktn_ephemeral_kv'
  `);
  assert.ok(polRes.rows.length >= 1, 'Missing RLS policy on public.ktn_ephemeral_kv');

  console.log('[OK] PGlite verified idx_ktn_dlp_alerts_room_created + public.ktn_ephemeral_kv + RLS policy (idempotent)');
} finally {
  await db.close();
}
