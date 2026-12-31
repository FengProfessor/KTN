// @vitest-environment node
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
// @ts-ignore Root E2E harness ESM module
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-lecture-test.supabase.co';
const SESSION_SECRET = 'ktn-lecture-test-session-secret-2026';

function signSession(payload: Record<string, unknown>, secret = SESSION_SECRET): string {
  const nowMs = Date.now();
  const bodyB64 = Buffer.from(
    JSON.stringify({
      ...payload,
      jti: `sess_${nowMs}_${Math.random().toString(36).slice(2, 9)}`,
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

async function gzipBuffer(text: string): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const writeP = writer.write(new TextEncoder().encode(text)).then(() => writer.close());
  const out = await new Response(cs.readable).arrayBuffer();
  await writeP;
  return new Uint8Array(out);
}

function createR2Mock() {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    bucket: {
      async put(key: string, value: ArrayBuffer | Uint8Array | string) {
        const bytes =
          typeof value === 'string'
            ? new TextEncoder().encode(value)
            : value instanceof Uint8Array
              ? new Uint8Array(value)
              : new Uint8Array(value);
        objects.set(key, bytes);
        return { key, size: bytes.byteLength };
      },
      async get(key: string) {
        const bytes = objects.get(key);
        if (!bytes) return null;
        return {
          key,
          size: bytes.byteLength,
          async arrayBuffer() {
            return bytes.slice().buffer;
          },
          async text() {
            return new TextDecoder().decode(bytes);
          },
        };
      },
      async head(key: string) {
        const bytes = objects.get(key);
        return bytes ? { key, size: bytes.byteLength } : null;
      },
      async delete(key: string) {
        objects.delete(key);
      },
    },
  };
}

interface MockWorldOptions {
  missingLectureTable?: boolean;
}

function createWorld(options: MockWorldOptions = {}) {
  const storageObjects = new Map<string, Uint8Array>();
  const tables: Record<string, Array<Record<string, unknown>>> = {
    ktn_teachers: [
      {
        code: 'GV-LO1',
        email: 'gv.lo1@khongtunhi.com',
        name: 'Cô Lộ Một',
        active: true,
        status: 'active',
        assigned_classes: ['LO1-N01'],
        assigned_courses: [],
        aliases: [],
      },
      {
        code: 'GV-UPG',
        email: 'gv.upg@khongtunhi.com',
        name: 'Cô Nâng Cấp',
        active: true,
        status: 'active',
        assigned_classes: ['LO2-N04'],
        assigned_courses: [],
        aliases: [],
      },
      {
        code: 'GV-1BT',
        email: 'gv.1bt@khongtunhi.com',
        name: 'Cô Một Buổi',
        active: true,
        status: 'active',
        assigned_classes: ['1BT-N01'],
        assigned_courses: [],
        aliases: [],
      },
      {
        code: 'GV-SUB',
        email: 'gv.sub@khongtunhi.com',
        name: 'Cô Dạy Thay',
        active: true,
        status: 'active',
        assigned_classes: [],
        assigned_courses: [],
        aliases: [],
      },
      {
        code: 'GV-LOCK',
        email: 'gv.lock@khongtunhi.com',
        name: 'Cô Đã Khóa',
        active: false,
        status: 'locked',
        assigned_classes: ['LO1-N01'],
        assigned_courses: [],
        aliases: [],
      },
    ],
    ktn_classes: [
      { id: 'LO1-N01', name: 'LỘ 1 · Nhóm 1', teacher_email: 'gv.lo1@khongtunhi.com', teacher_code: 'GV-LO1', active: true },
      { id: 'LO2-N04', name: 'LỘ 3 · Nhóm 4 (Cô Nâng Cấp)', teacher_email: 'gv.upg@khongtunhi.com', teacher_code: 'GV-UPG', active: true },
      { id: 'LO2-N09', name: 'LỘ 2 · Nhóm 9', teacher_email: 'other@khongtunhi.com', teacher_code: 'GV-OTH', active: true },
      { id: '1BT-N01', name: 'CTKTN LỘ 5 - T3 18H', teacher_email: 'gv.1bt@khongtunhi.com', teacher_code: 'GV-1BT', active: true },
      { id: 'LO4-N01', name: 'LỘ 4 · Nhóm 1', teacher_email: 'other4@khongtunhi.com', teacher_code: 'GV-O4', active: true },
    ],
    ktn_students: [
      {
        code: 'KTN-HS-01',
        email: 'hs@khongtunhi.com',
        name: 'Bé Học Viên',
        active: true,
      },
    ],
    ktn_advisors: [
      {
        email: 'tv@khongtunhi.com',
        name: 'Tư vấn viên',
        role: 'advisor',
        active: true,
      },
    ],
    ktn_blog_writers: [
      {
        email: 'writer@khongtunhi.com',
        name: 'Người viết bài',
        active: true,
      },
    ],
    ktn_lecture_decks: [],
    ktn_dlp_alerts: [
      {
        id: 'OPS_MGR_ops.lec@khongtunhi.com',
        room_id: 'OPS_MANAGER_DIRECTORY',
        sender_email: 'ops.lec@khongtunhi.com',
        sender_name: 'Quản lý vận hành',
        sender_role: 'admin',
        blocked_content: JSON.stringify({
          email: 'ops.lec@khongtunhi.com',
          name: 'Quản lý vận hành',
          active: true,
          adminTier: 'ops',
        }),
        reason: 'OPS_MANAGER',
        resolved: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'SUB_ASSIGN_01',
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        sender_email: 'gv.sub@khongtunhi.com',
        sender_name: 'Dạy thay LO4-N01',
        sender_role: 'teacher',
        blocked_content: JSON.stringify({
          id: 'SUB_ASSIGN_01',
          type: 'substitute',
          status: 'accepted',
          classCode: 'LO4-N01',
          assignedTeacherEmail: 'gv.sub@khongtunhi.com',
          sessionDate: new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
        }),
        reason: 'SUB_ASSIGN',
        resolved: true,
        created_at: new Date().toISOString(),
      },
    ],
  };

  const matchRow = (row: Record<string, unknown>, params: URLSearchParams) => {
    for (const [k, raw] of params.entries()) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      if (k === 'or') continue;
      if (raw.startsWith('eq.')) {
        if (String(row[k] ?? '') !== raw.slice(3)) return false;
      } else if (raw.startsWith('ilike.')) {
        const pattern = raw.slice(6).replace(/\*/g, '').toLowerCase();
        if (!String(row[k] ?? '').toLowerCase().includes(pattern)) return false;
      } else if (raw.startsWith('like.')) {
        const pattern = raw.slice(5).replace(/\*/g, '');
        if (!String(row[k] ?? '').includes(pattern)) return false;
      } else if (raw.startsWith('in.(') && raw.endsWith(')')) {
        const items = raw
          .slice(4, -1)
          .split(',')
          .map((s) => decodeURIComponent(s).replace(/^"|"$/g, ''));
        if (!items.includes(String(row[k] ?? ''))) return false;
      }
    }
    return true;
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const u = new URL(urlStr);

    if (u.origin === 'https://translate.googleapis.com' && u.pathname === '/translate_tts') {
      const fakeMp3 = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00]);
      return new Response(fakeMp3, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      });
    }

    if (u.origin === SB_ORIGIN && u.pathname.startsWith('/storage/v1/')) {
      if (u.pathname === '/storage/v1/bucket' && method === 'POST') {
        return new Response(JSON.stringify({ name: 'ktn-media' }), { status: 200 });
      }
      if (u.pathname.startsWith('/storage/v1/object/ktn-media/')) {
        const objKey = decodeURIComponent(u.pathname.slice('/storage/v1/object/ktn-media/'.length));
        if (method === 'POST' || method === 'PUT') {
          const body = init?.body;
          const bytes =
            body instanceof Uint8Array
              ? new Uint8Array(body)
              : body instanceof ArrayBuffer
                ? new Uint8Array(body)
                : new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
          storageObjects.set(objKey, bytes);
          return new Response(JSON.stringify({ Key: objKey }), { status: 200 });
        }
        if (method === 'GET') {
          const found = storageObjects.get(objKey);
          if (!found) return new Response(JSON.stringify({ statusCode: '404', error: 'not_found' }), { status: 404 });
          return new Response(Buffer.from(found), { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
        }
      }
      if (u.pathname === '/storage/v1/object/ktn-media' && method === 'DELETE') {
        const parsed = JSON.parse(String(init?.body || '{}')) as { prefixes?: string[] };
        for (const p of parsed.prefixes || []) storageObjects.delete(p);
        return new Response(JSON.stringify([]), { status: 200 });
      }
    }

    if (u.origin === SB_ORIGIN && u.pathname.startsWith('/rest/v1/')) {
      const table = u.pathname.slice('/rest/v1/'.length);
      if (table === 'ktn_lecture_decks' && options.missingLectureTable) {
        return new Response(
          JSON.stringify({
            code: 'PGRST205',
            message: "Could not find the table 'public.ktn_lecture_decks' in the schema cache",
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const rows = tables[table] || (tables[table] = []);
      if (method === 'GET') {
        const filtered = rows.filter((r) => matchRow(r, u.searchParams));
        return new Response(JSON.stringify(filtered), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const bodyRaw = init?.body ? JSON.parse(String(init.body)) : {};
        const items = Array.isArray(bodyRaw) ? bodyRaw : [bodyRaw];
        const saved: Array<Record<string, unknown>> = [];
        for (const item of items) {
          const idx = item.id ? rows.findIndex((r) => String(r.id) === String(item.id)) : -1;
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
            saved.push(rows[idx]);
          } else {
            rows.push({ ...item });
            saved.push(item);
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
          if (matchRow(rows[i], u.searchParams)) {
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
        const kept = rows.filter((r) => !matchRow(r, u.searchParams));
        tables[table] = kept;
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  };

  return { tables, storageObjects, fetchImpl };
}

function makeEnv(r2Bucket?: unknown) {
  return {
    SUPABASE_URL: SB_ORIGIN,
    SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role',
    KTN_SESSION_SECRET: SESSION_SECRET,
    KTN_MEDIA_SECRET: 'mock-media-secret-2026',
    IZTEACH_ADMIN_EMAIL: 'quanly@khongtunhi.com',
    ...(r2Bucket ? { KTN_MEDIA_R2: r2Bucket } : {}),
  };
}

function makeCtx() {
  return { waitUntil() {}, passThroughOnException() {} };
}

async function callWorker(
  worker: { fetch: (req: Request, env: Record<string, unknown>, ctx: unknown) => Promise<Response> },
  env: Record<string, unknown>,
  path: string,
  init: { method?: string; token?: string; body?: BodyInit | null; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { ...(init.headers || {}) };
  if (init.token) {
    headers.Authorization = `Bearer ${init.token}`;
  }
  const req = new Request(`${KTN_ORIGIN}${path}`, {
    method: init.method || 'GET',
    headers,
    body: init.body,
  });
  return worker.fetch(req, env, makeCtx());
}

describe('Kho bài giảng HTML theo Lộ — Worker API & Bảo mật chống tải', () => {
  const seniorToken = signSession({
    email: 'quanly@khongtunhi.com',
    name: 'Quản lý cấp cao',
    role: 'admin',
    adminTier: 'senior',
  });
  const opsToken = signSession({
    email: 'ops.lec@khongtunhi.com',
    name: 'Quản lý vận hành',
    role: 'admin',
    adminTier: 'ops',
  });
  const lo1Token = signSession({
    email: 'gv.lo1@khongtunhi.com',
    name: 'Cô Lộ Một',
    code: 'GV-LO1',
    role: 'teacher',
  });
  const upgToken = signSession({
    email: 'gv.upg@khongtunhi.com',
    name: 'Cô Nâng Cấp',
    code: 'GV-UPG',
    role: 'teacher',
  });
  const oneBtToken = signSession({
    email: 'gv.1bt@khongtunhi.com',
    name: 'Cô Một Buổi',
    code: 'GV-1BT',
    role: 'teacher',
  });
  const subToken = signSession({
    email: 'gv.sub@khongtunhi.com',
    name: 'Cô Dạy Thay',
    code: 'GV-SUB',
    role: 'teacher',
  });
  const lockedTeacherToken = signSession({
    email: 'gv.lock@khongtunhi.com',
    name: 'Cô Đã Khóa',
    code: 'GV-LOCK',
    role: 'teacher',
  });
  const studentToken = signSession({
    email: 'hs@khongtunhi.com',
    name: 'Bé Học Viên',
    role: 'student',
  });
  const advisorToken = signSession({
    email: 'tv@khongtunhi.com',
    name: 'Tư vấn viên',
    role: 'advisor',
  });
  const writerToken = signSession({
    email: 'writer@khongtunhi.com',
    name: 'Người viết bài',
    role: 'writer',
  });

  async function runWithMock(
    fn: (
      worker: { fetch: (req: Request, env: Record<string, unknown>, ctx: unknown) => Promise<Response> },
      world: ReturnType<typeof createWorld>,
      r2: ReturnType<typeof createR2Mock>
    ) => Promise<void>,
    opts: MockWorldOptions = {}
  ) {
    const world = createWorld(opts);
    const r2 = createR2Mock();
    const prevFetch = globalThis.fetch;
    globalThis.fetch = world.fetchImpl;
    try {
      const worker = loadWorkerInstance({ fetchImpl: world.fetchImpl });
      await fn(worker, world, r2);
    } finally {
      globalThis.fetch = prevFetch;
    }
  }

  it('cho phép cả Quản lý cấp cao (senior) và Quản lý vận hành (ops) đăng, sửa, thay tệp, xóa bài giảng', async () => {
    await runWithMock(async (worker, world, r2) => {
      const env = makeEnv(r2.bucket);
      const htmlV1 = '<!DOCTYPE html><html><head><title>Bai 1</title></head><body><h1>Xin chao v1</h1></body></html>';
      const gzV1 = await gzipBuffer(htmlV1);
      const form1 = new FormData();
      form1.append('trackId', 'LO_1');
      form1.append('title', 'Bài 1 Lộ 1');
      form1.append('lessonNumber', '1');
      form1.append('description', 'Bản đầu tiên');
      form1.append('fileName', 'lo1-bai1.html');
      form1.append('file', new Blob([Buffer.from(gzV1)], { type: 'application/octet-stream' }), 'lo1-bai1.html.bin');

      // Senior upload
      const createRes = await callWorker(worker, env, '/api/ktn/lectures', {
        method: 'POST',
        token: seniorToken,
        body: form1,
      });
      expect(createRes.status).toBe(201);
      const createJson = (await createRes.json()) as { ok: boolean; lecture: Record<string, unknown> };
      expect(createJson.ok).toBe(true);
      expect(createJson.lecture.storage_key).toBeUndefined();
      expect(createJson.lecture.storage_backend).toBeUndefined();
      expect(createJson.lecture.content_sha256).toBeUndefined();
      const lecId = String(createJson.lecture.id);
      expect(r2.objects.size).toBe(1);
      const oldKey = Array.from(r2.objects.keys())[0];

      // Ops manager upload (must NOT hit SENIOR_ADMIN_ONLY)
      const opsForm = new FormData();
      opsForm.append('trackId', 'LO_2');
      opsForm.append('title', 'Bài 1 Lộ 2 (Ops)');
      opsForm.append('fileName', 'lo2-bai1.html');
      opsForm.append(
        'file',
        new Blob(['<html><body><h1>Lo 2</h1></body></html>'], { type: 'text/html' }),
        'lo2-bai1.html'
      );
      const opsCreateRes = await callWorker(worker, env, '/api/ktn/lectures', {
        method: 'POST',
        token: opsToken,
        body: opsForm,
      });
      expect(opsCreateRes.status).toBe(201);
      const opsCreateJson = (await opsCreateRes.json()) as { lecture: { id: string } };

      // Ops manager updates & replaces HTML file on senior's lecture
      const patchForm = new FormData();
      patchForm.append('title', 'Bài 1 Lộ 1 (Đã sửa bởi Ops)');
      patchForm.append('lessonNumber', '2');
      patchForm.append(
        'file',
        new Blob(['<!DOCTYPE html><html><head></head><body><h1>Xin chao v2</h1></body></html>'], {
          type: 'text/html',
        }),
        'lo1-bai1-v2.html'
      );
      const patchRes = await callWorker(worker, env, `/api/ktn/lectures/${lecId}`, {
        method: 'PATCH',
        token: opsToken,
        body: patchForm,
      });
      expect(patchRes.status).toBe(200);
      const patchJson = (await patchRes.json()) as { lecture: { title: string; lessonNumber: number } };
      expect(patchJson.lecture.title).toBe('Bài 1 Lộ 1 (Đã sửa bởi Ops)');
      expect(patchJson.lecture.lessonNumber).toBe(2);
      // Old object must be deleted after replacement
      expect(r2.objects.has(oldKey)).toBe(false);
      expect(r2.objects.size).toBe(2);

      // Ops manager deletes the LO_2 lecture
      const delRes = await callWorker(worker, env, `/api/ktn/lectures/${opsCreateJson.lecture.id}`, {
        method: 'DELETE',
        token: opsToken,
      });
      expect(delRes.status).toBe(200);
      expect(r2.objects.size).toBe(1);
      expect(world.tables.ktn_lecture_decks).toHaveLength(1);
    });
  });

  it('cô lập quyền xem đúng Lộ (bao gồm lớp nâng cấp, 1BT kèm tên Lộ, dạy thay và khóa GV)', async () => {
    await runWithMock(async (worker, _world, r2) => {
      const env = makeEnv(r2.bucket);
      const seedTrack = async (trackId: string, title: string) => {
        const res = await callWorker(worker, env, '/api/ktn/lectures', {
          method: 'POST',
          token: seniorToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackId,
            title,
            htmlContent: `<!DOCTYPE html><html><head></head><body><h1>${title}</h1></body></html>`,
          }),
        });
        expect(res.status).toBe(201);
        const j = (await res.json()) as { lecture: { id: string } };
        return j.lecture.id;
      };

      const lo1Id = await seedTrack('LO_1', 'Bài giảng Lộ 1');
      const lo2Id = await seedTrack('LO_2', 'Bài giảng Lộ 2');
      const lo3Id = await seedTrack('LO_3', 'Bài giảng Lộ 3');
      const lo4Id = await seedTrack('LO_4', 'Bài giảng Lộ 4');
      const lo5Id = await seedTrack('LO_5', 'Bài giảng Lộ 5');
      await seedTrack('ONE_PER_WEEK', 'Bài giảng 1 buổi/tuần');

      // LO_1 teacher sees ONLY LO_1
      const lo1List = (await (
        await callWorker(worker, env, '/api/ktn/lectures', { token: lo1Token })
      ).json()) as { items: Array<{ id: string }>; canManage: boolean; allowedTracks: string[] };
      expect(lo1List.canManage).toBe(false);
      expect(lo1List.allowedTracks).toEqual(['LO_1']);
      expect(lo1List.items.map((i) => i.id)).toEqual([lo1Id]);

      // LO_1 teacher asking ?trackId=LO_2 gets empty list
      const lo1Spoof = (await (
        await callWorker(worker, env, '/api/ktn/lectures?trackId=LO_2', { token: lo1Token })
      ).json()) as { items: Array<{ id: string }> };
      expect(lo1Spoof.items).toEqual([]);

      // LO_1 teacher launching LO_1 succeeds, launching LO_2 returns 403
      const launchOk = await callWorker(worker, env, `/api/ktn/lectures/${lo1Id}/launch`, {
        method: 'POST',
        token: lo1Token,
      });
      expect(launchOk.status).toBe(200);
      const launchDeny = await callWorker(worker, env, `/api/ktn/lectures/${lo2Id}/launch`, {
        method: 'POST',
        token: lo1Token,
      });
      expect(launchDeny.status).toBe(403);
      expect(((await launchDeny.json()) as { error: string }).error).toBe('LECTURE_TRACK_FORBIDDEN');

      // Upgraded class LO2-N04 named "LỘ 3 · Nhóm 4" grants LO_3, NOT LO_2
      const upgList = (await (
        await callWorker(worker, env, '/api/ktn/lectures', { token: upgToken })
      ).json()) as { allowedTracks: string[]; items: Array<{ id: string }> };
      expect(upgList.allowedTracks).toEqual(['LO_3']);
      expect(upgList.items.map((i) => i.id)).toEqual([lo3Id]);

      // 1BT-N01 named "CTKTN LỘ 5 - T3 18H" grants both ONE_PER_WEEK and LO_5
      const oneBtList = (await (
        await callWorker(worker, env, '/api/ktn/lectures', { token: oneBtToken })
      ).json()) as { allowedTracks: string[]; items: Array<{ id: string }> };
      expect(oneBtList.allowedTracks).toContain('ONE_PER_WEEK');
      expect(oneBtList.allowedTracks).toContain('LO_5');
      expect(oneBtList.items.map((i) => i.id)).toContain(lo5Id);

      // Substitute teacher gains access to LO_4
      const subList = (await (
        await callWorker(worker, env, '/api/ktn/lectures', { token: subToken })
      ).json()) as { allowedTracks: string[]; items: Array<{ id: string }> };
      expect(subList.allowedTracks).toEqual(['LO_4']);
      expect(subList.items.map((i) => i.id)).toEqual([lo4Id]);

      // Inactive/locked teacher fails closed (either rejected at auth 401/403 or empty tracks)
      const lockedResp = await callWorker(worker, env, '/api/ktn/lectures', {
        token: lockedTeacherToken,
      });
      if (lockedResp.status === 200) {
        const lockedList = (await lockedResp.json()) as {
          allowedTracks: string[];
          items: Array<{ id: string }>;
        };
        expect(lockedList.allowedTracks).toEqual([]);
        expect(lockedList.items).toEqual([]);
      } else {
        expect([401, 403]).toContain(lockedResp.status);
      }

      // Teacher cannot POST/PATCH/DELETE
      const tPost = await callWorker(worker, env, '/api/ktn/lectures', {
        method: 'POST',
        token: lo1Token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId: 'LO_1', title: 'Hack', htmlContent: '<h1>x</h1>' }),
      });
      expect(tPost.status).toBe(403);
      expect(((await tPost.json()) as { error: string }).error).toBe('LECTURE_ADMIN_ONLY');

      // Non-authorized roles blocked
      expect((await callWorker(worker, env, '/api/ktn/lectures')).status).toBe(401);
      expect((await callWorker(worker, env, '/api/ktn/lectures', { token: studentToken })).status).toBe(403);
      expect((await callWorker(worker, env, '/api/ktn/lectures', { token: advisorToken })).status).toBe(403);
      expect((await callWorker(worker, env, '/api/ktn/lectures', { token: writerToken })).status).toBe(403);
    });
  });

  it('chặn tải trực tiếp, nhúng ngoài và tiêm watermark + anti-print + localStorage shim', async () => {
    await runWithMock(async (worker, _world, r2) => {
      const env = makeEnv(r2.bucket);
      const createRes = await callWorker(worker, env, '/api/ktn/lectures', {
        method: 'POST',
        token: seniorToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: 'LO_1',
          title: 'Bài giảng tương tác',
          htmlContent: '<!DOCTYPE html><html><head><title>Deck</title></head><body><h1>Xin chào</h1></body></html>',
        }),
      });
      const lecId = ((await createRes.json()) as { lecture: { id: string } }).lecture.id;

      // Reject non-HTML disguised binary
      const badRes = await callWorker(worker, env, '/api/ktn/lectures', {
        method: 'POST',
        token: seniorToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: 'LO_1',
          title: 'Fake',
          htmlContent: 'just plain text without tags',
        }),
      });
      expect(badRes.status).toBe(400);

      const launchJson = (await (
        await callWorker(worker, env, `/api/ktn/lectures/${lecId}/launch`, {
          method: 'POST',
          token: lo1Token,
        })
      ).json()) as { launchUrl: string };

      // 1. Direct document navigation blocked
      const docRes = await callWorker(worker, env, launchJson.launchUrl, {
        headers: { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'same-origin' },
      });
      expect(docRes.status).toBe(403);
      expect(((await docRes.json()) as { error: string }).error).toBe('LECTURE_EMBED_ONLY');

      // 2. Raw curl without Sec-Fetch-Dest or Referer blocked
      const rawRes = await callWorker(worker, env, launchJson.launchUrl);
      expect(rawRes.status).toBe(403);

      // 3. Tampered token blocked
      const badTokRes = await callWorker(
        worker,
        env,
        `/api/ktn/lectures/${lecId}/view?mt=tampered.token`,
        { headers: { 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Site': 'same-origin' } }
      );
      expect(badTokRes.status).toBe(403);

      // 4. Legitimate iframe request succeeds with strict headers and injected guard
      const okRes = await callWorker(worker, env, launchJson.launchUrl, {
        headers: { 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Site': 'same-origin' },
      });
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('Content-Type')).toContain('text/html');
      expect(okRes.headers.get('Content-Disposition')).toBe('inline');
      expect(okRes.headers.get('Cache-Control')).toContain('no-store');
      expect(okRes.headers.get('Permissions-Policy')).toContain('microphone=(self)');
      expect(okRes.headers.get('Permissions-Policy')).toContain('fullscreen=(self)');
      expect(okRes.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
      expect(okRes.headers.get('Content-Security-Policy')).toContain('frame-ancestors');
      expect(okRes.headers.get('X-Robots-Tag')).toContain('noindex');

      const html = await okRes.text();
      expect(html).toContain('data-ktn-lecture-guard');
      expect(html).toContain('createMemStorage');
      expect(html).toContain('[draggable="true"]');
      expect(html).toContain('ktn-edge-zh-CN');
      expect(html).toContain('gv.lo1@khongtunhi.com');
      expect(html).toContain('@media print');
      expect(html).toContain('Xin chào');

      // 5. TTS proxy endpoint requires valid scoped lec_tts token
      const ttsNoTok = await callWorker(worker, env, '/api/ktn/lectures/tts?lang=zh-CN&text=%E5%B1%8B');
      expect(ttsNoTok.status).toBe(403);
      expect(((await ttsNoTok.json()) as { error: string }).error).toBe('INVALID_LECTURE_TTS_TOKEN');

      const viewToken = new URL(launchJson.launchUrl, KTN_ORIGIN).searchParams.get('mt') || '';
      const ttsWrongScope = await callWorker(
        worker,
        env,
        `/api/ktn/lectures/tts?lang=zh-CN&text=%E5%B1%8B&mt=${encodeURIComponent(viewToken)}`
      );
      expect(ttsWrongScope.status).toBe(403);

      const ttsTokMatch = html.match(/"ttsToken":"([^"]+)"/);
      expect(ttsTokMatch?.[1]).toBeTruthy();
      const ttsToken = ttsTokMatch![1];

      const ttsBadEmpty = await callWorker(
        worker,
        env,
        `/api/ktn/lectures/tts?lang=zh-CN&text=&mt=${encodeURIComponent(ttsToken)}`
      );
      expect(ttsBadEmpty.status).toBe(400);

      const tooLongText = encodeURIComponent('你'.repeat(121));
      const ttsTooLong = await callWorker(
        worker,
        env,
        `/api/ktn/lectures/tts?lang=zh-CN&text=${tooLongText}&mt=${encodeURIComponent(ttsToken)}`
      );
      expect(ttsTooLong.status).toBe(400);

      const ttsOk = await callWorker(
        worker,
        env,
        `/api/ktn/lectures/tts?lang=zh-CN&text=${encodeURIComponent('屋')}&mt=${encodeURIComponent(ttsToken)}`
      );
      expect(ttsOk.status).toBe(200);
      expect(ttsOk.headers.get('Content-Type')).toContain('audio/mpeg');
      const audioBytes = new Uint8Array(await ttsOk.arrayBuffer());
      expect(audioBytes.byteLength).toBeGreaterThan(0);
    });
  });

  it('tự động fallback sang ktn_dlp_alerts và Supabase Storage khi thiếu bảng/R2', async () => {
    await runWithMock(
      async (worker, world) => {
        // No R2 binding -> falls back to Supabase Storage ktn-media
        const env = makeEnv(undefined);
        const createRes = await callWorker(worker, env, '/api/ktn/lectures', {
          method: 'POST',
          token: opsToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackId: 'LO_1',
            title: 'Fallback Deck',
            htmlContent: '<!DOCTYPE html><html><head></head><body><div>Fallback OK</div></body></html>',
          }),
        });
        expect(createRes.status).toBe(201);
        const lecId = ((await createRes.json()) as { lecture: { id: string } }).lecture.id;
        expect(world.storageObjects.size).toBe(1);
        expect(
          world.tables.ktn_dlp_alerts.some((r) => r.room_id === 'LECTURE_DECK_CATALOG')
        ).toBe(true);

        const listRes = (await (
          await callWorker(worker, env, '/api/ktn/lectures', { token: lo1Token })
        ).json()) as { items: Array<{ id: string }> };
        expect(listRes.items.map((i) => i.id)).toEqual([lecId]);

        const launchJson = (await (
          await callWorker(worker, env, `/api/ktn/lectures/${lecId}/launch`, {
            method: 'POST',
            token: lo1Token,
          })
        ).json()) as { launchUrl: string };
        const viewRes = await callWorker(worker, env, launchJson.launchUrl, {
          headers: { 'Sec-Fetch-Dest': 'iframe', 'Sec-Fetch-Site': 'same-origin' },
        });
        expect(viewRes.status).toBe(200);
        expect(await viewRes.text()).toContain('Fallback OK');
      },
      { missingLectureTable: true }
    );
  });
});
