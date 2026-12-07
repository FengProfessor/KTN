// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

// @ts-ignore Local worker harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
// @ts-ignore Root live pricing helper
import { applyLivePricing, buildLivePricing } from '../../../../consultation-live-pricing.mjs';
// @ts-ignore Root duration helper
import { consultationDurationLabel, normalizeConsultationDuration } from '../../../../consultation-duration.mjs';
import { estimateCourseDurationAmount } from '../../src/lib/utils';

async function callHarness(
  harness: ReturnType<typeof createLocalWorkerHarness>,
  method: string,
  reqPath: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<{ status: number; headers: Record<string, string>; body: string; json: () => any }> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let bodyBuf: Buffer | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    bodyBuf = Buffer.from(JSON.stringify(opts.body), 'utf8');
  }

  return new Promise((resolve, reject) => {
    const resHeaders: Record<string, string> = {};
    let statusCode = 200;
    const chunks: Buffer[] = [];
    const req = {
      url: reqPath,
      method,
      headers: { host: 'localhost:5173', ...headers },
      async *[Symbol.asyncIterator]() {
        if (bodyBuf) yield bodyBuf;
      },
    };
    const res = {
      set statusCode(val: number) {
        statusCode = val;
      },
      get statusCode() {
        return statusCode;
      },
      setHeader(k: string, v: string) {
        resHeaders[String(k).toLowerCase()] = String(v);
      },
      end(chunk?: Buffer | string) {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: statusCode,
          headers: resHeaders,
          body: text,
          json() {
            return JSON.parse(text);
          },
        });
      },
    };

    Promise.resolve(
      harness.handleRequest(req, res, () => {
        reject(new Error(`Request fell through: ${method} ${reqPath}`));
      })
    ).catch(reject);
  });
}

async function createSeniorToken() {
  return signTestSessionToken({
    id: 'ADMIN-SENIOR-X',
    email: 'quanly@khongtunhi.com',
    name: 'Quản Lý Cấp Cao',
    role: 'admin',
    adminTier: 'senior',
    roles: ['admin'],
  });
}

function getOrderAmount(resJson: any): number {
  return Number(resJson?.order?.amount ?? resJson?.paymentInfo?.amount ?? 0);
}

describe('KTN Self-Service Pricing & Course Catalog', () => {
  it('(a, d) Default settings yield 1m=360k, 2m=720k, 3m=1.080k and bundle ignores presets (2.990k)', async () => {
    const harness = createLocalWorkerHarness();

    const r1 = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Một Tháng',
        phone: '0911000001',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '1m',
      },
    });
    expect(r1.status).toBe(200);
    expect(getOrderAmount(r1.json())).toBe(360000);

    const r2 = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Hai Tháng',
        phone: '0911000002',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '2m',
      },
    });
    expect(r2.status).toBe(200);
    expect(getOrderAmount(r2.json())).toBe(720000);

    const r3 = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Ba Tháng',
        phone: '0911000003',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
      },
    });
    expect(r3.status).toBe(200);
    expect(getOrderAmount(r3.json())).toBe(1080000);

    const rBundle = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Trọn Bộ',
        phone: '0911000004',
        courseId: 'BUNDLE_YCT_ALL',
        durationPreset: '3m',
      },
    });
    expect(rBundle.status).toBe(200);
    expect(getOrderAmount(rBundle.json())).toBe(2990000);
  });

  it('(b, h) Merge-safe PUT /api/ktn/payment-config updates standard & 3m prices, preserves bank info, and validates accountNo', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await createSeniorToken();

    const badAccRes = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: seniorToken,
      body: { accountNo: '12ab' },
    });
    expect(badAccRes.status).toBe(400);

    const update1 = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: seniorToken,
      body: { defaultAmount: 400000 },
    });
    expect(update1.status).toBe(200);

    const ordAuto3m = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Standard 400k',
        phone: '0911000011',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
      },
    });
    expect(ordAuto3m.status).toBe(200);
    expect(getOrderAmount(ordAuto3m.json())).toBe(1200000);

    const update2 = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: seniorToken,
      body: { coursePrices: { __plans: { three_months: 1100000 } } },
    });
    expect(update2.status).toBe(200);

    const ordOverride3m = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Standard 3m 1100k',
        phone: '0911000012',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
      },
    });
    expect(ordOverride3m.status).toBe(200);
    expect(getOrderAmount(ordOverride3m.json())).toBe(1100000);

    const getCfg = await callHarness(harness, 'GET', '/api/ktn/payment-config');
    expect(getCfg.status).toBe(200);
    expect(getCfg.json().config.account_no).toBe('0988888888');
    expect(getCfg.json().config.bank_id).toBe('MB');
    expect(getCfg.json().config.default_amount).toBe(400000);
  });

  it('(c, f, g) Course catalog custom price, hide/show in /api/ktn/courses, and ops-manager 403', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await createSeniorToken();

    // Ops manager blocked with SENIOR_ADMIN_ONLY
    const createOps = await callHarness(harness, 'PUT', '/api/ktn/admin/ops-managers', {
      token: seniorToken,
      body: {
        email: 'ops.catalog@khongtunhi.com',
        name: 'Ops Catalog',
        password: 'OpsPassword@2026',
        active: true,
      },
    });
    expect(createOps.status).toBe(200);
    const opsToken = await signTestSessionToken({
      id: 'OPS-CAT-1',
      email: 'ops.catalog@khongtunhi.com',
      name: 'Ops Catalog',
      role: 'admin',
      adminTier: 'ops',
      roles: ['admin'],
    });
    const opsCatalogRes = await callHarness(harness, 'GET', '/api/ktn/admin/course-catalog', {
      token: opsToken,
    });
    expect(opsCatalogRes.status).toBe(403);
    expect(opsCatalogRes.json().error).toBe('SENIOR_ADMIN_ONLY');

    // Set custom price 500k + 3m 1.3M
    const setCustomRes = await callHarness(
      harness,
      'PUT',
      '/api/ktn/admin/course-catalog/6adadba969897b0002482ca5',
      {
        token: seniorToken,
        body: { customPrice: 500000, customPrice3m: 1300000 },
      }
    );
    expect(setCustomRes.status).toBe(200);
    expect(setCustomRes.json().course.price).toBe(500000);
    expect(setCustomRes.json().course.combo3MonthsPrice).toBe(1300000);

    const ord1m = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Custom 1m',
        phone: '0911000021',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '1m',
      },
    });
    expect(ord1m.status).toBe(200);
    expect(getOrderAmount(ord1m.json())).toBe(500000);

    const ord3m = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé Custom 3m',
        phone: '0911000022',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
      },
    });
    expect(ord3m.status).toBe(200);
    expect(getOrderAmount(ord3m.json())).toBe(1300000);

    // Clear custom price -> falls back to standard (360k / 1080k)
    const clearCustomRes = await callHarness(
      harness,
      'PUT',
      '/api/ktn/admin/course-catalog/6adadba969897b0002482ca5',
      {
        token: seniorToken,
        body: { customPrice: null },
      }
    );
    expect(clearCustomRes.status).toBe(200);
    expect(clearCustomRes.json().course.price).toBe(360000);
    expect(clearCustomRes.json().course.isCustomPrice).toBe(false);

    // Hide course -> excluded from /api/ktn/courses?nocache=1
    const hideRes = await callHarness(
      harness,
      'PUT',
      '/api/ktn/admin/course-catalog/6adadba969897b0002482ca5',
      {
        token: seniorToken,
        body: { active: false },
      }
    );
    expect(hideRes.status).toBe(200);

    const publicAfterHide = await callHarness(harness, 'GET', '/api/ktn/courses?nocache=1');
    expect(publicAfterHide.status).toBe(200);
    const hiddenIds = (publicAfterHide.json().courses || []).map((c: any) => c.id);
    expect(hiddenIds).not.toContain('6adadba969897b0002482ca5');

    // Show again -> reappears
    const showRes = await callHarness(
      harness,
      'PUT',
      '/api/ktn/admin/course-catalog/6adadba969897b0002482ca5',
      {
        token: seniorToken,
        body: { active: true },
      }
    );
    expect(showRes.status).toBe(200);

    const publicAfterShow = await callHarness(harness, 'GET', '/api/ktn/courses?nocache=1');
    expect(publicAfterShow.status).toBe(200);
    const shownIds = (publicAfterShow.json().courses || []).map((c: any) => c.id);
    expect(shownIds).toContain('6adadba969897b0002482ca5');
  });

  it('(e) applyLivePricing & buildLivePricing are no-op on canonical prices and replace when changed', () => {
    const input = 'Gói 360.000đ/tháng, 3 tháng 1.080.000đ, combo 2.990.000đ, 1:1 963.000đ';
    expect(
      applyLivePricing(input, { monthly: 360000, threeMonths: 1080000, bundle: 2990000 })
    ).toBe(input);

    const live = buildLivePricing({
      default_amount: 400000,
      course_prices: {
        __plans: { three_months: 1100000 },
        BUNDLE_YCT_ALL: { price: 3200000 },
      },
    });
    expect(live).toEqual({ monthly: 400000, threeMonths: 1100000, bundle: 3200000 });

    const out = applyLivePricing(input, live);
    expect(out).toContain('400.000đ');
    expect(out).toContain('1.100.000đ');
    expect(out).toContain('3.200.000đ');
    expect(out).toContain('963.000đ');
    expect(out).not.toContain('360.000đ');
    expect(out).not.toContain('1.080.000đ');
    expect(out).not.toContain('2.990.000đ');
  });

  it('(i) Custom durations (6m, 10d, 45d, 2w) and configurable under-1-month rule (full_month vs prorate_daily)', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await createSeniorToken();

    // Default full_month mode: 6m=2.160k, 10d=360k, 45d=720k, 2w=360k
    const o6m = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 6 Tháng',
        phone: '0911000031',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '6m',
      },
    });
    expect(o6m.status).toBe(200);
    expect(getOrderAmount(o6m.json())).toBe(2160000);

    const o10dFull = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 10 Ngày Tròn',
        phone: '0911000032',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '10d',
      },
    });
    expect(o10dFull.status).toBe(200);
    expect(getOrderAmount(o10dFull.json())).toBe(360000);

    const o45dFull = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 45 Ngày',
        phone: '0911000033',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '45d',
      },
    });
    expect(o45dFull.status).toBe(200);
    expect(getOrderAmount(o45dFull.json())).toBe(720000);

    const o2wFull = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 2 Tuần Tròn',
        phone: '0911000034',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '2w',
      },
    });
    expect(o2wFull.status).toBe(200);
    expect(getOrderAmount(o2wFull.json())).toBe(360000);

    // Invalid short_term_mode -> 400
    const badMode = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: seniorToken,
      body: { coursePrices: { __plans: { short_term_mode: 'weird' } } },
    });
    expect(badMode.status).toBe(400);

    // Switch to prorate_daily -> 10d=120k, 2w=168k, 1m=360k, 3m=1.080k
    const setProrate = await callHarness(harness, 'PUT', '/api/ktn/payment-config', {
      token: seniorToken,
      body: { coursePrices: { __plans: { short_term_mode: 'prorate_daily' } } },
    });
    expect(setProrate.status).toBe(200);

    const o10dPro = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 10 Ngày Lẻ',
        phone: '0911000035',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '10d',
      },
    });
    expect(o10dPro.status).toBe(200);
    expect(getOrderAmount(o10dPro.json())).toBe(120000);

    const o2wPro = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 2 Tuần Lẻ',
        phone: '0911000036',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '2w',
      },
    });
    expect(o2wPro.status).toBe(200);
    expect(getOrderAmount(o2wPro.json())).toBe(168000);

    const o1mPro = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 1 Tháng Pro',
        phone: '0911000037',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '1m',
      },
    });
    expect(o1mPro.status).toBe(200);
    expect(getOrderAmount(o1mPro.json())).toBe(360000);

    const o3mPro = await callHarness(harness, 'POST', '/api/ktn/orders', {
      body: {
        studentName: 'Bé 3 Tháng Pro',
        phone: '0911000038',
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
      },
    });
    expect(o3mPro.status).toBe(200);
    expect(getOrderAmount(o3mPro.json())).toBe(1080000);

    // Consultation duration helper + frontend estimate parity
    expect(consultationDurationLabel('6m')).toBe('6 tháng');
    expect(consultationDurationLabel('10d')).toBe('10 ngày');
    expect(consultationDurationLabel('abc')).toBeUndefined();
    expect(normalizeConsultationDuration('0m')).toBe('');

    expect(estimateCourseDurationAmount({ monthlyPrice: 360000, preset: '6m' })).toBe(2160000);
    expect(
      estimateCourseDurationAmount({
        monthlyPrice: 360000,
        preset: '10d',
        shortTermMode: 'full_month',
      })
    ).toBe(360000);
    expect(
      estimateCourseDurationAmount({
        monthlyPrice: 360000,
        preset: '10d',
        shortTermMode: 'prorate_daily',
      })
    ).toBe(120000);
    expect(
      estimateCourseDurationAmount({
        monthlyPrice: 360000,
        preset: '2w',
        shortTermMode: 'prorate_daily',
      })
    ).toBe(168000);
  });
});
