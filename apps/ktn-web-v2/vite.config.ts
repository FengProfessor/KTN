import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { createLocalWorkerHarness } from './server/local-worker-middleware.mjs';

const SHAKA_BUNDLE_PATH = path.resolve(
  __dirname,
  './node_modules/shaka-player/dist/shaka-player.compiled-es2021.js'
);

function serveShakaVendorBundle(
  req: { url?: string },
  res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }
) {
  if (req.url && req.url.split('?')[0] === '/vendor/shaka-player.compiled-es2021.js' && fs.existsSync(SHAKA_BUNDLE_PATH)) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(fs.readFileSync(SHAKA_BUNDLE_PATH));
    return true;
  }
  return false;
}

function ktnLocalWorkerPlugin() {
  const harness = createLocalWorkerHarness();
  const devR2Store = new Map<string, { data: Uint8Array; httpMetadata?: Record<string, string> }>();
  if (!harness.env.KTN_MEDIA_R2) {
    harness.env.KTN_MEDIA_R2 = {
      async put(key: string, value: ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: Record<string, string> }) {
        const bytes =
          typeof value === 'string'
            ? new TextEncoder().encode(value)
            : value instanceof Uint8Array
              ? new Uint8Array(value)
              : new Uint8Array(value);
        devR2Store.set(String(key), { data: bytes, httpMetadata: opts?.httpMetadata });
        return { key, size: bytes.byteLength };
      },
      async get(key: string) {
        const entry = devR2Store.get(String(key));
        if (!entry) return null;
        return {
          key,
          size: entry.data.byteLength,
          httpMetadata: entry.httpMetadata,
          async arrayBuffer() {
            return entry.data.slice().buffer;
          },
          async text() {
            return new TextDecoder().decode(entry.data);
          },
        };
      },
      async head(key: string) {
        const entry = devR2Store.get(String(key));
        if (!entry) return null;
        return { key, size: entry.data.byteLength, httpMetadata: entry.httpMetadata };
      },
      async delete(key: string) {
        devR2Store.delete(String(key));
      },
    };
  }
  return {
    name: 'ktn-local-worker-bff',
    configureServer(server: { middlewares: { use: (fn: unknown) => void } }) {
      server.middlewares.use((req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }, next: () => void) => {
        if (serveShakaVendorBundle(req, res)) return;
        harness.handleRequest(req, res, next);
      });
    },
    configurePreviewServer(server: { middlewares: { use: (fn: unknown) => void } }) {
      server.middlewares.use((req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }, next: () => void) => {
        if (serveShakaVendorBundle(req, res)) return;
        harness.handleRequest(req, res, next);
      });
    }
  };
}

const DISABLED_PILOT_STUB_ID = '\0ktn-disabled-pilot-stub';

function ktnStubDisabledPilotModulesPlugin() {
  return {
    name: 'ktn-stub-disabled-pilot-modules',
    enforce: 'pre' as const,
    apply: 'build' as const,
    resolveId(source: string) {
      if (process.env.VITE_ENABLE_THIEN_THU === 'true') return null;
      const normalized = source.replace(/\\/g, '/');
      if (
        normalized.includes('features/games/thien-thu/components/') ||
        normalized.includes('thien-thu/components/') ||
        normalized.includes('features/games/story-2d/components/') ||
        normalized.includes('story-2d/components/')
      ) {
        return DISABLED_PILOT_STUB_ID;
      }
      return null;
    },
    load(id: string) {
      if (id !== DISABLED_PILOT_STUB_ID) return null;
      return [
        'const Noop = () => null;',
        'export const ThienThuAdventureGame = Noop;',
        'export const ThienThuArtifactMuseum = Noop;',
        'export const Story2dAdventureGame = Noop;',
        'export default Noop;',
      ].join('\n');
    }
  };
}

function ktnPruneProdUnusedPublicPlugin() {
  return {
    name: 'ktn-prune-prod-unused-public',
    apply: 'build' as const,
    closeBundle() {
      if (process.env.VITE_ENABLE_THIEN_THU === 'true') return;
      const distDir = path.resolve(__dirname, './dist');
      for (const rel of [
        'videos',
        path.join('assets', 'thien-thu'),
        path.join('games', 'thien-thu'),
        path.join('assets', 'story-2d')
      ]) {
        const target = path.join(distDir, rel);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), ktnLocalWorkerPlugin(), ktnStubDisabledPilotModulesPlugin(), ktnPruneProdUnusedPublicPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'hls.js': path.resolve(__dirname, './node_modules/hls.js/dist/hls.light.mjs')
    }
  },
  server: {
    port: 5173,
    host: true
  },
  preview: {
    port: 4173,
    host: true
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) {
            return 'vendor-react';
          }
          if (
            id.includes('features/radicals/data/radicals214') ||
            id.includes('features\\radicals\\data\\radicals214') ||
            id.includes('features/radicals/data/radicalPartNames') ||
            id.includes('features\\radicals\\data\\radicalPartNames')
          ) {
            return 'radicals-214';
          }
          if (
            id.includes('src/services/api/') ||
            id.includes('src\\services\\api\\') ||
            id.includes('src/stores/') ||
            id.includes('src\\stores\\') ||
            id.includes('src/i18n/') ||
            id.includes('src\\i18n\\') ||
            id.includes('src/lib/utils') ||
            id.includes('src\\lib\\utils') ||
            id.includes('src/lib/lazyWithRetry') ||
            id.includes('src\\lib\\lazyWithRetry') ||
            id.includes('src/lib/demoData') ||
            id.includes('src\\lib\\demoData') ||
            id.includes('src/lib/audioService') ||
            id.includes('src\\lib\\audioService') ||
            id.includes('src/components/shared/') ||
            id.includes('src\\components\\shared\\') ||
            id.includes('src/hooks/useChatRooms') ||
            id.includes('src\\hooks\\useChatRooms') ||
            id.includes('features/chat/services/chatApi') ||
            id.includes('features\\chat\\services\\chatApi')
          ) {
            return 'app-core';
          }
          if (id.includes('hubArtAssets')) {
            return 'games-art-hub';
          }
          if (id.includes('zombieArtAssets')) {
            return 'games-art-zombie';
          }
          if (
            id.includes('stageArtAssets') ||
            id.includes('features/games/assets') ||
            id.includes('features\\games\\assets')
          ) {
            return 'games-art-stage';
          }
          if (id.includes('englishVocabularyMap')) {
            return 'games-vocab-en';
          }
          if (
            id.includes('node_modules/three/build/three.core') ||
            id.includes('node_modules\\three\\build\\three.core')
          ) {
            return 'vendor-three-core';
          }
          if (
            id.includes('node_modules/three') ||
            id.includes('node_modules\\three')
          ) {
            return 'vendor-three';
          }
          if (
            id.includes('features/games/thien-thu') ||
            id.includes('features\\games\\thien-thu')
          ) {
            return 'games-thien-thu';
          }
          if (
            id.includes('features/games/data') ||
            id.includes('features\\games\\data')
          ) {
            return 'games-vocab';
          }
          if (
            id.includes('features/games/') ||
            id.includes('features\\games\\')
          ) {
            return 'games-ui';
          }
          const flashcardLevelMatch = id.match(/features[\\/]flashcards[\\/]data[\\/](lo[1-7])\.ts/);
          if (flashcardLevelMatch) {
            return `flashcards-data-${flashcardLevelMatch[1]}`;
          }
          if (
            id.includes('features/flashcards/') ||
            id.includes('features\\flashcards\\')
          ) {
            return 'flashcards-ui';
          }
          if (
            id.includes('features/radicals/data/hanziRadicalMap') ||
            id.includes('features\\radicals\\data\\hanziRadicalMap')
          ) {
            return 'radicals-map';
          }
          if (
            id.includes('features/radicals/data/radicalPictographs') ||
            id.includes('features\\radicals\\data\\radicalPictographs')
          ) {
            return 'radicals-art';
          }
          if (
            id.includes('features/radicals/data/hanziAnatomy') ||
            id.includes('features\\radicals\\data\\hanziAnatomy')
          ) {
            return 'radicals-anatomy';
          }
          if (
            id.includes('features/radicals/data/radicals214') ||
            id.includes('features\\radicals\\data\\radicals214')
          ) {
            return 'radicals-214';
          }
          if (
            id.includes('features/radicals/data/') ||
            id.includes('features\\radicals\\data\\')
          ) {
            return 'radicals-data';
          }
          if (
            id.includes('features/radicals/') ||
            id.includes('features\\radicals\\')
          ) {
            return 'radicals-ui';
          }
          if (
            id.includes('OrderDetailDrawer') ||
            id.includes('StudentDetailDrawer') ||
            id.includes('TeacherDetailDrawer') ||
            id.includes('AssignedClassStudentsModal') ||
            id.includes('AdminBulkImportModal')
          ) {
            return 'admin-drawers';
          }
          if (
            id.includes('features/chat/') ||
            id.includes('features\\chat\\')
          ) {
            return 'chat-ui';
          }
          if (
            id.includes('node_modules/prosemirror') ||
            id.includes('node_modules/orderedmap') ||
            id.includes('node_modules/rope-sequence') ||
            id.includes('node_modules/w3c-keyname')
          ) {
            return 'blog-prosemirror';
          }
          if (id.includes('node_modules/@tiptap')) {
            return 'blog-editor';
          }
          if (id.includes('node_modules/mammoth')) {
            return 'blog-import-docx';
          }
          if (id.includes('node_modules/jszip')) {
            return 'blog-import-zip';
          }
          if (id.includes('node_modules/dompurify')) {
            return 'blog-sanitize';
          }
          if (id.includes('node_modules/qrcode')) {
            return 'blog-qr';
          }
          if (id.includes('node_modules/@dnd-kit')) {
            return 'blog-dnd';
          }
          if (
            id.includes('BlogFileImportModal') ||
            id.includes('BlogCoverCropModal') ||
            id.includes('ScopedHtmlEditorPane') ||
            id.includes('QuickShareLinkModal') ||
            id.includes('BlogMediaLibraryModal') ||
            id.includes('BlogRevisionsDrawer') ||
            id.includes('BlogTrackingLinksPanel') ||
            id.includes('BlogRedirectsPanel')
          ) {
            return 'blog-pro-panels';
          }
          if (
            id.includes('features/blog/') ||
            id.includes('features\\blog\\')
          ) {
            return 'blog-studio';
          }
          if (id.includes('node_modules/hls.js')) {
            return 'vendor-hls';
          }
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react-router') ||
            id.includes('node_modules/@tanstack') ||
            id.includes('node_modules/zustand')
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          return undefined;
        }
      }
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/unit/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.{ts,tsx}']
  }
});

