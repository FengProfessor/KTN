import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  List,
  Loader2,
  PenTool,
  RotateCcw,
  Shuffle,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useI18n } from '@/i18n';
import {
  FLASHCARD_LEVELS,
  TOTAL_FLASHCARDS_COUNT,
  loadFlashcardLevel,
  type FlashcardItem,
  type FlashcardLevelId,
} from '../data';
import {
  getPreferredAudioSource,
  playFlashcardAudio,
  playFlashcardSfx,
  playNativeChineseWord,
  resolveFlashcardAssetBase,
  stopFlashcardAudio,
  type FlashcardAudioSource,
} from '../services/flashcardsAudio';
import {
  advanceQueueOnRemember,
  computeLevelStats,
  filterCards,
  getNextIntervalPreviewDays,
  inferDefaultLevelFromUser,
  loadFlashcardsStore,
  markCardForgot,
  markCardRemembered,
  requeueOnForgot,
  saveFlashcardsStore,
  type FlashcardFilter,
  type FlashcardsUserStore,
} from '../services/flashcardsSrs';
import { FlashcardCard } from './FlashcardCard';
import { FlashcardListDrawer } from './FlashcardListDrawer';
import { FlashcardWriteModal } from './FlashcardWriteModal';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const FlashcardsPage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { isEn, tr } = useI18n();

  const userKeySig = `${user?.email || ''}|${user?.code || ''}|${user?.id || ''}`;
  const prevUserKeySigRef = useRef<string | null>(null);

  const [store, setStore] = useState<FlashcardsUserStore>(() => loadFlashcardsStore(user));
  const [activeLevel, setActiveLevel] = useState<FlashcardLevelId>(() => {
    const loaded = loadFlashcardsStore(user);
    return loaded.lastLevel ?? inferDefaultLevelFromUser(user);
  });

  const [levelCards, setLevelCards] = useState<FlashcardItem[]>([]);
  const [isLoadingLevel, setIsLoadingLevel] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [filter, setFilter] = useState<FlashcardFilter>('all');
  const [queue, setQueue] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [sessionStats, setSessionStats] = useState({ remembered: 0, forgot: 0 });
  const [singleCardNotice, setSingleCardNotice] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [writeModalOpen, setWriteModalOpen] = useState(false);
  const [lastAudioSource, setLastAudioSource] = useState<FlashcardAudioSource | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioPlayingTimerRef = useRef<number | null>(null);

  // Sync user-isolated store when logged-in user changes
  useEffect(() => {
    if (prevUserKeySigRef.current === null) {
      prevUserKeySigRef.current = userKeySig;
      return;
    }
    if (prevUserKeySigRef.current !== userKeySig) {
      prevUserKeySigRef.current = userKeySig;
      const nextStore = loadFlashcardsStore(user);
      const nextLevel = nextStore.lastLevel ?? inferDefaultLevelFromUser(user);
      setStore(nextStore);
      setActiveLevel(nextLevel);
      setFilter('all');
      setSessionCompleted(false);
      setSessionStats({ remembered: 0, forgot: 0 });
      setIsFlipped(false);
      setSingleCardNotice(null);
      if (nextLevel === activeLevel && levelCards.length > 0) {
        setQueue(filterCards(levelCards, nextStore.progress, 'all').map((c) => c.key));
        setCurrentIndex(0);
      }
    }
  }, [userKeySig, user, activeLevel, levelCards]);

  // Persist user store safely
  const updateStore = useCallback(
    (updater: (prev: FlashcardsUserStore) => FlashcardsUserStore) => {
      setStore((prev) => {
        const next = updater(prev);
        saveFlashcardsStore(user, next);
        return next;
      });
    },
    [user]
  );

  // Load level chunk lazily when activeLevel changes
  useEffect(() => {
    let cancelled = false;
    setIsLoadingLevel(true);
    setLoadError(false);
    stopFlashcardAudio();

    loadFlashcardLevel(activeLevel)
      .then((cards) => {
        if (cancelled) return;
        setLevelCards(cards);
        setIsLoadingLevel(false);

        const initialVisible = filterCards(cards, store.progress, filter);
        setQueue(initialVisible.map((c) => c.key));
        setCurrentIndex(0);
        setIsFlipped(false);
        setSessionCompleted(false);
        setSingleCardNotice(null);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError(true);
        setIsLoadingLevel(false);
      });

    return () => {
      cancelled = true;
    };
    // Rebuild queue cleanly when activeLevel or manual reload changes (filter transitions are handled explicitly)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLevel, reloadNonce]);

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      stopFlashcardAudio();
      if (audioPlayingTimerRef.current !== null) {
        window.clearTimeout(audioPlayingTimerRef.current);
      }
    };
  }, []);

  const cardsByKey = useMemo(() => {
    const map = new Map<string, FlashcardItem>();
    for (const card of levelCards) {
      map.set(card.key, card);
    }
    return map;
  }, [levelCards]);

  const currentKey = queue[currentIndex];
  const currentCard = currentKey ? cardsByKey.get(currentKey) ?? null : null;
  const nextKey = queue.length > 1 ? queue[(currentIndex + 1) % queue.length] : undefined;
  const nextCard = nextKey ? cardsByKey.get(nextKey) ?? null : null;

  // Lightweight preload for smooth card flip & next-card transition
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const base = resolveFlashcardAssetBase();
    const urls: string[] = [];
    if (currentCard && !currentCard.preferTextCard && currentCard.backImg) {
      urls.push(`${base}/${currentCard.backImg.replace(/^\/+/, '')}`);
    }
    if (nextCard && !nextCard.preferTextCard && nextCard.frontImg) {
      urls.push(`${base}/${nextCard.frontImg.replace(/^\/+/, '')}`);
    }
    for (const url of urls) {
      try {
        const img = new Image();
        img.src = url;
      } catch {
        // ignore preload failures in restricted environments
      }
    }
  }, [currentCard, nextCard]);

  const levelStats = useMemo(
    () => computeLevelStats(levelCards, store.progress),
    [levelCards, store.progress]
  );

  const activeLevelMeta = useMemo(
    () => FLASHCARD_LEVELS.find((l) => l.id === activeLevel) || FLASHCARD_LEVELS[0],
    [activeLevel]
  );

  const speakCard = useCallback((cardToSpeak: FlashcardItem) => {
    setLastAudioSource(getPreferredAudioSource(cardToSpeak));
    setIsPlayingAudio(true);
    if (audioPlayingTimerRef.current !== null) {
      window.clearTimeout(audioPlayingTimerRef.current);
    }
    audioPlayingTimerRef.current = window.setTimeout(() => {
      setIsPlayingAudio(false);
    }, 900);

    playFlashcardAudio(cardToSpeak).then((source) => {
      setLastAudioSource(source);
    });
  }, []);

  const speakExample = useCallback((text: string) => {
    void playNativeChineseWord(text);
  }, []);

  const lastAutoAudioKeyRef = useRef<string | null>(null);

  // Auto-audio once when changing active card
  useEffect(() => {
    if (!store.prefs.autoAudio || !currentCard || sessionCompleted || drawerOpen || writeModalOpen) {
      return;
    }
    if (lastAutoAudioKeyRef.current === currentCard.key) return;
    lastAutoAudioKeyRef.current = currentCard.key;
    setLastAudioSource(getPreferredAudioSource(currentCard));
    playFlashcardAudio(currentCard).then((source) => {
      setLastAudioSource(source);
    });
  }, [currentCard?.key, store.prefs.autoAudio, sessionCompleted, drawerOpen, writeModalOpen]);

  const handleSelectLevel = (nextLevel: FlashcardLevelId) => {
    if (nextLevel === activeLevel) return;
    setActiveLevel(nextLevel);
    setFilter('all');
    setSessionStats({ remembered: 0, forgot: 0 });
    updateStore((prev) => ({ ...prev, lastLevel: nextLevel }));
  };

  const applyFilter = useCallback(
    (nextFilter: FlashcardFilter, overrideProgress = store.progress) => {
      setFilter(nextFilter);
      const matching = filterCards(levelCards, overrideProgress, nextFilter);
      setQueue(matching.map((c) => c.key));
      setCurrentIndex(0);
      setIsFlipped(false);
      setSessionCompleted(false);
      setSingleCardNotice(null);
      setSessionStats({ remembered: 0, forgot: 0 });
    },
    [levelCards, store.progress]
  );

  const handleFlip = useCallback(() => {
    if (!currentCard || sessionCompleted) return;
    setSingleCardNotice(null);
    setIsFlipped((prev) => {
      playFlashcardSfx('flip', store.prefs.soundEffects);
      return !prev;
    });
  }, [currentCard, sessionCompleted, store.prefs.soundEffects]);

  const handlePrev = useCallback(() => {
    if (queue.length <= 1) return;
    setSingleCardNotice(null);
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev - 1 + queue.length) % queue.length);
  }, [queue.length]);

  const handleNext = useCallback(() => {
    if (queue.length <= 1) return;
    setSingleCardNotice(null);
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev + 1) % queue.length);
  }, [queue.length]);

  const handleRemember = useCallback(() => {
    if (!currentCard || sessionCompleted) return;
    const now = Date.now();
    playFlashcardSfx('ok', store.prefs.soundEffects);
    setSingleCardNotice(null);

    updateStore((prev) => ({
      ...prev,
      progress: markCardRemembered(prev.progress, currentCard.key, now),
    }));

    setSessionStats((s) => ({ ...s, remembered: s.remembered + 1 }));

    const result = advanceQueueOnRemember(queue, currentIndex);
    setQueue(result.nextQueue);
    setCurrentIndex(result.nextIndex);
    setIsFlipped(false);

    if (result.completed) {
      setSessionCompleted(true);
      playFlashcardSfx('win', store.prefs.soundEffects);
    }
  }, [currentCard, sessionCompleted, store.prefs.soundEffects, updateStore, queue, currentIndex]);

  const handleForgot = useCallback(() => {
    if (!currentCard || sessionCompleted) return;
    const now = Date.now();
    playFlashcardSfx('err', store.prefs.soundEffects);

    updateStore((prev) => ({
      ...prev,
      progress: markCardForgot(prev.progress, currentCard.key, now),
    }));

    setSessionStats((s) => ({ ...s, forgot: s.forgot + 1 }));

    const result = requeueOnForgot(queue, currentIndex);
    setQueue(result.nextQueue);
    setCurrentIndex(result.nextIndex);
    setIsFlipped(false);

    if (result.wasSingleCard) {
      setSingleCardNotice(
        tr(
          'Đây là thẻ duy nhất còn lại — đã lưu "Học lại", chạm thẻ để ôn lại nhé!',
          'This is the last card remaining — marked to relearn, flip to review again!'
        )
      );
    } else {
      setSingleCardNotice(null);
    }
  }, [currentCard, sessionCompleted, store.prefs.soundEffects, updateStore, queue, currentIndex, tr]);

  const handleShuffleQueue = () => {
    if (queue.length <= 1) return;
    setIsFlipped(false);
    setSingleCardNotice(null);
    setQueue((prev) => shuffleArray(prev));
    setCurrentIndex(0);
  };

  const handleRestartDeck = (targetFilter: FlashcardFilter = filter) => {
    applyFilter(targetFilter);
  };

  // Global keyboard shortcuts for fast desktop study
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (drawerOpen || writeModalOpen || sessionCompleted || !currentCard) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === ' ') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
        e.preventDefault();
        handleFlip();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === '1' && isFlipped) {
        e.preventDefault();
        handleForgot();
      } else if (e.key === '2' && isFlipped) {
        e.preventDefault();
        handleRemember();
      } else if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        speakCard(currentCard);
      } else if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setWriteModalOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    drawerOpen,
    writeModalOpen,
    sessionCompleted,
    currentCard,
    isFlipped,
    handleFlip,
    handlePrev,
    handleNext,
    handleForgot,
    handleRemember,
    speakCard,
  ]);

  const nextLevelMeta = useMemo(() => {
    const idx = FLASHCARD_LEVELS.findIndex((l) => l.id === activeLevel);
    return idx >= 0 && idx < FLASHCARD_LEVELS.length - 1 ? FLASHCARD_LEVELS[idx + 1] : null;
  }, [activeLevel]);

  return (
    <div
      data-testid="flashcards-page"
      className="mx-auto flex w-full max-w-3xl flex-col gap-2.5 pb-2"
    >
      {/* Top Bar: Back + Track Summary + Quick Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-3 py-1.5 shadow-2xs sm:px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="flashcards-back-home-btn"
            onClick={() => navigate('/')}
            title={tr('Quay lại', 'Back')}
            aria-label={tr('Quay lại', 'Back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-800 text-white shadow-2xs transition-colors hover:bg-red-900 active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">{tr('Quay lại', 'Back')}</span>
          </button>
          <div className="hidden min-w-0 sm:block">
            <h1 className="text-sm font-extrabold text-stone-900">
              {tr('Flashcard Từ vựng', 'Vocabulary Flashcards')}
            </h1>
            <p className="text-[11px] font-medium text-stone-500">
              {isEn
                ? `${activeLevelMeta.labelEn} · ${TOTAL_FLASHCARDS_COUNT} cards`
                : `${activeLevelMeta.labelVi} · ${TOTAL_FLASHCARDS_COUNT} thẻ`}
            </p>
          </div>
        </div>

        {/* Utility Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="flashcards-shuffle-btn"
            onClick={handleShuffleQueue}
            disabled={queue.length <= 1}
            title={tr('Xáo thứ tự thẻ', 'Shuffle deck')}
            aria-label={tr('Xáo thứ tự thẻ', 'Shuffle deck')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-40"
          >
            <Shuffle className="h-4 w-4" />
            <span className="sr-only">{tr('Xáo', 'Shuffle')}</span>
          </button>

          <button
            type="button"
            data-testid="flashcards-auto-audio-btn"
            aria-pressed={store.prefs.autoAudio}
            onClick={() =>
              updateStore((prev) => ({
                ...prev,
                prefs: { ...prev.prefs, autoAudio: !prev.prefs.autoAudio },
              }))
            }
            title={tr('Tự động đọc khi qua thẻ mới', 'Auto-play audio on new card')}
            aria-label={tr('Tự động đọc khi qua thẻ mới', 'Auto-play audio on new card')}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
              store.prefs.autoAudio
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
            }`}
          >
            {store.prefs.autoAudio ? (
              <Volume2 className="h-4 w-4 text-red-800" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
            <span className="sr-only">{tr('Tự đọc', 'Auto audio')}</span>
          </button>

          <button
            type="button"
            data-testid="flashcards-reverse-btn"
            aria-pressed={store.prefs.reverseMode}
            onClick={() => {
              setIsFlipped(false);
              updateStore((prev) => ({
                ...prev,
                prefs: { ...prev.prefs, reverseMode: !prev.prefs.reverseMode },
              }));
            }}
            title={tr('Đảo mặt: nhìn nghĩa đoán chữ Hán', 'Reverse: meaning on front')}
            aria-label={tr('Đảo mặt thẻ', 'Reverse card')}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
              store.prefs.reverseMode
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
            }`}
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span className="sr-only">{tr('Đảo mặt', 'Reverse')}</span>
          </button>

          <button
            type="button"
            data-testid="flashcards-list-drawer-btn"
            onClick={() => setDrawerOpen(true)}
            title={tr('Danh sách thẻ trong lộ trình', 'Open vocabulary list')}
            aria-label={tr('Danh sách thẻ', 'Open vocabulary list')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            <List className="h-4 w-4 text-red-800" />
            <span className="sr-only">{tr('Danh sách', 'List')}</span>
          </button>
        </div>
      </div>

      {/* Track Selector (Lộ 1 -> Lộ 7) */}
      <div
        data-testid="flashcards-level-tabs"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FLASHCARD_LEVELS.map((lvl) => {
          const isActive = lvl.id === activeLevel;
          return (
            <button
              key={lvl.id}
              type="button"
              data-testid={`flashcards-level-${lvl.id}`}
              aria-pressed={isActive}
              onClick={() => handleSelectLevel(lvl.id)}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                isActive
                  ? 'border-red-800 bg-red-800 text-white shadow-2xs'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-red-200 hover:bg-red-50/40'
              }`}
            >
              <span>{isEn ? lvl.labelEn : lvl.labelVi}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-500'
                }`}
              >
                {lvl.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar + Mastery Progress */}
      <div className="rounded-2xl border border-stone-200 bg-white p-2.5 shadow-2xs sm:px-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: tr('Tất cả', 'All'), count: levelStats.total },
                { id: 'due', label: tr('Cần ôn', 'To review'), count: levelStats.due },
                { id: 'relearn', label: tr('Học lại', 'Relearn'), count: levelStats.relearn },
                { id: 'mastered', label: tr('Đã nhớ', 'Mastered'), count: levelStats.mastered },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`flashcards-filter-${tab.id}`}
                  aria-pressed={active}
                  onClick={() => applyFilter(tab.id)}
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200/70'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={active ? 'text-stone-300' : 'text-stone-400'}>
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          <span
            data-testid="flashcards-mastery-summary"
            className="text-xs font-bold text-emerald-700"
          >
            {levelStats.mastered}/{levelStats.total} ({levelStats.percentMastered}%)
          </span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${levelStats.percentMastered}%` }}
          />
        </div>
      </div>

      {/* Main Content Stage */}
      {isLoadingLevel ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center gap-2 rounded-3xl border border-stone-200 bg-white p-6">
          <Loader2 className="h-7 w-7 animate-spin text-red-800" />
          <p className="text-xs font-semibold text-stone-500">
            {tr('Đang tải bộ thẻ...', 'Loading flashcards...')}
          </p>
        </div>
      ) : loadError ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-3xl border border-red-200 bg-white p-6 text-center">
          <p className="text-sm font-bold text-stone-800">
            {tr('Không thể tải dữ liệu lộ trình này.', 'Unable to load this track.')}
          </p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white"
          >
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      ) : sessionCompleted ? (
        <div
          data-testid="flashcards-session-complete"
          className="flex min-h-[340px] flex-col items-center justify-center gap-4 rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:p-8"
        >
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Trophy className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-stone-900">
              {tr('Hoàn thành phiên ôn!', 'Session Complete!')}
            </h2>
            <p className="mt-1 text-sm font-medium text-stone-600">
              {tr(
                `Bạn đã nhớ ${sessionStats.remembered} thẻ${
                  sessionStats.forgot > 0 ? ` · ${sessionStats.forgot} lượt ôn lại` : ''
                }.`,
                `You remembered ${sessionStats.remembered} cards${
                  sessionStats.forgot > 0 ? ` · ${sessionStats.forgot} re-queued reviews` : ''
                }.`
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {levelStats.relearn > 0 && (
              <button
                type="button"
                onClick={() => applyFilter('relearn')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>
                  {tr(`Ôn ${levelStats.relearn} thẻ cần học lại`, `Review ${levelStats.relearn} cards`)}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="session-restart-btn"
              onClick={() => handleRestartDeck('all')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tr('Học lại toàn bộ lộ này', 'Study full track again')}</span>
            </button>

            {nextLevelMeta && (
              <button
                type="button"
                onClick={() => handleSelectLevel(nextLevelMeta.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900"
              >
                <span>
                  {isEn ? `Next: ${nextLevelMeta.labelEn}` : `Sang ${nextLevelMeta.labelVi}`}
                </span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      ) : !currentCard ? (
        <div
          data-testid="flashcards-empty-filter"
          className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-3xl border border-stone-200 bg-white p-6 text-center"
        >
          <p className="text-sm font-bold text-stone-800">
            {tr('Không có thẻ nào trong mục này.', 'No cards match this filter.')}
          </p>
          <p className="max-w-xs text-xs text-stone-500">
            {tr(
              'Bạn có thể chuyển sang tab Tất cả để ôn toàn bộ từ vựng của lộ trình.',
              'Switch back to All cards to review the entire track.'
            )}
          </p>
          <button
            type="button"
            onClick={() => applyFilter('all')}
            className="rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900"
          >
            {tr('Xem tất cả thẻ', 'Show all cards')}
          </button>
        </div>
      ) : (
        <>
          <FlashcardCard
            card={currentCard}
            progress={store.progress[currentCard.key]}
            isFlipped={isFlipped}
            reverseMode={store.prefs.reverseMode}
            cardIndex={currentIndex}
            totalInQueue={queue.length}
            activeAudioSource={lastAudioSource}
            isPlayingAudio={isPlayingAudio}
            onFlip={handleFlip}
            onSpeakWord={() => speakCard(currentCard)}
            onSpeakExample={speakExample}
            onOpenWrite={() => setWriteModalOpen(true)}
            onOpenRadical={(radicalId) => navigate(`/radicals?radical=${encodeURIComponent(radicalId)}`)}
          />

          {singleCardNotice && (
            <p
              data-testid="flashcards-single-card-notice"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-900"
            >
              {singleCardNotice}
            </p>
          )}

          {/* Action Footer */}
          <div className="flex flex-col gap-2">
            {isFlipped ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="flashcards-forgot-btn"
                  onClick={handleForgot}
                  className="inline-flex min-h-[50px] flex-col items-center justify-center rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-amber-900 shadow-2xs transition-all hover:bg-amber-100 active:scale-[0.98]"
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
                    <RotateCcw className="h-4 w-4" />
                    <span>{tr('Quên rồi', 'Need practice')}</span>
                  </span>
                  <span className="text-[10px] font-semibold text-amber-700">
                    {tr('Ôn lại ngay', 'Review soon')}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="flashcards-remember-btn"
                  onClick={handleRemember}
                  className="inline-flex min-h-[50px] flex-col items-center justify-center rounded-2xl bg-emerald-600 px-4 py-2 text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-[0.98]"
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
                    <Check className="h-4 w-4" />
                    <span>{tr('Nhớ rồi', 'Got it')}</span>
                  </span>
                  <span
                    data-testid="flashcards-next-interval"
                    className="text-[10px] font-semibold text-emerald-100"
                  >
                    {(() => {
                      const days = getNextIntervalPreviewDays(store.progress[currentCard.key]);
                      return isEn ? `${days}d` : `${days} ngày`;
                    })()}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="flashcards-prev-btn"
                  onClick={handlePrev}
                  disabled={queue.length <= 1}
                  aria-label={tr('Thẻ trước', 'Previous card')}
                  className="inline-flex min-h-[48px] w-12 shrink-0 items-center justify-center rounded-2xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  data-testid="flashcards-reveal-btn"
                  onClick={handleFlip}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-red-800 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition-all hover:bg-red-900 active:scale-[0.98]"
                >
                  <Eye className="h-4 w-4" />
                  <span>{tr('Xem đáp án', 'Show answer')}</span>
                </button>

                <button
                  type="button"
                  data-testid="flashcards-write-btn"
                  onClick={() => setWriteModalOpen(true)}
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  <PenTool className="h-4 w-4 text-red-800" />
                  <span className="hidden sm:inline">{tr('Luyện viết', 'Practice writing')}</span>
                </button>

                <button
                  type="button"
                  data-testid="flashcards-next-btn"
                  onClick={handleNext}
                  disabled={queue.length <= 1}
                  aria-label={tr('Thẻ tiếp theo', 'Next card')}
                  className="inline-flex min-h-[48px] w-12 shrink-0 items-center justify-center rounded-2xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            )}

            <p className="hidden text-center text-[11px] font-medium text-stone-400 md:block">
              {tr(
                'Phím tắt: Space lật thẻ · ←/→ chuyển thẻ · 1 Quên · 2 Nhớ · A nghe · W luyện viết',
                'Shortcuts: Space flip · ←/→ switch · 1 Relearn · 2 Got it · A audio · W write'
              )}
            </p>
          </div>
        </>
      )}

      {/* List Drawer (closed by default) */}
      <FlashcardListDrawer
        open={drawerOpen}
        cards={levelCards}
        activeCardKey={currentCard?.key}
        progressMap={store.progress}
        onClose={() => setDrawerOpen(false)}
        onSelectCard={(selectedKey) => {
          setSingleCardNotice(null);
          setSessionCompleted(false);
          setIsFlipped(false);
          const idxInQueue = queue.indexOf(selectedKey);
          if (idxInQueue !== -1) {
            setCurrentIndex(idxInQueue);
          } else {
            // Selected card isn't in current filtered queue -> reset to All and jump cleanly
            setFilter('all');
            const allKeys = levelCards.map((c) => c.key);
            const targetIdx = allKeys.indexOf(selectedKey);
            setQueue(allKeys);
            setCurrentIndex(targetIdx >= 0 ? targetIdx : 0);
          }
        }}
      />

      {/* Native Mễ Tự Cách Writing Modal */}
      <FlashcardWriteModal
        open={writeModalOpen}
        card={currentCard}
        soundEffects={store.prefs.soundEffects}
        onClose={() => setWriteModalOpen(false)}
        onSpeak={() => {
          if (currentCard) speakCard(currentCard);
        }}
      />
    </div>
  );
};
