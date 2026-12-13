import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Volume2,
  VolumeX,
  Trophy,
  Play,
  Layers,
  Zap,
  Sparkles,
  Crosshair,
  GraduationCap,
  Baby,
  Sparkle,
  Swords,
  Grid3X3,
  Target,
  User,
} from 'lucide-react';
import {
  getLocalizedGameLevels,
  getLocalizedGameLevelById,
  getHighScore,
} from '../services/vocabularyService';
import { isSoundMuted, toggleSound } from '../services/audioService';
import { HUB_GAME_ART } from '../assets/gameArtAssets';
import { DIFFICULTY_LIST, getDifficultyConfig } from '../arena/difficultyEngine';
import { getLocalizedRankTierName, getLocalizedTierName, getLocalizedTierSubtitle } from '../arena/arenaI18n';
import { ArenaLeaderboardPanel } from './arena/ArenaLeaderboardPanel';
import { WordCrushPvPArena } from './arena/WordCrushPvPArena';
import { MascotCheerDuo } from './common/CheeringMascotRig';
import { useAuthStore } from '@/stores/useAuthStore';
import { isThienThuEnabled } from '@/lib/featureFlags';
import { useI18n } from '@/i18n';
import type { GameModeId, GameModeMeta } from '../types/game.types';
import type { ArenaProfile, DifficultyTier } from '../arena/types';

export type HubSectionTab = 'solo' | 'pvp' | 'leaderboard';

interface GameHubProps {
  onSelectGame: (modeId: GameModeId, levelId: string) => void;
  selectedLevelId: string;
  onSelectLevel: (levelId: string) => void;
  difficultyTier?: DifficultyTier;
  onSelectDifficulty?: (tier: DifficultyTier) => void;
  activeTab?: HubSectionTab;
  onSelectTab?: (tab: HubSectionTab) => void;
  arenaProfile?: ArenaProfile | null;
  onRefreshArena?: () => void;
}

function getCoreFourGameModes(tr: (vi: string, en: string) => string): GameModeMeta[] {
  return [
    {
      id: 'memory-flip',
      title: tr('Lật Thẻ Trí Nhớ', 'Memory Card Flip'),
      tagline: tr('Ghép cặp Hán tự & Nghĩa', 'Match Hanzi & Meaning'),
      description: tr(
        'Hiệu ứng lật thẻ 3D mượt mà, sóng ngọc tỏa sáng và linh vật cổ vũ từng cặp ghép đúng.',
        'Crisp spring 3D card-flip action with cheering mascots to train character memory.'
      ),
      badge: tr('Kinh điển', 'Classic'),
      iconName: 'Layers',
      themeColor: 'from-emerald-500 to-teal-700',
      accentBg: 'bg-emerald-50',
      accentBorder: 'border-emerald-200',
      accentText: 'text-emerald-800',
    },
    {
      id: 'speed-blitz',
      title: tr('Chớp Nhoáng 60s', '60s Speed Blitz'),
      tagline: tr('Phản xạ tốc độ', 'Lightning Reflexes'),
      description: tr(
        'Chạy đua với đồng hồ, bấm chạm tức thì để tích lũy chuỗi Combo cùng linh vật.',
        'Race the clock, tap answers instantly, and stack fiery Combo streaks.'
      ),
      badge: tr('Tốc độ', 'Speed'),
      iconName: 'Zap',
      themeColor: 'from-amber-500 to-orange-600',
      accentBg: 'bg-amber-50',
      accentBorder: 'border-amber-200',
      accentText: 'text-amber-800',
    },
    {
      id: 'balloon-pop',
      title: tr('Bắn Bóng Bay', 'Balloon Pop'),
      tagline: tr('Nghe & nổ bóng', 'Listen & Pop'),
      description: tr(
        'Bóng bay sắc màu bay bổng trên bầu trời, chạm đúng nghĩa để phát nổ vui nhộn.',
        'Smoothly swaying sky balloons — tap the matching meaning to pop them before they float away.'
      ),
      badge: tr('Thính giác', 'Audio'),
      iconName: 'Sparkles',
      themeColor: 'from-rose-500 to-pink-600',
      accentBg: 'bg-rose-50',
      accentBorder: 'border-rose-200',
      accentText: 'text-rose-800',
    },
    {
      id: 'zombie-defender',
      title: tr('Bắn Zombie', 'Zombie Defender'),
      tagline: tr('Phòng thủ 3 làn', '3-Lane Defense'),
      description: tr(
        'Phòng thủ 3 làn trước đợt tiến của zombie mang nghĩa tiếng Việt. Bắn hạ chuẩn xác!',
        'Defend 3 lanes against advancing waves of meaning zombies. Aim sharp and fire!'
      ),
      badge: tr('3 Làn', '3 Lanes'),
      iconName: 'Crosshair',
      themeColor: 'from-red-700 to-amber-900',
      accentBg: 'bg-red-50',
      accentBorder: 'border-red-200',
      accentText: 'text-red-900',
    },
  ];
}

export const GameHub: React.FC<GameHubProps> = ({
  onSelectGame,
  selectedLevelId,
  onSelectLevel,
  difficultyTier = 2,
  onSelectDifficulty,
  activeTab: controlledTab,
  onSelectTab,
  arenaProfile = null,
  onRefreshArena,
}) => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { lang, tr } = useI18n();
  const [muted, setMuted] = useState(isSoundMuted());
  const [internalTab, setInternalTab] = useState<HubSectionTab>('solo');
  const [internalTier, setInternalTier] = useState<DifficultyTier>(difficultyTier);
  const [wordCrushSubMode, setWordCrushSubMode] = useState<'pvp' | 'solo'>('pvp');
  const [levelTab, setLevelTab] = useState<'hsk' | 'yct'>(
    selectedLevelId?.toLowerCase().startsWith('yct') ? 'yct' : 'hsk'
  );
  const selectedLevelBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeTab = controlledTab ?? internalTab;
  const activeTier = onSelectDifficulty ? difficultyTier : internalTier;
  const tierCfg = getDifficultyConfig(activeTier);

  const handleTabChange = (t: HubSectionTab) => {
    setInternalTab(t);
    onSelectTab?.(t);
  };

  const handleTierChange = (t: DifficultyTier) => {
    setInternalTier(t);
    onSelectDifficulty?.(t);
  };

  useEffect(() => {
    if (selectedLevelId?.toLowerCase().startsWith('yct')) {
      setLevelTab('yct');
    } else if (selectedLevelId?.toLowerCase().startsWith('hsk')) {
      setLevelTab('hsk');
    }
  }, [selectedLevelId]);

  useEffect(() => {
    selectedLevelBtnRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [selectedLevelId, levelTab]);

  const allLevels = useMemo(() => getLocalizedGameLevels(lang), [lang]);
  const currentLevelDef = useMemo(
    () => getLocalizedGameLevelById(selectedLevelId, lang),
    [selectedLevelId, lang]
  );
  const gameModes = useMemo(() => getCoreFourGameModes(tr), [tr]);

  const filteredLevels = useMemo(() => {
    return allLevels.filter((l) => l.type === levelTab);
  }, [allLevels, levelTab]);

  const handleToggleSound = () => {
    const next = toggleSound();
    setMuted(next);
  };

  const getModeIcon = (name: GameModeMeta['iconName']) => {
    switch (name) {
      case 'Layers':
        return <Layers className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
      case 'Zap':
        return <Zap className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
      case 'Sparkles':
        return <Sparkles className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
      case 'Crosshair':
        return <Crosshair className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
      case 'Grid3X3':
        return <Grid3X3 className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
      default:
        return <Sparkle className="h-3 w-3 text-white sm:h-4 sm:w-4" />;
    }
  };

  return (
    <div data-testid="game-hub-view" className="mx-auto flex w-full max-w-5xl flex-col gap-2 sm:gap-2.5">
      {/* Top Arena Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-amber-900/15 bg-gradient-to-r from-[#FAF6F0] via-white to-[#FFFDF9] px-3 py-2 shadow-sm sm:px-4 sm:py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            data-testid="game-hub-back-home-btn"
            onClick={() => navigate('/')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 shadow-2xs transition-colors hover:bg-stone-50 active:scale-95"
            aria-label={tr('Về Trang chủ', 'Back to Home')}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="truncate font-display text-sm font-black text-stone-900 sm:text-lg">
                {tr('Đấu Trường Tiếng Trung', 'Chinese Arena')}
              </span>
              <span className="hidden shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-900 sm:inline-block">
                KTN Games
              </span>
            </div>
            <p className="hidden truncate text-xs text-stone-500 sm:block">
              {user?.name ? `${user.name} · ` : ''}
              {tr('4 trò chơi kinh điển · WordCrush Pinyin · Bảng Xếp Hạng', '4 Classic Games · WordCrush Pinyin · Online Leaderboard')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {arenaProfile && user?.role !== 'teacher' && user?.role !== 'admin' && (
            <button
              type="button"
              onClick={() => handleTabChange('leaderboard')}
              data-testid="hub-arena-rank-pill"
              className="hidden items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-1 text-left transition-colors hover:bg-amber-100 sm:flex"
            >
              <span className="text-base">{arenaProfile.rankTier.emoji}</span>
              <div className="leading-tight">
                <p className="text-[11px] font-black text-red-900">
                  {getLocalizedRankTierName(arenaProfile.rankTier.id, lang, arenaProfile.rankTier.nameVi)} · {tr('Hạng', 'Rank')} {arenaProfile.mmr}
                </p>
                <p className="text-[10px] font-bold text-stone-600">
                  {arenaProfile.totalArenaPoints} {tr('Điểm Đấu Trường', 'Arena Pts')}
                </p>
              </div>
            </button>
          )}

          <button
            type="button"
            data-testid="game-hub-sound-btn"
            onClick={handleToggleSound}
            aria-label={muted ? tr('Bật âm thanh', 'Unmute sound') : tr('Tắt âm thanh', 'Mute sound')}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs transition-all ${
              muted
                ? 'border-stone-300 bg-stone-100 text-stone-400'
                : 'border-red-800/20 bg-red-800 text-white hover:bg-red-900'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {(user?.role === 'teacher' || user?.role === 'admin') && (
        <div
          data-testid="teacher-games-presentation-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs shadow-2xs"
        >
          <div className="flex min-w-0 items-center gap-2 text-amber-950">
            <GraduationCap className="h-4 w-4 shrink-0 text-red-800" />
            <span className="font-bold">
              {tr(
                'Chế độ trình chiếu Giáo viên · Không ghi điểm lên BXH học sinh',
                'Teacher Classroom Mode · Scores do not affect student leaderboard'
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="teacher-games-open-radicals-btn"
              onClick={() => navigate('/radicals')}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-red-800" />
              <span>{tr('60 Bộ thủ', '60 Radicals')}</span>
            </button>
            <button
              type="button"
              data-testid="teacher-games-open-flashcards-btn"
              onClick={() => navigate('/flashcards')}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-amber-100"
            >
              <Layers className="h-3.5 w-3.5 text-red-800" />
              <span>Flashcards</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Mode Switcher: 4 Core Solo Games | WordCrush Pinyin | BXH Online */}
      <nav
        aria-label={tr('Chế độ đấu trường', 'Arena modes')}
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#CFA355]/50 bg-[#FAF6F0] p-1 shadow-xs"
      >
        <button
          type="button"
          data-testid="hub-tab-solo"
          onClick={() => handleTabChange('solo')}
          className={`flex items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-black transition-all sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm ${
            activeTab === 'solo'
              ? 'bg-red-800 text-white shadow-sm'
              : 'text-stone-700 hover:bg-white'
          }`}
        >
          <Target className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">
            {tr('Tự Luyện', 'Solo')}
            <span className="hidden sm:inline">{tr(' (4 Game)', ' (4 Games)')}</span>
          </span>
        </button>

        <button
          type="button"
          data-testid="hub-tab-pvp"
          onClick={() => handleTabChange('pvp')}
          className={`flex items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-black transition-all sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm ${
            activeTab === 'pvp'
              ? 'bg-[#0E5A6D] text-white shadow-sm'
              : 'text-stone-700 hover:bg-white'
          }`}
        >
          <Grid3X3 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">
            WordCrush<span className="hidden sm:inline"> Pinyin</span>
          </span>
        </button>

        <button
          type="button"
          data-testid="hub-tab-leaderboard"
          onClick={() => handleTabChange('leaderboard')}
          className={`flex items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-xs font-black transition-all sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm ${
            activeTab === 'leaderboard'
              ? 'bg-red-800 text-white shadow-sm'
              : 'text-stone-700 hover:bg-white'
          }`}
        >
          <Trophy className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
          <span className="truncate">
            {lang === 'en' ? (
              'Leaderboard'
            ) : (
              <>
                <span className="hidden sm:inline">Bảng </span>Xếp Hạng
              </>
            )}
          </span>
        </button>
      </nav>

      {/* TAB 2: WordCrush Pinyin (Switch cleanly between 1v1 PvP vs Solo Practice) */}
      {activeTab === 'pvp' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#0E5A6D]/25 bg-white px-3.5 py-2.5 shadow-xs">
            <div>
              <p className="text-xs font-black text-[#083846] sm:text-sm">
                {tr(
                  'WordCrush Pinyin — Nối chữ cái theo tranh gợi ý, sáng thanh điệu khi tìm đúng!',
                  'WordCrush Pinyin — Connect letters from picture clues and light up tones on every match!'
                )}
              </p>
              <p className="text-[11px] font-medium text-stone-600">
                {tr(
                  'Chọn tự luyện 1 mình hoặc đấu 1v1 cùng bạn bè & đối thủ máy 5 cấp độ.',
                  'Practice solo or battle 1v1 against friends & 5-tier AI opponents.'
                )}
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 text-xs font-bold">
              <button
                type="button"
                data-testid="wc-mode-pvp-btn"
                onClick={() => setWordCrushSubMode('pvp')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${
                  wordCrushSubMode === 'pvp'
                    ? 'bg-red-800 text-white shadow-xs'
                    : 'text-stone-700 hover:bg-white'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />
                {tr('Đấu 1v1', '1v1 Duel')}
              </button>
              <button
                type="button"
                data-testid="wc-mode-solo-btn"
                onClick={() => {
                  setWordCrushSubMode('solo');
                  onSelectGame('wordcrush-solo', selectedLevelId);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${
                  wordCrushSubMode === 'solo'
                    ? 'bg-[#0E5A6D] text-white shadow-xs'
                    : 'text-stone-700 hover:bg-white'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                {tr('Chơi Tự Luyện 1 Mình', 'Play Solo Practice')}
              </button>
            </div>
          </div>

          <WordCrushPvPArena
            profile={arenaProfile}
            defaultLevelId={selectedLevelId}
            defaultDifficulty={activeTier}
            onMatchFinished={onRefreshArena}
            onOpenLeaderboard={() => handleTabChange('leaderboard')}
          />
        </div>
      )}

      {/* TAB 3: Bảng Xếp Hạng Online */}
      {activeTab === 'leaderboard' && (
        <ArenaLeaderboardPanel
          profile={arenaProfile}
          onChallengePvP={() => handleTabChange('pvp')}
        />
      )}

      {/* TAB 1: 4 Core Classic Games + Level & 5-Tier Difficulty */}
      {activeTab === 'solo' && (
        <>
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-12 lg:gap-2.5">
            {/* Level Selector Section (HSK 1-6 & YCT 1-7) */}
            <section
              data-testid="game-level-selector"
              className="rounded-2xl border-2 border-amber-300/80 bg-gradient-to-b from-amber-50/70 to-white p-2.5 shadow-sm sm:rounded-2xl sm:p-3 lg:col-span-7"
            >
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                <div className="flex items-center justify-between gap-2 sm:block">
                  <h2 className="font-display text-xs font-black text-stone-900 sm:text-sm">
                    <span className="sm:hidden">{tr('Cấp độ', 'Level')}</span>
                    <span className="hidden sm:inline">{tr('1. Chọn cấp độ từ vựng', '1. Choose Vocabulary Level')}</span>
                  </h2>
                  <p className="truncate text-[11px] font-semibold text-stone-600 sm:text-xs">
                    <span className="hidden sm:inline">{tr('Đang chọn: ', 'Selected: ')}</span>
                    <strong className="text-red-900">{currentLevelDef.code}</strong>
                    <span className="hidden sm:inline"> · {currentLevelDef.badge}</span>
                    <span className="sm:hidden"> · {currentLevelDef.wordCount} {tr('từ', 'words')}</span>
                  </p>
                </div>

                <div className="grid w-full grid-cols-2 rounded-xl border border-stone-200 bg-white p-1 shadow-2xs sm:flex sm:w-auto">
                  <button
                    type="button"
                    data-testid="tab-level-hsk"
                    onClick={() => setLevelTab('hsk')}
                    className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors sm:px-3 sm:py-1 ${
                      levelTab === 'hsk'
                        ? 'bg-red-800 text-white shadow-2xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    <span>HSK (1-6)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="tab-level-yct"
                    onClick={() => setLevelTab('yct')}
                    className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors sm:px-3 sm:py-1 ${
                      levelTab === 'yct'
                        ? 'bg-red-800 text-white shadow-2xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Baby className="h-3.5 w-3.5 shrink-0" />
                    <span>YCT (1-7)</span>
                  </button>
                </div>
              </div>

              <div className="mt-1.5 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mt-2 sm:flex-wrap sm:gap-1.5 sm:overflow-visible sm:pb-0">
                {filteredLevels.map((lvl) => {
                  const isSelected = lvl.id === selectedLevelId;
                  return (
                    <button
                      key={lvl.id}
                      ref={isSelected ? selectedLevelBtnRef : undefined}
                      type="button"
                      data-testid={`level-btn-${lvl.id}`}
                      onClick={() => onSelectLevel(lvl.id)}
                      className={`flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1 text-xs font-bold shadow-2xs transition-all active:scale-95 sm:min-h-[34px] sm:px-2.5 sm:py-1 ${
                        isSelected
                          ? 'border-red-900 bg-red-800 text-white shadow-sm ring-2 ring-red-800/30'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-amber-400 hover:bg-amber-50/50'
                      }`}
                    >
                      <span>{lvl.code}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-black ${
                          isSelected ? 'bg-red-900/60 text-amber-200' : 'bg-stone-100 text-stone-500'
                        }`}
                      >
                        {lvl.wordCount}
                        <span className="hidden sm:inline"> {tr('từ', 'words')}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 5-Tier Difficulty Selector */}
            <section
              data-testid="game-difficulty-selector"
              className="rounded-2xl border border-stone-200 bg-white p-2.5 shadow-sm sm:rounded-2xl sm:p-3 lg:col-span-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <h2 className="font-display text-xs font-black text-stone-900 sm:text-sm">
                  {tr('2. Độ khó & thưởng điểm', '2. Difficulty & Score Bonus')}
                </h2>
                <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${tierCfg.chipColor}`}>
                  {tierCfg.badgeEmoji} {getLocalizedTierName(tierCfg.tier, lang, tierCfg.nameVi)} · ×{tierCfg.multiplier} {tr('điểm', 'pts')}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5 sm:grid sm:grid-cols-5 sm:gap-1.5">
                {DIFFICULTY_LIST.map((d) => {
                  const selected = d.tier === activeTier;
                  return (
                    <button
                      key={d.tier}
                      type="button"
                      data-testid={`solo-tier-${d.tier}`}
                      onClick={() => handleTierChange(d.tier)}
                      className={`flex flex-1 basis-[calc(33.33%-6px)] sm:basis-auto min-w-0 flex-col items-center rounded-xl border-2 px-1.5 py-1.5 text-center transition-all sm:items-start sm:text-left ${
                        selected
                          ? 'border-red-800 bg-red-50 shadow-xs ring-2 ring-red-200'
                          : 'border-stone-200 bg-stone-50/60 hover:border-amber-300'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-0.5">
                        <span className="text-sm leading-none">{d.badgeEmoji}</span>
                        <span className="rounded-full bg-amber-100 px-1 py-0.5 font-mono text-[9px] font-black text-amber-900">
                          ×{d.multiplier}
                        </span>
                      </div>
                      <span className="mt-1 text-[10px] leading-tight font-black text-stone-900 sm:text-[10.5px]">
                        {getLocalizedTierName(d.tier, lang, d.nameVi)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 truncate text-[11px] font-medium text-stone-600">
                {getLocalizedTierSubtitle(tierCfg.tier, lang, tierCfg.subtitleVi)}
              </p>
            </section>
          </div>

          {/* Featured 2D Side-Scrolling Story Anthology Banner (Local-only pilot unless VITE_ENABLE_THIEN_THU=true) */}
          {isThienThuEnabled() && (
            <section
              data-testid="story-2d-pilot-banner"
              className="relative overflow-hidden rounded-2xl border-2 border-[#CB3D30]/40 bg-gradient-to-r from-[#FDFBF7] via-[#FFF6E5] to-[#FDE8D7] p-3 text-[#1F2937] shadow-md sm:rounded-3xl sm:p-4"
            >
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#CB3D30] px-2.5 py-0.5 text-[10px] font-black text-white">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {tr('Mới · Truyện Cổ Chạy Ngang 2D', 'New · 2D Side-Scroll Stories')}
                    </span>
                    <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                      {tr('4 Tập · Hội Thoại Đời Thường', '4 Episodes · Real Dialogue')}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-sm font-black text-[#1F2937] sm:text-base">
                    {tr(
                      'Hành Trình Truyện Cổ & Phố Cổ 2D — 4 Tập Phiêu Lưu',
                      '2D Storybook & Old Town Adventure — 4 Episodes'
                    )}
                  </h2>
                  <p className="mt-0.5 text-[11px] leading-snug font-medium text-stone-700 sm:text-xs">
                    {tr(
                      'Dạo Phố Bánh Bao sáng sớm, nhảy lá sen Đầm Sen Tìm Mẹ, chia lê nhà Khổng Dung và cùng Tư Mã Quang đập chum cứu bạn!',
                      'Stroll Dawn Baozi Street, hop lily pads with Tadpoles, share pears with Kong Rong, and rescue A Minh with Sima Guang!'
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    data-testid="open-story2d-route-btn"
                    onClick={() => navigate('/truyen-2d')}
                    className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-amber-950 transition hover:bg-amber-50 active:scale-95 sm:w-auto"
                  >
                    <span>📖 {tr('Mở Tủ 4 Tập', 'Open 4 Episodes')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="play-btn-story-2d"
                    onClick={() => onSelectGame('story-2d', selectedLevelId)}
                    className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#CB3D30] px-3.5 py-1.5 text-xs font-black whitespace-nowrap text-white shadow-md transition hover:bg-red-800 active:scale-95 sm:w-auto"
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    <span>{tr('Chơi truyện 2D ngay', 'Play 2D Stories')}</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Featured 3D Adventure Pilot Card (Local-only pilot unless VITE_ENABLE_THIEN_THU=true) */}
          {isThienThuEnabled() && (
            <section
              data-testid="thien-thu-pilot-banner"
              className="relative overflow-hidden rounded-2xl border-2 border-amber-400/80 bg-gradient-to-r from-[#0F2933] via-[#134E4A] to-[#7C2D12] p-3 text-white shadow-md sm:rounded-3xl sm:p-4"
            >
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      {tr('Trải Nghiệm 3D Mới · Bản Chơi Thử', 'New 3D Adventure · Pilot')}
                    </span>
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                      {tr('Nước · Đất · Trời', 'Water · Land · Sky')}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-sm font-black text-amber-100 sm:text-base">
                    {tr(
                      'Hành Trình Giữ Chữ 3D — Ngọn Đèn Thiên Thư',
                      'Guardian of Hanzi 3D — Celestial Lamp'
                    )}
                  </h2>
                  <p className="mt-0.5 text-[11px] leading-snug font-medium text-teal-100/90 sm:text-xs">
                    {tr(
                      'Chèo Thuyền Hoa Sen, lái Xe Hươu Gỗ qua cầu gãy và cưỡi Bạch Hạc vớt bộ thủ, đúc chữ giữ sáng xóm làng!',
                      'Steer a Lotus Boat, drive a Wooden Deer Cart, and soar on a White Crane to craft Hanzi and protect villages!'
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    data-testid="open-thien-thu-museum-btn"
                    onClick={() => navigate('/bao-tang-thien-thu')}
                    className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-amber-300/60 bg-white/10 px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-amber-100 transition hover:bg-white/20 active:scale-95 sm:w-auto"
                  >
                    <span>🏺 {tr('Cổ Vật & Chữ 3D', '3D Artifacts')}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="play-btn-thien-thu"
                    onClick={() => onSelectGame('thien-thu', selectedLevelId)}
                    className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black whitespace-nowrap text-slate-950 shadow-md transition hover:bg-amber-300 active:scale-95 sm:w-auto"
                  >
                    <Play className="h-3.5 w-3.5 fill-slate-950" />
                    <span>{tr('Khám phá 3D ngay', 'Explore 3D Now')}</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Animated Mascot Companion Banner */}
          <MascotCheerDuo
            left="panda"
            right="dragon"
            mood="idle"
            compact
            variant="parchment"
          />

          {/* 4 Core Games Cards Grid (2x2 clean grid) */}
          <section className="space-y-2">
            <h2 className="font-display text-sm font-black text-stone-900 sm:text-base">
              {tr('3. Chọn 1 trong 4 trò chơi kinh điển', '3. Choose 1 of the 4 Classic Games')}
            </h2>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {gameModes.map((mode) => {
                const highScore = getHighScore(mode.id, selectedLevelId);
                const bannerArt =
                  HUB_GAME_ART[mode.id] ?? HUB_GAME_ART['speed-blitz'] ?? '';

                return (
                  <div
                    key={mode.id}
                    data-testid={`game-mode-card-${mode.id}`}
                    className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border-2 border-stone-200 bg-white p-0 shadow-sm transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md sm:rounded-3xl"
                  >
                    <div className="relative h-20 w-full overflow-hidden sm:h-24">
                      <img
                        src={bannerArt}
                        alt=""
                        aria-hidden="true"
                        loading="eager"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-stone-950/60 via-stone-950/15 to-transparent"
                        aria-hidden="true"
                      />

                      <span className="absolute top-1.5 left-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[9.5px] font-extrabold leading-none text-stone-800 shadow-2xs sm:text-[10px]">
                        {mode.badge}
                      </span>

                      {highScore > 0 && (
                        <div
                          data-testid={`high-score-${mode.id}`}
                          className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-full bg-amber-100/95 px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none text-amber-800 shadow-2xs sm:text-[11px]"
                        >
                          <Trophy className="h-2.5 w-2.5 shrink-0 text-amber-600 sm:h-3 sm:w-3" />
                          <span>{highScore}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-tr shadow-2xs sm:h-6 sm:w-6 ${mode.themeColor}`}
                          >
                            {getModeIcon(mode.iconName)}
                          </span>
                          <h3 className="font-display text-[13px] leading-tight font-black text-stone-900 sm:text-base">
                            {mode.title}
                          </h3>
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-snug font-semibold text-amber-800 sm:text-xs">
                          {mode.tagline}
                        </p>
                        <p className="mt-0.5 hidden text-[11px] leading-snug text-stone-500 sm:line-clamp-1">
                          {mode.description}
                        </p>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between border-t border-stone-100 pt-1.5 sm:mt-2 sm:pt-2">
                        <span className="hidden text-[11px] font-bold text-stone-500 sm:inline">
                          {currentLevelDef.code} · {getLocalizedTierName(tierCfg.tier, lang, tierCfg.nameVi)}
                        </span>

                        <button
                          type="button"
                          data-testid={`play-btn-${mode.id}`}
                          onClick={() => onSelectGame(mode.id, selectedLevelId)}
                          className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl bg-red-800 px-3 py-1 text-xs font-black text-white shadow-2xs transition-all hover:bg-red-900 active:scale-95 sm:min-h-[34px] sm:w-auto sm:px-3.5"
                        >
                          <Play className="h-3.5 w-3.5 fill-white" />
                          <span>{tr('Chơi ngay', 'Play Now')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
