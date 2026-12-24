import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  HelpCircle,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useI18n } from '@/i18n';
import { normalizeVietnameseText } from '@/lib/utils';
import type { FlashcardItem } from '@/features/flashcards/data/types';
import {
  playFlashcardAudio,
  playNativeChineseWord,
  stopFlashcardAudio,
} from '@/features/flashcards/services/flashcardsAudio';
import { FlashcardWriteModal } from '@/features/flashcards/components/FlashcardWriteModal';
import { loadHanziStrokeAssets } from '@/features/flashcards/services/hanziStrokeLoader';
import { setSoundMuted } from '@/lib/audioService';
import { ALCHEMY_FORMULAS } from '../data/alchemyFormulas';
import { RADICAL_PREVIEW_META } from '../data/hanziRadicalMap';
import { hasPictographScene, RadicalPictographSvg } from '../data/radicalPictographs';
import {
  ALL_RADICAL_BY_ID,
  matchesStrokeBucket,
  RADICALS_ALL_201,
  STROKE_BUCKETS,
  type StrokeBucketId,
} from '../data/radicals214';
import { RADICAL_WORLDS, RADICALS_60 } from '../data/radicals60';
import type { DetectiveMode, RadicalItem, RadicalWorldId } from '../data/types';
import {
  buildSyntheticWriteCard,
  loadRadicalsProgress,
  saveRadicalsProgress,
  type RadicalsUserProgress,
} from '../services/radicalsStorage';
import { RadicalAlchemyLab } from './RadicalAlchemyLab';
import { RadicalDetectiveGame } from './RadicalDetectiveGame';
import { RadicalFlashcardsXRay } from './RadicalFlashcardsXRay';
import { RadicalMorphStage } from './RadicalMorphStage';
import { RadicalsOnboardingGuide } from './RadicalsOnboardingGuide';

const RadicalStoryBookView = lazy(() =>
  import('./RadicalStoryBookView').then((m) => ({ default: m.RadicalStoryBookView }))
);

type LabTab = 'atlas' | 'stories' | 'alchemy' | 'detective';
type AtlasScope = 'core60' | 'all201';

export const RadicalsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { isEn, tr } = useI18n();

  const userKeySig = `${user?.email || ''}|${user?.code || ''}|${user?.id || ''}`;
  const prevUserKeySigRef = useRef<string | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [progress, setProgress] = useState<RadicalsUserProgress>(() =>
    loadRadicalsProgress(user)
  );
  const [showGuide, setShowGuide] = useState<boolean>(() => !progress.guideDismissed);

  const paramTab = searchParams.get('tab');
  const paramRadical = searchParams.get('radical');

  const [activeTab, setActiveTab] = useState<LabTab>(() => {
    if (paramTab === 'alchemy' || paramTab === 'detective' || paramTab === 'atlas' || paramTab === 'stories') {
      return paramTab;
    }
    return 'atlas';
  });

  const [selectedRadicalId, setSelectedRadicalId] = useState<string>(() => {
    if (paramRadical && ALL_RADICAL_BY_ID[paramRadical]) {
      return paramRadical;
    }
    return RADICALS_60[0].id;
  });

  const [scope, setScope] = useState<AtlasScope>(() => {
    if (paramRadical && ALL_RADICAL_BY_ID[paramRadical]?.isCore60 === false) {
      return 'all201';
    }
    return 'core60';
  });
  const [strokeBucket, setStrokeBucket] = useState<StrokeBucketId>('all');
  const [worldFilter, setWorldFilter] = useState<RadicalWorldId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [alchemyPresetSlotA, setAlchemyPresetSlotA] = useState<string | null>(null);
  const [writeCard, setWriteCard] = useState<FlashcardItem | null>(null);

  // Sync user-isolated storage when user changes
  useEffect(() => {
    if (prevUserKeySigRef.current === null) {
      prevUserKeySigRef.current = userKeySig;
      return;
    }
    if (prevUserKeySigRef.current !== userKeySig) {
      prevUserKeySigRef.current = userKeySig;
      const loaded = loadRadicalsProgress(user);
      setProgress(loaded);
      setShowGuide(!loaded.guideDismissed);
    }
  }, [userKeySig, user]);

  // Keep game audio mute state in sync with user preference
  useEffect(() => {
    setSoundMuted(!progress.soundEnabled);
  }, [progress.soundEnabled]);

  // Warm up offline Hanzi stroke vectors once when entering Radicals lab
  useEffect(() => {
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
    void loadHanziStrokeAssets().catch(() => {
      // Fall back gracefully if script tag cannot load
    });
  }, []);

  // Stop audio when leaving page
  useEffect(() => {
    return () => {
      stopFlashcardAudio();
    };
  }, []);

  // React to external URL query params (?radical=... or ?tab=...)
  useEffect(() => {
    if (paramRadical && ALL_RADICAL_BY_ID[paramRadical]) {
      setSelectedRadicalId(paramRadical);
      if (ALL_RADICAL_BY_ID[paramRadical].isCore60 === false) {
        setScope('all201');
      }
      setActiveTab('atlas');
    } else if (
      paramTab === 'alchemy' ||
      paramTab === 'detective' ||
      paramTab === 'atlas' ||
      paramTab === 'stories'
    ) {
      setActiveTab(paramTab);
    }
  }, [paramRadical, paramTab]);

  const updateProgress = useCallback(
    (updater: (prev: RadicalsUserProgress) => RadicalsUserProgress) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveRadicalsProgress(user, next);
        return next;
      });
    },
    [user]
  );

  const selectRadical = useCallback(
    (id: string) => {
      if (!ALL_RADICAL_BY_ID[id]) return;
      setSelectedRadicalId(id);
      updateProgress((prev) => {
        if (prev.exploredIds.includes(id)) return prev;
        return { ...prev, exploredIds: [...prev.exploredIds, id] };
      });
    },
    [updateProgress]
  );

  const selectedRadical = ALL_RADICAL_BY_ID[selectedRadicalId] || RADICALS_60[0];

  // Searching always spans all 201 Simplified radicals; browsing follows selected scope (60 vs 201)
  const filteredRadicals = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    const sourcePool = q || scope === 'all201' ? RADICALS_ALL_201 : RADICALS_60;

    return sourcePool.filter((r) => {
      if (worldFilter !== 'all' && r.world !== worldFilter) return false;
      if (scope === 'all201' && !q && !matchesStrokeBucket(r.strokes, strokeBucket)) {
        return false;
      }
      if (!q) return true;
      const haystack = normalizeVietnameseText(
        [
          r.char,
          `#${r.kangxiNumber || r.order}`,
          String(r.kangxiNumber || r.order),
          ...r.variants,
          r.pinyin,
          r.sinoVi,
          r.meaningVi,
          r.meaningEn,
          ...r.examples.map((e) => `${e.word} ${e.meaningVi} ${e.meaningEn}`),
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [scope, worldFilter, strokeBucket, searchQuery]);

  const activePool = scope === 'all201' ? RADICALS_ALL_201 : RADICALS_60;

  const handlePrevRadical = () => {
    const pool = filteredRadicals.length > 0 ? filteredRadicals : activePool;
    const idx = pool.findIndex((r) => r.id === selectedRadical.id);
    const prevIdx = idx <= 0 ? pool.length - 1 : idx - 1;
    selectRadical(pool[prevIdx].id);
  };

  const handleNextRadical = () => {
    const pool = filteredRadicals.length > 0 ? filteredRadicals : activePool;
    const idx = pool.findIndex((r) => r.id === selectedRadical.id);
    const nextIdx = idx === -1 || idx >= pool.length - 1 ? 0 : idx + 1;
    selectRadical(pool[nextIdx].id);
  };

  const handleSpeakWord = useCallback((word: string) => {
    void playNativeChineseWord(word);
  }, []);

  const handleSpeakFlashcard = useCallback((card: FlashcardItem) => {
    void playFlashcardAudio(card);
  }, []);

  const handleOpenWriteForRadical = useCallback(
    (rad: RadicalItem) => {
      const targetWord = rad.writeChar || rad.char;
      updateProgress((prev) => ({
        ...prev,
        writtenIds: prev.writtenIds.includes(rad.id)
          ? prev.writtenIds
          : [...prev.writtenIds, rad.id],
      }));
      setWriteCard(
        buildSyntheticWriteCard({
          key: `rad-${rad.id}`,
          word: targetWord,
          pinyin: rad.pinyin,
          meaningVi:
            targetWord !== rad.char
              ? `Bộ ${rad.char} (${rad.sinoVi}) · viết qua mẫu "${targetWord}"`
              : `Bộ ${rad.char} (${rad.sinoVi}) · ${rad.meaningVi}`,
          meaningEn:
            targetWord !== rad.char
              ? `Radical ${rad.char} · sample "${targetWord}"`
              : `Radical ${rad.char} · ${rad.meaningEn}`,
        })
      );
    },
    [updateProgress]
  );

  const handleTabChange = (nextTab: LabTab) => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    if (nextTab !== 'atlas') {
      nextParams.delete('radical');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const totalBestDetective =
    (progress.bestScores.meaning || 0) +
    (progress.bestScores.assemble || 0) +
    (progress.bestScores.confusable || 0);

  return (
    <div
      data-testid="radicals-page"
      className="mx-auto flex w-full max-w-4xl flex-col gap-3.5 pb-6 sm:gap-5 sm:pb-8"
    >
      {/* Ultra-Slim Single-Row Top Bar: <- Home + Segmented Switcher + Quiet Metric & Mute */}
      <div
        data-testid="radicals-slim-topbar"
        className="flex h-10 items-center justify-between gap-1.5 px-0.5 sm:h-11 sm:gap-3"
      >
        <button
          type="button"
          data-testid="radicals-back-home-btn"
          onClick={() => navigate('/')}
          title={tr('Trang chủ', 'Home')}
          aria-label={tr('Trang chủ', 'Home')}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-1.5 text-xs font-normal text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900 active:scale-95 sm:px-2"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">{tr('Trang chủ', 'Home')}</span>
        </button>

        {/* Compact Single-Row Segmented Switcher */}
        <div className="grid min-w-0 max-w-[320px] flex-1 grid-cols-4 gap-0.5 rounded-full bg-stone-200/70 p-0.5 sm:max-w-[400px]">
          <button
            type="button"
            data-testid="radicals-tab-atlas"
            aria-pressed={activeTab === 'atlas'}
            onClick={() => handleTabChange('atlas')}
            className={`inline-flex h-7 items-center justify-center rounded-full px-1.5 text-[11px] transition-all sm:h-8 sm:px-3 sm:text-[13px] ${
              activeTab === 'atlas'
                ? 'bg-white font-medium text-stone-900 shadow-2xs'
                : 'font-normal text-stone-500 hover:text-stone-800'
            }`}
          >
            <span className="truncate">{tr('Bộ thủ', 'Radicals')}</span>
          </button>

          <button
            type="button"
            data-testid="radicals-tab-stories"
            aria-pressed={activeTab === 'stories'}
            onClick={() => handleTabChange('stories')}
            className={`inline-flex h-7 items-center justify-center rounded-full px-1.5 text-[11px] transition-all sm:h-8 sm:px-3 sm:text-[13px] ${
              activeTab === 'stories'
                ? 'bg-white font-medium text-stone-900 shadow-2xs'
                : 'font-normal text-stone-500 hover:text-stone-800'
            }`}
          >
            <span className="truncate sm:hidden">{tr('Truyện', 'Stories')}</span>
            <span className="hidden truncate sm:inline">{tr('Truyện chữ', 'Stories')}</span>
          </button>

          <button
            type="button"
            data-testid="radicals-tab-alchemy"
            aria-pressed={activeTab === 'alchemy'}
            onClick={() => handleTabChange('alchemy')}
            className={`inline-flex h-7 items-center justify-center rounded-full px-1.5 text-[11px] transition-all sm:h-8 sm:px-3 sm:text-[13px] ${
              activeTab === 'alchemy'
                ? 'bg-white font-medium text-stone-900 shadow-2xs'
                : 'font-normal text-stone-500 hover:text-stone-800'
            }`}
          >
            <span className="truncate sm:hidden">{tr('Ghép', 'Combine')}</span>
            <span className="hidden truncate sm:inline">{tr('Ghép chữ', 'Combine')}</span>
          </button>

          <button
            type="button"
            data-testid="radicals-tab-detective"
            aria-pressed={activeTab === 'detective'}
            onClick={() => handleTabChange('detective')}
            className={`inline-flex h-7 items-center justify-center rounded-full px-1.5 text-[11px] transition-all sm:h-8 sm:px-3 sm:text-[13px] ${
              activeTab === 'detective'
                ? 'bg-white font-medium text-stone-900 shadow-2xs'
                : 'font-normal text-stone-500 hover:text-stone-800'
            }`}
          >
            <span className="truncate sm:hidden">{tr('Đố', 'Quiz')}</span>
            <span className="hidden truncate sm:inline">{tr('Thám tử', 'Quiz')}</span>
          </button>
        </div>

        {/* Quiet Counter + Sound Icon */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {activeTab === 'atlas' && (
            <span
              data-testid="radicals-explored-chip"
              className="px-1 text-[11px] font-normal text-stone-500 sm:text-xs"
              title={tr('Bộ thủ đã khám phá', 'Radicals explored')}
            >
              {progress.exploredIds.length}/{scope === 'all201' ? 201 : 60}
            </span>
          )}
          {activeTab === 'alchemy' && (
            <span
              data-testid="radicals-alchemy-chip"
              className="px-1 text-[11px] font-normal text-stone-500 sm:text-xs"
              title={tr('Công thức ghép chữ đã mở', 'Formulas unlocked')}
            >
              {progress.unlockedFormulaIds.length}/{ALCHEMY_FORMULAS.length}
            </span>
          )}
          {activeTab === 'detective' && totalBestDetective > 0 && (
            <span className="px-1 text-[11px] font-normal text-stone-500 sm:text-xs">
              {totalBestDetective}
            </span>
          )}

          <button
            type="button"
            data-testid="radicals-guide-open-btn"
            onClick={() => setShowGuide(true)}
            title={tr('Hướng dẫn sử dụng', 'How to use')}
            aria-label={tr('Hướng dẫn sử dụng', 'How to use')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-900 sm:h-8 sm:w-8"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-testid="radicals-sound-toggle-btn"
            onClick={() =>
              updateProgress((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
            }
            aria-label={
              progress.soundEnabled
                ? tr('Tắt âm thanh', 'Mute SFX')
                : tr('Bật âm thanh', 'Unmute SFX')
            }
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors sm:h-8 sm:w-8 ${
              progress.soundEnabled
                ? 'text-stone-500 hover:bg-stone-200/70 hover:text-stone-900'
                : 'bg-stone-200/70 text-stone-400'
            }`}
          >
            {progress.soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: Radicals Atlas (60 Core / Full 201 Simplified) + Morph Stage + Multi-Color X-Ray */}
      {activeTab === 'atlas' && (
        <div className="space-y-4 sm:space-y-6">
          <div ref={stageContainerRef} className="scroll-mt-2">
            <RadicalMorphStage
              radical={selectedRadical}
              totalCount={scope === 'all201' ? 201 : 60}
              isWritten={progress.writtenIds.includes(selectedRadical.id)}
              onSelectRadical={selectRadical}
              onPrev={handlePrevRadical}
              onNext={handleNextRadical}
              onSpeak={handleSpeakWord}
              onPracticeWrite={handleOpenWriteForRadical}
              onSendToAlchemy={(radId) => {
                setAlchemyPresetSlotA(radId);
                handleTabChange('alchemy');
              }}
            />
          </div>

          <RadicalFlashcardsXRay
            radical={selectedRadical}
            onSpeakCard={handleSpeakFlashcard}
            onSpeakWord={handleSpeakWord}
            onPracticeWrite={(card) => setWriteCard(card)}
          />

          {/* Borderless Radical Exploration Grid (60 Core / Full 201 Simplified) */}
          <section data-testid="radicals-atlas-grid-section" className="space-y-2.5">
            {/* Row 1: Scope Toggle (60 vs 201) + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full bg-stone-200/65 p-0.5">
                <button
                  type="button"
                  data-testid="radicals-scope-core60"
                  aria-pressed={scope === 'core60'}
                  onClick={() => {
                    setScope('core60');
                    setStrokeBucket('all');
                  }}
                  className={`rounded-full px-3 py-1 text-xs transition-all ${
                    scope === 'core60'
                      ? 'bg-white font-medium text-stone-900 shadow-2xs'
                      : 'font-normal text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {tr('60 hay dùng', 'Top 60')}
                </button>
                <button
                  type="button"
                  data-testid="radicals-scope-all201"
                  aria-pressed={scope === 'all201'}
                  onClick={() => setScope('all201')}
                  className={`rounded-full px-3 py-1 text-xs transition-all ${
                    scope === 'all201'
                      ? 'bg-white font-medium text-stone-900 shadow-2xs'
                      : 'font-normal text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {tr('201 Giản thể', '201 Simplified')}
                </button>
              </div>

              {/* Quiet Soft-Fill Search (always searches across all 201!) */}
              <div className="relative min-w-[160px] flex-1 sm:max-w-[220px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  data-testid="radicals-search-input"
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('Tìm 201 bộ thủ...', 'Search 201...')}
                  className="w-full rounded-full border border-transparent bg-stone-200/55 py-1.5 pr-8 pl-8 text-xs font-normal text-stone-800 placeholder:text-stone-400 focus:border-stone-300 focus:bg-white focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Single-Row World Filter */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-testid="world-filter-all"
                onClick={() => setWorldFilter('all')}
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs transition-colors ${
                  worldFilter === 'all'
                    ? 'bg-stone-900 font-medium text-white'
                    : 'bg-stone-200/60 font-normal text-stone-600 hover:bg-stone-200'
                }`}
              >
                {tr('Tất cả', 'All')}
              </button>
              {RADICAL_WORLDS.map((w) => {
                const active = worldFilter === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`world-filter-${w.id}`}
                    onClick={() => setWorldFilter(w.id)}
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'bg-stone-900 font-medium text-white'
                        : 'bg-stone-200/60 font-normal text-stone-600 hover:bg-stone-200'
                    }`}
                  >
                    {isEn ? w.labelEn : w.labelVi.split(' & ')[0]}
                  </button>
                );
              })}
            </div>

            {/* Optional Row 3 (only when browsing All 201): Stroke Bucket Filter so 201 feels light & scannable */}
            {scope === 'all201' && !searchQuery.trim() && (
              <div
                data-testid="radicals-stroke-filter"
                className="flex items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden"
              >
                {STROKE_BUCKETS.map((bucket) => {
                  const active = strokeBucket === bucket.id;
                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      data-testid={`stroke-filter-${bucket.id}`}
                      onClick={() => setStrokeBucket(bucket.id)}
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                        active
                          ? 'bg-red-800 font-medium text-white'
                          : 'bg-white font-normal text-stone-500 ring-1 ring-stone-200/80 hover:text-stone-800'
                      }`}
                    >
                      {isEn ? bucket.labelEn : bucket.labelVi}
                    </button>
                  );
                })}
                <span className="ml-auto shrink-0 pl-2 text-[11px] font-normal text-stone-400">
                  {filteredRadicals.length}/201
                </span>
              </div>
            )}

            {filteredRadicals.length === 0 ? (
              <p className="py-8 text-center text-xs font-normal text-stone-400">
                {tr('Không tìm thấy bộ thủ phù hợp.', 'No matching radicals found.')}
              </p>
            ) : (
              <div
                data-testid="radicals-grid"
                className="grid grid-cols-4 gap-1.5 sm:grid-cols-5 sm:gap-2.5 md:grid-cols-6"
              >
                {filteredRadicals.map((item) => {
                  const isSelected = item.id === selectedRadical.id;
                  const isExplored = progress.exploredIds.includes(item.id);
                  const hasScene = hasPictographScene(item.id);
                  const preview = RADICAL_PREVIEW_META[item.id];
                  const rawMeaning = preview
                    ? isEn
                      ? preview.meaningEn
                      : preview.meaningVi
                    : isEn
                      ? item.meaningEn
                      : item.meaningVi;
                  const shortMeaning = rawMeaning.split(',')[0].trim();

                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`radical-card-${item.id}`}
                      aria-pressed={isSelected}
                      onClick={() => {
                        selectRadical(item.id);
                        handleSpeakWord(item.writeChar || item.char);
                        if (typeof stageContainerRef.current?.scrollIntoView === 'function') {
                          stageContainerRef.current.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                          });
                        }
                      }}
                      className={`group relative flex flex-col items-center rounded-2xl border bg-white p-1.5 text-center shadow-[0_1px_2px_rgba(28,25,23,0.05)] transition-all active:scale-[0.97] sm:p-2.5 ${
                        isSelected
                          ? 'border-red-600/80 ring-1 ring-red-200'
                          : 'border-transparent hover:border-stone-200'
                      }`}
                    >
                      {(scope === 'all201' || item.isCore60 === false) && (
                        <span className="absolute top-1.5 left-1.5 text-[9px] leading-none font-normal text-stone-400">
                          {item.kangxiNumber || item.order}
                        </span>
                      )}

                      {isExplored && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 sm:top-2 sm:right-2"
                        />
                      )}

                      <div className="flex h-12 w-12 items-center justify-center sm:h-14 sm:w-14">
                        <RadicalPictographSvg
                          radicalId={item.id}
                          char={item.char}
                          accentColor={item.accentColor}
                          compact
                          className={
                            hasScene
                              ? 'h-11 w-11 sm:h-14 sm:w-14'
                              : 'h-12 w-12 sm:h-14 sm:w-14'
                          }
                        />
                      </div>

                      {hasScene ? (
                        <div className="mt-1 flex items-baseline justify-center gap-0.5">
                          <span className="font-hanzi text-lg leading-none font-normal text-stone-900 sm:text-xl">
                            {item.char}
                          </span>
                          {scope === 'all201' ? (
                            <span className="text-[10px] leading-none font-normal text-stone-500 sm:text-[11px]">
                              · {item.sinoVi}
                            </span>
                          ) : (
                            item.variants[0] && (
                              <span className="font-hanzi text-[11px] font-normal text-stone-400 sm:text-xs">
                                /{item.variants[0]}
                              </span>
                            )
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 flex items-baseline justify-center gap-0.5">
                          <span className="text-[11px] leading-none font-medium text-stone-700 sm:text-xs">
                            {item.sinoVi}
                          </span>
                          {item.variants[0] && (
                            <span className="font-hanzi text-[11px] font-normal text-stone-400 sm:text-xs">
                              /{item.variants[0]}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="mt-0.5 w-full truncate text-[10px] font-normal text-stone-500 sm:text-[11px]">
                        {shortMeaning}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 1B: 108-Character Storybook Gallery */}
      {activeTab === 'stories' && (
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-[#FAF8F5]" />}>
          <RadicalStoryBookView
            onSpeak={(story) => handleSpeakWord(story.char)}
            onWrite={(story) =>
              setWriteCard(
                buildSyntheticWriteCard({
                  key: `story-${story.char}`,
                  word: story.char,
                  pinyin: story.pinyin,
                  meaningVi: `${story.targetMeaningVi} · ${story.storyVi}`,
                  meaningEn: `${story.targetMeaningEn} · ${story.storyEn}`,
                })
              )
            }
          />
        </Suspense>
      )}

      {/* TAB 2: Radical Alchemy Lab (2-part + 3-part Multi-Color) */}
      {activeTab === 'alchemy' && (
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-stone-100" />}>
          <RadicalAlchemyLab
            unlockedFormulaIds={progress.unlockedFormulaIds}
            initialSlotA={alchemyPresetSlotA}
            soundEnabled={progress.soundEnabled}
            onUnlockFormula={(formulaId) =>
              updateProgress((prev) =>
                prev.unlockedFormulaIds.includes(formulaId)
                  ? prev
                  : {
                      ...prev,
                      unlockedFormulaIds: [...prev.unlockedFormulaIds, formulaId],
                    }
              )
            }
            onSpeak={handleSpeakWord}
            onPracticeWrite={(card) => setWriteCard(card)}
          />
        </Suspense>
      )}

      {/* TAB 3: Detective Arcade Game */}
      {activeTab === 'detective' && (
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-stone-100" />}>
          <RadicalDetectiveGame
            bestScores={progress.bestScores}
            soundEnabled={progress.soundEnabled}
            onSaveBestScore={(mode: DetectiveMode, newScore: number) =>
              updateProgress((prev) => ({
                ...prev,
                bestScores: {
                  ...prev.bestScores,
                  [mode]: Math.max(prev.bestScores[mode] || 0, newScore),
                },
              }))
            }
            onSpeak={handleSpeakWord}
          />
        </Suspense>
      )}

      {/* Shared Mễ Tự Cách Writing Modal */}
      <FlashcardWriteModal
        open={Boolean(writeCard)}
        card={writeCard}
        soundEffects={progress.soundEnabled}
        onSpeak={() => writeCard && handleSpeakWord(writeCard.word)}
        onClose={() => setWriteCard(null)}
      />

      {/* Kid-Friendly 4-Step Feature Onboarding Guide */}
      <RadicalsOnboardingGuide
        open={showGuide}
        initialDontShowAgain={true}
        onConfirm={(dontShowAgain) => {
          if (dontShowAgain) {
            updateProgress((prev) => ({ ...prev, guideDismissed: true }));
          }
          setShowGuide(false);
        }}
        onDismissOnce={() => setShowGuide(false)}
      />
    </div>
  );
};
