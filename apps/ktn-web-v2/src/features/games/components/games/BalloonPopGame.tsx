import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Volume2, Sparkles, Pause, Play, Flame } from 'lucide-react';
import { GameHeaderHud } from '../common/GameHeaderHud';
import { GameResultModal } from '../common/GameResultModal';
import {
  getRandomWordsForGame,
  getWordsForLevel,
  markWordSeenInLevel,
  avoidSeamRepeat,
  getDistractorWords,
  getWordDisplayMeaning,
  shuffleArray,
  saveHighScore,
  getLocalizedGameLevelById,
} from '../../services/vocabularyService';
import { useI18n } from '@/i18n';
import { playSfx, playComboSfx, speakChinese } from '../../services/audioService';
import { STAGE_BALLOON_BG_IMG } from '../../assets/stageArtAssets';
import { MascotCheerDuo, type MascotMood } from '../common/CheeringMascotRig';
import { getDifficultyConfig, selectTieredDistractors } from '../../arena/difficultyEngine';
import { recordSoloArenaSession, startSoloArenaSession } from '../../arena/arenaClient';
import { useAuthStore } from '@/stores/useAuthStore';
import type { GameWord, GameSessionResult } from '../../types/game.types';
import type { DifficultyTier, ScoreBreakdown } from '../../arena/types';

interface BalloonTheme {
  body: string;
  knot: string;
  burstRing: string;
  shardColor: string;
  glowClass: string;
  swagColor: string;
  textShadowClass: string;
}

interface BalloonItem {
  id: string;
  text: string;
  word?: GameWord;
  isCorrect: boolean;
  theme: BalloonTheme;
  isPopping: boolean;
  popType: 'correct' | 'wrong' | null;
  earnedPoints?: number;
  laneIndex: number; // 0..3 corresponding to LANES_X_PERCENT
  yPercent: number; // Vertical position (% of balloon-stage height; decreases as balloon rises)
  swayPhase: number;
}

interface BalloonPopGameProps {
  levelId: string;
  difficultyTier?: DifficultyTier;
  onBack: () => void;
  onArenaComplete?: (breakdown: ScoreBreakdown) => void;
}

interface ShardVector {
  tx: string;
  ty: string;
  rot: string;
  sizeClass: string;
}

const LANES_X_PERCENT = [18, 39, 61, 82] as const;

// Non-adjacent lane launch orders so consecutive rising balloons stay horizontally separated
const LANE_PATTERNS: readonly [number, number, number, number][] = [
  [1, 3, 0, 2],
  [2, 0, 3, 1],
  [0, 2, 1, 3],
  [3, 1, 2, 0],
];

const INITIAL_Y_START = 100;
const STAGGER_Y_GAP = 32;
const SPEED_PERCENT_PER_SEC = 20;
const TOP_EXIT_Y = -22;
const RESPAWN_MIN_Y = 108;

// 8 fixed radial vectors (0°, 45°, ..., 315°) for crisp latex shard burst on pop
const POP_SHARD_VECTORS: readonly ShardVector[] = [
  { tx: '40px', ty: '0px', rot: '24deg', sizeClass: 'h-2.5 w-3.5' },
  { tx: '29px', ty: '29px', rot: '68deg', sizeClass: 'h-2 w-3' },
  { tx: '0px', ty: '40px', rot: '112deg', sizeClass: 'h-2.5 w-3.5' },
  { tx: '-29px', ty: '29px', rot: '154deg', sizeClass: 'h-2 w-3' },
  { tx: '-40px', ty: '0px', rot: '-24deg', sizeClass: 'h-2.5 w-3.5' },
  { tx: '-29px', ty: '-29px', rot: '-68deg', sizeClass: 'h-2 w-3' },
  { tx: '0px', ty: '-40px', rot: '-112deg', sizeClass: 'h-2.5 w-3.5' },
  { tx: '29px', ty: '-29px', rot: '-154deg', sizeClass: 'h-2 w-3' },
];

function getBalloonTextSizeClass(text: string): string {
  const len = text.trim().length;
  if (len <= 14) return 'text-[11px] sm:text-[13px]';
  if (len <= 22) return 'text-[10px] sm:text-[12px]';
  return 'text-[9.5px] sm:text-[11px]';
}

const BALLOON_THEMES: BalloonTheme[] = [
  {
    body: 'from-rose-400 via-rose-500 to-rose-700 border-rose-200/90 text-white shadow-[inset_-8px_-12px_18px_rgba(0,0,0,0.22),inset_5px_7px_14px_rgba(255,255,255,0.45),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-400 border-amber-700',
    burstRing: 'border-rose-400 bg-rose-200/50',
    shardColor: '#F43F5E',
    glowClass: 'bg-rose-400/35',
    swagColor: '#BE123C',
    textShadowClass: 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.32)]',
  },
  {
    body: 'from-amber-300 via-amber-400 to-amber-500 border-amber-100/95 text-amber-950 shadow-[inset_-8px_-12px_18px_rgba(120,53,15,0.22),inset_5px_7px_14px_rgba(255,255,255,0.52),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-500 border-amber-700',
    burstRing: 'border-amber-400 bg-amber-200/50',
    shardColor: '#F59E0B',
    glowClass: 'bg-amber-300/40',
    swagColor: '#B45309',
    textShadowClass: '',
  },
  {
    body: 'from-sky-400 via-sky-500 to-sky-700 border-sky-200/90 text-white shadow-[inset_-8px_-12px_18px_rgba(0,0,0,0.22),inset_5px_7px_14px_rgba(255,255,255,0.45),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-400 border-amber-700',
    burstRing: 'border-sky-400 bg-sky-200/50',
    shardColor: '#0EA5E9',
    glowClass: 'bg-sky-400/35',
    swagColor: '#0369A1',
    textShadowClass: 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.32)]',
  },
  {
    body: 'from-emerald-400 via-emerald-500 to-emerald-700 border-emerald-200/90 text-white shadow-[inset_-8px_-12px_18px_rgba(0,0,0,0.22),inset_5px_7px_14px_rgba(255,255,255,0.45),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-400 border-amber-700',
    burstRing: 'border-emerald-400 bg-emerald-200/50',
    shardColor: '#10B981',
    glowClass: 'bg-emerald-400/35',
    swagColor: '#047857',
    textShadowClass: 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.32)]',
  },
  {
    body: 'from-violet-400 via-purple-500 to-purple-700 border-purple-200/90 text-white shadow-[inset_-8px_-12px_18px_rgba(0,0,0,0.22),inset_5px_7px_14px_rgba(255,255,255,0.45),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-400 border-amber-700',
    burstRing: 'border-purple-400 bg-purple-200/50',
    shardColor: '#A855F7',
    glowClass: 'bg-purple-400/35',
    swagColor: '#6D28D9',
    textShadowClass: 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.32)]',
  },
  {
    body: 'from-pink-400 via-pink-500 to-rose-600 border-pink-200/90 text-white shadow-[inset_-8px_-12px_18px_rgba(0,0,0,0.22),inset_5px_7px_14px_rgba(255,255,255,0.45),0_8px_16px_rgba(30,15,5,0.18)]',
    knot: 'bg-amber-400 border-amber-700',
    burstRing: 'border-pink-400 bg-pink-200/50',
    shardColor: '#EC4899',
    glowClass: 'bg-pink-400/35',
    swagColor: '#BE185D',
    textShadowClass: 'drop-shadow-[0_1px_1px_rgba(0,0,0,0.32)]',
  },
];

const BalloonSkyScenery = React.memo(function BalloonSkyScenery() {
  return (
    <>
      {/* Layer 1: Painted Guilin Sky, Karst Peaks, Pagoda, Meadow & Blossoms */}
      <img
        src={STAGE_BALLOON_BG_IMG}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />

      {/* Layer 1b SVG: Soft Animated Morning Sunbeams & Silk Cloud Wisps */}
      <svg
        viewBox="0 0 800 140"
        preserveAspectRatio="xMidYMin slice"
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-20 w-full select-none sm:h-28"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="guilin-sunbeam" x1="0.8" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#FEF3C7" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Warm morning sunbeams fanning subtly from top-right */}
        <polygon points="620,0 740,0 560,140 440,140" fill="url(#guilin-sunbeam)" />
        <polygon points="665,0 785,0 695,140 595,140" fill="url(#guilin-sunbeam)" opacity="0.7" />

        {/* Soft silk cloud wisps drifting on GPU compositor */}
        <g className="animate-sky-cloud" opacity="0.62" style={{ animationDuration: '14s' }}>
          <path
            d="M110 46 Q142 30 184 36 Q216 26 244 42 Q266 44 268 52 Q210 54 110 52 Z"
            fill="#FFFFFF"
          />
          <path
            d="M126 58 Q186 54 250 58"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
        <g
          className="animate-sky-cloud"
          opacity="0.5"
          style={{ animationDuration: '18s', animationDelay: '-5s' }}
        >
          <path
            d="M474 70 Q502 58 534 62 Q558 54 580 65 Q598 67 600 73 Q534 74 474 73 Z"
            fill="#FFFFFF"
          />
        </g>
        <g
          className="animate-sky-cloud"
          opacity="0.4"
          style={{ animationDuration: '21s', animationDelay: '-9s' }}
        >
          <path
            d="M312 34 Q336 22 362 27 Q382 19 402 30 Q416 32 418 37 Q364 38 312 37 Z"
            fill="#FFFFFF"
          />
        </g>
      </svg>

      {/* Layer 2 SVG: Foreground Crisp Painted Grass & Bamboo Blade Silhouette Masking Bottom Spawn */}
      <svg
        viewBox="0 0 800 72"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-8 w-full select-none sm:h-10"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="foreground-grass-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#15803D" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#064E3B" stopOpacity="0.96" />
          </linearGradient>
        </defs>
        <path
          d="M0 72 L0 44 Q24 26 42 46 Q68 20 88 45 Q118 28 142 48 Q184 26 218 46 Q254 22 288 46 Q332 30 374 47 Q414 22 456 46 Q498 28 538 45 Q578 20 618 46 Q664 26 704 45 Q748 18 784 42 L800 36 L800 72 Z"
          fill="url(#foreground-grass-grad)"
        />
        {/* Bamboo blade accents at left & right edges */}
        <path d="M24 72 Q36 38 66 20 Q50 48 40 72 Z" fill="#166534" />
        <path d="M46 72 Q62 42 94 28 Q74 52 60 72 Z" fill="#15803D" opacity="0.9" />
        <path d="M746 72 Q728 40 696 22 Q718 48 730 72 Z" fill="#166534" />
        <path d="M768 72 Q756 44 732 26 Q748 52 756 72 Z" fill="#15803D" opacity="0.9" />
      </svg>
    </>
  );
});

export const BalloonPopGame: React.FC<BalloonPopGameProps> = ({
  levelId,
  difficultyTier,
  onBack,
  onArenaComplete,
}) => {
  const effectiveTier: DifficultyTier = difficultyTier ?? 1;
  const user = useAuthStore((s) => s.user);
  const tierCfg = getDifficultyConfig(effectiveTier);
  const speedScale = difficultyTier ? tierCfg.baseSpeedFactor : 1.0;
  const { lang, isEn, tr } = useI18n();
  const langRef = useRef(lang);
  langRef.current = lang;
  const levelDef = useMemo(() => getLocalizedGameLevelById(levelId, lang), [levelId, lang]);
  const [currentWord, setCurrentWord] = useState<GameWord | null>(null);
  const [balloons, setBalloons] = useState<BalloonItem[]>([]);
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [round, setRound] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle');
  const [result, setResult] = useState<GameSessionResult | null>(null);
  const [arenaBreakdown, setArenaBreakdown] = useState<ScoreBreakdown | null>(null);
  const arenaRecordedRef = useRef(false);
  const arenaSessionIdRef = useRef<string | null>(null);
  const arenaSessionTokenRef = useRef(0);

  useEffect(() => {
    if (!result) {
      arenaRecordedRef.current = false;
      setArenaBreakdown(null);
      return;
    }
    if (arenaRecordedRef.current) return;
    arenaRecordedRef.current = true;
    recordSoloArenaSession({
      mode: 'balloon-pop',
      difficulty: effectiveTier,
      levelId,
      rawScore: result.score,
      accuracy: result.accuracy,
      bestCombo: result.streakBest || 0,
      correctCount: result.correctCount,
      durationMs: result.timeSpentSeconds * 1000,
      sessionId: arenaSessionIdRef.current,
      user: user ? { email: user.email, name: user.name, classCode: user.classCode } : undefined,
    }).then((res) => {
      setArenaBreakdown(res.breakdown);
      onArenaComplete?.(res.breakdown);
    }).catch(() => null);
  }, [result, effectiveTier, levelId, onArenaComplete, user]);

  const TOTAL_ROUNDS = 10;
  const wordsPoolRef = useRef<GameWord[]>([]);
  const poolIdxRef = useRef<number>(0);
  const isRoundTransitioningRef = useRef<boolean>(false);
  const balloonsRef = useRef<BalloonItem[]>([]);
  const roundRef = useRef<number>(1);
  const heartsRef = useRef<number>(3);
  const scoreRef = useRef<number>(0);
  const correctCountRef = useRef<number>(0);
  const streakRef = useRef<number>(0);
  const bestStreakRef = useRef<number>(0);
  const wrongTapsRef = useRef<number>(0);
  const startTimeRef = useRef<number>(Date.now());
  const poppedIdsRef = useRef<Set<string>>(new Set());
  const timeoutsRef = useRef<NodeJS.Timeout[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const lastTickTimeRef = useRef<number>(Date.now());
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageHeightRef = useRef<number>(0);
  const reducedMotionRef = useRef<boolean>(false);
  const balloonElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const balloonInnerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const balloonTasselRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const seenWordIdsRef = useRef<Set<string>>(new Set());
  const seenLevelRef = useRef<string>(levelId);
  const lastTargetIdRef = useRef<string | null>(null);
  const lastLanePatternIdxRef = useRef<number>(-1);

  const safeTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  const setupRound = useCallback(() => {
    isRoundTransitioningRef.current = false;
    poppedIdsRef.current.clear();
    if (seenLevelRef.current !== levelId) {
      seenWordIdsRef.current.clear();
      seenLevelRef.current = levelId;
      lastTargetIdRef.current = null;
    }
    if (wordsPoolRef.current.length === 0 || poolIdxRef.current >= wordsPoolRef.current.length) {
      const batch = getRandomWordsForGame(
        levelId,
        TOTAL_ROUNDS,
        Array.from(seenWordIdsRef.current),
        langRef.current
      );
      wordsPoolRef.current = avoidSeamRepeat(batch, lastTargetIdRef.current);
      poolIdxRef.current = 0;
    }

    const target = wordsPoolRef.current[poolIdxRef.current];
    poolIdxRef.current++;

    if (!target) return;

    markWordSeenInLevel(seenWordIdsRef.current, target.id, getWordsForLevel(levelId).length);
    lastTargetIdRef.current = target.id;
    setCurrentWord(target);
    speakChinese(target.hanzi);

    // Pick 3 distractors -> 4 balloons rising sequentially from bottom to top
    const activeLang = langRef.current;
    const distractors =
      effectiveTier >= 3
        ? selectTieredDistractors(target, 3, effectiveTier, levelId)
        : getDistractorWords(target, 3, levelId, activeLang);
    const rawOptions = [
      { text: getWordDisplayMeaning(target, activeLang), word: target, isCorrect: true },
      ...distractors.map((distWord) => ({
        text: getWordDisplayMeaning(distWord, activeLang),
        word: distWord,
        isCorrect: false,
      })),
    ];

    const shuffled = shuffleArray(rawOptions);
    let patternIdx = Math.floor(Math.random() * LANE_PATTERNS.length);
    if (LANE_PATTERNS.length > 1 && patternIdx === lastLanePatternIdxRef.current) {
      patternIdx =
        (patternIdx + 1 + Math.floor(Math.random() * (LANE_PATTERNS.length - 1))) %
        LANE_PATTERNS.length;
    }
    lastLanePatternIdxRef.current = patternIdx;
    const laneOrder = LANE_PATTERNS[patternIdx];
    const roundThemes = shuffleArray(BALLOON_THEMES);

    const items: BalloonItem[] = shuffled.map((opt, idx) => ({
      id: `balloon_r${roundRef.current}_${idx}_${Date.now()}`,
      text: opt.text,
      word: opt.word,
      isCorrect: opt.isCorrect,
      theme: roundThemes[idx % roundThemes.length],
      isPopping: false,
      popType: null,
      laneIndex: laneOrder[idx],
      yPercent: INITIAL_Y_START + idx * STAGGER_Y_GAP,
      swayPhase: idx * 1.4,
    }));

    balloonsRef.current = items;
    setBalloons(items);
    lastTickTimeRef.current = Date.now();
  }, [levelId]);

  const initGame = useCallback(() => {
    clearAllTimeouts();
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (seenLevelRef.current !== levelId) {
      seenWordIdsRef.current.clear();
      seenLevelRef.current = levelId;
      lastTargetIdRef.current = null;
    }
    const initialBatch = getRandomWordsForGame(
      levelId,
      TOTAL_ROUNDS,
      Array.from(seenWordIdsRef.current),
      langRef.current
    );
    wordsPoolRef.current = avoidSeamRepeat(initialBatch, lastTargetIdRef.current);
    poolIdxRef.current = 0;
    roundRef.current = 1;
    heartsRef.current = 3;
    scoreRef.current = 0;
    correctCountRef.current = 0;
    streakRef.current = 0;
    bestStreakRef.current = 0;
    wrongTapsRef.current = 0;
    startTimeRef.current = Date.now();
    poppedIdsRef.current.clear();
    setHearts(3);
    setScore(0);
    setStreak(0);
    setRound(1);
    setIsPaused(false);
    setResult(null);
    arenaRecordedRef.current = false;
    arenaSessionIdRef.current = null;
    const token = ++arenaSessionTokenRef.current;
    startSoloArenaSession({
      mode: 'balloon-pop',
      difficulty: effectiveTier,
      levelId,
    }).then((sid) => {
      if (arenaSessionTokenRef.current === token) {
        arenaSessionIdRef.current = sid;
      }
    }).catch(() => null);
    setupRound();
  }, [levelId, effectiveTier, setupRound, clearAllTimeouts]);

  useEffect(() => {
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let cleanupMq: (() => void) | undefined;
    if (mq) {
      reducedMotionRef.current = mq.matches;
      const onMqChange = (e: MediaQueryListEvent) => {
        reducedMotionRef.current = e.matches;
      };
      mq.addEventListener?.('change', onMqChange);
      cleanupMq = () => mq.removeEventListener?.('change', onMqChange);
    }

    const syncStageHeight = () => {
      const heightPx = stageRef.current?.clientHeight || 0;
      stageHeightRef.current = heightPx;
      if (heightPx > 0) {
        balloonsRef.current.forEach((b) => {
          const el = balloonElsRef.current.get(b.id);
          if (el) {
            if (el.style.top !== '0px') {
              el.style.top = '0px';
            }
            const yPx = (b.yPercent / 100) * heightPx;
            el.style.transform = `translate3d(-50%, calc(${yPx.toFixed(2)}px - 50%), 0)`;
          }
        });
      }
    };

    syncStageHeight();
    const ro =
      typeof ResizeObserver !== 'undefined' && stageRef.current
        ? new ResizeObserver(syncStageHeight)
        : null;
    if (ro && stageRef.current) {
      ro.observe(stageRef.current);
    }

    return () => {
      cleanupMq?.();
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    initGame();
    return () => {
      clearAllTimeouts();
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [initGame, clearAllTimeouts]);

  // Continuous bottom-to-top sequential flight loop via GPU-composited translate3d
  useEffect(() => {
    if (isPaused || result) return;

    let cancelled = false;
    lastTickTimeRef.current = Date.now();

    const tick = () => {
      if (cancelled) return;

      const now = Date.now();
      if (typeof document !== 'undefined' && document.hidden) {
        lastTickTimeRef.current = now;
        animationFrameRef.current = requestAnimationFrame(tick);
        return;
      }
      // Clamp deltaSec so tab switching or pausing never teleports balloons past the sky
      const deltaSec = Math.min(0.05, Math.max(0, (now - lastTickTimeRef.current) / 1000));
      lastTickTimeRef.current = now;

      if (!isRoundTransitioningRef.current && deltaSec > 0) {
        const moved = balloonsRef.current.map((b) => {
          if (b.isPopping) return b;
          return {
            ...b,
            yPercent: b.yPercent - SPEED_PERCENT_PER_SEC * speedScale * deltaSec,
          };
        });

        const hasExitedTop = moved.some((b) => !b.isPopping && b.yPercent <= TOP_EXIT_Y);
        let nextBalloons = moved;

        if (hasExitedTop) {
          // Re-queue balloons that floated past the top back to the bottom tail in order
          let maxY = Math.max(
            RESPAWN_MIN_Y - STAGGER_Y_GAP,
            ...moved
              .filter((item) => !item.isPopping && item.yPercent > TOP_EXIT_Y)
              .map((item) => item.yPercent)
          );
          nextBalloons = moved.map((item) => {
            if (item.isPopping || item.yPercent > TOP_EXIT_Y) return item;
            const nextY = Math.max(RESPAWN_MIN_Y, maxY + STAGGER_Y_GAP);
            maxY = nextY;
            return { ...item, yPercent: nextY };
          });
        }

        balloonsRef.current = nextBalloons;
        if (hasExitedTop) {
          setBalloons(nextBalloons);
        }

        const heightPx = stageHeightRef.current || stageRef.current?.clientHeight || 0;
        if (heightPx > 0) stageHeightRef.current = heightPx;

        for (let i = 0; i < nextBalloons.length; i++) {
          const b = nextBalloons[i];
          const el = balloonElsRef.current.get(b.id);
          if (el) {
            if (heightPx > 0) {
              if (el.style.top !== '0px') {
                el.style.top = '0px';
              }
              const yPx = (b.yPercent / 100) * heightPx;
              el.style.transform = `translate3d(-50%, calc(${yPx.toFixed(2)}px - 50%), 0)`;
            } else {
              // JSDOM test environment fallback where clientHeight === 0
              el.style.top = `${b.yPercent}%`;
              el.style.transform = 'translate3d(-50%, -50%, 0)';
            }
          }

          const inner = balloonInnerRefs.current.get(b.id);
          const tassel = balloonTasselRefs.current.get(b.id);
          if (reducedMotionRef.current) {
            if (inner) inner.style.transform = 'translate3d(0px, 0, 0)';
            if (tassel) tassel.style.transform = 'rotate(0deg)';
          } else {
            // 60fps procedural sway, organic squash-stretch & rigging tilt
            const phase = b.swayPhase + b.yPercent * 0.065;
            const swayPx = Math.sin(phase) * 9.5;
            const tiltDeg = Math.cos(phase) * 4.6;
            const breathX = 1 + Math.sin(phase * 1.4) * 0.025;
            const breathY = 1 - Math.sin(phase * 1.4) * 0.025;
            if (inner) {
              inner.style.transform = `translate3d(${swayPx.toFixed(1)}px, 0, 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${breathX.toFixed(3)}, ${breathY.toFixed(3)})`;
            }
            if (tassel) {
              tassel.style.transform = `rotate(${(-tiltDeg * 1.4).toFixed(1)}deg)`;
            }
          }
        }
      }

      if (!cancelled) {
        animationFrameRef.current = requestAnimationFrame(tick);
      }
    };

    animationFrameRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isPaused, result, speedScale]);

  const handlePopBalloon = (balloon: BalloonItem) => {
    if (
      isPaused ||
      result ||
      balloon.isPopping ||
      isRoundTransitioningRef.current ||
      poppedIdsRef.current.has(balloon.id)
    ) {
      return;
    }

    poppedIdsRef.current.add(balloon.id);

    if (balloon.isCorrect) {
      // Pop correct balloon! Lock against additional taps during round transition
      isRoundTransitioningRef.current = true;
      if (currentWord) speakChinese(currentWord.hanzi);

      const nextStreak = streakRef.current + 1;
      streakRef.current = nextStreak;
      bestStreakRef.current = Math.max(bestStreakRef.current, nextStreak);
      setStreak(nextStreak);
      setMascotMood(nextStreak >= 2 ? 'combo' : 'cheer');
      safeTimeout(() => setMascotMood('idle'), 900);

      // Strict first-hit invariant: streak 1 -> 100, streak >= 2 -> 125, 150, 175...
      const earned = nextStreak === 1 ? 100 : 100 + (nextStreak - 1) * 25;
      if (nextStreak >= 2) {
        playComboSfx(nextStreak);
      } else {
        playSfx('pop');
      }

      const updated = balloonsRef.current.map((b) =>
        b.id === balloon.id
          ? { ...b, isPopping: true, popType: 'correct' as const, earnedPoints: earned }
          : b
      );
      balloonsRef.current = updated;
      setBalloons(updated);

      const nextCorrect = correctCountRef.current + 1;
      const nextScore = scoreRef.current + earned;
      correctCountRef.current = nextCorrect;
      scoreRef.current = nextScore;
      setScore(nextScore);

      if (roundRef.current >= TOTAL_ROUNDS) {
        // Complete game
        safeTimeout(() => {
          playSfx('win');
          const isNew = saveHighScore('balloon-pop', levelId, nextScore);
          const duration = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
          const currentHearts = heartsRef.current;
          const stars: 1 | 2 | 3 = currentHearts === 3 ? 3 : currentHearts === 2 ? 2 : 1;

          setResult({
            modeId: 'balloon-pop',
            levelId,
            score: nextScore,
            stars,
            correctCount: nextCorrect,
            totalQuestions: TOTAL_ROUNDS,
            accuracy: Math.round(
              (nextCorrect / Math.max(1, nextCorrect + wrongTapsRef.current)) * 100
            ),
            timeSpentSeconds: duration,
            streakBest: bestStreakRef.current,
            isNewRecord: isNew,
          });
        }, 500);
      } else {
        // Advance round after brief pop animation
        safeTimeout(() => {
          const nextR = roundRef.current + 1;
          roundRef.current = nextR;
          setRound(nextR);
          setupRound();
        }, 420);
      }
    } else {
      // Wrong balloon popped! Reset streak and mark popped so it cannot be tapped repeatedly
      playSfx('err');
      setMascotMood('oops');
      safeTimeout(() => setMascotMood('idle'), 850);
      streakRef.current = 0;
      setStreak(0);
      wrongTapsRef.current += 1;

      const updatedWrong = balloonsRef.current.map((b) =>
        b.id === balloon.id ? { ...b, isPopping: true, popType: 'wrong' as const } : b
      );
      balloonsRef.current = updatedWrong;
      setBalloons(updatedWrong);

      const nextHearts = Math.max(0, heartsRef.current - 1);
      heartsRef.current = nextHearts;
      setHearts(nextHearts);

      if (nextHearts <= 0) {
        // Game Over
        isRoundTransitioningRef.current = true;
        playSfx('gameover');
        const duration = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const finalScore = scoreRef.current;
        const finalCorrect = correctCountRef.current;
        const isNew = finalScore > 0 ? saveHighScore('balloon-pop', levelId, finalScore) : false;
        setResult({
          modeId: 'balloon-pop',
          levelId,
          score: finalScore,
          stars: 1,
          correctCount: finalCorrect,
          totalQuestions: roundRef.current,
          accuracy: Math.round(
            (finalCorrect / Math.max(1, finalCorrect + wrongTapsRef.current)) * 100
          ),
          timeSpentSeconds: duration,
          streakBest: bestStreakRef.current,
          isNewRecord: isNew,
        });
      }
    }
  };

  return (
    <div
      data-testid="balloon-pop-game"
      className="mx-auto flex w-full max-w-2xl flex-col gap-2 rounded-2xl border-2 border-[#8B5E34]/45 bg-gradient-to-b from-[#E7F4FC] via-[#FDFBF5] to-[#E6F4EC] p-1.5 shadow-xl sm:gap-3 sm:rounded-3xl sm:p-3.5"
    >
      <GameHeaderHud
        modeId="balloon-pop"
        title={tr('Bắn Bóng Bay', 'Balloon Pop')}
        levelLabel={levelDef.shortLabel}
        score={score}
        hearts={hearts}
        maxHearts={3}
        waveText={tr(`Màn ${round}/${TOTAL_ROUNDS}`, `Round ${round}/${TOTAL_ROUNDS}`)}
        onBack={onBack}
        onRestart={initGame}
      />

      {/* Target Word Card: Gilded Parchment Scroll Frame */}
      {currentWord && (
        <div className="relative flex flex-col items-center justify-center rounded-2xl border-[2px] border-[#C6923A] bg-gradient-to-b from-[#FFFDF8] to-[#F8EED8] px-3 py-2 text-center shadow-[0_3px_0_rgba(120,74,28,0.22)] sm:px-4 sm:py-3">
          {/* Golden Corner Filigree */}
          {(['top-1 left-1', 'top-1 right-1 -scale-x-100', 'bottom-1 left-1 -scale-y-100', 'bottom-1 right-1 -scale-x-100 -scale-y-100'] as const).map(
            (posClass, cornerIdx) => (
              <svg
                key={cornerIdx}
                viewBox="0 0 24 24"
                aria-hidden="true"
                className={`pointer-events-none absolute h-3.5 w-3.5 text-[#C6923A] sm:h-4 sm:w-4 ${posClass}`}
                fill="none"
              >
                <path
                  d="M2.5 16V5.5C2.5 3.84 3.84 2.5 5.5 2.5H16"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" opacity="0.85" />
              </svg>
            )
          )}

          <div className="flex flex-wrap items-center justify-center gap-1.5 px-10 text-[11px] font-extrabold text-[#6E3B16]">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 shrink-0 text-rose-600" />
              <span>{tr('Chạm bóng đúng nghĩa', 'Tap the matching balloon')}</span>
            </span>

            {!isEn && currentWord.hanViet && (
              <span className="rounded-full border border-[#C6923A]/55 bg-[#FFFDF8]/90 px-2 py-0.5 font-mono text-[10px] font-bold text-[#5C3718]">
                HV: {currentWord.hanViet}
              </span>
            )}

            {streak >= 2 && (
              <span
                data-testid="balloon-combo-badge"
                className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 px-2 py-0.5 text-[10px] font-black text-white shadow-xs"
              >
                <Flame className="h-3 w-3 fill-amber-100" />
                <span>Combo x{streak}</span>
              </span>
            )}
          </div>

          <div className="mt-1 flex w-full items-center justify-center gap-2.5 sm:gap-3">
            <span
              data-testid="balloon-target-hanzi"
              className="font-hanzi text-3xl font-bold leading-none text-rose-950 sm:text-4xl"
            >
              {currentWord.hanzi}
            </span>

            <button
              type="button"
              data-testid="balloon-target-audio-btn"
              onClick={() => speakChinese(currentWord.hanzi)}
              aria-label={tr('Phát âm từ vựng', 'Pronounce word')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-300/60 border-b-[3px] border-b-[#7F1D1D] bg-gradient-to-b from-rose-500 via-rose-600 to-red-800 text-white shadow-md transition-transform hover:scale-105 active:translate-y-[1px] active:scale-95"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>

          {(!difficultyTier || tierCfg.showPinyin) && (
            <span className="mt-1 font-mono text-xs font-extrabold text-[#5C3718] sm:text-sm">
              {currentWord.pinyin}
            </span>
          )}

          <button
            type="button"
            data-testid="balloon-pause-btn"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? tr('Tiếp tục', 'Resume') : tr('Tạm dừng', 'Pause')}
            className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-xl border border-[#B8893E]/65 border-b-[2px] border-b-[#7C4D25] bg-gradient-to-b from-[#FFFDF8] to-[#F4E3C2] text-[#5C3718] shadow-xs transition-all hover:from-amber-50 hover:to-amber-100 active:translate-y-[1px] active:scale-95 sm:top-3 sm:right-3"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}

      {/* Balloon Stage (Sequential Bottom-to-Top Rising Eastern Sky Canvas) */}
      <div
        ref={stageRef}
        data-testid="balloon-stage"
        className="relative aspect-[4/3] min-h-[268px] w-full overflow-hidden rounded-2xl border-[3px] border-[#7C4D25]/60 bg-gradient-to-b from-[#BFE3FA] via-[#E5F4FD] to-[#E6F7EE] shadow-xl sm:aspect-auto sm:h-[430px] sm:rounded-3xl"
      >
        <BalloonSkyScenery />

        {/* Rising Ornate Silk-Banded Festival Hot-Air Lantern Balloons */}
        {balloons.map((balloon, idx) => {
          const leftPercent = LANES_X_PERCENT[balloon.laneIndex] ?? LANES_X_PERCENT[idx % 4];
          const liveB = balloonsRef.current.find((rb) => rb.id === balloon.id) ?? balloon;
          const stageHeightPx = stageHeightRef.current || stageRef.current?.clientHeight || 0;
          const yPx = stageHeightPx > 0 ? (liveB.yPercent / 100) * stageHeightPx : 0;
          const phase = liveB.swayPhase + liveB.yPercent * 0.065;
          const swayPx = reducedMotionRef.current ? 0 : Math.round(Math.sin(phase) * 9 * 2) / 2;
          const tiltDeg = reducedMotionRef.current ? 0 : Math.cos(phase) * 4.2;
          const meaningText = balloon.word ? getWordDisplayMeaning(balloon.word, lang) : balloon.text;

          return (
            <button
              type="button"
              key={balloon.id}
              ref={(el) => {
                if (el) balloonElsRef.current.set(balloon.id, el);
                else balloonElsRef.current.delete(balloon.id);
              }}
              data-testid={`balloon-item-${idx}`}
              onClick={() => handlePopBalloon(balloon)}
              className={`group absolute z-10 flex appearance-none flex-col items-center border-0 bg-transparent p-0 focus:outline-none ${
                balloon.isPopping ? 'pointer-events-none' : 'cursor-pointer active:scale-90'
              }`}
              style={{
                top: stageHeightPx > 0 ? '0px' : `${liveB.yPercent}%`,
                left: `${leftPercent}%`,
                transform:
                  stageHeightPx > 0
                    ? `translate3d(-50%, calc(${yPx.toFixed(2)}px - 50%), 0)`
                    : 'translate3d(-50%, -50%, 0)',
                willChange: 'transform',
              }}
            >
              <div
                ref={(el) => {
                  if (el) balloonInnerRefs.current.set(balloon.id, el);
                  else balloonInnerRefs.current.delete(balloon.id);
                }}
                className="relative flex flex-col items-center will-change-transform"
                style={{
                  transform: `translate3d(${swayPx}px, 0, 0) rotate(${tiltDeg.toFixed(2)}deg)`,
                }}
              >
                {/* Pop Burst Ring, 8 Radial Shards & Feedback Badge */}
                {balloon.isPopping && (
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-[86px] items-center justify-center sm:h-[116px]">
                    <span
                      className={`h-20 w-20 animate-ping rounded-full border-4 sm:h-24 sm:w-24 ${balloon.theme.burstRing}`}
                    />
                    {POP_SHARD_VECTORS.map((shard, shardIdx) => (
                      <span
                        key={shardIdx}
                        className={`animate-balloon-shard absolute rounded-[45%_55%_35%_65%] shadow-xs ${shard.sizeClass}`}
                        style={
                          {
                            '--shard-tx': shard.tx,
                            '--shard-ty': shard.ty,
                            '--shard-rot': shard.rot,
                            backgroundColor:
                              balloon.popType === 'correct' && shardIdx % 2 === 1
                                ? '#FBBF24'
                                : balloon.theme.shardColor,
                          } as React.CSSProperties
                        }
                      />
                    ))}
                    <span
                      className={`animate-balloon-badge absolute -top-2 rounded-full px-2.5 py-0.5 text-xs font-black shadow-sm ${
                        balloon.popType === 'correct'
                          ? 'bg-emerald-600 text-white ring-2 ring-amber-300/80'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {balloon.popType === 'correct' ? `+${balloon.earnedPoints ?? 100}` : '✕'}
                    </span>
                  </div>
                )}

                {/* Golden Filigree Crown Cap */}
                <svg
                  viewBox="0 0 36 14"
                  aria-hidden="true"
                  className={`pointer-events-none relative z-10 -mb-1.5 h-3 w-8 transition-all duration-200 sm:h-3.5 sm:w-9 ${
                    balloon.isPopping ? 'scale-125 opacity-0' : 'opacity-100'
                  }`}
                >
                  <circle cx="18" cy="3" r="2.2" fill="none" stroke="#B45309" strokeWidth="1.6" />
                  <path
                    d="M6 12 Q18 5 30 12 L28 14 L8 14 Z"
                    fill="#F59E0B"
                    stroke="#92400E"
                    strokeWidth="1.2"
                  />
                  <line x1="11" y1="11.5" x2="25" y2="11.5" stroke="#FDE68A" strokeWidth="1.1" />
                </svg>

                {/* Balloon Dome + Soft Luminous Halo + Silk Swag Band + Ivory Meaning Plaque */}
                <div className="relative flex items-center justify-center">
                  {!balloon.isPopping && (
                    <div
                      aria-hidden="true"
                      className={`animate-balloon-glow pointer-events-none absolute -inset-1.5 z-0 rounded-full blur-md ${balloon.theme.glowClass}`}
                    />
                  )}

                  <div
                    className={`relative z-10 flex h-[86px] w-[78px] items-center justify-center overflow-hidden rounded-[50%_50%_46%_46%/56%_56%_44%_44%] border-2 bg-gradient-to-br px-1.5 pt-2 pb-3 text-center transition-all duration-300 group-hover:scale-105 sm:h-[116px] sm:w-[104px] sm:px-2 sm:pt-2.5 sm:pb-4 ${
                      balloon.theme.body
                    } ${
                      balloon.isPopping
                        ? 'pointer-events-none scale-125 opacity-0'
                        : 'scale-100 opacity-100'
                    }`}
                  >
                    {/* Crisp 3D Gore Ribbing & Silk Sheen Sweep */}
                    <svg
                      viewBox="0 0 100 116"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-45"
                      fill="none"
                    >
                      <path d="M50 2 V114" stroke="#FFFFFF" strokeWidth="1.3" />
                      <path d="M50 2 C26 24 24 88 50 114" stroke="#FFFFFF" strokeWidth="1.2" />
                      <path d="M50 2 C74 24 76 88 50 114" stroke="#78350F" strokeWidth="1.1" opacity="0.5" />
                      <path d="M50 2 C12 28 12 84 50 114" stroke="#FFFFFF" strokeWidth="1.1" opacity="0.7" />
                      <path d="M50 2 C88 28 88 84 50 114" stroke="#78350F" strokeWidth="1.1" opacity="0.45" />
                    </svg>

                    <div
                      aria-hidden="true"
                      className="animate-balloon-shimmer pointer-events-none absolute inset-y-0 -left-1/3 z-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                    />

                    {/* Glossy 3D dual specular reflection highlights */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 left-2.5 z-0 h-5 w-2 -rotate-[24deg] rounded-full bg-white/55 blur-[0.3px] sm:top-2.5 sm:left-3 sm:h-6 sm:w-2.5"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-6 left-2 z-0 h-1.5 w-1.5 rounded-full bg-white/40 sm:top-8 sm:left-2.5 sm:h-2"
                    />

                    {/* Scalloped Gold & Silk Embroidery Swag Band matching hub-balloon.webp */}
                    <svg
                      viewBox="0 0 100 32"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-6 w-full sm:h-8"
                      fill="none"
                    >
                      <path
                        d="M0 4 Q12.5 14 25 4 Q37.5 14 50 4 Q62.5 14 75 4 Q87.5 14 100 4 L100 32 L0 32 Z"
                        fill={balloon.theme.swagColor}
                        fillOpacity="0.88"
                      />
                      <path
                        d="M0 4 Q12.5 14 25 4 Q37.5 14 50 4 Q62.5 14 75 4 Q87.5 14 100 4"
                        stroke="#FDE68A"
                        strokeWidth="2.2"
                      />
                      <path
                        d="M0 9 Q12.5 19 25 9 Q37.5 19 50 9 Q62.5 19 75 9 Q87.5 19 100 9"
                        stroke="#F59E0B"
                        strokeWidth="1.2"
                        opacity="0.85"
                      />
                      {[12.5, 37.5, 62.5, 87.5].map((cx) => (
                        <circle
                          key={cx}
                          cx={cx}
                          cy={13}
                          r="2.1"
                          fill="#FEF08A"
                          stroke="#92400E"
                          strokeWidth="0.7"
                        />
                      ))}
                    </svg>

                    {/* High-Contrast Ivory Parchment Meaning Plaque (>=7:1 contrast) */}
                    <span
                      className={`relative z-10 line-clamp-3 max-w-full break-words rounded-xl border border-[#C6923A] bg-[#FFFDF8]/95 px-1.5 py-0.5 font-sans font-extrabold leading-tight text-stone-900 shadow-sm sm:px-2 sm:py-1 ${getBalloonTextSizeClass(
                        meaningText
                      )}`}
                    >
                      {meaningText}
                    </span>
                  </div>
                </div>

                {/* 4-Cord Rigging, Woven Bamboo Mini-Basket & Crimson-Gold Tassel */}
                <div
                  ref={(el) => {
                    if (el) balloonTasselRefs.current.set(balloon.id, el);
                    else balloonTasselRefs.current.delete(balloon.id);
                  }}
                  className={`flex flex-col items-center origin-top transition-all duration-200 will-change-transform ${
                    balloon.isPopping
                      ? 'pointer-events-none scale-125 opacity-0'
                      : 'opacity-100'
                  }`}
                  style={{
                    transform: `rotate(${(-tiltDeg * 0.8).toFixed(2)}deg)`,
                  }}
                >
                  <svg
                    viewBox="0 0 44 38"
                    className="animate-balloon-string pointer-events-none -mt-0.5 h-7 w-8 sm:h-9 sm:w-10"
                    fill="none"
                    aria-hidden="true"
                  >
                    {/* 4 Angled Rigging Cords */}
                    <line x1="11" y1="0" x2="16" y2="11" stroke="#92400E" strokeWidth="1.2" />
                    <line x1="18" y1="0" x2="19.5" y2="11" stroke="#B45309" strokeWidth="1.1" />
                    <line x1="26" y1="0" x2="24.5" y2="11" stroke="#B45309" strokeWidth="1.1" />
                    <line x1="33" y1="0" x2="28" y2="11" stroke="#92400E" strokeWidth="1.2" />

                    {/* Woven Bamboo Mini-Basket Rim & Body */}
                    <rect
                      x="14"
                      y="10.5"
                      width="16"
                      height="3"
                      rx="1.2"
                      fill="#92400E"
                      stroke="#451A03"
                      strokeWidth="0.9"
                    />
                    <path
                      d="M15.5 13.5 L28.5 13.5 L27 22.5 L17 22.5 Z"
                      fill="#D97706"
                      stroke="#78350F"
                      strokeWidth="1.1"
                      strokeLinejoin="round"
                    />
                    <line x1="16.2" y1="16.5" x2="27.8" y2="16.5" stroke="#78350F" strokeWidth="0.9" />
                    <line x1="16.6" y1="19.5" x2="27.4" y2="19.5" stroke="#78350F" strokeWidth="0.9" />
                    <line x1="20" y1="13.5" x2="20.5" y2="22.5" stroke="#92400E" strokeWidth="0.8" />
                    <line x1="24" y1="13.5" x2="23.5" y2="22.5" stroke="#92400E" strokeWidth="0.8" />

                    {/* Crimson-and-Gold Silk Tassel Below Basket */}
                    <circle cx="22" cy="24.5" r="2" fill="#B91C1C" stroke="#FBBF24" strokeWidth="0.8" />
                    <path d="M22 26.5 Q20.5 31 19.5 36" stroke="#DC2626" strokeWidth="1.4" strokeLinecap="round" />
                    <path d="M22 26.5 Q22 32 22 37" stroke="#B91C1C" strokeWidth="1.6" strokeLinecap="round" />
                    <path d="M22 26.5 Q23.5 31 24.5 36" stroke="#F59E0B" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </div>
              </div>
            </button>
          );
        })}

        {/* Subtle Pause Notice Pill */}
        {isPaused && !result && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
            <span className="rounded-full border border-[#C6923A] bg-[#FFFDF8]/95 px-3 py-1 text-xs font-extrabold text-[#4A2B13] shadow-sm">
              {tr('Đã tạm dừng — bấm ▶ để bóng bay tiếp', 'Paused — tap ▶ to keep balloons rising')}
            </span>
          </div>
        )}
      </div>

      {/* Animated Procedural Cheering Mascots */}
      <MascotCheerDuo
        left="panda"
        right="rabbit"
        variant="sky"
        compact
        mood={result ? 'victory' : mascotMood}
        combo={streak}
      />

      {/* Result Modal */}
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
