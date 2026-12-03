import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameHub, type HubSectionTab } from './GameHub';
import { MemoryFlipGame } from './games/MemoryFlipGame';
import { SpeedBlitzGame } from './games/SpeedBlitzGame';
import { BalloonPopGame } from './games/BalloonPopGame';
import { ZombieDefenderGame } from './games/ZombieDefenderGame';
import { WordCrushSoloGame } from './games/WordCrushSoloGame';
import { syncRemoteVocabulary } from '../services/vocabularyService';
import { fetchArenaProfile } from '../arena/arenaClient';
import { useAuthStore } from '@/stores/useAuthStore';
import type { GameModeId } from '../types/game.types';
import type { ArenaProfile, DifficultyTier } from '../arena/types';

const ALL_GAME_MODES: GameModeId[] = [
  'memory-flip',
  'speed-blitz',
  'balloon-pop',
  'zombie-defender',
  'wordcrush-solo',
];

function clampDifficulty(raw: string | null): DifficultyTier {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return 2;
}

export const GamesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);

  const urlGame = searchParams.get('game') as GameModeId | null;
  const urlLevel = searchParams.get('level') || 'hsk1';
  const urlTabParam = searchParams.get('tab');
  const urlTierParam = searchParams.get('tier');

  const [activeGame, setActiveGame] = useState<GameModeId | null>(urlGame);
  const [selectedLevelId, setSelectedLevelId] = useState<string>(urlLevel);
  const [difficultyTier, setDifficultyTier] = useState<DifficultyTier>(clampDifficulty(urlTierParam));
  const [activeTab, setActiveTab] = useState<HubSectionTab>(
    urlTabParam === 'pvp' || urlTabParam === 'leaderboard' ? urlTabParam : 'solo'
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
    if (urlGame && ALL_GAME_MODES.includes(urlGame)) {
      setActiveGame(urlGame);
    } else {
      setActiveGame(null);
    }
  }, [urlGame]);

  useEffect(() => {
    if (urlTabParam === 'pvp' || urlTabParam === 'leaderboard' || urlTabParam === 'solo') {
      setActiveTab(urlTabParam);
    }
  }, [urlTabParam]);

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
    </div>
  );
};
