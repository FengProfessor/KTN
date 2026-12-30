// @vitest-environment node
import crypto from 'node:crypto';
import vm from 'node:vm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// @ts-ignore Root ESM module
import { consultationPage } from '../../../../consultation-page.mjs';
// @ts-ignore Root ESM module
import { runHybridChatbot } from '../../../../consultation-chatbot.mjs';
// @ts-ignore Root ESM module
import { handleConsultation } from '../../../../consultation-worker.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

function createMiniDom() {
  const statusEl = createEl('p', { id: 'status' });
  const contentEl = createEl('div', { id: 'content' });

  function createEl(tag: string, attrs: Record<string, unknown> = {}) {
    const el: any = {
      tagName: tag.toUpperCase(),
      attributes: { ...attrs },
      children: [] as any[],
      options: [] as any[],
      listeners: {} as Record<string, Array<(ev: any) => any>>,
      textContent: '',
      value: '',
      hidden: false,
      disabled: false,
      required: false,
      open: false,
      scrollTop: 0,
      scrollHeight: 0,
      className: String(attrs.class || ''),
      style: {},
      setAttribute(k: string, v: unknown) {
        this.attributes[k] = String(v);
        if (k === 'class') this.className = String(v);
        if (k === 'value') this.value = String(v);
        if (k === 'hidden') this.hidden = true;
        if (k === 'open') this.open = true;
      },
      getAttribute(k: string) {
        return this.attributes[k] ?? null;
      },
      append(...nodes: any[]) {
        for (const n of nodes) {
          this.children.push(n);
          if (this.tagName === 'SELECT' && n?.tagName === 'OPTION') {
            this.options.push(n);
            if (!this.value) this.value = n.value;
          }
        }
      },
      prepend(...nodes: any[]) {
        this.children.unshift(...nodes);
      },
      replaceChildren(...nodes: any[]) {
        this.children = [...nodes];
        if (this.tagName === 'SELECT') {
          this.options = nodes.filter((n) => n?.tagName === 'OPTION');
        }
      },
      addEventListener(type: string, fn: (ev: any) => any) {
        (this.listeners[type] ||= []).push(fn);
      },
      querySelector(sel: string): any {
        const match = (node: any): any => {
          if (!node || typeof node !== 'object') return null;
          if (sel.startsWith('#') && node.attributes?.id === sel.slice(1)) return node;
          if (sel === 'details' && node.tagName === 'DETAILS') return node;
          const attrMatch = /^select\[name="([^"]+)"\]$/.exec(sel);
          if (attrMatch && node.tagName === 'SELECT' && node.attributes?.name === attrMatch[1]) {
            return node;
          }
          for (const child of node.children || []) {
            const hit = match(child);
            if (hit) return hit;
          }
          return null;
        };
        return match(this);
      },
      scrollIntoView() {},
      focus() {},
      reset() {},
      requestSubmit() {},
    };
    return el;
  }

  function findAll(node: any, pred: (n: any) => boolean, out: any[] = []): any[] {
    if (!node || typeof node !== 'object') return out;
    if (pred(node)) out.push(node);
    for (const child of node.children || []) {
      findAll(child, pred, out);
    }
    return out;
  }

  const document = {
    hidden: false,
    querySelector(sel: string) {
      if (sel === '#content') return contentEl;
      if (sel === '#status') return statusEl;
      return null;
    },
    getElementById(id: string) {
      if (id === 'content') return contentEl;
      if (id === 'status') return statusEl;
      return null;
    },
    createElement(tag: string) {
      return createEl(tag);
    },
  };

  return { document, statusEl, contentEl, findAll };
}

describe('Consultation QA E2E fixes — Worker & Page runtime regressions', () => {
  it('1. Renders /tu-van checkout form without lastThreadData ReferenceError', async () => {
    const res = consultationPage(false, true, false, 'vi');
    const html = await res.text();
    const scriptMatches = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    const scriptCode = scriptMatches[scriptMatches.length - 1]?.[1] || '';
    expect(scriptCode).toContain('lastThreadData');

    const { document, statusEl, contentEl, findAll } = createMiniDom();
    const memStorage = () => {
      const m = new Map<string, string>();
      return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, String(v)),
        removeItem: (k: string) => void m.delete(k),
      };
    };

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('web/start')) {
        return new Response(JSON.stringify({ token: 'tok.conv123.sig' }), { status: 200 });
      }
      if (url.includes('web/thread')) {
        return new Response(
          JSON.stringify({ status: 'bot', messages: [], quickReplies: [], leadMeta: {}, orders: [] }),
          { status: 200 }
        );
      }
      if (url.includes('web/catalog')) {
        return new Response(
          JSON.stringify({
            checkoutEnabled: true,
            courses: [
              {
                id: '6adadba969897b0002482ca5',
                title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
                price: 360000,
                monthlyPrice: 360000,
                combo3MonthsPrice: 1080000,
                duration: '1 tháng',
                isBundle: false,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 200 });
    });

    const sandbox: Record<string, any> = {
      document,
      window: {
        location: {
          search: '',
          hash: '',
          pathname: '/tu-van',
          origin: 'https://khongtunhi.com',
        },
        addEventListener: () => {},
      },
      location: {
        search: '',
        hash: '',
        pathname: '/tu-van',
        origin: 'https://khongtunhi.com',
        reload: () => {},
      },
      history: { replaceState: () => {} },
      localStorage: memStorage(),
      sessionStorage: memStorage(),
      fetch: fetchMock,
      Intl,
      URL,
      URLSearchParams,
      FormData: class {
        entries() {
          return [][Symbol.iterator]();
        }
      },
      crypto: { randomUUID: () => crypto.randomUUID() },
      setTimeout: () => 1,
      setInterval: () => 1,
      clearTimeout: () => {},
      clearInterval: () => {},
      console,
    };

    vm.runInNewContext(scriptCode, sandbox);
    for (let i = 0; i < 6; i++) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }

    expect(statusEl.textContent).toBe('');
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('web/catalog'))).toBe(true);
    const forms = findAll(contentEl, (n) => n.tagName === 'FORM');
    const courseSelects = findAll(
      contentEl,
      (n) => n.tagName === 'SELECT' && n.attributes?.name === 'courseId'
    );
    const durationSelects = findAll(
      contentEl,
      (n) => n.tagName === 'SELECT' && n.attributes?.name === 'durationPreset'
    );
    const submitButtons = findAll(
      contentEl,
      (n) => n.tagName === 'BUTTON' && n.attributes?.type === 'submit' && String(n.textContent).includes('Tạo mã QR')
    );

    expect(forms.length).toBeGreaterThanOrEqual(2);
    expect(courseSelects).toHaveLength(1);
    expect(durationSelects).toHaveLength(1);
    expect(durationSelects[0].options.map((o: any) => o.value)).toEqual(['1m', '3m']);
    expect(submitButtons).toHaveLength(1);
  });

  it('2. Persists a readable customer summary message alongside ticket_meta on POST web/ticket', async () => {
    const convId = '11111111-1111-4111-8111-111111111111';
    const secret = 'test-consult-secret-32-chars-minimum-ok';
    const conversations = new Map<string, any>();
    const messages: any[] = [];
    const env = {
      KTN_CONSULTATIONS_ENABLED: 'true',
      KTN_CONSULTATION_MODE: 'web',
      KTN_CONSULTATION_SECRET: secret,
      KTN_SEPAY_SANDBOX: 'false',
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    };
    const deps = {
      jsonResponse: (data: any, status = 200, headers: Record<string, string> = {}) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { 'Content-Type': 'application/json', ...headers },
        }),
      extractSessionFromRequest: async () => null,
      supabaseRequest: async (_env: any, path: string, opts: any = {}) => {
        if (path.startsWith('ktn_consultation_guidance')) {
          return {
            ok: true,
            status: 200,
            data: [{ id: 'default', bot_enabled: true, checkout_enabled: true, course_ids: [], duration_presets: {}, policy: 'ok', examples: [] }],
          };
        }
        if (path === 'ktn_consultations' && opts.method === 'POST') {
          const row = {
            id: convId,
            channel: 'web',
            status: 'bot',
            owner_email: null,
            category: 'tuyen_sinh',
            ticket_code: null,
            ticket_meta: {},
            lead_meta: opts.body?.lead_meta || {},
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          conversations.set(convId, row);
          return { ok: true, status: 201, data: [row] };
        }
        if (path.startsWith('ktn_consultations?id=eq.')) {
          const id = decodeURIComponent(path.split('id=eq.')[1].split('&')[0]);
          const row = conversations.get(id);
          return { ok: true, status: 200, data: row ? [row] : [] };
        }
        if (path === 'rpc/ktn_consultation_create_ticket' && opts.method === 'POST') {
          const row = conversations.get(opts.body.p_id);
          if (!row) return { ok: true, status: 200, data: { ok: false, error: 'not_found' } };
          row.category = opts.body.p_category;
          row.priority = opts.body.p_priority;
          row.sla_due_at = opts.body.p_sla_due_at;
          row.ticket_code = 'KTN-001008';
          row.ticket_meta = { ...(row.ticket_meta || {}), ...(opts.body.p_ticket_meta || {}) };
          row.status = row.owner_email ? 'open' : 'waiting';
          row.updated_at = new Date().toISOString();
          return { ok: true, status: 200, data: { ok: true, ticket_code: row.ticket_code, conversation: row } };
        }
        if (path === 'rpc/ktn_consultation_action' && opts.method === 'POST') {
          const row = conversations.get(opts.body.p_id);
          if (!row) return { ok: true, status: 200, data: { error: 'not_found' } };
          if (opts.body.p_action === 'customer') {
            const msg = {
              id: `msg-${messages.length + 1}`,
              consultation_id: row.id,
              sender: 'customer',
              body: opts.body.p_payload?.body || '',
              external_id: opts.body.p_payload?.external_id || null,
              delivery: 'sent',
              created_at: new Date().toISOString(),
            };
            messages.push(msg);
            row.last_customer_at = msg.created_at;
            return { ok: true, status: 200, data: { conversation: row, message: msg } };
          }
          return { ok: true, status: 200, data: { conversation: row } };
        }
        return { ok: true, status: 200, data: [] };
      },
    };
    const ctx = { waitUntil: () => {} };

    const startRes = await handleConsultation(
      new Request('https://khongtunhi.com/api/ktn/consultations/web/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      env,
      ctx,
      deps
    );
    expect(startRes.status).toBe(200);
    const startJson: any = await startRes.json();
    const webToken = startJson.token;
    expect(webToken).toBeTruthy();

    const ticketRes = await handleConsultation(
      new Request('https://khongtunhi.com/api/ktn/consultations/web/ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${webToken}`,
        },
        body: JSON.stringify({
          category: 'nghi_hoc',
          summary: 'Xin nghỉ học tối thứ 6 và nhờ xếp học bù',
          classCode: 'LO1-N05',
          preferredDate: '2027-01-03',
          details: 'Bé đi khám sức khỏe',
        }),
      }),
      env,
      ctx,
      deps
    );
    expect(ticketRes.status).toBe(201);
    const ticketJson: any = await ticketRes.json();
    expect(ticketJson.ticket.ticketCode).toBe('KTN-001008');

    const storedConv = conversations.get(convId);
    expect(storedConv.ticket_meta?.summary).toBe('Xin nghỉ học tối thứ 6 và nhờ xếp học bù');
    const ticketMsg = messages.find((m) => String(m.body || '').includes('KTN-001008'));
    expect(ticketMsg).toBeTruthy();
    expect(ticketMsg.body).toContain('Nghỉ học');
    expect(ticketMsg.body).toContain('Xin nghỉ học tối thứ 6 và nhờ xếp học bù');
    expect(ticketMsg.body).toContain('LO1-N05');
    expect(ticketMsg.body).toContain('2027-01-03');
    expect(ticketMsg.body).toContain('Bé đi khám sức khỏe');
  });

  it('3. Allows adult 1:1 pricing for mixed child + working adult questions while still blocking adult prices on child-only 1:1 questions', async () => {
    const courses = [
      { id: '6adadba969897b0002482ca5', title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)', price: 360000, duration: '1 tháng' },
      { id: '65e769bd637339000870618f', title: 'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)', price: 360000, duration: '1 tháng' },
    ];
    const makeStore = () => ({
      one: async () => null,
      query: async () => [],
      patch: async () => ({}),
      rpc: async () => ({}),
    });
    const baseEnv = {
      KTN_AI_SANDBOX: 'false',
      GROQ_API_KEY: 'test-key-only',
    };

    const botReplies: string[] = [];
    const mixedRes = await runHybridChatbot({
      store: makeStore(),
      env: baseEnv,
      deps: {},
      conversation: {
        id: 'conv-mixed',
        channel: 'web',
        status: 'bot',
        lead_meta: { flow: 'parent_child', goal: 'Tìm khóa cho bé', grade: 'Tiểu học' },
      },
      customerMessage: {
        id: 'm-mixed',
        body: 'Cho mình hỏi bé 8 tuổi chưa biết gì nên học Web 360k hay lớp Zoom trực tiếp? Và gói người đi làm 1 kèm 1 giá bao nhiêu?',
      },
      base: 'https://khongtunhi.com',
      guidance: async () => ({ bot_enabled: true, checkout_enabled: true, policy: 'Tư vấn lịch sự', examples: [], course_ids: courses.map((c) => c.id) }),
      catalog: async () => courses,
      action: async (_s: any, _id: string, kind: string, p: any) => {
        if (kind === 'bot') botReplies.push(p.body);
        return { message: { id: 'b-mixed' } };
      },
      handoffWithMessage: async () => {},
      createTicket: async () => 't',
      orchestrateAi: async (_env: any, opts: any) => {
        expect(opts.data.knowledge.adult11).toBeTruthy();
        expect(opts.factAllowlist.allowedPricesVnd.has(963000)).toBe(true);
        expect(opts.factAllowlist.allowedPricesVnd.has(1500000)).toBe(true);
        return {
          ok: true,
          provider: 'groq',
          output: {
            reply:
              'Bé 8 tuổi mới bắt đầu có thể học Web tự học 360.000đ/tháng hoặc lớp Zoom trực tiếp 2.900.000đ/3 tháng. Với người đi làm 1 kèm 1, KTN có gói Cơ bản 963.000đ/tháng và gói Chuyên sâu 1.500.000đ/tháng ạ.',
            course_id: '',
            handoff: false,
          },
        };
      },
      lang: 'vi',
    });

    expect(mixedRes.mode).toBe('ai');
    expect(botReplies[0]).toContain('963.000đ');
    expect(botReplies[0]).toContain('1.500.000đ');

    let handedOff = false;
    const childOnlyRes = await runHybridChatbot({
      store: makeStore(),
      env: baseEnv,
      deps: {},
      conversation: {
        id: 'conv-child',
        channel: 'web',
        status: 'bot',
        lead_meta: { flow: 'parent_child', goal: 'Tìm khóa cho bé', grade: 'Tiểu học' },
      },
      customerMessage: {
        id: 'm-child',
        body: 'Bé 8 tuổi muốn học 1 kèm 1 với cô thì sao?',
      },
      base: 'https://khongtunhi.com',
      guidance: async () => ({ bot_enabled: true, checkout_enabled: true, policy: 'Tư vấn lịch sự', examples: [], course_ids: courses.map((c) => c.id) }),
      catalog: async () => courses,
      action: async () => ({ message: { id: 'b-child' } }),
      handoffWithMessage: async () => {
        handedOff = true;
      },
      createTicket: async () => 't',
      orchestrateAi: async (_env: any, opts: any) => {
        expect(opts.data.knowledge.adult11).toBeNull();
        expect(opts.factAllowlist.allowedPricesVnd.has(963000)).toBe(false);
        return {
          ok: true,
          provider: 'groq',
          output: {
            reply: 'Gói 1 kèm 1 cho bé giá 963.000đ/tháng ạ.',
            course_id: '',
            handoff: false,
          },
        };
      },
      lang: 'vi',
    });

    expect(childOnlyRes.mode).toBe('handoff');
    expect(handedOff).toBe(true);
  });
});
