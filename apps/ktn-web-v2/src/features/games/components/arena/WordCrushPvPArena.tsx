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
  Send,
  CheckCircle2,
} from 'lucide-react';
import { useI18n, type AppLanguage } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { chatApi } from '@/features/chat/services/chatApi';
import { playComboSfx, playSfx, playWordPronunciation } from '../../services/audioService';
import { DIFFICULTY_LIST, getDifficultyConfig } from '../../arena/difficultyEngine';
import {
  formatArenaNote,
  getLocalizedBotMeta,
  getLocalizedRankTierName,
  getLocalizedTierName,
} from '../../arena/arenaI18n';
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
  simulateBotLiveTick,
} from '../../arena/wordCrushEngine';
import { generateWordCrushBoardAsync } from '../../arena/wordCrushWorkerClient';
import {
  cancelPvPRoom,
  cancelWordCrushMatchmaking,
  connectPvPMatchSocket,
  createPvPRoom,
  fetchWordCrushMatchState,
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

const PVP_TIER_RULES: Record<DifficultyTier, { summaryVi: string; summaryEn: string }> = {
  1: {
    summaryVi: 'Bảng 7×7 · Nối ngang/dọc · Có sẵn vần Pinyin gợi ý',
    summaryEn: '7×7 Grid · Horizontal/Vertical · Pinyin hints included',
  },
  2: {
    summaryVi: 'Bảng 8×8 · Nối ngang/dọc · Gợi ý số chữ cái từng từ',
    summaryEn: '8×8 Grid · Horizontal/Vertical · Word length hints shown',
  },
  3: {
    summaryVi: 'Bảng 8×8 · Nối 8 hướng cả đường chéo',
    summaryEn: '8×8 Grid · Connect in all 8 directions including diagonals',
  },
  4: {
    summaryVi: 'Bảng 9×9 · Đoán bóng hình · Uốn 8 hướng · Có Ô Băng Giá',
    summaryEn: '9×9 Grid · Silhouette clues · 8-way bending · Ice tiles',
  },
  5: {
    summaryVi: 'Bảng 9×9 · Đoán bóng hình · Uốn 8 hướng · Ô Băng & Ô Bom',
    summaryEn: '9×9 Grid · Silhouette clues · 8-way bending · Ice & Bomb tiles',
  },
};

function formatBotDisplayName(rawName: string, lang: AppLanguage): string {
  const cleaned = rawName
    .replace(/\s*\(AI\)\s*/gi, '')
    .replace(/Tiến Sĩ Hán/gi, 'Tiến Sĩ Minh')
    .trim();
  if (lang !== 'en') return cleaned;
  return cleaned
    .replace(/^Đồng Sinh$/i, 'Little Apprentice')
    .replace(/^Tú Tài Nhí$/i, 'Junior Scholar')
    .replace(/^Cử Nhân$/i, 'Bright Graduate')
    .replace(/^Tiến Sĩ Minh$/i, 'Master Minh')
    .replace(/^Trạng Nguyên$/i, 'Grand Champion');
}

function formatOpponentEvent(rawEvent?: string | null, lang: AppLanguage = 'vi'): string {
  if (!rawEvent) {
    return lang === 'en'
      ? 'Both players are solving the same Pinyin board!'
      : 'Hai bạn đang cùng giải chung 1 bảng chữ Pinyin!';
  }
  const cleaned = rawEvent
    .replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\s]+/u, '')
    .replace(/\s*\(AI\)\s*/gi, '')
    .replace(/Tiến Sĩ Hán/gi, 'Tiến Sĩ Minh')
    .trim();
  if (lang !== 'en') return cleaned;
  return formatBotDisplayName(cleaned, 'en')
    .replace(/vừa ghép chuẩn\s*/gi, 'just matched ')
    .replace(/đang dẫn trước/gi, 'is taking the lead')
    .replace(/đạt chuỗi combo/gi, 'hit combo streak');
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
  const { lang, tr } = useI18n();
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
  const [createdRoomExpiresAtMs, setCreatedRoomExpiresAtMs] = useState<number | null>(null);
  const [roomRemainingSec, setRoomRemainingSec] = useState(0);
  const [joinRoomInput, setJoinRoomInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const isStaffArenaUser = user?.role === 'teacher' || user?.role === 'admin';
  const teacherClassOptions = Array.from(
    new Set(
      [
        user?.classCode,
        ...(Array.isArray(user?.assignedClasses) ? user.assignedClasses : []),
      ]
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const [selectedShareClass, setSelectedShareClass] = useState<string>(
    () => teacherClassOptions[0] || ''
  );
  const [sharingRoomToChat, setSharingRoomToChat] = useState(false);
  const [sharedRoomNotice, setSharedRoomNotice] = useState<string | null>(null);

  useEffect(() => {
    if (teacherClassOptions.length > 0 && !teacherClassOptions.includes(selectedShareClass)) {
      setSelectedShareClass(teacherClassOptions[0]);
    }
  }, [teacherClassOptions.join(','), selectedShareClass]);
  const [oppCursor, setOppCursor] = useState<{ row: number; col: number } | null>(null);
  const [sabotage, setSabotage] = useState<{ kind: 'mist' | 'freeze'; fromName: string; untilMs: number } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);

  flashcardsRef.current = flashcards;

  useEffect(() => {
    let cancelled = false;
    loadSmartWordCrushFlashcards(selectedLevelId, user)
      .then((cards) => {
        if (!cancelled) {
          setFlashcards(cards);
          flashcardsRef.current = cards;
        }
      })
      .catch(() => undefined);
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
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);
  const syncInFlightRef = useRef(false);
  const settlingRef = useRef(false);
  const localDoneRef = useRef(false);
  const wsConnectedRef = useRef(false);
  const wsHandleRef = useRef<PvPSocketHandle | null>(null);
  const roomWsRef = useRef<PvPSocketHandle | null>(null);
  const forfeitConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const myStatsRef = useRef({ score: 0, words: 0, bestCombo: 0, accuracy: 100 });

  const cfg = getDifficultyConfig(selectedTier);
  const tierBot = KTN_ARENA_BOTS[selectedTier];
  const tierBotMeta = getLocalizedBotMeta(tierBot, lang);
  const tierBotDisplayName = tierBotMeta.name;
  const localizedTierName = getLocalizedTierName(cfg.tier, lang, cfg.nameVi);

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
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
      if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);
      if (forfeitConfirmTimerRef.current) clearTimeout(forfeitConfirmTimerRef.current);
      searchAbortRef.current?.abort();
      syncAbortRef.current?.abort();
      roomWsRef.current?.close();
      wsHandleRef.current?.close();
      cancelWordCrushMatchmaking();
    };
  }, []);

  const stopSearchLoop = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
  };

  const beginMatch = async (startedMatch: PvPMatchState) => {
    stopSearchLoop();
    roomWsRef.current?.close();
    roomWsRef.current = null;
    settlingRef.current = false;
    syncInFlightRef.current = false;
    wsConnectedRef.current = false;
    if (forfeitConfirmTimerRef.current) {
      clearTimeout(forfeitConfirmTimerRef.current);
      forfeitConfirmTimerRef.current = null;
    }
    myStatsRef.current = { score: 0, words: 0, bestCombo: 0, accuracy: 100 };

    let cards = flashcardsRef.current;
    try {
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
      setRemainingSec(
        typeof startedMatch.remainingSec === 'number' && startedMatch.remainingSec > 0
          ? startedMatch.remainingSec
          : startedMatch.durationSec || 90
      );
      setOppCursor(null);
      setSabotage(null);
      setWsConnected(false);
      setConfirmForfeit(false);
      setFlashHint(null);
      resetMood();
      setPhase('playing');
      playSfx('win');
    } catch {
      setRoomError(tr('Chưa tải được bàn chơi lúc này — em thử lại nhé!', 'Could not load the game board right now — please try again!'));
      setPhase('lobby');
    }
  };

  const handleCreateRoomCode = async (): Promise<string | null> => {
    setRoomError(null);
    setSharedRoomNotice(null);
    try {
      const res = await createPvPRoom({ difficulty: selectedTier, levelId: selectedLevelId });
      if (res.ok && res.roomCode) {
        const expMs = res.expiresAt ? Date.parse(res.expiresAt) : Date.now() + 300_000;
        setCreatedRoomCode(res.roomCode);
        setCreatedRoomMatchId(res.matchId || null);
        setCreatedRoomExpiresAtMs(Number.isFinite(expMs) ? expMs : Date.now() + 300_000);
        setRoomRemainingSec(300);
        return res.roomCode;
      }
      setRoomError(res.message || tr('Không tạo được phòng.', 'Could not create room.'));
      return null;
    } catch {
      setRoomError(tr('Không tạo được phòng.', 'Could not create room.'));
      return null;
    }
  };

  const handleCreateAndShareRoomToClass = async () => {
    const targetCls = (selectedShareClass || teacherClassOptions[0] || '').trim().toUpperCase();
    if (!targetCls || sharingRoomToChat) return;
    setSharingRoomToChat(true);
    setRoomError(null);
    setSharedRoomNotice(null);
    try {
      const code = createdRoomCode || (await handleCreateRoomCode());
      if (!code) return;
      const trackMeta = FLASHCARD_LEVELS.find((l) => l.id === selectedLevelId);
      const trackLabel = (lang === 'en' ? trackMeta?.labelEn : trackMeta?.labelVi) || selectedLevelId.toUpperCase();
      const inviteText = tr(
        `🎮 Đấu trường WordCrush Pinyin lớp ${targetCls} (${trackLabel} · Tầng ${cfg.tier} ${localizedTierName}) — Mã phòng 4 số: ${code}. Các em mở mục Trò chơi -> Đấu 1v1 -> Nhập mã ${code} để vào so tài trực tiếp nhé!`,
        `🎮 WordCrush Pinyin Arena for class ${targetCls} (${trackLabel} · Tier ${cfg.tier}) — 4-digit Room Code: ${code}. Open Games -> 1v1 Arena -> Enter code ${code} to join!`
      );
      await chatApi.sendMessage({
        roomId: `class:${targetCls}`,
        classCode: targetCls,
        content: inviteText,
        clientMessageId: `arena-invite-${targetCls}-${code}-${Date.now()}`,
      });
      setSharedRoomNotice(
        tr(
          `Đã gửi mã phòng ${code} vào Nhắn tin lớp ${targetCls}!`,
          `Sent room code ${code} to ${targetCls} class chat!`
        )
      );
    } catch (err) {
      setRoomError(
        err instanceof Error
          ? err.message
          : tr('Chưa gửi được mã phòng vào Nhắn tin lớp.', 'Could not send room code to class chat.')
      );
    } finally {
      setSharingRoomToChat(false);
    }
  };

  const handleCancelRoomCode = async () => {
    const code = createdRoomCode;
    const mid = createdRoomMatchId;
    roomWsRef.current?.close();
    roomWsRef.current = null;
    setCreatedRoomCode(null);
    setCreatedRoomMatchId(null);
    setCreatedRoomExpiresAtMs(null);
    setRoomRemainingSec(0);
    try {
      await cancelPvPRoom({ roomCode: code, matchId: mid });
    } catch {
      // ignore transient room cancel error
    }
  };

  // Auto-enter match when classmate joins our created 4-digit room (WS push + 3s GET fallback)
  useEffect(() => {
    if (phase !== 'lobby' || !createdRoomMatchId) {
      return;
    }
    let cancelled = false;
    let pollInFlight = false;
    const targetMatchId = createdRoomMatchId;
    const expMs = createdRoomExpiresAtMs || Date.now() + 300_000;

    const countdown = setInterval(() => {
      const rem = Math.max(0, Math.ceil((expMs - Date.now()) / 1000));
      setRoomRemainingSec(rem);
      if (rem <= 0 && !cancelled) {
        cancelled = true;
        setCreatedRoomCode(null);
        setCreatedRoomMatchId(null);
        setCreatedRoomExpiresAtMs(null);
        setRoomError(tr('Mã phòng 4 số đã hết hạn 5 phút — hãy tạo mã mới nhé.', 'Room code expired after 5 minutes — please create a new one.'));
      }
    }, 1000);

    if (targetMatchId.startsWith('local-room-')) {
      return () => clearInterval(countdown);
    }

    const enterActiveRoom = (activeMatch: PvPMatchState) => {
      if (cancelled) return;
      cancelled = true;
      clearInterval(countdown);
      roomWsRef.current?.close();
      roomWsRef.current = null;
      setCreatedRoomCode(null);
      setCreatedRoomMatchId(null);
      setCreatedRoomExpiresAtMs(null);
      setRoomRemainingSec(0);
      void beginMatch(activeMatch);
    };

    roomWsRef.current?.close();
    roomWsRef.current = connectPvPMatchSocket(targetMatchId, user?.email, {
      onMatchSync: (live) => {
        if (live && live.status === 'active') {
          enterActiveRoom(live);
        }
      },
    });

    const pollTimer = setInterval(async () => {
      if (
        cancelled ||
        pollInFlight ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden')
      ) {
        return;
      }
      pollInFlight = true;
      try {
        const check = await fetchWordCrushMatchState(targetMatchId);
        if (check && check.status === 'active') {
          enterActiveRoom(check);
        } else if (check && check.status === 'cancelled') {
          cancelled = true;
          setCreatedRoomCode(null);
          setCreatedRoomMatchId(null);
          setCreatedRoomExpiresAtMs(null);
          setRoomRemainingSec(0);
        }
      } catch {
        // transient polling failure will retry on next tick
      } finally {
        pollInFlight = false;
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(countdown);
      clearInterval(pollTimer);
      roomWsRef.current?.close();
      roomWsRef.current = null;
    };
  }, [phase, createdRoomMatchId]);

  const autoJoinFromUrlRef = useRef<string>('');

  const handleJoinRoomCode = async (overrideCode?: string) => {
    const clean = (overrideCode ?? joinRoomInput).replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setRoomError(tr('Vui lòng nhập đủ 4 chữ số mã phòng.', 'Please enter all 4 digits of the room code.'));
      return;
    }
    setRoomError(null);
    try {
      const res = await joinPvPRoom({ roomCode: clean });
      if (res.ok && res.match) {
        void beginMatch(res.match);
      } else {
        const msg = String(res.message || '');
        const isExpiredOrMissing =
          /hết hạn|expired|không tìm thấy|not found|đóng|closed|404/i.test(msg) || Boolean(overrideCode);
        setRoomError(
          isExpiredOrMissing
            ? tr(
                'Phòng thi đấu này đã khép lại, em chờ cô mở phòng mới nhé!',
                'This arena room has closed — please wait for your teacher to open a new one!'
              )
            : msg || tr('Không vào được phòng đấu.', 'Could not join the room.')
        );
      }
    } catch {
      setRoomError(tr('Không vào được phòng đấu.', 'Could not join the room.'));
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || phase !== 'lobby') return;
    const rawSearch =
      window.location.search ||
      (window.location.hash.includes('?')
        ? window.location.hash.slice(window.location.hash.indexOf('?'))
        : '');
    const sp = new URLSearchParams(rawSearch);
    const code = (sp.get('roomCode') || '').replace(/\D/g, '').slice(0, 4);
    if (code.length === 4 && autoJoinFromUrlRef.current !== code) {
      autoJoinFromUrlRef.current = code;
      setJoinRoomInput(code);
      void handleJoinRoomCode(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handleStartMatchmaking = async (instantBot = false) => {
    stopSearchLoop();
    if (createdRoomCode || createdRoomMatchId) {
      void handleCancelRoomCode();
    }
    setPhase('searching');
    setSearchElapsed(0);
    const searchStartMs = performance.now();
    const ac = new AbortController();
    searchAbortRef.current = ac;

    const userPayload = {
      email: user?.email,
      name: user?.name,
      classCode: user?.classCode ?? undefined,
    };

    if (!instantBot) {
      pollTimerRef.current = setInterval(() => {
        const sec = Math.max(0, Math.floor((performance.now() - searchStartMs) / 1000));
        setSearchElapsed(sec);
      }, 500);
    }

    let initial: Awaited<ReturnType<typeof matchmakeWordCrushPvP>>;
    try {
      initial = await matchmakeWordCrushPvP({
        difficulty: selectedTier,
        levelId: selectedLevelId,
        preferBot: instantBot,
        allowBotFallback: instantBot,
        elapsedWaitMs: 0,
        signal: ac.signal,
        user: userPayload,
      });
    } catch {
      if (!ac.signal.aborted) {
        stopSearchLoop();
        setRoomError(tr('Chưa ghép được trận lúc này — em thử lại nhé!', 'Could not start matchmaking right now — please try again!'));
        setPhase('lobby');
      }
      return;
    }

    if (ac.signal.aborted) return;
    if (initial.status === 'matched' && initial.match) {
      beginMatch(initial.match);
      return;
    }

    const pollNext = () => {
      if (ac.signal.aborted) return;
      searchTimeoutRef.current = setTimeout(async () => {
        if (ac.signal.aborted) return;
        try {
          const elapsedWaitMs = Math.max(0, Math.round(performance.now() - searchStartMs));
          setSearchElapsed(Math.floor(elapsedWaitMs / 1000));
          const allowFallback = elapsedWaitMs >= 6000;
          const res = await matchmakeWordCrushPvP({
            difficulty: selectedTier,
            levelId: selectedLevelId,
            preferBot: false,
            allowBotFallback: allowFallback,
            elapsedWaitMs,
            signal: ac.signal,
            user: userPayload,
          });
          if (ac.signal.aborted) return;
          if (res.status === 'matched' && res.match) {
            void beginMatch(res.match);
            return;
          }
        } catch {
          // retry matchmaking on next poll tick
        }
        if (!ac.signal.aborted) pollNext();
      }, 1500);
    };
    pollNext();
  };

  const handleCancelSearch = async () => {
    stopSearchLoop();
    try {
      await cancelWordCrushMatchmaking();
    } catch {
      // ignore transient cancel error
    }
    setPhase('lobby');
  };

  const settleLiveMatch = async (
    targetMatchId: string,
    opts: { done?: boolean; forfeit?: boolean; retryAttempt?: number } = { done: true }
  ) => {
    if (settlingRef.current) return;
    settlingRef.current = true;
    if (opts.done) {
      localDoneRef.current = true;
    }
    const attempt = opts.retryAttempt ?? 0;
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
    syncAbortRef.current?.abort();
    syncInFlightRef.current = false;

    if (attempt === 0) {
      if (opts.forfeit) {
        wsHandleRef.current?.sendFinish({
          score: myStatsRef.current.score,
          wordsCrushed: myStatsRef.current.words,
          forfeit: true,
        });
      } else if (opts.done) {
        wsHandleRef.current?.sendFinish({
          score: myStatsRef.current.score,
          wordsCrushed: myStatsRef.current.words,
        });
      }
    }

    const finished = await syncWordCrushMatchState({
      matchId: targetMatchId,
      score: myStatsRef.current.score,
      wordsCrushed: myStatsRef.current.words,
      bestCombo: myStatsRef.current.bestCombo,
      accuracy: myStatsRef.current.accuracy,
      done: opts.done ?? true,
      forfeit: opts.forfeit,
      silentBackgroundSync: false,
    });
    setConfirmForfeit(false);
    if (finished && (finished.status === 'finished' || Boolean(finished.myBreakdown))) {
      wsHandleRef.current?.close();
      setMatch(finished);
      setRemainingSec(0);
      setPhase('result');
      playSfx(
        opts.forfeit
          ? 'gameover'
          : finished.myBreakdown && finished.myBreakdown.finalArenaPoints >= 0
          ? 'win'
          : 'gameover'
      );
      onMatchFinished?.();
      return;
    }
    if (opts.forfeit) {
      wsHandleRef.current?.close();
      settlingRef.current = false;
      setPhase('lobby');
      return;
    }
    // Clock skew (<2s remaining -> server returned status: 'active') or transient POST failure: keep socket alive & auto-retry
    if (finished) {
      setMatch(finished);
    }
    settlingRef.current = false;
    if (attempt < 4) {
      const skewRemMs = Number((finished as { remainingMs?: number } | null)?.remainingMs ?? 0);
      const retryDelayMs =
        finished && finished.status === 'active'
          ? Math.min(2600, Math.max(450, (skewRemMs > 0 ? skewRemMs : 600) + 250))
          : Math.min(3000, 900 * (attempt + 1));
      syncTimeoutRef.current = setTimeout(() => {
        void settleLiveMatch(targetMatchId, { ...opts, retryAttempt: attempt + 1 });
      }, retryDelayMs);
    }
  };

  const runSingleFlightProgressSync = async (targetMatchId: string) => {
    if (syncInFlightRef.current || settlingRef.current) return;
    syncInFlightRef.current = true;
    const ac = new AbortController();
    syncAbortRef.current = ac;
    try {
      const next = await syncWordCrushMatchState({
        matchId: targetMatchId,
        score: myStatsRef.current.score,
        wordsCrushed: myStatsRef.current.words,
        bestCombo: myStatsRef.current.bestCombo,
        accuracy: myStatsRef.current.accuracy,
        signal: ac.signal,
        silentBackgroundSync: true,
      });
      if (!next || ac.signal.aborted || settlingRef.current) return;
      setMatch(next);
      if (typeof next.remainingSec === 'number') {
        setRemainingSec(next.remainingSec);
      }
      if (next.status === 'finished') {
        settlingRef.current = true;
        if (countdownRef.current) {
          clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
        if (syncTimeoutRef.current) {
          clearTimeout(syncTimeoutRef.current);
          syncTimeoutRef.current = null;
        }
        wsHandleRef.current?.close();
        setPhase('result');
        playSfx(next.myBreakdown && next.myBreakdown.finalArenaPoints >= 0 ? 'win' : 'gameover');
        onMatchFinished?.();
      }
    } finally {
      if (syncAbortRef.current === ac) {
        syncAbortRef.current = null;
      }
      syncInFlightRef.current = false;
    }
  };

  // Match live monotonic clock + client-side Bot tick + adaptive single-flight sync
  useEffect(() => {
    if (phase !== 'playing' || !match) return;
    if (countdownRef.current) clearInterval(countdownRef.current);
    if (syncTimeoutRef.current) clearTimeout(syncTimeoutRef.current);

    let cancelled = false;
    const matchId = match.id;
    const isPureBot = Boolean(match.isBot && !match.isGhost);
    const isGhost = Boolean(match.isGhost);
    const durationSec = match.durationSec || 90;
    const initialRemSec =
      typeof match.remainingSec === 'number' && match.remainingSec > 0
        ? match.remainingSec
        : durationSec;
    const startPerfMs = performance.now();
    const botProfile = KTN_ARENA_BOTS[match.difficulty || selectedTier];
    const boardSeed = match.boardSeed;

    localDoneRef.current = false;
    wsConnectedRef.current = false;
    wsHandleRef.current?.close();
    wsHandleRef.current =
      !isPureBot && !isGhost
        ? connectPvPMatchSocket(matchId, user?.email, {
            onOpen: () => {
              wsConnectedRef.current = true;
              setWsConnected(true);
            },
            onClose: () => {
              wsConnectedRef.current = false;
              setWsConnected(false);
              if (localDoneRef.current && !settlingRef.current && !cancelled) {
                if (syncTimeoutRef.current) {
                  clearTimeout(syncTimeoutRef.current);
                  syncTimeoutRef.current = null;
                }
                syncTimeoutRef.current = setTimeout(() => {
                  if (!cancelled && !settlingRef.current) {
                    void settleLiveMatch(matchId, { done: true });
                  }
                }, 300);
              }
            },
            onMatchSync: (live) => {
              setMatch((prev) => (prev ? { ...prev, ...live } : live));
            },
            onOppCursor: (pos) => setOppCursor(pos),
            onSabotage: (sab) => setSabotage(sab),
            onSettleReady: () => {
              void settleLiveMatch(matchId, { done: true });
            },
          })
        : null;

    countdownRef.current = setInterval(() => {
      if (cancelled || settlingRef.current) return;
      const elapsedLocalSec = (performance.now() - startPerfMs) / 1000;
      const remSec = Math.max(0, Math.ceil(initialRemSec - elapsedLocalSec));
      setRemainingSec((prev) => (prev === remSec ? prev : remSec));

      if (isPureBot) {
        const elapsedTotalSec = Math.min(
          durationSec,
          Math.max(0, durationSec - initialRemSec + elapsedLocalSec)
        );
        const botTick = simulateBotLiveTick(botProfile, boardSeed, elapsedTotalSec, durationSec);
        setMatch((prev) => {
          if (!prev || prev.id !== matchId) return prev;
          if (
            prev.player2.score === botTick.score &&
            prev.player2.wordsCrushed === botTick.wordsCrushed
          ) {
            return prev;
          }
          return {
            ...prev,
            remainingSec: remSec,
            player2: {
              ...prev.player2,
              score: botTick.score,
              wordsCrushed: botTick.wordsCrushed,
              bestCombo: botTick.bestCombo,
              accuracy: botTick.accuracy,
              done: botTick.done,
              latestEvent: botTick.latestEvent ?? prev.player2.latestEvent,
            },
          };
        });
      }

      if (remSec <= 0) {
        void settleLiveMatch(matchId, { done: true });
      }
    }, 250);

    const scheduleNextSync = () => {
      if (cancelled || isPureBot || settlingRef.current) return;
      const delayMs = wsConnectedRef.current && !isGhost ? 25_000 : 3_000;
      syncTimeoutRef.current = setTimeout(async () => {
        if (cancelled || settlingRef.current) return;
        try {
          await runSingleFlightProgressSync(matchId);
        } catch {
          // transient sync failure will retry on next tick
        }
        if (!cancelled && !settlingRef.current) scheduleNextSync();
      }, delayMs);
    };
    scheduleNextSync();

    return () => {
      cancelled = true;
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      syncAbortRef.current?.abort();
      syncInFlightRef.current = false;
      wsConnectedRef.current = false;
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

      myStatsRef.current = {
        score: nextScore,
        words: nextWords,
        bestCombo: nextBestCombo,
        accuracy: acc,
      };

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
      const targetMeaning =
        lang === 'en'
          ? outcome.matchedTarget.meaningEn || outcome.matchedTarget.meaning
          : outcome.matchedTarget.meaning;
      setFlashHint({
        ok: true,
        text: `+${outcome.pointsEarned}${tr('đ', ' pts')} · ${outcome.matchedTarget.pinyin} (${targetMeaning})${
          outcome.bombExploded ? tr(' · Nổ bom -45đ', ' · Bomb blast -45 pts') : ''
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

      const isPureBot = Boolean(match.isBot && !match.isGhost);
      if (!isPureBot && !wsConnectedRef.current) {
        void runSingleFlightProgressSync(match.id).catch(() => undefined);
      }
    } else {
      setCombo(0);
      playSfx('err');
      triggerMood('oops', 900);
      setFlashHint({
        ok: false,
        text: tr('Từ chưa khớp bảng chữ Pinyin — thử nối lại nhé!', 'No Pinyin match on the board — try connecting again!'),
      });
    }
  };

  const handleRequestForfeit = () => {
    if (!match || settlingRef.current) return;
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      if (forfeitConfirmTimerRef.current) clearTimeout(forfeitConfirmTimerRef.current);
      forfeitConfirmTimerRef.current = setTimeout(() => {
        setConfirmForfeit(false);
      }, 4500);
      return;
    }
    if (forfeitConfirmTimerRef.current) {
      clearTimeout(forfeitConfirmTimerRef.current);
      forfeitConfirmTimerRef.current = null;
    }
    void settleLiveMatch(match.id, { forfeit: true, done: true });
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
          {tr('Đang tìm bạn đấu WordCrush Pinyin...', 'Finding a WordCrush Pinyin match...')} ({searchElapsed}s)
        </h3>
        <p className="mt-1 text-sm font-medium text-stone-600">
          {tr('Tầng', 'Tier')} {cfg.tier} — {localizedTierName} (
          {tr(`Nhân ${cfg.multiplier}× điểm BXH`, `${cfg.multiplier}× Leaderboard Pts`)}) · {tr('Chủ đề', 'Topic')}{' '}
          <span className="font-bold">
            {(lang === 'en' ? activeTrack?.labelEn : activeTrack?.labelVi) || selectedLevelId.toUpperCase()}
          </span>
        </p>
        <p className="mt-2 text-xs font-semibold text-amber-800">
          {tr(
            'Nếu chưa có bạn học sẵn sàng sau 6 giây, hệ thống tự mời ',
            'If no classmate is ready within 6 seconds, we will invite '
          )}
          <span className="font-black">{tierBotDisplayName}</span> ({tr('Hạng', 'Rating')} {tierBot.mmr})
          {tr(' so tài cùng bé!', ' to play with you!')}
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            data-testid="pvp-instant-bot-btn"
            onClick={() => handleStartMatchmaking(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-red-800 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-red-900"
          >
            <Bot className="h-4 w-4" />
            {tr('Đấu ngay với', 'Play now vs')} {tierBotDisplayName}
          </button>
          <button
            type="button"
            onClick={handleCancelSearch}
            className="rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            {tr('Hủy tìm trận', 'Cancel search')}
          </button>
        </div>

        <MascotCheerDuo
          left="dragon"
          right="panda"
          mood="cheer"
          compact
          variant="parchment"
          message={tr(
            `Tiểu Long & Tiểu Hùng đang tìm bạn đấu vừa sức... (${searchElapsed}s)`,
            `Little Dragon & Little Panda are finding a fair match... (${searchElapsed}s)`
          )}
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
    const oppName = formatBotDisplayName(oppPlayer.name, lang);
    const oppInitials = oppName
      .split(/\s+/)
      .filter(Boolean)
      .slice(-2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'HV';
    const activeMatchCfg = getDifficultyConfig(match.difficulty || selectedTier);
    const activeMatchTierName = getLocalizedTierName(activeMatchCfg.tier, lang, activeMatchCfg.nameVi);
    const oppLatestEvent = 'latestEvent' in oppPlayer ? oppPlayer.latestEvent : undefined;

    return (
      <div className="space-y-3" data-testid="pvp-live-arena">
        {/* Dual Player Live HUD */}
        <div className="mx-auto max-w-2xl rounded-2xl border-2 border-[#7C4D25] bg-gradient-to-r from-red-950 via-red-900 to-[#5C3718] p-2 text-white shadow-lg sm:rounded-3xl sm:p-4">
          <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-[10px] font-black text-red-950 sm:h-10 sm:w-10 sm:rounded-2xl sm:text-xs">
                {tr('BẠN', 'YOU')}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold leading-tight sm:text-sm">
                  {myPlayer.name}{' '}
                  <span className="hidden text-amber-300 sm:inline">({tr('Hạng', 'Rating')} {myPlayer.mmr})</span>
                </p>
                <p className="truncate font-mono text-sm font-black leading-tight text-amber-200 sm:text-lg">
                  {myScore} <span className="text-[10px] font-bold sm:text-sm">{tr('điểm', 'pts')}</span> · {myWords} <span className="text-[10px] font-bold sm:text-sm">{tr('từ', 'w')}</span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-center">
              <div className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 font-mono text-xs font-black text-amber-300 sm:gap-1.5 sm:px-3 sm:py-1 sm:text-sm">
                <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                {remainingSec}s
              </div>
              <span className="mt-0.5 hidden text-[10px] font-bold uppercase tracking-wider text-amber-200/80 sm:block">
                {tr('Tầng', 'Tier')} {activeMatchCfg.tier} · {activeMatchTierName} ({activeMatchCfg.multiplier}×)
              </span>
            </div>

            <div className="flex min-w-0 items-center gap-1.5 text-right sm:gap-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold leading-tight sm:text-sm">
                  {oppName} <span className="hidden text-sky-200 sm:inline">({tr('Hạng', 'Rating')} {oppPlayer.mmr})</span>
                </p>
                <p className="truncate font-mono text-sm font-black leading-tight text-sky-200 sm:text-lg">
                  {oppPlayer.score} <span className="text-[10px] font-bold sm:text-sm">{tr('điểm', 'pts')}</span> · {oppPlayer.wordsCrushed} <span className="text-[10px] font-bold sm:text-sm">{tr('từ', 'w')}</span>
                </p>
              </div>
              {match.isGhost ? (
                <div
                  data-testid="pvp-opp-avatar-ghost"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-300/60 bg-indigo-950/75 text-sm shadow-xs sm:h-10 sm:w-10 sm:rounded-2xl sm:text-lg"
                  aria-label={tr('Kỷ lục bạn học', 'Classmate ghost')}
                >
                  👻
                </div>
              ) : !match.isBot ? (
                <div
                  data-testid="pvp-opp-avatar-human"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-200/70 bg-sky-600 text-[10px] font-black text-white shadow-xs sm:h-10 sm:w-10 sm:rounded-2xl sm:text-xs"
                  aria-label={oppName}
                >
                  {oppInitials}
                </div>
              ) : (
                <div data-testid="pvp-opp-avatar-bot" className="shrink-0">
                  <PvpBotPortraitSvg tier={activeMatchCfg.tier} className="h-8 w-8 sm:h-10 sm:w-10" />
                </div>
              )}
            </div>
          </div>

          {/* Tug-of-war score bar */}
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sky-500/40 sm:mt-3 sm:h-2.5">
            <div
              className="h-full bg-gradient-to-r from-amber-300 to-amber-500 transition-all duration-500"
              style={{ width: `${myPct}%` }}
            />
          </div>

          <div className="mt-1.5 flex flex-nowrap items-center justify-between gap-1.5 text-[11px] sm:mt-2 sm:flex-wrap sm:gap-2 sm:text-xs">
            <div className="flex min-w-0 items-center gap-1.5 sm:flex-wrap sm:gap-2">
              {wsConnected && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-black text-emerald-200 sm:px-2">
                  <Wifi className="h-3 w-3" />
                  <span className="hidden sm:inline">{tr('Kết nối trực tiếp ổn định', 'Live connection stable')}</span>
                </span>
              )}
              {match.isGhost && (
                <span className="shrink-0 rounded-full border border-indigo-400/40 bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-black text-indigo-200 sm:px-2">
                  {tr('Thử thách kỷ lục bạn học', 'Classmate ghost challenge')}
                </span>
              )}
              <span className="truncate text-amber-100/90">
                {formatOpponentEvent(oppLatestEvent, lang)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {confirmForfeit && (
                <button
                  type="button"
                  data-testid="pvp-forfeit-cancel-btn"
                  onClick={() => setConfirmForfeit(false)}
                  className="rounded-xl border border-amber-200/40 bg-black/35 px-2 py-1 text-[11px] font-bold text-amber-100 hover:bg-black/55"
                >
                  {tr('Chơi tiếp', 'Keep playing')}
                </button>
              )}
              <button
                type="button"
                data-testid="pvp-forfeit-btn"
                onClick={handleRequestForfeit}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                  confirmForfeit
                    ? 'border-amber-300 bg-rose-700 text-white shadow'
                    : 'border-rose-300/40 bg-rose-950/60 text-rose-200 hover:bg-rose-800'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {confirmForfeit
                  ? tr('Xác nhận rời trận (-25% điểm)', 'Confirm leave (-25% pts)')
                  : tr('Rời trận sớm (trừ thêm 25% điểm)', 'Leave early (25% extra deduction)')}
              </button>
            </div>
          </div>
        </div>

        <WordCrushBoard
          board={board}
          combo={combo}
          compactClues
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
    const oppName = formatBotDisplayName(oppPlayer.name, lang);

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
              ? tr(
                  'Xuất sắc! Tiểu Long & Tiểu Hùng chúc mừng bé chiến thắng WordCrush Pinyin!',
                  'Awesome! Little Dragon & Little Panda congratulate you on winning WordCrush Pinyin!'
                )
              : isDraw
              ? tr(
                  'Hai bạn ngang tài ngang sức quá — ván sau bứt phá nhé!',
                  'What an even match — take the lead next round!'
                )
              : tr(
                  'Cố lên nhé! Chỉ một chút nữa là bé vượt qua rồi!',
                  'Keep going! You were right on the verge of victory!'
                )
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
            {isWin
              ? tr('Chiến Thắng Vang Dội!', 'Resounding Victory!')
              : isDraw
              ? tr('Bất Phân Thắng Bại!', 'Close Draw!')
              : tr('Chưa Vượt Qua — Cố Lên Nhé!', 'Almost There — Keep Going!')}
          </h3>
          <p className="mt-1 text-sm font-medium text-stone-600">
            {tr('WordCrush Pinyin Đối Kháng', 'WordCrush Pinyin 1v1')} · {tr('Tầng', 'Tier')} {cfg.tier} (
            {localizedTierName} {cfg.multiplier}×)
          </p>
          {(match.unranked || isStaffArenaUser) && (
            <p
              data-testid="pvp-unranked-exhibition-badge"
              className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-0.5 text-xs font-extrabold text-amber-900"
            >
              <Sparkles className="h-3.5 w-3.5 text-red-800" />
              {tr(
                'Giao lưu cùng Giáo viên · Không cộng/trừ điểm BXH học sinh',
                'Teacher Exhibition Match · Student rankings unaffected'
              )}
            </p>
          )}
        </div>

        {/* Score Comparison */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-amber-200 bg-white p-4">
          <div className="rounded-xl bg-amber-50 p-3 text-center">
            <p className="text-xs font-bold text-stone-500">{myPlayer.name}</p>
            <p className="font-mono text-2xl font-black text-red-900">{myScore}</p>
            <p className="text-xs font-semibold text-stone-600">
              {myWords} {tr('từ', 'words')} · Combo ×{bestCombo}
            </p>
          </div>
          <div className="rounded-xl bg-sky-50 p-3 text-center">
            <p className="text-xs font-bold text-stone-500">{oppName}</p>
            <p className="font-mono text-2xl font-black text-sky-900">{oppPlayer.score}</p>
            <p className="text-xs font-semibold text-stone-600">
              {oppPlayer.wordsCrushed} {tr('từ', 'words')} · {oppPlayer.accuracy}%
            </p>
          </div>
        </div>

        {/* Signed BXH Points + Rank Delta */}
        {bd && (
          <div className="mt-4 rounded-2xl border border-stone-200 bg-white/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase text-stone-500">
                  {tr('Điểm Bảng Xếp Hạng', 'Leaderboard Points')}
                </span>
                <p
                  data-testid="pvp-ap-delta"
                  className={`font-mono text-2xl font-black ${
                    bd.finalArenaPoints >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {bd.finalArenaPoints >= 0 ? `+${bd.finalArenaPoints}` : bd.finalArenaPoints}{' '}
                  {tr('điểm', 'pts')}
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold uppercase text-stone-500">
                  {tr('Điểm Trình Độ Khoa Bảng', 'Hall of Fame Rating')}
                </span>
                <p
                  data-testid="pvp-mmr-delta"
                  className={`font-mono text-2xl font-black ${
                    bd.mmrDelta >= 0 ? 'text-amber-700' : 'text-rose-600'
                  }`}
                >
                  {bd.mmrDelta >= 0 ? `+${bd.mmrDelta}` : bd.mmrDelta} {tr('hạng', 'rating')}
                </p>
              </div>
            </div>
            <ul className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-xs text-stone-600">
              {bd.notes.map((n, i) => (
                <li key={i}>• {formatArenaNote(n, lang)}</li>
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
            {tr('Tái đấu ngay', 'Rematch now')}
          </button>
          {onOpenLeaderboard && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900 hover:bg-amber-100"
            >
              <Trophy className="h-4 w-4" />
              {tr('Xem BXH', 'View Rankings')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPhase('lobby')}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-4 w-4" />
            {tr('Đổi độ khó', 'Change Difficulty')}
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
              {tr('ĐẤU TRƯỜNG 1V1 · WORDCRUSH PINYIN', '1V1 ARENA · WORDCRUSH PINYIN')}
            </div>
            <h3 className="mt-1.5 text-xl font-black text-red-950">
              {tr(
                'Thách Đấu Bạn Học Hoặc Bạn Máy Thông Minh',
                'Challenge a Classmate or Smart Practice Partner'
              )}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-stone-700 sm:text-sm">
              {tr('Cả hai thi đấu trên ', 'Both players compete on ')}
              <span className="font-bold text-red-900">
                {tr('cùng 1 bảng chữ Pinyin 90 giây', 'the same 90-second Pinyin board')}
              </span>
              {isStaffArenaUser ? (
                <>
                  {tr('. Chế độ Giáo viên hỗ trợ ', '. Teacher mode lets you ')}
                  <span className="font-bold text-emerald-700">
                    {tr('tạo phòng 4 số gửi vào Nhắn tin lớp hoặc đấu mẫu trực tiếp', 'share 4-digit room codes to Class Chat or run live demos')}
                  </span>
                  {tr(' — không cộng/trừ điểm BXH của học sinh.', ' — without affecting student leaderboard scores.')}
                </>
              ) : (
                <>
                  {tr('. Thắng nhận thêm ', '. Winners earn bonus ')}
                  <span className="font-bold text-emerald-700">
                    {tr('điểm BXH & điểm hạng', 'Leaderboard Pts & Rating')}
                  </span>
                  {tr(
                    ', thua bị trừ nhẹ. Nếu chưa có bạn học ghép phòng, hệ thống tự mời bạn máy đúng trình độ!',
                    ', with a small deduction on defeat. If no classmate is waiting, we match you with a level-matched partner!'
                  )}
                </>
              )}
            </p>
          </div>
          {isStaffArenaUser ? (
            <div
              data-testid="pvp-teacher-exhibition-card"
              className="shrink-0 rounded-2xl border border-amber-300 bg-white/95 px-4 py-2.5 text-left shadow-xs sm:text-right"
            >
              <span className="text-[11px] font-bold text-amber-800">
                {tr('Chế độ Giáo viên', 'Teacher Mode')}
              </span>
              <p className="text-base font-black text-red-900">
                {tr('Đấu Giao Lưu Lớp', 'Class Exhibition')}
              </p>
              <p className="text-[11px] font-semibold text-emerald-700">
                {tr('Không cộng/trừ điểm BXH học sinh', 'Zero impact on student rankings')}
              </p>
            </div>
          ) : (
            profile && (
              <div className="shrink-0 rounded-2xl border border-amber-300 bg-white/95 px-4 py-2.5 text-left shadow-xs sm:text-right">
                <span className="text-[11px] font-bold text-stone-500">
                  {tr('Danh hiệu hiện tại', 'Current Title')}
                </span>
                <p className="text-base font-black text-red-900">
                  {getLocalizedRankTierName(profile.rankTier.id, lang, profile.rankTier.nameVi)} ·{' '}
                  {tr('Hạng', 'Rating')} {profile.mmr}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <span>
                    {profile.pvpWins} {tr('Thắng', 'Wins')} / {profile.pvpLosses} {tr('Thua', 'Losses')} ·{' '}
                    {tr('Chuỗi', 'Streak')} {profile.pvpStreak}
                  </span>
                  <Flame className="h-3.5 w-3.5 text-amber-500" />
                </p>
              </div>
            )
          )}
        </div>
      </div>

      {/* Level & 5-Tier Difficulty Selection */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:col-span-7">
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h4 className="text-sm font-extrabold text-stone-900">
                {tr('1. Chọn Chủ Đề & Cấp Độ Thi Đấu', '1. Choose Topic & Difficulty Tier')}
              </h4>
              <div
                role="group"
                aria-label={tr('Chọn chủ đề Flashcard Lộ 1 đến Lộ 7', 'Choose Flashcard Track Level 1 to Level 7')}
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
                      {lang === 'en' ? l.labelEn : l.labelVi}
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
                    <p className="mt-1.5 text-xs font-black text-stone-900">
                      {tr('Tầng', 'Tier')} {d.tier}
                    </p>
                    <p className="text-[11px] font-bold text-red-800">
                      {getLocalizedTierName(d.tier, lang, d.nameVi)}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-stone-700">
              <span className="font-extrabold text-amber-950">
                {tr(`Luật Tầng ${cfg.tier} (${localizedTierName}):`, `Tier ${cfg.tier} Rules (${localizedTierName}):`)}
              </span>{' '}
              {lang === 'en' ? PVP_TIER_RULES[cfg.tier].summaryEn : PVP_TIER_RULES[cfg.tier].summaryVi}.{' '}
              {isStaffArenaUser ? (
                <span className="font-bold text-emerald-700">
                  {tr(
                    'Thi đấu giao lưu & trình chiếu mẫu (không cộng/trừ điểm BXH của học sinh).',
                    'Classroom exhibition & live demo (no student ranking changes).'
                  )}
                </span>
              ) : (
                <>
                  <span className="font-bold text-emerald-700">
                    {tr(
                      `Thắng dự kiến +${Math.round(45 * cfg.multiplier)} điểm BXH`,
                      `Win est. +${Math.round(45 * cfg.multiplier)} Leaderboard Pts`
                    )}
                  </span>{' '}
                  ·{' '}
                  <span className="font-bold text-rose-700">
                    {tr(
                      `Thua -${Math.round(24 * cfg.multiplier)} điểm`,
                      `Loss -${Math.round(24 * cfg.multiplier)} pts`
                    )}
                  </span>{' '}
                  {tr('(giảm 25% khi bám sát ≥85%).', '(25% smaller drop if within ≥85% score).')}
                </>
              )}
            </div>
          </div>

          {/* 2x2 Visual Tile Power-Up & Bonus Legend */}
          <div className="space-y-2 rounded-2xl border border-[#E6D5B8] bg-[#FFFDF8] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wide text-[#5C3718]">
                {tr('Ô Đặc Biệt & Mẹo Ghi Điểm Cao', 'Special Tiles & High-Score Tips')}
              </span>
              <span className="text-[10px] font-bold text-amber-800">
                {tr('Áp dụng chung toàn bảng', 'Shared across the board')}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-yellow-300 text-amber-950 shadow-2xs">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">
                    {tr('Ô Vàng Kim (+35%)', 'Golden Tile (+35%)')}
                  </p>
                  <p className="text-[10px] text-stone-600">
                    {tr('Nối qua ô lấp lánh để nhân điểm từ.', 'Connect through sparkling tiles for a score boost.')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-orange-50/65 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-amber-950 shadow-2xs">
                  <Zap className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">
                    {tr('Ô Tia Chớp (+55đ)', 'Lightning Tile (+55 pts)')}
                  </p>
                  <p className="text-[10px] text-stone-600">
                    {tr('Cộng ngay điểm thưởng tốc độ tức thì.', 'Grants an instant speed bonus.')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400 text-white shadow-2xs">
                  <Snowflake className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">
                    {tr('Ô Băng Giá (Tầng 4–5)', 'Ice Tile (Tier 4–5)')}
                  </p>
                  <p className="text-[10px] text-stone-600">
                    {tr('Thử thách bảng cao cấp thêm kịch tính.', 'Adds an exciting challenge on advanced boards.')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-2.5 py-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white shadow-2xs">
                  <Bomb className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black text-stone-900">
                    {tr('Ô Bom Hẹn Giờ (Tầng 5)', 'Timer Bomb Tile (Tier 5)')}
                  </p>
                  <p className="text-[10px] text-stone-600">
                    {tr('Gỡ nhanh trước khi hết lượt đếm.', 'Defuse quickly before the countdown runs out.')}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-[#FDF4E2] px-2.5 py-1.5 text-[11px] font-bold text-[#6E441F]">
              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                {tr(
                  'Từ Chủ Đề dài (+35%) & Từ Cần Ôn (+25%) giúp bứt điểm rất nhanh!',
                  'Long topic words (+35%) & review words (+25%) give huge score bursts!'
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Calibrated Match Partner Preview & Launch */}
        <div className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wide text-stone-500">
                {tr('Bạn Thi Đấu Máy Vừa Sức', 'Level-Matched Practice Partner')}
              </span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-bold text-stone-700">
                {tr('Hạng', 'Rating')} {tierBot.mmr}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-stone-200 bg-[#FAF6F0] p-3">
              <PvpBotPortraitSvg tier={selectedTier} className="h-12 w-12 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-black text-stone-900">{tierBotDisplayName}</p>
                <p className="text-xs font-bold text-red-800">{tierBotMeta.title}</p>
                <p className="mt-0.5 text-[11px] text-stone-600">{tierBotMeta.tagline}</p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">{tr('Tốc độ', 'Speed')}</span>
                <strong className="font-mono text-stone-900">
                  {tierBot.wordsPerMinute} {tr('từ/ph', 'wpm')}
                </strong>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">{tr('Chính xác', 'Accuracy')}</span>
                <strong className="font-mono text-stone-900">{Math.round(tierBot.accuracy * 100)}%</strong>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <span className="block text-stone-500">{tr('Combo', 'Combo')}</span>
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
              {tr('Tìm Bạn Học So Tài (Tự ghép sau 6s)', 'Find Classmate Match (Auto-match in 6s)')}
            </button>
            <button
              type="button"
              data-testid="pvp-quick-bot-btn"
              onClick={() => handleStartMatchmaking(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {tr('Đấu Luyện Ngay Với', 'Practice Now With')} {tierBotDisplayName}
            </button>

            {/* Challenge Classmate via 4-Digit Room Code */}
            <div className="mt-1 rounded-2xl border border-sky-200 bg-sky-50/70 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-sky-950">
                  <Gamepad2 className="h-3.5 w-3.5 text-sky-700" />
                  {tr('Thách Đấu Bạn Học Bằng Mã 4 Số', 'Challenge a Friend via 4-Digit Code')}
                </span>
                <button
                  type="button"
                  data-testid="pvp-create-room-btn"
                  onClick={() => {
                    void handleCreateRoomCode();
                  }}
                  className="rounded-xl bg-sky-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-sky-800"
                >
                  {tr('Tạo mã phòng', 'Create Room Code')}
                </button>
              </div>
              {isStaffArenaUser && teacherClassOptions.length > 0 && (
                <div
                  data-testid="teacher-arena-class-share-bar"
                  className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 p-2"
                >
                  {teacherClassOptions.length > 1 ? (
                    <select
                      aria-label={tr('Chọn lớp gửi mã phòng', 'Select class to share room code')}
                      data-testid="pvp-share-class-select"
                      value={selectedShareClass}
                      onChange={(e) => setSelectedShareClass(e.target.value)}
                      className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-extrabold text-stone-800"
                    >
                      {teacherClassOptions.map((cls) => (
                        <option key={cls} value={cls}>
                          {tr('Lớp', 'Class')} {cls}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-extrabold text-amber-950">
                      {tr('Lớp', 'Class')} {teacherClassOptions[0]}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="pvp-create-and-share-class-btn"
                    disabled={sharingRoomToChat}
                    onClick={() => {
                      void handleCreateAndShareRoomToClass();
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-900 disabled:opacity-60"
                  >
                    <Send className="h-3 w-3 shrink-0" />
                    <span>
                      {sharingRoomToChat
                        ? tr('Đang gửi...', 'Sending...')
                        : createdRoomCode
                        ? tr(`Gửi mã ${createdRoomCode} vào Nhắn tin lớp`, `Send ${createdRoomCode} to Class Chat`)
                        : tr('Tạo phòng & Gửi mã vào Nhắn tin lớp', 'Create & Send Code to Class Chat')}
                    </span>
                  </button>
                </div>
              )}
              {sharedRoomNotice && (
                <p
                  data-testid="pvp-shared-room-notice"
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{sharedRoomNotice}</span>
                </p>
              )}
              {createdRoomCode && (
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5">
                  <p className="font-mono text-sm font-black tracking-widest text-red-900">
                    {tr('Mã phòng:', 'Room Code:')} {createdRoomCode}
                    {roomRemainingSec > 0 && (
                      <span className="ml-2 text-[11px] font-bold tracking-normal text-sky-700">
                        ({Math.floor(roomRemainingSec / 60)}:{String(roomRemainingSec % 60).padStart(2, '0')})
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    data-testid="pvp-cancel-room-btn"
                    onClick={handleCancelRoomCode}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    {tr('Hủy phòng', 'Cancel')}
                  </button>
                </div>
              )}
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  maxLength={4}
                  value={joinRoomInput}
                  onChange={(e) => setJoinRoomInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={tr('Nhập mã 4 số...', 'Enter 4-digit code...')}
                  data-testid="pvp-join-room-input"
                  className="w-full rounded-xl border border-sky-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-stone-800"
                />
                <button
                  type="button"
                  data-testid="pvp-join-room-btn"
                  onClick={() => void handleJoinRoomCode()}
                  className="shrink-0 rounded-xl bg-red-800 px-3 py-1 text-xs font-extrabold text-white hover:bg-red-900"
                >
                  {tr('Vào phòng', 'Join Room')}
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
        message={tr(
          'Tiểu Long & Tiểu Hùng sẵn sàng cổ vũ bé so tài WordCrush Pinyin!',
          'Little Dragon & Little Panda are ready to cheer you on in WordCrush Pinyin!'
        )}
      />
    </div>
  );
};
