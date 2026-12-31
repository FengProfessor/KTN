import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameHeaderHud } from '../common/GameHeaderHud';
import { GameResultModal } from '../common/GameResultModal';
import { MascotCheerDuo, useMascotMood } from '../common/CheeringMascotRig';
import { WordCrushBoard } from '../arena/WordCrushBoard';
import { applyCrushMove, createWordCrushBoard } from '../../arena/wordCrushEngine';
import { getDifficultyConfig } from '../../arena/difficultyEngine';
import { getLocalizedTierName } from '../../arena/arenaI18n';
import { useI18n } from '@/i18n';
import {
  FLASHCARD_LEVELS,
  loadSmartWordCrushFlashcards,
  mapLevelIdToFlashcardTrack,
  recordGameWordMastery,
  type FlashcardLevelId,
  type SmartFlashcardItem,
} from '../../arena/flashcardWordSource';
import { generateWordCrushBoardAsync } from '../../arena/wordCrushWorkerClient';
import { recordSoloArenaSession, startSoloArenaSession } from '../../arena/arenaClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { saveHighScore } from '../../services/vocabularyService';
import { playComboSfx, playSfx, playWordPronunciation } from '../../services/audioService';
import type { GameSessionResult } from '../../types/game.types';
import type { DifficultyTier, ScoreBreakdown, WordCrushBoardState } from '../../arena/types';

interface WordCrushSoloGameProps {
  levelId: string;
  difficultyTier?: DifficultyTier;
  onBack: () => void;
  onArenaComplete?: (breakdown: ScoreBreakdown) => void;
}

export const WordCrushSoloGame: React.FC<WordCrushSoloGameProps> = ({
  levelId,
  difficultyTier = 2,
  onBack,
  onArenaComplete,
}) => {
  const { lang, tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const userRef = useRef(user);
  userRef.current = user;
  const userKey = `${user?.email ?? ''}|${user?.id ?? ''}|${user?.code ?? ''}`;

  const cfg = getDifficultyConfig(difficultyTier);
  const [flashTrack, setFlashTrack] = useState<FlashcardLevelId>(() =>
    mapLevelIdToFlashcardTrack(levelId)
  );
  const [flashcards, setFlashcards] = useState<SmartFlashcardItem[]>([]);

  const [board, setBoard] = useState<WordCrushBoardState | null>(null);
  const [isBoardLoading, setIsBoardLoading] = useState(true);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [wordsCrushed, setWordsCrushed] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [hearts, setHearts] = useState<number>(cfg.maxLives ?? 3);
  const [secondsLeft, setSecondsLeft] = useState<number>(cfg.timeLimitSec);
  const [flashHint, setFlashHint] = useState<{ ok: boolean; text: string } | null>(null);
  const { mood: mascotMood, triggerMood, resetMood } = useMascotMood('idle');
  const [result, setResult] = useState<GameSessionResult | null>(null);
  const [arenaBreakdown, setArenaBreakdown] = useState<ScoreBreakdown | null>(null);

  const finishedRef = useRef(false);
  const arenaSessionIdRef = useRef<string | null>(null);
  const arenaSessionPromiseRef = useRef<Promise<string | null> | null>(null);
  const arenaSessionTokenRef = useRef(0);
  const flashcardsRef = useRef<SmartFlashcardItem[]>([]);
  const statsRef = useRef({ score: 0, words: 0, attempts: 0, bestCombo: 0, startMs: Date.now() });

  flashcardsRef.current = flashcards;

  useEffect(() => {
    statsRef.current.score = score;
    statsRef.current.words = wordsCrushed;
    statsRef.current.attempts = attempts;
    statsRef.current.bestCombo = bestCombo;
  }, [score, wordsCrushed, attempts, bestCombo]);

  useEffect(() => {
    let cancelled = false;
    const tierCfg = getDifficultyConfig(difficultyTier);
    setIsBoardLoading(true);
    setBoard(null);

    loadSmartWordCrushFlashcards(flashTrack, userRef.current).then(async (cards) => {
      if (cancelled) return;
      setFlashcards(cards);
      flashcardsRef.current = cards;
      const asyncBoard = await generateWordCrushBoardAsync({
        seed: Date.now(),
        difficulty: difficultyTier,
        levelId: flashTrack,
        targetCount: 6,
        flashcards: cards,
      });
      if (!cancelled) {
        finishedRef.current = false;
        statsRef.current = { score: 0, words: 0, attempts: 0, bestCombo: 0, startMs: Date.now() };
        setScore(0);
        setCombo(0);
        setBestCombo(0);
        setWordsCrushed(0);
        setAttempts(0);
        setHearts(tierCfg.maxLives ?? 3);
        setSecondsLeft(tierCfg.timeLimitSec);
        setFlashHint(null);
        setResult(null);
        setArenaBreakdown(null);
        resetMood();
        setBoard(asyncBoard);
        setIsBoardLoading(false);
        arenaSessionIdRef.current = null;
        const token = ++arenaSessionTokenRef.current;
        const p = startSoloArenaSession({
          mode: 'wordcrush-solo',
          difficulty: difficultyTier,
          levelId: flashTrack,
        })
          .then((sid) => {
            if (!cancelled && arenaSessionTokenRef.current === token) {
              arenaSessionIdRef.current = sid;
            }
            return sid;
          })
          .catch(() => null);
        arenaSessionPromiseRef.current = p;
      }
    }).catch(() => {
      if (!cancelled) {
        setIsBoardLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [flashTrack, difficultyTier, userKey, resetMood]);

  const finishGame = useCallback(async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const s = statsRef.current;
    const totalQ = Math.max(1, s.attempts);
    const accuracy = Math.min(100, Math.round((s.words / totalQ) * 100));
    const timeSpentSeconds = Math.max(1, Math.round((Date.now() - s.startMs) / 1000));
    const stars: 1 | 2 | 3 = accuracy >= 85 && s.words >= 6 ? 3 : accuracy >= 60 ? 2 : 1;
    const isNewRecord = saveHighScore('wordcrush-solo', flashTrack, s.score);

    playSfx(stars >= 2 ? 'win' : 'gameover');
    setResult({
      modeId: 'wordcrush-solo',
      levelId: flashTrack,
      score: s.score,
      stars,
      correctCount: s.words,
      totalQuestions: totalQ,
      accuracy,
      timeSpentSeconds,
      streakBest: s.bestCombo,
      isNewRecord,
    });

    try {
      const recorded = await recordSoloArenaSession({
        mode: 'wordcrush-solo',
        difficulty: difficultyTier,
        levelId: flashTrack,
        rawScore: s.score,
        accuracy,
        bestCombo: s.bestCombo,
        correctCount: s.words,
        durationMs: timeSpentSeconds * 1000,
        sessionId: arenaSessionIdRef.current,
        startPromise: arenaSessionPromiseRef.current,
        user: userRef.current
          ? {
              email: userRef.current.email,
              name: userRef.current.name,
              classCode: userRef.current.classCode,
            }
          : undefined,
      });
      setArenaBreakdown(recorded.breakdown);
      onArenaComplete?.(recorded.breakdown);
    } catch {
      // keep local result visible if background score recording fails
    }
  }, [difficultyTier, flashTrack, onArenaComplete]);

  const initGame = useCallback(async () => {
    finishedRef.current = false;
    statsRef.current = { score: 0, words: 0, attempts: 0, bestCombo: 0, startMs: Date.now() };
    setScore(0);
    setCombo(0);
    setBestCombo(0);
    setWordsCrushed(0);
    setAttempts(0);
    setHearts(cfg.maxLives ?? 3);
    setSecondsLeft(cfg.timeLimitSec);
    setFlashHint(null);
    resetMood();
    setResult(null);
    setArenaBreakdown(null);
    arenaSessionIdRef.current = null;
    const token = ++arenaSessionTokenRef.current;
    startSoloArenaSession({
      mode: 'wordcrush-solo',
      difficulty: difficultyTier,
      levelId: flashTrack,
    })
      .then((sid) => {
        if (arenaSessionTokenRef.current === token) {
          arenaSessionIdRef.current = sid;
        }
      })
      .catch(() => null);

    if (flashcardsRef.current.length > 0) {
      setBoard(
        createWordCrushBoard({
          seed: Date.now(),
          difficulty: difficultyTier,
          levelId: flashTrack,
          targetCount: 6,
          flashcards: flashcardsRef.current,
        })
      );
      setIsBoardLoading(false);
      return;
    }

    setIsBoardLoading(true);
    setBoard(null);
    try {
      const cards = await loadSmartWordCrushFlashcards(flashTrack, userRef.current);
      setFlashcards(cards);
      flashcardsRef.current = cards;
      const asyncBoard = await generateWordCrushBoardAsync({
        seed: Date.now(),
        difficulty: difficultyTier,
        levelId: flashTrack,
        targetCount: 6,
        flashcards: cards,
      });
      setBoard(asyncBoard);
    } catch {
      // keep UI out of loading state on transient chunk/network errors
    } finally {
      setIsBoardLoading(false);
    }
  }, [cfg.maxLives, cfg.timeLimitSec, difficultyTier, flashTrack, resetMood]);

  useEffect(() => {
    if (result || !board || isBoardLoading) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          finishGame();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [result, board, isBoardLoading, finishGame]);

  const activeTrackMeta = useMemo(
    () => FLASHCARD_LEVELS.find((l) => l.id === flashTrack),
    [flashTrack]
  );

  const handleSubmitPath = (path: Array<{ row: number; col: number }>) => {
    if (result || !board || isBoardLoading) return;
    const nextCombo = combo + 1;
    const res = applyCrushMove(board, path, nextCombo, flashcardsRef.current);
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);

    if (res.matchedTarget) {
      const nextWords = wordsCrushed + 1;
      const nextScore = Math.max(0, score + res.pointsEarned - (res.bombExploded ? 40 : 0));
      setWordsCrushed(nextWords);
      setCombo(nextCombo);
      setBestCombo((b) => Math.max(b, nextCombo));
      setScore(nextScore);
      setBoard(res.nextBoard);
      playComboSfx(nextCombo);
      playWordPronunciation(res.matchedTarget.hanzi, res.matchedTarget.audioUrl);
      if (res.matchedTarget.isWeakSrs) {
        recordGameWordMastery(userRef.current, res.matchedTarget.id);
      }
      const wordMeaning =
        lang === 'en'
          ? res.matchedTarget.meaningEn || res.matchedTarget.meaning
          : res.matchedTarget.meaning;
      setFlashHint({
        ok: true,
        text: `+${res.pointsEarned}${tr('đ', ' pts')} · ${res.matchedTarget.pinyin} (${wordMeaning})`,
      });
      triggerMood(nextCombo >= 2 ? 'combo' : 'cheer', 1100);
      if (res.bombExploded && cfg.maxLives !== null) {
        setHearts((h) => {
          const nh = h - 1;
          if (nh <= 0) finishGame();
          return nh;
        });
      }
    } else {
      setCombo(0);
      playSfx('err');
      triggerMood('oops', 900);
      setFlashHint({ ok: false, text: tr('Chưa khớp từ Pinyin nào!', 'No Pinyin word matched!') });
      if (cfg.maxLives !== null) {
        setHearts((h) => {
          const nh = h - 1;
          if (nh <= 0) finishGame();
          return nh;
        });
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="space-y-1.5">
        <GameHeaderHud
          modeId="wordcrush-solo"
          title={`WordCrush Pinyin · ${getLocalizedTierName(cfg.tier, lang, cfg.nameVi)}`}
          levelLabel={
            lang === 'en'
              ? activeTrackMeta?.labelEn || 'Flashcards'
              : activeTrackMeta?.labelVi || 'Kho ảnh'
          }
          score={score}
          timerSeconds={secondsLeft}
          hearts={cfg.maxLives !== null ? hearts : undefined}
          maxHearts={cfg.maxLives ?? undefined}
          waveText={`${wordsCrushed} ${tr('từ', 'words')}`}
          onBack={onBack}
          onRestart={initGame}
        />

        {/* Compact Single-Row Flashcard Track Selector (Lộ 1 - Lộ 7) */}
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-2 rounded-xl border border-[#CFA355]/45 bg-[#FFFDF8] px-2.5 py-1.5 shadow-2xs">
          <span className="shrink-0 text-[11px] font-extrabold text-stone-700">
            {tr('Chủ đề:', 'Topic:')}
          </span>
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
            {FLASHCARD_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                data-testid={`wc-solo-track-${lvl.id}`}
                onClick={() => setFlashTrack(lvl.id)}
                className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition-all sm:px-2.5 sm:py-1 ${
                  flashTrack === lvl.id
                    ? 'bg-[#0E5A6D] text-white shadow-2xs'
                    : 'border border-stone-200 bg-white text-stone-700 hover:bg-sky-50'
                }`}
              >
                {lang === 'en' ? lvl.labelEn : lvl.labelVi}{' '}
                <span className="hidden sm:inline">({lvl.count})</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {board && !isBoardLoading ? (
        <WordCrushBoard
          board={board}
          combo={combo}
          disabled={Boolean(result)}
          onSubmitPath={handleSubmitPath}
          flashHint={flashHint}
        />
      ) : (
        <div
          data-testid="wordcrush-board-skeleton"
          aria-busy="true"
          aria-label={tr('Đang chuẩn bị bảng chữ WordCrush Pinyin', 'Preparing WordCrush Pinyin board')}
          className="mx-auto flex w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#0F5E72] bg-gradient-to-b from-[#0D5668] via-[#0B4959] to-[#083A48] shadow-[0_12px_32px_rgba(8,56,70,0.38)]"
        >
          <div className="border-b-4 border-[#06323F] bg-[#FFFDF8] px-3 py-3 sm:px-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="h-4 w-36 animate-pulse rounded-full bg-stone-200" />
              <div className="h-5 w-28 animate-pulse rounded-full bg-amber-100" />
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex flex-col items-center rounded-2xl border border-[#E6D5B8] bg-[#FFFDF8] p-1.5"
                >
                  <div className="h-20 w-full animate-pulse rounded-xl bg-stone-200/80 sm:h-24" />
                  <div className="mt-1.5 h-3 w-14 animate-pulse rounded-full bg-stone-200" />
                  <div className="mt-1 h-2.5 w-10 animate-pulse rounded-full bg-stone-100" />
                </div>
              ))}
            </div>
          </div>
          <div className="px-3 pt-2.5 sm:px-4">
            <div className="h-9 w-full animate-pulse rounded-2xl bg-white/10" />
          </div>
          <div className="p-3 sm:p-4">
            <div className="mx-auto aspect-square w-full max-w-[440px] animate-pulse rounded-2xl border border-cyan-300/25 bg-[#0A4150]/85" />
          </div>
        </div>
      )}

      <MascotCheerDuo
        left="panda"
        right="rabbit"
        mood={result ? 'victory' : mascotMood}
        combo={combo}
        compact
        variant="teal"
        className="mx-auto w-full max-w-2xl"
      />

      {result && (
        <GameResultModal
          result={result}
          arenaBreakdown={arenaBreakdown}
          onReplay={initGame}
          onBackToLobby={onBack}
        />
      )}
    </div>
  );
};
