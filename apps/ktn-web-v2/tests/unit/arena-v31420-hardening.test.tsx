import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calculatePvPScoreBreakdown,
  calculateSoloScoreBreakdown,
  computeSoloCompletionFactor,
  getFatigueMultiplier,
} from '../../src/features/games/arena/scoringEngine';
import {
  getActiveActionLabel,
  reportClientApiError,
  setLastClientActionForTest,
} from '../../src/lib/clientErrorReporter';
import { WordCrushPvPArena } from '../../src/features/games/components/arena/WordCrushPvPArena';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

afterEach(() => {
  cleanup();
  (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean }).__KTN_ENABLE_WATCHDOG_IN_TEST__ = false;
  vi.restoreAllMocks();
});

describe('KTN Arena v3.14.20 Client Hardening (Anti-Exploit, Watchdog & PvP UX)', () => {
  it('1. Blocks 1-word Tier-5 suicide farming, returns 0 fatigue at >=40 games, and enforces PvP MMR parity', () => {
    expect(getFatigueMultiplier(5)).toBe(1);
    expect(getFatigueMultiplier(39)).toBe(0.1);
    expect(getFatigueMultiplier(40)).toBe(0);

    const exploitFactor = computeSoloCompletionFactor({
      mode: 'wordcrush-solo',
      rawScore: 220,
      correctCount: 1,
    });
    expect(exploitFactor).toBeLessThanOrEqual(0.25);

    const exploitBd = calculateSoloScoreBreakdown({
      mode: 'wordcrush-solo',
      difficulty: 5,
      rawScore: 220,
      accuracy: 100,
      bestCombo: 1,
      correctCount: 1,
      durationMs: 9_000,
      gamesPlayedToday: 0,
      playerMmr: 1200,
    });
    expect(exploitBd.speedFactor).toBe(1);
    expect(exploitBd.finalArenaPoints).toBeLessThan(65);

    const fullBd = calculateSoloScoreBreakdown({
      mode: 'wordcrush-solo',
      difficulty: 5,
      rawScore: 700,
      accuracy: 92,
      bestCombo: 5,
      correctCount: 8,
      durationMs: 55_000,
      gamesPlayedToday: 0,
      playerMmr: 1200,
    });
    expect(fullBd.finalArenaPoints).toBeGreaterThan(120);
    expect(fullBd.finalArenaPoints).toBeGreaterThan(exploitBd.finalArenaPoints * 3);

    const antiBully = calculatePvPScoreBreakdown({
      difficulty: 3,
      playerMmr: 1700,
      playerRd: 120,
      opponentMmr: 1100,
      myScore: 900,
      oppScore: 400,
      isBot: false,
    });
    expect(antiBully.breakdown.mmrDelta).toBeLessThanOrEqual(2);

    const floorLoss = calculatePvPScoreBreakdown({
      difficulty: 2,
      playerMmr: 402,
      playerRd: 150,
      opponentMmr: 1000,
      myScore: 100,
      oppScore: 600,
      isBot: false,
      forfeited: true,
    });
    expect(floorLoss.newMmr).toBe(400);
  });

  it('2. Expires stale Watchdog action labels after 6s and suppresses silent background sync network timeouts', () => {
    const t0 = 1_000_000;
    setLastClientActionForTest('Nghe phát âm', t0);
    expect(getActiveActionLabel(t0 + 3_000)).toBe('Nghe phát âm');
    expect(getActiveActionLabel(t0 + 6_500)).toBe('');

    (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean }).__KTN_ENABLE_WATCHDOG_IN_TEST__ = true;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    reportClientApiError({
      path: '/api/ktn/arena/pvp/match/M-1',
      method: 'POST',
      status: 0,
      code: 'REQUEST_TIMEOUT',
      message: 'Timed out',
      silentBackgroundSync: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    reportClientApiError({
      path: '/api/ktn/arena/pvp/match/M-2',
      method: 'POST',
      status: 503,
      code: 'HTTP_503',
      message: 'Service Unavailable',
      silentBackgroundSync: true,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const sentPayload = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body || '{}'));
    expect(sentPayload.lastActionLabel).toBe('');
  });

  it('3. Runs Bot matches with 0 background HTTP syncs, renders human/ghost avatars, and requires 2-tap forfeit confirmation', async () => {
    const fetchCalls: Array<{ url: string; method: string; body: any }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method || 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      fetchCalls.push({ url, method, body });
      if (url.includes('/api/ktn/arena/pvp/matchmake')) {
        return new Response(
          JSON.stringify({
            ok: true,
            status: 'matched',
            match: {
              id: 'MATCH-BOT-ZERO-HTTP',
              difficulty: 2,
              levelId: 'lo1',
              boardSeed: 123456,
              durationSec: 90,
              remainingSec: 90,
              status: 'active',
              isBot: true,
              isGhost: false,
              mySide: 'p1',
              player1: { email: 'me@khongtunhi.com', name: 'Bé Minh Khôi', mmr: 1200, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
              player2: { email: null, name: 'Tú Tài Nhí', mmr: 1120, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/ktn/arena/pvp/room')) {
        return new Response(
          JSON.stringify({
            ok: true,
            status: 'matched',
            match: {
              id: 'MATCH-HUMAN-99',
              difficulty: 2,
              levelId: 'lo1',
              boardSeed: 54321,
              durationSec: 90,
              remainingSec: 89,
              status: 'active',
              isBot: false,
              isGhost: false,
              mySide: 'p1',
              player1: { email: 'me@khongtunhi.com', name: 'Bé Minh Khôi', mmr: 1200, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
              player2: { email: 'friend@khongtunhi.com', name: 'Lê Bảo Ngọc', mmr: 1215, score: 120, wordsCrushed: 1, bestCombo: 1, accuracy: 100, done: false },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          match: {
            id: 'MATCH-HUMAN-99',
            difficulty: 2,
            levelId: 'lo1',
            boardSeed: 54321,
            durationSec: 90,
            remainingSec: 0,
            status: 'finished',
            isBot: false,
            winnerSide: 'p2',
            mySide: 'p1',
            player1: { email: 'me@khongtunhi.com', name: 'Bé Minh Khôi', mmr: 1200, score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: true },
            player2: { email: 'friend@khongtunhi.com', name: 'Lê Bảo Ngọc', mmr: 1215, score: 120, wordsCrushed: 1, bestCombo: 1, accuracy: 100, done: true },
            myBreakdown: { rawPoints: 0, difficultyMultiplier: 1.25, accuracyBonus: 1, comboBonus: 0, speedBonus: 1, fatigueMultiplier: 1, finalArenaPoints: -30, mmrDelta: -18, notes: ['Rời trận sớm'] },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    // Part A: Bot match issues 0 background /pvp/match/ POSTs while active
    const botView = render(<WordCrushPvPArena profile={null} defaultLevelId="lo1" defaultDifficulty={2} />);
    fireEvent.click(screen.getByTestId('pvp-quick-bot-btn'));
    await screen.findByTestId('pvp-live-arena');
    expect(screen.getByTestId('pvp-opp-avatar-bot')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1200));
    expect(fetchCalls.filter((c) => c.url.includes('/api/ktn/arena/pvp/match/')).length).toBe(0);
    botView.unmount();

    // Part B: Human match renders initials badge + 2-tap forfeit confirmation
    render(<WordCrushPvPArena profile={null} defaultLevelId="lo1" defaultDifficulty={2} />);
    fireEvent.change(screen.getByTestId('pvp-join-room-input'), { target: { value: '8888' } });
    fireEvent.click(screen.getByTestId('pvp-join-room-btn'));

    await screen.findByTestId('pvp-live-arena');
    const humanAvatar = screen.getByTestId('pvp-opp-avatar-human');
    expect(humanAvatar.textContent).toBe('BN');
    expect(screen.queryByTestId('pvp-opp-avatar-bot')).toBeNull();

    fireEvent.click(screen.getByTestId('pvp-forfeit-btn'));
    expect(screen.getByTestId('pvp-forfeit-cancel-btn')).toBeTruthy();
    expect(fetchCalls.some((c) => c.body?.forfeit === true)).toBe(false);

    fireEvent.click(screen.getByTestId('pvp-forfeit-btn'));
    await screen.findByTestId('pvp-result-card');
    expect(fetchCalls.some((c) => c.body?.forfeit === true)).toBe(true);
  });
});
