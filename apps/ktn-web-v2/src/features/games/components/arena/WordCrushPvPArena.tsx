import React, { useEffect, useRef, useState } from 'react';
import {
  Swords,
  ShieldAlert,
  Sparkles,
  Trophy,
  RotateCcw,
  Clock,
  Bot,
  Users,
  ArrowLeft,
  Flame,
  Gamepad2,
  Wifi,
  Snowflake,
  Zap,
  Bomb,
  Crown,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { playComboSfx, playSfx, playWordPronunciation } from '../../services/audioService';
import { DIFFICULTY_LIST, getDifficultyConfig } from '../../arena/difficultyEngine';
import {
  FLASHCARD_LEVELS,
  loadSmartWordCrushFlashcards,
  mapLevelIdToFlashcardTrack,
  recordGameWordMastery,
  type FlashcardLevelId,
  type SmartFlashcardItem,
} from '../../arena/flashcardWordSource';
import {
  applyCrushMove,
  KTN_ARENA_BOTS,
} from '../../arena/wordCrushEngine';
import { generateWordCrushBoardAsync } from '../../arena/wordCrushWorkerClient';
import {
  cancelWordCrushMatchmaking,
  connectPvPMatchSocket,
  createPvPRoom,
  joinPvPRoom,
  matchmakeWordCrushPvP,
  syncWordCrushMatchState,
  type PvPSocketHandle,
} from '../../arena/arenaClient';
import { WordCrushBoard } from './WordCrushBoard';
import { MascotCheerDuo, useMascotMood } from '../common/CheeringMascotRig';
import type {
  ArenaProfile,
  DifficultyTier,
  PvPMatchState,
  WordCrushBoardState,
} from '../../arena/types';

interface WordCrushPvPArenaProps {
  profile: ArenaProfile | null;
  defaultLevelId?: string;
  defaultDifficulty?: DifficultyTier;
  onMatchFinished?: () => void;
  onOpenLeaderboard?: () => void;
}

const PVP_TIER_RULES: Record<DifficultyTier, { summary: string }> = {
  1: { summary: 'Bảng 7×7 · Nối ngang/dọc · Có sẵn vần Pinyin gợi ý' },
  2: { summary: 'Bảng 8×8 · Nối ngang/dọc · Gợi ý số chữ cái từng từ' },
  3: { summary: 'Bảng 8×8 · Nối 8 hướng cả đường chéo' },
  4: { summary: 'Bảng 9×9 · Đoán bóng hình · Uốn 8 hướng · Có Ô Băng Giá' },
  5: { summary: 'Bảng 9×9 · Đoán bóng hình · Uốn 8 hướng · Ô Băng & Ô Bom' },
};

function formatBotDisplayName(rawName: string): string {
  return rawName
    .replace(/\s*\(AI\)\s*/gi, '')
    .replace(/Tiến Sĩ Hán/gi, 'Tiến Sĩ Minh')
    .trim();
}

function formatOpponentEvent(rawEvent?: string | null): string {
  if (!rawEvent) return 'Hai bạn đang cùng giải chung 1 bảng chữ Pinyin!';
  return rawEvent
    .replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\s]+/u, '')
    .replace(/\s*\(AI\)\s*/gi, '')
    .replace(/Tiến Sĩ Hán/gi, 'Tiến Sĩ Minh')
    .trim();
}

function formatPvpNoteVi(note: string): string {
  return note
    .replace(/\bAP\b/g, 'điểm BXH')
    .replace(/\bMMR\b/g, 'điểm hạng')
    .replace(/Bot AI/g, 'Bạn thi đấu máy')
    .replace(/chịu phạt 1\.25×/g, 'trừ thêm 25% điểm');
}

const PvpTierBadgeSvg: React.FC<{ tier: DifficultyTier; className?: string }> = ({
  tier,
  className = 'h-7 w-7',
}) => {
  if (tier === 1) {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" fill="#D1FAE5" stroke="#3E2415" strokeWidth="2.2" />
        <path d="M18 26 V15" stroke="#3E2415" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M18 18 C12 17 10 12 13 9 C16 10 18 13 18 18 Z" fill="#10B981" stroke="#3E2415" strokeWidth="1.8" />
        <path d="M18 15 C23 14 25 10 22 8 C19 9 18 12 18 15 Z" fill="#34D399" stroke="#3E2415" strokeWidth="1.8" />
      </svg>
    );
  }
  if (tier === 2) {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" fill="#E0F2FE" stroke="#3E2415" strokeWidth="2.2" />
        <circle cx="11.5" cy="12" r="3.6" fill="#29221E" stroke="#3E2415" strokeWidth="1.6" />
        <circle cx="24.5" cy="12" r="3.6" fill="#29221E" stroke="#3E2415" strokeWidth="1.6" />
        <circle cx="18" cy="19.5" r="8.5" fill="#FFFDF8" stroke="#3E2415" strokeWidth="2" />
        <ellipse cx="14.5" cy="18.5" rx="2.3" ry="2.8" fill="#29221E" />
        <ellipse cx="21.5" cy="18.5" rx="2.3" ry="2.8" fill="#29221E" />
        <circle cx="14.5" cy="18" r="0.8" fill="#FFF" />
        <circle cx="21.5" cy="18" r="0.8" fill="#FFF" />
        <ellipse cx="18" cy="22" rx="1.6" ry="1.1" fill="#3E2415" />
      </svg>
    );
  }
  if (tier === 3) {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" fill="#FEF3C7" stroke="#3E2415" strokeWidth="2.2" />
        <path
          d="M20 7 L11 19 H17.5 L15.5 29 L25 16.5 H18.5 Z"
          fill="#F59E0B"
          stroke="#3E2415"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tier === 4) {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="15.5" fill="#FFEDD5" stroke="#3E2415" strokeWidth="2.2" />
        <rect x="15" y="7" width="6" height="3" rx="1" fill="#FBBF24" stroke="#3E2415" strokeWidth="1.5" />
        <ellipse cx="18" cy="18.5" rx="8" ry="8.5" fill="#DC2626" stroke="#3E2415" strokeWidth="2" />
        <ellipse cx="18" cy="18.5" rx="3.4" ry="8.5" fill="none" stroke="#FDE68A" strokeWidth="1.4" />
        <path d="M18 27 V31" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <circle cx="18" cy="18" r="15.5" fill="#FFE4E6" stroke="#3E2415" strokeWidth="2.2" />
      <path
        d="M8 23 L10 12 L15 17 L18 10 L21 17 L26 12 L28 23 Z"
        fill="#FBBF24"
        stroke="#3E2415"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="9" y="23" width="18" height="3.5" rx="1.2" fill="#DC2626" stroke="#3E2415" strokeWidth="1.6" />
      <circle cx="18" cy="18.5" r="1.6" fill="#EF4444" />
    </svg>
  );
};

const PvpBotPortraitSvg: React.FC<{ tier: DifficultyTier; className?: string }> = ({
  tier,
  className = 'h-12 w-12',
}) => {
  const bgMap: Record<DifficultyTier, string> = {
    1: '#ECFDF5',
    2: '#F0F9FF',
    3: '#FFFBEB',
    4: '#FFF7ED',
    5: '#FEF2F2',
  };
  const robeMap: Record<DifficultyTier, string> = {
    1: '#10B981',
    2: '#0284C7',
    3: '#D97706',
    4: '#EA580C',
    5: '#B91C1C',
  };
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="14" fill={bgMap[tier]} stroke="#3E2415" strokeWidth="2.2" />
      <path
        d="M11 44 C12 34 17 31 24 31 C31 31 36 34 37 44 Z"
        fill={robeMap[tier]}
        stroke="#3E2415"
        strokeWidth="2"
      />
      <circle cx="24" cy="21.5" r="9.5" fill="#FDE6C4" stroke="#3E2415" strokeWidth="2" />
      {tier >= 4 && (
        <path
          d="M13 15 L24 9 L35 15 L24 18 Z"
          fill="#991B1B"
          stroke="#3E2415"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
      {tier <= 3 && (
        <path
          d="M14.5 17 C16 11 32 11 33.5 17 Z"
          fill="#29221E"
          stroke="#3E2415"
          strokeWidth="1.8"
        />
      )}
      <circle cx="20.5" cy="22" r="1.4" fill="#3E2415" />
      <circle cx="27.5" cy="22" r="1.4" fill="#3E2415" />
      <path d="M21.5 26 Q24 28 26.5 26" fill="none" stroke="#3E2415" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="24" cy="11" r="2.2" fill="#FBBF24" stroke="#3E2415" strokeWidth="1.4" />
    </svg>
  );
};

export const WordCrushPvPArena: React.FC<WordCrushPvPArenaProps> = ({
  profile,
  defaultLevelId = 'lo1',
  defaultDifficulty = 2,
  onMatchFinished,
  onOpenLeaderboard,
}) => {
  const user = useAuthStore((s) => s.user);
  const [selectedLevelId, setSelectedLevelId] = useState<FlashcardLevelId>(() =>
    mapLevelIdToFlashcardTrack(defaultLevelId)
  );
  const [flashcards, setFlashcards] = useState<SmartFlashcardItem[]>([]);
  const flashcardsRef = useRef<SmartFlashcardItem[]>([]);
  const [selectedTier, setSelectedTier] = useState<DifficultyTier>(defaultDifficulty);
  const [phase, setPhase] = useState<'lobby' | 'searching' | 'playing' | 'result'>('lobby');
  const [searchElapsed, setSearchElapsed] = useState(0);
  const [createdRoomCode, setCreatedRoomCode] = useState<string | null>(null);
  const [createdRoomMatchId, setCreatedRoomMatchId] = useState<string | null>(null);
  const [joinRoomInput, setJoinRoomInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [oppCursor, setOppCursor] = useState<{ row: number; col: number } | null>(null);
  const [sabotage, setSabotage] = useState<{ kind: 'mist' | 'freeze'; fromName: string; untilMs: number } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  flashcardsRef.current = flashcards;

  useEffect(() => {
    let cancelled = false;
    loadSmartWordCrushFlashcards(selectedLevelId, user).then((cards) => {
      if (!cancelled) {
        setFlashcards(cards);
        flashcardsRef.current = cards;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedLevelId, user]);

  const [match, setMatch] = useState<PvPMatchState | null>(null);
  const [board, setBoard] = useState<WordCrushBoardState | null>(null);
  const [myScore, setMyScore] = useState(0);
  const [myWords, setMyWords] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [correctMoves, setCorrectMoves] = useState(0);
  const [remainingSec, setRemainingSec] = useState(90);
  const [flashHint, setFlashHint] = useState<{ ok: boolean; text: string } | null>(null);
  const { mood: mascotMood, triggerMood, resetMood } = useMascotMood('idle');

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsHandleRef = useRef<PvPSocketHandle | null>(null);
  const myStatsRef = useRef({ score: 0, words: 0, bestCombo: 0, accuracy: 100 });

  const cfg = getDifficultyConfig(selectedTier);
  const tierBot = KTN_ARENA_BOTS[selectedTier];
  const tierBotDisplayName = formatBotDisplayName(tierBot.name);

  useEffect(() => {
    myStatsRef.current = {
      score: myScore,
      words: myWords,
      bestCombo,
      accuracy: attempts > 0 ? Math.round((correctMoves / attempts) * 100) : 100,
    };
  }, [myScore, myWords, bestCombo, attempts, correctMoves]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
      wsHandleRef.current?.close();
      cancelWordCrushMatchmaking();
    };
  }, []);

  const beginMatch = async (startedMatch: PvPMatchState) => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    let cards = flashcardsRef.current;
    if (cards.length === 0) {
      cards = await loadSmartWordCrushFlashcards(startedMatch.levelId || selectedLevelId, user);
      flashcardsRef.current = cards;
      setFlashcards(cards);
    }
    const initialBoard = await generateWordCrushBoardAsync({
      seed: startedMatch.boardSeed,
      difficulty: startedMatch.difficulty,
      levelId: startedMatch.levelId,
      targetCount: 6,
      flashcards: cards,
    });
    setMatch(startedMatch);
    setBoard(initialBoard);
    setMyScore(0);
    setMyWords(0);
    setCombo(0);
    setBestCombo(0);
    setAttempts(0);
    setCorrectMoves(0);
    setRemainingSec(startedMatch.durationSec || 90);
    setOppCursor(null);
    setSabotage(null);
    setWsConnected(false);
    setFlashHint(null);
    resetMood();
    setPhase('playing');
    playSfx('win');
  };

  const handleCreateRoomCode = async () => {
    setRoomError(null);
    const res = await createPvPRoom({ difficulty: selectedTier, levelId: selectedLevelId });
    if (res.ok && res.roomCode) {
      setCreatedRoomCode(res.roomCode);
      setCreatedRoomMatchId(res.matchId || null);
    } else {
      setRoomError(res.message || 'Không tạo được phòng.');
    }
  };

  // Auto-enter match when classmate joins our created 4-digit room
  useEffect(() => {
    if (phase !== 'lobby' || !createdRoomMatchId || createdRoomMatchId.startsWith('local-room-')) {
      return;
    }
    const timer = setInterval(async () => {
      const check = await syncWordCrushMatchState({
        matchId: createdRoomMatchId,
        score: 0,
        wordsCrushed: 0,
        bestCombo: 0,
        accuracy: 100,
      });
      if (check && check.status === 'active') {
        clearInterval(timer);
        setCreatedRoomCode(null);
        setCreatedRoomMatchId(null);
        beginMatch(check);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [phase, createdRoomMatchId]);

  const handleJoinRoomCode = async () => {
    const clean = joinRoomInput.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setRoomError('Vui lòng nhập đủ 4 chữ số mã phòng.');
      return;
    }
    setRoomError(null);
    const res = await joinPvPRoom({ roomCode: clean });
    if (res.ok && res.match) {
      beginMatch(res.match);
    } else {
      setRoomError(res.message || 'Không vào được phòng đấu.');
    }
  };

  const handleStartMatchmaking = async (instantBot = false) => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPhase('searching');
    setSearchElapsed(0);
    const userPayload = {
      email: user?.email,
      name: user?.name,
      classCode: user?.classCode ?? undefined,
    };

    const initial = await matchmakeWordCrushPvP({
      difficulty: selectedTier,
      levelId: selectedLevelId,
      allowBotFallback: instantBot,
      user: userPayload,
    });

    if (initial.status === 'matched' && initial.match) {
      beginMatch(initial.match);
      return;
    }

    let sec = 0;
    pollTimerRef.current = setInterval(async () => {
      sec += 1;
      setSearchElapsed(sec);
      const allowBot = sec >= 6;
      const res = await matchmakeWordCrushPvP({
        difficulty: selectedTier,
        levelId: selectedLevelId,
        allowBotFallback: allowBot,
        user: userPayload,
      });
      if (res.status === 'matched' && res.match) {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        beginMatch(res.match);
      }
    }, 1000);
  };

  const handleCancelSearch = async () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    await cancelWordCrushMatchmaking();
    setPhase('lobby');
  };

  // Match live timer & WebSocket + fallback HTTP sync loop
  useEffect(() => {
    if (phase !== 'playing' || !match) return;
    if (countdownRef.current) clearInterval(countdownRef.current);

    wsHandleRef.current?.close();
    wsHandleRef.current = !match.isBot && !match.isGhost
      ? connectPvPMatchSocket(match.id, user?.email, {
          onOpen: () => setWsConnected(true),
          onMatchSync: (live) => {
            setMatch((prev) => (prev ? { ...prev, ...live } : live));
          },
          onOppCursor: (pos) => setOppCursor(pos),
          onSabotage: (sab) => setSabotage(sab),
          onSettleReady: async () => {
            const finalSync = await syncWordCrushMatchState({
              matchId: match.id,
              score: myStatsRef.current.score,
              wordsCrushed: myStatsRef.current.words,
              bestCombo: myStatsRef.current.bestCombo,
              accuracy: myStatsRef.current.accuracy,
              done: true,
            });
            if (finalSync && finalSync.status === 'finished') {
              if (countdownRef.current) clearInterval(countdownRef.current);
              setMatch(finalSync);
              setPhase('result');
              onMatchFinished?.();
            }
          },
        })
      : null;

    countdownRef.current = setInterval(async () => {
      const next = await syncWordCrushMatchState({
        matchId: match.id,
        score: myStatsRef.current.score,
        wordsCrushed: myStatsRef.current.words,
        bestCombo: myStatsRef.current.bestCombo,
        accuracy: myStatsRef.current.accuracy,
      });
      if (!next) return;
      setMatch(next);
      setRemainingSec(next.remainingSec);
      if (next.status === 'finished') {
        if (countdownRef.current) clearInterval(countdownRef.current);
        wsHandleRef.current?.close();
        setPhase('result');
        playSfx(next.myBreakdown && next.myBreakdown.finalArenaPoints >= 0 ? 'win' : 'gameover');
        onMatchFinished?.();
      }
    }, 1000);

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
      wsHandleRef.current?.close();
    };
  }, [phase, match?.id]);

  const handleSubmitPath = async (path: Array<{ row: number; col: number }>) => {
    if (!board || !match || phase !== 'playing') return;
    const nextCombo = combo + 1;
    const outcome = applyCrushMove(board, path, nextCombo, flashcardsRef.current);
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);

    if (outcome.matchedTarget) {
      const nextCorrect = correctMoves + 1;
      const nextWords = myWords + 1;
      const penalty = outcome.bombExploded ? 45 : 0;
      const nextScore = Math.max(0, myScore + outcome.pointsEarned - penalty);
      const nextBestCombo = Math.max(bestCombo, nextCombo);
      const acc = Math.round((nextCorrect / nextAttempts) * 100);

      setCorrectMoves(nextCorrect);
      setMyWords(nextWords);
      setCombo(nextCombo);
      setBestCombo(nextBestCombo);
      setMyScore(nextScore);
      setBoard(outcome.nextBoard);
      playComboSfx(nextCombo);
      playWordPronunciation(outcome.matchedTarget.hanzi, outcome.matchedTarget.audioUrl);
      if (outcome.matchedTarget.isWeakSrs) {
        recordGameWordMastery(user, outcome.matchedTarget.id);
      }
      setFlashHint({
        ok: true,
        text: `+${outcome.pointsEarned}đ · ${outcome.matchedTarget.pinyin} (${outcome.matchedTarget.meaning})${
          outcome.bombExploded ? ' · Nổ bom -45đ' : ''
        }`,
      });
      triggerMood(nextCombo >= 2 ? 'combo' : 'cheer', 1000);

      wsHandleRef.current?.sendWordCrushed({
        score: nextScore,
        wordsCrushed: nextWords,
        bestCombo: nextBestCombo,
        combo: nextCombo,
        accuracy: acc,
        wordId: outcome.matchedTarget.id,
      });

      await syncWordCrushMatchState({
        matchId: match.id,
        score: nextScore,
        wordsCrushed: nextWords,
        bestCombo: nextBestCombo,
        accuracy: acc,
      });
    } else {
      setCombo(0);
      playSfx('err');
      triggerMood('oops', 900);
      setFlashHint({
        ok: false,
        text: 'Từ chưa khớp bảng chữ Pinyin — thử nối lại nhé!',
      });
    }
  };

  const handleForfeitMatch = async () => {
    if (!match) return;
    if (countdownRef.current) clearInterval(countdownRef.current);
    const finished = await syncWordCrushMatchState({
      matchId: match.id,
      score: myStatsRef.current.score,
      wordsCrushed: myStatsRef.current.words,
      bestCombo: myStatsRef.current.bestCombo,
      accuracy: myStatsRef.current.accuracy,
      forfeit: true,
      done: true,
    });
    if (finished) {
      setMatch(finished);
      setPhase('result');
      playSfx('gameover');
      onMatchFinished?.();
    } else {
      setPhase('lobby');
    }
  };

  if (phase === 'searching') {
    const activeTrack = FLASHCARD_LEVELS.find((l) => l.id === selectedLevelId);
    return (
      <div
        data-testid="pvp-searching-panel"
        className="mx-auto max-w-2xl rounded-3xl border-2 border-[#C89B4B] bg-gradient-to-b from-[#FFFDF9] to-[#FAF1DC] p-6 text-center shadow-lg"
      >
        <div className="mx-auto mb-3 flex h-16 w-16 animate-pulse items-center justify-center rounded-2xl bg-red-800 text-amber-200 shadow-md">
          <Swords className="h-8 w-8" />
        </div>
        <h3 className="text-xl font-black text-red-950">
          Đang tìm bạn đấu WordCrush Pinyin... ({searchElapsed}s)
        </h3>
        <p className="mt-1 text-sm font-medium text-stone-600">
          Tầng {cfg.tier} — {cfg.nameVi} (Nhân {cfg.multiplier}× điểm BXH) · Chủ đề{' '}
          <span className="font-bold">{activeTrack?.labelVi || selectedLevelId.toUpperCase()}</span>
        </p>
        <p className="mt-2 text-xs font-semibold text-amber-800">
          Nếu chưa có bạn học sẵn sàng sau 6 giây, hệ thống tự mời{' '}
          <span className="font-black">{tierBotDisplayName}</span> (Hạng {tierBot.mmr}) so tài cùng bé!
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            data-testid="pvp-instant-bot-btn"
            onClick={() => handleStartMatchmaking(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-red-800 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-red-900"
          >
            <Bot className="h-4 w-4" />
            Đấu ngay với {tierBotDisplayName}
          </button>
          <button
            type="button"
            onClick={handleCancelSearch}
            className="rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            Hủy tìm trận
          </button>
        </div>

        <MascotCheerDuo
          left="dragon"
          right="panda"
          mood="cheer"
          compact
          variant="parchment"
          message={`Tiểu Long & Tiểu Hùng đang tìm bạn đấu vừa sức... (${searchElapsed}s)`}
          className="mt-5 text-left"
        />
      </div>
    );
  }

  if (phase === 'playing' && match && board) {
    const amP2 = match.mySide === 'p2';
    const myPlayer = amP2 ? match.player2 : match.player1;
    const oppPlayer = amP2 ? match.player1 : match.player2;
    const oppScore = oppPlayer.score;
    const totalBar = Math.max(100, myScore + oppScore);
    const myPct = Math.max(15, Math.min(85, Math.round((myScore / totalBar) * 100)));
    const oppName = formatBotDisplayName(oppPlayer.name);
    const oppLatestEvent = 'latestEvent' in oppPlayer ? oppPlayer.latestEvent : undefined;

    return (
      <div className="space-y-3" data-testid="pvp-live-arena">
        {/* Dual Player Live HUD */}
        <div className="mx-auto max-w-2xl rounded-3xl border-2 border-[#7C4D25] bg-gradient-to-r from-red-950 via-red-900 to-[#5C3718] p-3.5 text-white shadow-lg sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400 font-black text-red-950">
                BẠN
              </div>
              <div>
                <p className="text-sm font-extrabold leading-tight">
                  {myPlayer.name}{' '}
                  <span className="text-amber-300">(Hạng {myPlayer.mmr})</span>
                </p>
                <p className="font-mono text-lg font-black text-amber-200">{myScore} điểm · {myWords} từ</p>
              </div>
            </div>

            <div className="flex flex-col items-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-sm font-mono font-black text-amber-300">
                <Clock className="h-4 w-4" />
                {remainingSec}s
              </div>
              <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200/80">
                Tầng {cfg.tier} · {cfg.nameVi} ({cfg.multiplier}×)
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-right">
              <div>
                <p className="text-sm font-extrabold leading-tight">
                  {oppName} <span className="text-sky-200">(Hạng {oppPlayer.mmr})</span>
                </p>
                <p className="font-mono text-lg font-black text-sky-200">
                  {oppPlayer.score} điểm · {oppPlayer.wordsCrushed} từ
                </p>
              </div>
              <PvpBotPortraitSvg tier={selectedTier} className="h-10 w-10 shrink-0" />
            </div>
          </div>

          {/* Tug-of-war score bar */}
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-sky-500/40">
            <div
              className="h-full bg-gradient-to-r from-amber-300 to-amber-500 transition-all duration-500"
              style={{ width: `${myPct}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {wsConnected && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/25 px-2 py-0.5 text-[10px] font-black text-emerald-200">
                  <Wifi className="h-3 w-3" />
                  Kết nối trực tiếp ổn định
                </span>
              )}
              {match.isGhost && (
                <span className="rounded-full border border-indigo-400/40 bg-indigo-500/25 px-2 py-0.5 text-[10px] font-black text-indigo-200">
                  Thử thách kỷ lục bạn học
                </span>
              )}
              <span className="text-amber-100/90">
                {formatOpponentEvent(oppLatestEvent)}
              </span>
            </div>
            <button
              type="button"
              data-testid="pvp-forfeit-btn"
              onClick={handleForfeitMatch}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-300/40 bg-rose-950/60 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-800"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Rời trận sớm (trừ thêm 25% điểm)
            </button>
          </div>
        </div>

        <WordCrushBoard
          board={board}
          combo={combo}
          onSubmitPath={handleSubmitPath}
          onCursorCellChange={(pos) => wsHandleRef.current?.sendCursor(pos.row, pos.col)}
          oppCursor={oppCursor}
          sabotage={sabotage}
          flashHint={flashHint}
        />

        <MascotCheerDuo
          left="dragon"
          right="panda"
          mood={mascotMood}
          combo={combo}
          compact
          variant="teal"
          className="mx-auto w-full max-w-2xl"
        />
      </div>
    );
  }

  if (phase === 'result' && match) {
    const amP2 = match.mySide === 'p2';
    const myPlayer = amP2 ? match.player2 : match.player1;
    const oppPlayer = amP2 ? match.player1 : match.player2;
    const mySideKey = amP2 ? 'p2' : 'p1';
    const bd = match.myBreakdown;
    const isDraw = match.winnerSide
      ? match.winnerSide === 'draw'
      : myScore === oppPlayer.score && !bd?.notes.some((n) => n.includes('Thoát trận') || n.includes('Bỏ trận'));
    const isWin = match.winnerSide
      ? match.winnerSide === mySideKey
      : bd
      ? bd.finalArenaPoints > 0 && bd.mmrDelta >= 0 && myScore >= oppPlayer.score
      : myScore > oppPlayer.score;
    const oppName = formatBotDisplayName(oppPlayer.name);

    return (
      <div
        data-testid="pvp-result-card"
        className="mx-auto max-w-2xl rounded-3xl border-2 border-[#C89B4B] bg-gradient-to-b from-[#FFFDF9] to-[#F7EAD0] p-6 shadow-xl"
      >
        <MascotCheerDuo
          left="dragon"
          right="panda"
          mood={isWin ? 'victory' : isDraw ? 'cheer' : 'oops'}
          combo={bestCombo}
          compact
          variant="parchment"
          message={
            isWin
              ? 'Xuất sắc! Tiểu Long & Tiểu Hùng chúc mừng bé chiến thắng WordCrush Pinyin!'
              : isDraw
              ? 'Hai bạn ngang tài ngang sức quá — ván sau bứt phá nhé!'
              : 'Cố lên nhé! Chỉ một chút nữa là bé vượt qua rồi!'
          }
          className="mb-4"
        />

        <div className="text-center">
          <div
            className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl shadow-md ${
              isWin
                ? 'bg-emerald-600 text-white'
                : isDraw
                ? 'bg-amber-500 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            <Trophy className="h-7 w-7" />
          </div>
          <h3 className="text-2xl font-black text-stone-900">
            {isWin ? 'Chiến Thắng Vang Dội!' : isDraw ? 'Bất Phân Thắng Bại!' : 'Chưa Vượt Qua — Cố Lên Nhé!'}
          </h3>
          <p className="mt-1 text-sm font-medium text-stone-600">
            WordCrush Pinyin Đối Kháng · Tầng {cfg.tier} ({cfg.nameVi} {cfg.multiplier}×)
          </p>
        </div>

        {/* Score Comparison */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-amber-200 bg-white p-4">
          <div className="rounded-xl bg-amber-50 p-3 text-center">
            <p className="text-xs font-bold text-stone-500">{myPlayer.name}</p>
            <p className="font-mono text-2xl font-black text-red-900">{myScore}</p>
            <p className="text-xs font-semibold text-stone-600">{myWords} từ · Combo ×{bestCombo}</p>
          </div>
          <div className="rounded-xl bg-sky-50 p-3 text-center">
            <p className="text-xs font-bold text-stone-500">{oppName}</p>
            <p className="font-mono text-2xl font-black text-sky-900">{oppPlayer.score}</p>
            <p className="text-xs font-semibold text-stone-600">
              {oppPlayer.wordsCrushed} từ · {oppPlayer.accuracy}%
            </p>
          </div>
        </div>

        {/* Signed BXH Points + Rank Delta */}
        {bd && (
          <div className="mt-4 rounded-2xl border border-stone-200 bg-white/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase text-stone-500">Điểm Bảng Xếp Hạng</span>
                <p
                  data-testid="pvp-ap-delta"
                  className={`font-mono text-2xl font-black ${
                    bd.finalArenaPoints >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {bd.finalArenaPoints >= 0 ? `+${bd.finalArenaPoints}` : bd.finalArenaPoints} điểm
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold uppercase text-stone-500">Điểm Trình Độ Khoa Bảng</span>
                <p
                  data-testid="pvp-mmr-delta"
                  className={`font-mono text-2xl font-black ${
                    bd.mmrDelta >= 0 ? 'text-amber-700' : 'text-rose-600'
                  }`}
                >
                  {bd.mmrDelta >= 0 ? `+${bd.mmrDelta}` : bd.mmrDelta} hạng
                </p>
              </div>
            </div>
            <ul className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-xs text-stone-600">
              {bd.notes.map((n, i) => (
                <li key={i}>• {formatPvpNoteVi(n)}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => handleStartMatchmaking(true)}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-red-800 px-4 py-3 text-sm font-bold text-white shadow hover:bg-red-900"
          >
            <RotateCcw className="h-4 w-4" />
            Tái đấu ngay
          </button>
          {onOpenLeaderboard && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900 hover:bg-amber-100"
            >
              <Trophy className="h-4 w-4" />
              Xem BXH
            </button>
          )}
          <button
            type="button"
            onClick={() => setPhase('lobby')}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Đổi độ khó
          </button>
        </div>
      </div>
    );
  }

  // LOBBY
  return (
    <div className="space-y-4" data-testid="wordcrush-pvp-lobby">
      {/* Stakes & Rules Header */}
      <div className="rounded-3xl border border-[#E6D5B8] bg-gradient-to-r from-[#FFFDF9] via-[#FDF4E2] to-[#F7E7C6] p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-extrabold text-red-800">
              <Swords className="h-3.5 w-3.5" />
              ĐẤU TRƯỜNG 1V1 · WORDCRUSH PINYIN
            </div>
            <h3 className="mt-1.5 text-xl font-black text-red-950">
              Thách Đấu Bạn Học Hoặc Bạn Máy Thông Minh
            </h3>
            <p className="mt-0.5 text-xs font-medium text-stone-700 sm:text-sm">
              Cả hai thi đấu trên{' '}
              <span className="font-bold text-red-900">cùng 1 bảng chữ Pinyin 90 giây</span>. Thắng
              nhận thêm{' '}
              <span className="font-bold text-emerald-700">điểm BXH &amp; điểm hạng</span>, thua bị
              trừ nhẹ. Nếu chưa có bạn học ghép phòng, hệ thống tự mời bạn máy đúng trình độ!
            </p>
          </div>
          {profile && (
            <div className="shrink-0 rounded-2xl border border-amber-300 bg-white/95 px-4 py-2.5 text-left shadow-xs sm:text-right">
              <span className="text-[11px] font-bold text-stone-500">Danh hiệu hiện tại</span>
              <p className="text-base font-black text-red-900">
                {profile.rankTier.nameVi} · Hạng {profile.mmr}
              </p>
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <span>
                  {profile.pvpWins} Thắng / {profile.pvpLosses} Thua · Chuỗi {profile.pvpStreak}
                </span>
                <Flame className="h-3.5 w-3.5 text-amber-500" />
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Level & 5-Tier Difficulty Selection */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:col-span-7">
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h4 className="text-sm font-extrabold text-stone-900">
                1. Chọn Chủ Đề &amp; Cấp Độ Thi Đấu
              </h4>
              <div
                role="group"
                aria-label="Chọn chủ đề Flashcard Lộ 1 đến Lộ 7"
                className="flex flex-wrap items-center gap-1"
              >
                {FLASHCARD_LEVELS.map((l) => {
                  const activeTrack = selectedLevelId === l.id;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      data-testid={`pvp-track-${l.id}`}
                      onClick={() => setSelectedLevelId(l.id)}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition-all ${
                        activeTrack
                          ? 'bg-[#0E5A6D] text-white shadow-2xs'
                          : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-sky-50'
                      }`}
                    >
                      {l.labelVi}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {DIFFICULTY_LIST.map((d) => {
                const active = selectedTier === d.tier;
                return (
                  <button
                    key={d.tier}
                    type="button"
                    data-testid={`pvp-tier-${d.tier}`}
                    onClick={() => setSelectedTier(d.tier)}
                    className={`flex flex-col items-start rounded-2xl border-2 p-2.5 text-left transition-all ${
                      active
                        ? 'border-red-700 bg-red-50 shadow-sm ring-2 ring-red-200'
                        : 'border-stone-200 bg-stone-50/70 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <PvpTierBadgeSvg tier={d.tier} className="h-7 w-7 shrink-0" />
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-900">
                        ×{d.multiplier}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-black text-stone-900">Tầng {d.tier}</p>
                    <p className="text-[11px] font-bold text-red-800">{d.nameVi}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-stone-700">
              <span className="font-extrabold text-amber-950">
                Luật Tầng {cfg.tier} ({cfg.nameVi}):
              </span>{' '}
              {PVP_TIER_RULES[cfg.tier].summary}.{' '}
              <span className="font-bold text-emerald-700">
                Thắng dự kiến +{Math.round(45 * cfg.multiplier)} điểm BXH
              </span>{' '}
              ·{' '}
              <span className="font-bold text-rose-700">
                Thua -{Math.round(24 * cfg.multiplier)} điểm
              </span>{' '}
              (giảm 25% khi bám sát ≥85%).
            </div>
          </div>

          {/* 2x2 Visual Tile Power-Up & Bonus Legend */}
          <div className="space-y-2 rounded-2xl border border-[#E6D5B8] bg-[#FFFDF8] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wide text-[#5C3718]">
                Ô Đặc Biệt &amp; Mẹo Ghi Điểm Cao
              </span>
              <span className="text-[10px] font-bold text-amber-800">Áp dụng chung toàn bảng</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-yellow-300 text-amber-950 shadow-2xs">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">Ô Vàng Kim (+35%)</p>
                  <p className="text-[10px] text-stone-600">Nối qua ô lấp lánh để nhân điểm từ.</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-orange-50/65 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-amber-950 shadow-2xs">
                  <Zap className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">Ô Tia Chớp (+55đ)</p>
                  <p className="text-[10px] text-stone-600">Cộng ngay điểm thưởng tốc độ tức thì.</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400 text-white shadow-2xs">
                  <Snowflake className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">Ô Băng Giá (Tầng 4–5)</p>
                  <p className="text-[10px] text-stone-600">Thử thách bảng cao cấp thêm kịch tính.</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white shadow-2xs">
                  <Bomb className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">Ô Bom Hẹn Giờ (Tầng 5)</p>
                  <p className="text-[10px] text-stone-600">Gỡ nhanh trước khi hết lượt đếm.</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-[#FDF4E2] px-2.5 py-1.5 text-[11px] font-bold text-[#6E441F]">
              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>Từ Chủ Đề dài (+35%) &amp; Từ Cần Ôn (+25%) giúp bứt điểm rất nhanh!</span>
            </div>
          </div>
        </div>

        {/* Calibrated Match Partner Preview & Launch */}
        <div className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wide text-stone-500">
                Bạn Thi Đấu Máy Vừa Sức
              </span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-bold text-stone-700">
                Hạng {tierBot.mmr}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-stone-200 bg-[#FAF6F0] p-3">
              <PvpBotPortraitSvg tier={selectedTier} className="h-12 w-12 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-black text-stone-900">{tierBotDisplayName}</p>
                <p className="text-xs font-bold text-red-800">{tierBot.titleVi}</p>
                <p className="mt-0.5 text-[11px] text-stone-600">{tierBot.taglineVi}</p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">Tốc độ</span>
                <strong className="font-mono text-stone-900">{tierBot.wordsPerMinute} từ/ph</strong>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">Chính xác</span>
                <strong className="font-mono text-stone-900">{Math.round(tierBot.accuracy * 100)}%</strong>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">Combo</span>
                <strong className="font-mono text-stone-900">{Math.round(tierBot.comboChance * 100)}%</strong>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              data-testid="pvp-find-match-btn"
              onClick={() => handleStartMatchmaking(false)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-800 to-red-700 px-4 py-3 text-sm font-black text-white shadow-md hover:from-red-900 hover:to-red-800"
            >
              <Users className="h-4 w-4" />
              Tìm Bạn Học So Tài (Tự ghép sau 6s)
            </button>
            <button
              type="button"
              data-testid="pvp-quick-bot-btn"
              onClick={() => handleStartMatchmaking(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Đấu Luyện Ngay Với {tierBotDisplayName}
            </button>

            {/* Challenge Classmate via 4-Digit Room Code */}
            <div className="mt-1 rounded-2xl border border-sky-200 bg-sky-50/70 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-sky-950">
                  <Gamepad2 className="h-3.5 w-3.5 text-sky-700" />
                  Thách Đấu Bạn Học Bằng Mã 4 Số
                </span>
                <button
                  type="button"
                  data-testid="pvp-create-room-btn"
                  onClick={handleCreateRoomCode}
                  className="rounded-xl bg-sky-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-sky-800"
                >
                  Tạo mã phòng
                </button>
              </div>
              {createdRoomCode && (
                <p className="mt-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-center font-mono text-sm font-black tracking-widest text-red-900">
                  Mã phòng: {createdRoomCode}
                </p>
              )}
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  maxLength={4}
                  value={joinRoomInput}
                  onChange={(e) => setJoinRoomInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Nhập mã 4 số..."
                  data-testid="pvp-join-room-input"
                  className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-stone-800"
                />
                <button
                  type="button"
                  data-testid="pvp-join-room-btn"
                  onClick={handleJoinRoomCode}
                  className="shrink-0 rounded-xl bg-red-800 px-3 py-1 text-xs font-extrabold text-white hover:bg-red-900"
                >
                  Vào phòng
                </button>
              </div>
              {roomError && (
                <p className="mt-1 text-[11px] font-bold text-rose-600">{roomError}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <MascotCheerDuo
        left="dragon"
        right="panda"
        mood="idle"
        compact
        variant="parchment"
        message="Tiểu Long & Tiểu Hùng sẵn sàng cổ vũ bé so tài WordCrush Pinyin!"
      />
    </div>
  );
};
