import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getPeriodWindow, formatResetCountdown } from '@/features/games/arena/periods';
import {
  calculateSoloScoreBreakdown,
  calculatePvPScoreBreakdown,
  getRankTier,
  getFatigueMultiplier,
} from '@/features/games/arena/scoringEngine';
import {
  DIFFICULTY_TIERS,
  extractToneNumber,
  renderSyllableWithTone,
  selectTieredDistractors,
} from '@/features/games/arena/difficultyEngine';
import {
  createWordCrushBoard,
  applyCrushMove,
  normalizePinyinGridChars,
  buildStraightRayPath,
  findBoardHintCell,
  isValidAdjacentChain,
  KTN_ARENA_BOTS,
  simulateBotLiveTick,
} from '@/features/games/arena/wordCrushEngine';
import {
  loadWordCrushFlashcards,
  loadSmartWordCrushFlashcards,
  mapLevelIdToFlashcardTrack,
} from '@/features/games/arena/flashcardWordSource';
import { fetchArenaLeaderboard } from '@/features/games/arena/arenaClient';
import { getFlashcardsStorageKey } from '@/features/flashcards/services/flashcardsSrs';
import { getWordsForLevel } from '@/features/games/services/vocabularyService';
import { GameHub } from '@/features/games/components/GameHub';
import { WordCrushBoard } from '@/features/games/components/arena/WordCrushBoard';
import {
  MascotCheerDuo,
  computeMascotKinematics,
} from '@/features/games/components/common/CheeringMascotRig';

describe('Khổng Tử Nhí — Arena, 4 Classic Games + Mascots, Pinyin WordCrush & 5-Period Online Leaderboard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('computes exact VN (UTC+7) boundaries for day, week, month, quarter, and year', () => {
    const now = Date.UTC(2026, 10, 27, 3, 0, 0);
    const dayW = getPeriodWindow('day', now);
    const weekW = getPeriodWindow('week', now);
    const monthW = getPeriodWindow('month', now);
    const quarterW = getPeriodWindow('quarter', now);
    const yearW = getPeriodWindow('year', now);

    expect(dayW.labelVi).toBe('BXH Ngày');
    expect(new Date(dayW.endIso).getTime() - new Date(dayW.startIso).getTime()).toBe(86400000);
    expect(new Date(weekW.endIso).getTime() - new Date(weekW.startIso).getTime()).toBe(7 * 86400000);
    expect(monthW.subLabelVi).toContain('11/2026');
    expect(quarterW.subLabelVi).toBe('Quý 4/2026');
    expect(yearW.subLabelVi).toBe('Năm 2026');
    expect(formatResetCountdown(dayW.resetInMs)).toContain('Còn');
  });

  it('enforces fair Solo scoring: <50% floor, difficulty multiplier scaling, fatigue curve, and smurf dampener', () => {
    const floorZero = calculateSoloScoreBreakdown({
      mode: 'speed-blitz',
      difficulty: 4,
      rawScore: 200,
      accuracy: 40,
      bestCombo: 2,
      durationMs: 45000,
      gamesPlayedToday: 0,
      playerMmr: 1000,
    });
    expect(floorZero.finalArenaPoints).toBe(0);

    const t1 = calculateSoloScoreBreakdown({
      mode: 'wordcrush-solo',
      difficulty: 1,
      rawScore: 600,
      accuracy: 92,
      bestCombo: 5,
      durationMs: 70000,
      gamesPlayedToday: 1,
      playerMmr: 1000,
    });
    const t5 = calculateSoloScoreBreakdown({
      mode: 'wordcrush-solo',
      difficulty: 5,
      rawScore: 600,
      accuracy: 92,
      bestCombo: 5,
      durationMs: 70000,
      gamesPlayedToday: 1,
      playerMmr: 1800,
    });
    expect(t5.finalArenaPoints).toBeGreaterThan(t1.finalArenaPoints * 2.5);

    expect(getFatigueMultiplier(5)).toBe(1.0);
    expect(getFatigueMultiplier(12)).toBe(0.6);
    expect(getFatigueMultiplier(24)).toBe(0.3);
    expect(getFatigueMultiplier(35)).toBe(0.1);

    const smurfed = calculateSoloScoreBreakdown({
      mode: 'memory-flip',
      difficulty: 1,
      rawScore: 500,
      accuracy: 95,
      bestCombo: 5,
      durationMs: 45000,
      gamesPlayedToday: 0,
      playerMmr: 1850,
    });
    expect(smurfed.smurfMultiplier).toBe(0.45);
  });

  it('awards +AP/+MMR on PvP win and deducts -AP/-MMR on PvP loss, forfeit, and scales 7 Khoa Bảng ranks', () => {
    const winRes = calculatePvPScoreBreakdown({
      difficulty: 4,
      playerMmr: 1300,
      opponentMmr: 1500,
      myScore: 950,
      oppScore: 700,
      isBot: false,
    });
    expect(winRes.outcome).toBe('win');
    expect(winRes.breakdown.finalArenaPoints).toBeGreaterThan(0);
    expect(winRes.breakdown.mmrDelta).toBeGreaterThan(0);

    const closeLoss = calculatePvPScoreBreakdown({
      difficulty: 4,
      playerMmr: 1400,
      opponentMmr: 1400,
      myScore: 860,
      oppScore: 950,
      isBot: false,
    });
    expect(closeLoss.outcome).toBe('loss');
    expect(closeLoss.breakdown.finalArenaPoints).toBeLessThan(0);
    expect(closeLoss.breakdown.mmrDelta).toBeLessThan(0);
    expect(closeLoss.breakdown.closeMatchRelief).toBe(0.75);

    const forfeitLoss = calculatePvPScoreBreakdown({
      difficulty: 4,
      playerMmr: 1400,
      opponentMmr: 1400,
      myScore: 860,
      oppScore: 950,
      isBot: false,
      forfeited: true,
    });
    expect(forfeitLoss.breakdown.forfeitMultiplier).toBe(1.25);
    expect(Math.abs(forfeitLoss.breakdown.finalArenaPoints)).toBeGreaterThan(
      Math.abs(closeLoss.breakdown.finalArenaPoints)
    );

    expect(getRankTier(900).nameVi).toBe('Đồng Sinh');
    expect(getRankTier(1450).nameVi).toBe('Cống Sĩ');
    expect(getRankTier(2050).nameVi).toBe('Trạng Nguyên');
  });

  it('builds disjoint untoned Pinyin grids, flashes toned Pinyin and hides matched cells smoothly', () => {
    const norm = normalizePinyinGridChars('nǐ hǎo');
    expect(norm.plainKey).toBe('NIHAO');
    expect(norm.tonedChars).toEqual(['N', 'Ǐ', 'H', 'Ǎ', 'O']);

    expect(extractToneNumber('hǎo')).toBe(3);
    expect(renderSyllableWithTone('ma', 2)).toBe('má');

    const hsk1Words = getWordsForLevel('hsk1');
    const dist = selectTieredDistractors(hsk1Words[0], 3, 5, 'hsk1');
    expect(dist.length).toBe(3);

    const board = createWordCrushBoard({
      seed: 202611,
      difficulty: 3,
      levelId: 'hsk1',
      targetCount: 5,
    });
    expect(board.size).toBe(8);
    expect(board.targets.length).toBeGreaterThanOrEqual(4);

    // Every tile initially shows untoned uppercase A-Z
    for (const row of board.tiles) {
      for (const cell of row) {
        expect(/^[A-Z]$/.test(cell.char)).toBe(true);
        expect(cell.hidden).toBe(false);
      }
    }

    // Ray helper works cleanly
    const ray = buildStraightRayPath({ row: 0, col: 0 }, { row: 2, col: 2 }, true);
    expect(ray?.length).toBe(3);

    // Solving first target marks matched cells hidden & populates tonedChars
    const firstTarget = board.targets[0];
    const moveRes = applyCrushMove(board, firstTarget.path, 2);
    expect(moveRes.matchedTarget?.id).toBe(firstTarget.id);
    expect(moveRes.matchedCells.map((c) => c.tonedChar)).toEqual(firstTarget.tonedChars);
    expect(moveRes.pointsEarned).toBeGreaterThan(0);

    for (const p of firstTarget.path) {
      expect(moveRes.nextBoard.tiles[p.row][p.col].hidden).toBe(true);
    }

    const bot1Final = simulateBotLiveTick(KTN_ARENA_BOTS[1], 12345, 90, 90);
    const bot5Final = simulateBotLiveTick(KTN_ARENA_BOTS[5], 12345, 90, 90);
    expect(bot5Final.score).toBeGreaterThan(bot1Final.score);
  });

  it('renders GameHub with exactly the 4 core Solo games, Pinyin WordCrush tab, BXH tab, and Cheering Mascots', () => {
    render(
      <MemoryRouter>
        <GameHub
          onSelectGame={() => {}}
          selectedLevelId="hsk1"
          onSelectLevel={() => {}}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('game-mode-card-memory-flip')).toBeTruthy();
    expect(screen.getByTestId('game-mode-card-speed-blitz')).toBeTruthy();
    expect(screen.getByTestId('game-mode-card-balloon-pop')).toBeTruthy();
    expect(screen.getByTestId('game-mode-card-zombie-defender')).toBeTruthy();
    expect(screen.queryByTestId('game-mode-card-tone-master')).toBeNull();
    expect(screen.queryByTestId('game-mode-card-hanzi-chain')).toBeNull();
    expect(screen.queryByTestId('game-mode-card-hanzi-craft')).toBeNull();
    expect(screen.getByTestId('mascot-cheer-duo')).toBeTruthy();

    fireEvent.click(screen.getByTestId('hub-tab-pvp'));
    expect(screen.getByTestId('wordcrush-pvp-lobby')).toBeTruthy();

    fireEvent.click(screen.getByTestId('hub-tab-leaderboard'));
    expect(screen.getByTestId('arena-leaderboard-panel')).toBeTruthy();
  });

  it('loads real Lộ 1-7 Flashcard images into WordCrushBoard and computes Jiangshi-grade Mascot kinematics', async () => {
    expect(mapLevelIdToFlashcardTrack('hsk2')).toBe('lo2');
    expect(mapLevelIdToFlashcardTrack('lo5')).toBe('lo5');

    const lo1Cards = await loadWordCrushFlashcards('lo1');
    expect(lo1Cards.length).toBeGreaterThanOrEqual(20);
    expect(lo1Cards[0].thumbImg || lo1Cards[0].frontImg).toBeTruthy();

    const board = createWordCrushBoard({
      seed: 9911,
      difficulty: 2,
      levelId: 'lo1',
      targetCount: 4,
      flashcards: lo1Cards,
    });
    expect(board.targets.length).toBeGreaterThanOrEqual(3);
    expect(board.targets[0].imageUrl).toContain('/flashcards/assets/images/cards/lo1/');

    // Kinematics: apex jumps upward with stretch; ground impact produces squash + dust puff
    const airPose = computeMascotKinematics(0.32, 'combo', 'left', false);
    const groundPose = computeMascotKinematics(0.02, 'cheer', 'left', false);
    expect(airPose.hopY).toBeLessThan(-5);
    expect(airPose.squashY).toBeGreaterThan(1);
    expect(groundPose.dustOpacity).toBeGreaterThan(0);

    render(
      <div>
        <WordCrushBoard board={board} combo={3} onSubmitPath={() => {}} />
        <MascotCheerDuo left="panda" right="rabbit" mood="combo" combo={3} />
      </div>
    );

    expect(screen.getByTestId(`wc-picture-card-${board.targets[0].id}`)).toBeTruthy();
    expect(screen.getByTestId('cheering-mascot-panda-left').getAttribute('data-mood')).toBe('combo');
    expect(screen.getByTestId('cheering-mascot-rabbit-right').getAttribute('data-mood')).toBe('combo');
  });

  it('supports Tier-5 winding Strands paths, Hint Lantern, Spangram, SRS weak-word priority & League/ClassCup leaderboard', async () => {
    const lo1Cards = await loadWordCrushFlashcards('lo1');
    const weakTargetCard = lo1Cards[5];
    const weakKey = weakTargetCard.key || `fc-${weakTargetCard.level}-${weakTargetCard.id}`;
    localStorage.setItem(
      getFlashcardsStorageKey({ email: 'student@ktn.vn' }),
      JSON.stringify({
        lastLevel: 'lo1',
        progress: {
          [weakKey]: {
            box: 0,
            dueAt: Date.now() - 10000,
            lastReviewedDay: '2026-11-26',
            needsRelearn: true,
            correctCount: 1,
            forgotCount: 3,
          },
        },
      })
    );

    const smartCards = await loadSmartWordCrushFlashcards('lo1', { email: 'student@ktn.vn' });
    expect(smartCards[0].isWeakSrs).toBe(true);
    expect(smartCards[0].resolvedAudioUrl).toContain('.mp3');

    const tier5Board = createWordCrushBoard({
      seed: 778899,
      difficulty: 5,
      levelId: 'lo1',
      targetCount: 6,
      flashcards: smartCards,
    });
    expect(tier5Board.allowWinding).toBe(true);
    expect(tier5Board.targets.some((t) => t.isSpangram)).toBe(true);

    const hint = findBoardHintCell(tier5Board);
    expect(hint).toBeTruthy();

    const first = tier5Board.targets[0];
    expect(isValidAdjacentChain(first.path, tier5Board.size, tier5Board.allowDiagonal)).toBe(true);
    const feverRes = applyCrushMove(tier5Board, first.path, 4, smartCards);
    expect(feverRes.matchedTarget?.id).toBe(first.id);
    expect(feverRes.pointsEarned).toBeGreaterThan(0);

    const lb = await fetchArenaLeaderboard({
      period: 'week',
      scope: 'global',
      track: 'overall',
      myEmail: 'hoangngan@khongtunhi.com',
    });
    expect(lb.cohort).toBeTruthy();
    expect(lb.cohort?.cohortSize).toBe(30);
    expect(lb.rival).toBeTruthy();
    expect(lb.classCup && lb.classCup.length).toBeGreaterThan(0);
  });
});
