import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameHub, type HubSectionTab } from './GameHub';
import { MemoryFlipGame } from './games/MemoryFlipGame';
import { SpeedBlitzGame } from './games/SpeedBlitzGame';
import { BalloonPopGame } from './games/BalloonPopGame';
import { ZombieDefenderGame } from './games/ZombieDefenderGame';
import { WordCrushSoloGame } from './games/WordCrushSoloGame';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { isThienThuEnabled } from '@/lib/featureFlags';
import { syncRemoteVocabulary } from '../services/vocabularyService';
import { fetchArenaProfile } from '../arena/arenaClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useI18n } from '@/i18n';
import type { GameModeId } from '../types/game.types';
import type { ArenaProfile, DifficultyTier } from '../arena/types';

const DisabledGameStub: React.FC<{ onBack: () => void }> = () => null;

const ThienThuAdventureGame = lazyWithRetry(() =>
  import.meta.env.VITE_ENABLE_THIEN_THU === 'true' || import.meta.env.DEV
    ? import('../thien-thu/components/ThienThuAdventureGame').then((m) => ({
        default: m.ThienThuAdventureGame,
      }))
    : Promise.resolve({ default: DisabledGameStub })
);
const Story2dAdventureGame = lazyWithRetry(() =>
  import.meta.env.VITE_ENABLE_THIEN_THU === 'true' || import.meta.env.DEV
    ? import('../story-2d/components/Story2dAdventureGame').then((m) => ({
        default: m.Story2dAdventureGame,
      }))
    : Promise.resolve({ default: DisabledGameStub })
);

const ALL_GAME_MODES: GameModeId[] = [
  'memory-flip',
  'speed-blitz',
  'balloon-pop',
  'zombie-defender',
  'wordcrush-solo',
  'thien-thu',
  'story-2d',
];

function clampDifficulty(raw: string | null): DifficultyTier {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return 2;
}

export const GamesPage: React.FC = () => {
  const { tr } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const thienThuEnabled = isThienThuEnabled();
  const isModeAllowed = useCallback(
    (modeId: GameModeId | null): modeId is GameModeId =>
      Boolean(
        modeId &&
          ALL_GAME_MODES.includes(modeId) &&
          (thienThuEnabled || (modeId !== 'thien-thu' && modeId !== 'story-2d'))
      ),
    [thienThuEnabled]
  );

  const urlGame = searchParams.get('game') as GameModeId | null;
  const urlLevel = searchParams.get('level') || 'hsk1';
  const urlTabParam = searchParams.get('tab');
  const urlRoomCodeParam = (searchParams.get('roomCode') || '').replace(/\D/g, '').slice(0, 4);
  const urlTierParam = searchParams.get('tier');

  const [activeGame, setActiveGame] = useState<GameModeId | null>(
    isModeAllowed(urlGame) ? urlGame : null
  );
  const [selectedLevelId, setSelectedLevelId] = useState<string>(urlLevel);
  const [difficultyTier, setDifficultyTier] = useState<DifficultyTier>(clampDifficulty(urlTierParam));
  const [activeTab, setActiveTab] = useState<HubSectionTab>(
    urlTabParam === 'pvp' || urlRoomCodeParam.length === 4
      ? 'pvp'
      : urlTabParam === 'leaderboard'
      ? 'leaderboard'
      : 'solo'
  );
  const [arenaProfile, setArenaProfile] = useState<ArenaProfile | null>(null);

  const refreshProfile = useCallback(() => {
    fetchArenaProfile({
      email: user?.email,
      name: user?.name,
      classCode: user?.classCode ?? undefined,
    })
      .then(setArenaProfile)
      .catch(() => null);
  }, [user?.email, user?.name, user?.classCode]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    if (isModeAllowed(urlGame)) {
      setActiveGame(urlGame);
    } else {
      setActiveGame(null);
    }
  }, [urlGame, isModeAllowed]);

  useEffect(() => {
    if (urlTabParam === 'pvp' || urlRoomCodeParam.length === 4) {
      setActiveTab('pvp');
    } else if (urlTabParam === 'leaderboard' || urlTabParam === 'solo') {
      setActiveTab(urlTabParam);
    }
  }, [urlTabParam, urlRoomCodeParam]);

  useEffect(() => {
    if (urlLevel) {
      setSelectedLevelId(urlLevel);
      syncRemoteVocabulary(urlLevel).catch(() => null);
    }
  }, [urlLevel]);

  useEffect(() => {
    setDifficultyTier(clampDifficulty(urlTierParam));
  }, [urlTierParam]);

  const handleSelectGame = (modeId: GameModeId, levelId: string) => {
    if (!isModeAllowed(modeId)) return;
    setActiveGame(modeId);
    setSelectedLevelId(levelId);
    setSearchParams({ game: modeId, level: levelId, tier: String(difficultyTier) });
  };

  const handleSelectLevel = (levelId: string) => {
    setSelectedLevelId(levelId);
    const nextParams: Record<string, string> = { level: levelId, tier: String(difficultyTier) };
    if (activeGame) nextParams.game = activeGame;
    else if (activeTab !== 'solo') nextParams.tab = activeTab;
    setSearchParams(nextParams);
    syncRemoteVocabulary(levelId).catch(() => null);
  };

  const handleSelectTab = (tab: HubSectionTab) => {
    setActiveTab(tab);
    setSearchParams({ level: selectedLevelId, tab, tier: String(difficultyTier) });
  };

  const handleBackToLobby = () => {
    setActiveGame(null);
    setSearchParams({ level: selectedLevelId, tier: String(difficultyTier) });
    refreshProfile();
  };

  return (
    <div
      data-testid="games-container"
      className="mx-auto w-full max-w-5xl px-0 py-0.5 sm:px-3 sm:py-2"
    >
      {!activeGame && (
        <GameHub
          onSelectGame={handleSelectGame}
          selectedLevelId={selectedLevelId}
          onSelectLevel={handleSelectLevel}
          difficultyTier={difficultyTier}
          onSelectDifficulty={setDifficultyTier}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          arenaProfile={arenaProfile}
          onRefreshArena={refreshProfile}
        />
      )}

      {activeGame === 'wordcrush-solo' && (
        <WordCrushSoloGame
          levelId={selectedLevelId}
          difficultyTier={difficultyTier}
          onBack={handleBackToLobby}
          onArenaComplete={refreshProfile}
        />
      )}

      {activeGame === 'memory-flip' && (
        <MemoryFlipGame
          levelId={selectedLevelId}
          difficultyTier={difficultyTier}
          onBack={handleBackToLobby}
          onArenaComplete={refreshProfile}
        />
      )}

      {activeGame === 'speed-blitz' && (
        <SpeedBlitzGame
          levelId={selectedLevelId}
          difficultyTier={difficultyTier}
          onBack={handleBackToLobby}
          onArenaComplete={refreshProfile}
        />
      )}

      {activeGame === 'balloon-pop' && (
        <BalloonPopGame
          levelId={selectedLevelId}
          difficultyTier={difficultyTier}
          onBack={handleBackToLobby}
          onArenaComplete={refreshProfile}
        />
      )}

      {activeGame === 'zombie-defender' && (
        <ZombieDefenderGame
          levelId={selectedLevelId}
          difficultyTier={difficultyTier}
          onBack={handleBackToLobby}
          onArenaComplete={refreshProfile}
        />
      )}

      {thienThuEnabled && activeGame === 'thien-thu' && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950 text-sm font-bold text-amber-200">
              {tr('Đang thắp Ngọn Đèn Thiên Thư 3D...', 'Lighting the 3D Celestial Lamp...')}
            </div>
          }
        >
          <ThienThuAdventureGame
            levelId={selectedLevelId}
            difficultyTier={difficultyTier}
            onBack={handleBackToLobby}
            onArenaComplete={refreshProfile}
          />
        </Suspense>
      )}

      {thienThuEnabled && activeGame === 'story-2d' && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#FDFBF7] text-sm font-bold text-[#CB3D30]">
              {tr('Đang mở Tủ Truyện 2D...', 'Opening 2D Storybook...')}
            </div>
          }
        >
          <Story2dAdventureGame onBack={handleBackToLobby} />
        </Suspense>
      )}
    </div>
  );
};
