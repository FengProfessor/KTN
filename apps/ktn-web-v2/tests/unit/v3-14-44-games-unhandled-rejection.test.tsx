// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  loadSmartWordCrushFlashcards: vi.fn(),
  fetchArenaProfile: vi.fn(),
  startSoloArenaSession: vi.fn(),
}));

vi.mock('../../src/features/games/arena/flashcardWordSource', async () => {
  const actual = await vi.importActual<typeof import('../../src/features/games/arena/flashcardWordSource')>(
    '../../src/features/games/arena/flashcardWordSource'
  );
  return {
    ...actual,
    loadSmartWordCrushFlashcards: mocks.loadSmartWordCrushFlashcards,
  };
});

vi.mock('../../src/stores/useAuthStore', () => ({
  useAuthStore: (selector: (s: { user: Record<string, unknown> }) => unknown) =>
    selector({
      user: {
        email: 'hs.v31444@khongtunhi.com',
        name: 'Bé Test',
        role: 'student',
        code: '20269999',
        classCode: 'HSK1-01',
      },
    }),
}));

vi.mock('../../src/features/games/components/arena/ArenaLeaderboardPanel', () => ({
  ArenaLeaderboardPanel: () => <div data-testid="mock-leaderboard-panel">BXH</div>,
}));

import { startSoloArenaSession } from '../../src/features/games/arena/arenaClient';
import { WordCrushSoloGame } from '../../src/features/games/components/games/WordCrushSoloGame';
import { WordCrushPvPArena } from '../../src/features/games/components/arena/WordCrushPvPArena';
import { LeaderboardPage } from '../../src/features/games/components/arena/LeaderboardPage';

describe('v3.14.44 /games unhandled rejection & silent pre-warm guards', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mocks.loadSmartWordCrushFlashcards.mockReset();
    mocks.fetchArenaProfile.mockReset();
    (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean }).__KTN_ENABLE_WATCHDOG_IN_TEST__ = true;
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    delete (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean }).__KTN_ENABLE_WATCHDOG_IN_TEST__;
    vi.restoreAllMocks();
  });

  it('1. startSoloArenaSession returns null and does NOT emit /api/ktn/watchdog/ingest on network failure', async () => {
    const watchdogCalls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/ktn/watchdog/ingest')) {
        watchdogCalls.push(url);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes('/api/ktn/arena/session/start')) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const sid = await startSoloArenaSession({
      mode: 'wordcrush-solo',
      difficulty: 2,
      levelId: 'lo1',
    });

    expect(sid).toBeNull();
    // Flush microtasks in case telemetry was fired asynchronously
    await new Promise((r) => setTimeout(r, 20));
    expect(watchdogCalls).toEqual([]);
  });

  it('2. WordCrushSoloGame, WordCrushPvPArena, and LeaderboardPage emit zero unhandledrejection when async loaders reject', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (ev: PromiseRejectionEvent) => {
      ev.preventDefault();
      unhandled.push(ev.reason);
    };
    window.addEventListener('unhandledrejection', onUnhandled);

    try {
      mocks.loadSmartWordCrushFlashcards.mockRejectedValue(new Error('Chunk import failed on iPad'));
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/api/ktn/arena/profile')) {
          return new Response(JSON.stringify({ ok: false, message: 'Temporary error' }), { status: 503 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch;

      const soloRender = render(
        <MemoryRouter>
          <WordCrushSoloGame levelId="lo1" difficultyTier={2} onBack={() => {}} />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(mocks.loadSmartWordCrushFlashcards).toHaveBeenCalled();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(soloRender.container.textContent).not.toContain('Đang tải');
      soloRender.unmount();

      const pvpRender = render(
        <MemoryRouter>
          <WordCrushPvPArena
            profile={{
              email: 'hs.v31444@khongtunhi.com',
              name: 'Bé Test',
              classCode: 'HSK1-01',
              mmr: 1000,
              peakMmr: 1000,
              totalArenaPoints: 0,
              soloGamesPlayed: 0,
              gamesPlayedToday: 0,
              pvpWins: 0,
              pvpLosses: 0,
              pvpDraws: 0,
              pvpStreak: 0,
              bestDifficulty: 1,
              rankTier: { id: 'bronze', labelVi: 'Đồng', labelEn: 'Bronze', minMmr: 0, color: '#92400e', badge: '🥉' },
            } as unknown as Parameters<typeof WordCrushPvPArena>[0]['profile']}
            onOpenLeaderboard={() => {}}
          />
        </MemoryRouter>
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      pvpRender.unmount();

      const lbRender = render(
        <MemoryRouter>
          <LeaderboardPage />
        </MemoryRouter>
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      lbRender.unmount();

      expect(unhandled).toEqual([]);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });
});
