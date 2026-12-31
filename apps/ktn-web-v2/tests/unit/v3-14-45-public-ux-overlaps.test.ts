// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  consultationPage,
  consultationPublicWidgetScript,
  // @ts-ignore consultation-page ESM module
} from '../../../../consultation-page.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';

function loadWorkerWithFetch(fetchImpl: typeof fetch) {
  const rootDir = path.resolve(__dirname, '../../../..');
  const workerPath = path.join(rootDir, 'cloudflare-worker-sw-proxy.js');
  let source = fs.readFileSync(workerPath, 'utf8');
  source = source.replace(/export\s+default\s+\{/, 'module.exports = {');
  source = source.replace(
    /\bimport\s*\(\s*(['"]\.\/[^'"]+\.m?js['"])\s*\)/g,
    '__ktnDynamicImport($1)'
  );
  const moduleObj = { exports: {} as Record<string, unknown> };
  const sandbox: Record<string, unknown> = {
    module: moduleObj,
    exports: moduleObj.exports,
    fetch: fetchImpl,
    Request,
    Response,
    Headers,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    crypto: globalThis.crypto,
    AbortController,
    AbortSignal,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    JSON,
    Object,
    Array,
    ArrayBuffer,
    Uint8Array,
    Uint32Array,
    Int32Array,
    DataView,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Promise,
    RegExp,
    Error,
    TypeError,
    RangeError,
    SyntaxError,
    Number,
    String,
    Boolean,
    Symbol,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURI,
    encodeURIComponent,
    decodeURI,
    decodeURIComponent,
    structuredClone,
    __ktnDynamicImport: (spec: string) =>
      import(pathToFileURL(path.resolve(rootDir, spec)).href),
  };
  vm.runInNewContext(source, sandbox, { filename: workerPath });
  return moduleObj.exports as {
    fetch: (request: Request, env: Record<string, unknown>, ctx: unknown) => Promise<Response>;
  };
}

describe('v3.14.45 public UX overlaps & edge guards', () => {
  it('consultationPublicWidgetScript makes wrapper click-through, signals mounted state, and hides behind host modals', () => {
    const js = consultationPublicWidgetScript();
    expect(typeof js).toBe('string');

    // Execute widget script in a lightweight DOM harness
    const created: Array<{ tag: string; id: string; className: string; style: Record<string, string>; textContent: string; attrs: Record<string, string>; children: unknown[] }> = [];
    const docClasses = new Set<string>();
    const bodyClasses = new Set<string>();
    let mountedHost: any = null;
    const makeEl = (tag: string) => {
      const clsSet = new Set<string>();
      const el: any = {
        tag,
        id: '',
        _className: '',
        style: {},
        textContent: '',
        innerHTML: '',
        attrs: {} as Record<string, string>,
        children: [] as any[],
        listeners: {} as Record<string, Function[]>,
        classList: {
          add: (...xs: string[]) => xs.forEach((x) => clsSet.add(x)),
          remove: (...xs: string[]) => xs.forEach((x) => clsSet.delete(x)),
          toggle: (x: string, force?: boolean) => {
            const on = force === undefined ? !clsSet.has(x) : Boolean(force);
            if (on) clsSet.add(x);
            else clsSet.delete(x);
            return on;
          },
          contains: (x: string) => clsSet.has(x),
        },
        setAttribute(k: string, v: string) {
          this.attrs[k] = v;
        },
        getAttribute(k: string) {
          return this.attrs[k] ?? null;
        },
        appendChild(c: any) {
          this.children.push(c);
          if (this === body && c?.id === 'ktn-public-chat-host') mountedHost = c;
          return c;
        },
        querySelector(sel: string) {
          if (sel === '[data-ktn-fab-text]') return { textContent: '' };
          return null;
        },
        addEventListener(ev: string, fn: Function) {
          (this.listeners[ev] = this.listeners[ev] || []).push(fn);
        },
        attachShadow() {
          const sr = makeEl('shadow-root');
          this.shadowRoot = sr;
          return sr;
        },
      };
      Object.defineProperty(el, 'className', {
        get: () => [...clsSet].join(' ') || el._className,
        set: (v: string) => {
          el._className = v;
          clsSet.clear();
          String(v || '').split(/\s+/).filter(Boolean).forEach((x) => clsSet.add(x));
        },
      });
      created.push(el);
      return el;
    };

    const body: any = makeEl('body');
    body.classList = {
      add: (...xs: string[]) => xs.forEach((x) => bodyClasses.add(x)),
      remove: (...xs: string[]) => xs.forEach((x) => bodyClasses.delete(x)),
      contains: (x: string) => bodyClasses.has(x),
      toggle: (x: string, f?: boolean) => {
        const on = f === undefined ? !bodyClasses.has(x) : Boolean(f);
        if (on) bodyClasses.add(x);
        else bodyClasses.delete(x);
        return on;
      },
    };
    const fakeDocument = {
      readyState: 'complete',
      body,
      documentElement: {
        classList: {
          toggle: (x: string, f?: boolean) => {
            const on = f === undefined ? !docClasses.has(x) : Boolean(f);
            if (on) docClasses.add(x);
            else docClasses.delete(x);
            return on;
          },
          contains: (x: string) => docClasses.has(x),
        },
      },
      createElement: makeEl,
      getElementById: (id: string) => (id === 'ktn-public-chat-host' ? mountedHost : null),
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    const timers: Function[] = [];
    const intervals: Function[] = [];
    const fakeWindow: any = {
      location: { pathname: '/', search: '' },
      localStorage: { getItem: () => null },
      addEventListener: () => {},
      setTimeout: (fn: Function) => {
        timers.push(fn);
        return timers.length;
      },
      setInterval: (fn: Function) => {
        intervals.push(fn);
        return intervals.length;
      },
      getComputedStyle: () => ({ display: 'none', visibility: 'hidden' }),
    };
    vm.runInNewContext(js, { window: fakeWindow, document: fakeDocument, URLSearchParams, console });
    // Flush mount timeout
    timers.forEach((fn) => fn());

    expect(mountedHost).toBeTruthy();
    const styleEl = mountedHost.shadowRoot.children.find((c: any) => c.tag === 'style');
    expect(styleEl.textContent).toMatch(/\.ktn-chat-wrap\{[^}]*pointer-events:none/);
    expect(styleEl.textContent).toMatch(/\.ktn-chat-fab\{[^}]*pointer-events:auto/);
    expect(styleEl.textContent).toMatch(/\.ktn-chat-panel\{[^}]*pointer-events:auto/);
    expect(docClasses.has('ktn-public-chat-mounted')).toBe(true);
    expect(mountedHost.style.display).toBe('');

    // Simulate opening a host modal -> widget hides
    bodyClasses.add('ktn-hd-modal-open');
    intervals.forEach((fn) => fn());
    expect(mountedHost.style.display).toBe('none');

    // Close host modal -> widget reappears
    bodyClasses.delete('ktn-hd-modal-open');
    intervals.forEach((fn) => fn());
    expect(mountedHost.style.display).toBe('');
  });

  it('consultationPage (/tu-van) includes compact mobile/short-viewport rules so composer fits on 320x568', async () => {
    const res = consultationPage(false, false, false, 'vi');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('@media(max-height:640px)');
    expect(html).toContain('max-height:min(36vh,195px)');
    expect(html).toContain('min-height:36px');
  });

  it('Worker injects #ktn-edge-ux-guard on /, /en, /gia-su and #ktn-fc-ux-guard on /flashcards/ idempotently', async () => {
    const worker = loadWorkerWithFetch(async (input) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/vendor-setting/')) {
        return new Response(JSON.stringify({ data: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/custom-page?')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('custom-page-data')) {
        return new Response(
          JSON.stringify([{
            id: 'sec1',
            element: 'SectionHtml',
            index: 0,
            props: { html: '<header><div>Gia sư 1:1</div></header>', css: '' },
          }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/gia-su') && !urlStr.includes('custom-page-data')) {
        return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/html' } });
      }
      if (urlStr.includes('/flashcards/')) {
        return new Response(
          '<!doctype html><html lang="vi"><head><title>Flashcards</title></head><body>OK</body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      return new Response(
        '<!doctype html><html lang="vi"><head><title>KTN</title></head><body><main>Home</main></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    });

    const env = {
      KTN_SESSION_SECRET: 'ktn-v31445-test-secret-2026',
      KTN_CONSULTATIONS_ENABLED: 'true',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };
    const ctx = { waitUntil: () => {} };

    const homeRes = await worker.fetch(new Request(`${KTN_ORIGIN}/`), env, ctx);
    const homeHtml = await homeRes.text();
    expect(homeHtml.match(/id="ktn-edge-ux-guard"/g)?.length || 0).toBe(1);
    expect(homeHtml).toContain('span.ktn-header-brand-title');
    expect(homeHtml).toContain('a:has(.ktn-header-brand-title){min-width:0!important');
    expect(homeHtml).toContain('padding-bottom:176px!important;padding-right:54px!important');
    expect(homeHtml).not.toContain('max-width:138px');
    expect(homeHtml).toContain('ktn-public-chat-mounted');

    const enRes = await worker.fetch(new Request(`${KTN_ORIGIN}/en`), env, ctx);
    const enHtml = await enRes.text();
    expect(enHtml.match(/id="ktn-edge-ux-guard"/g)?.length || 0).toBe(1);

    const giasuRes = await worker.fetch(new Request(`${KTN_ORIGIN}/gia-su`), env, ctx);
    const giasuHtml = await giasuRes.text();
    expect(giasuHtml.match(/id="ktn-edge-ux-guard"/g)?.length || 0).toBe(1);
    expect(giasuHtml).toContain('header a[href="#top-hero"]{flex:1 1 0%!important');
    expect(giasuHtml).toContain('#mobile-menu-toggle-btn');
    expect(giasuHtml).toContain('.hero-cap-btn');

    const fcRes = await worker.fetch(new Request(`${KTN_ORIGIN}/flashcards/`), env, ctx);
    const fcHtml = await fcRes.text();
    expect(fcHtml.match(/id="ktn-fc-ux-guard"/g)?.length || 0).toBe(1);
    expect(fcHtml).toContain('.network-badge{display:none!important}');
    expect(fcHtml).toContain('.level-select-pill');
    expect(fcHtml).toContain('.level-selector-wrap::after');
    expect(fcHtml).toContain('background-image:none!important');
    expect(fcHtml).toContain('appearance:auto!important');
  });
});
