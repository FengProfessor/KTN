import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Gamepad2 } from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { useI18n } from '@/i18n';
import { fetchArenaProfile } from '../../arena/arenaClient';
import { ArenaLeaderboardPanel } from './ArenaLeaderboardPanel';
import type { ArenaProfile } from '../../arena/types';

export const LeaderboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState<ArenaProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchArenaProfile({
      email: user?.email,
      name: user?.name,
      classCode: user?.classCode ?? undefined,
    })
      .then((next) => {
        if (!cancelled) setProfile(next);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [user?.email, user?.name, user?.classCode]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/games')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 shadow-xs hover:bg-stone-50"
        >
          <ArrowLeft className="h-4 w-4" />
          {tr('Quay lại Đấu Trường & Trò Chơi', 'Back to Arena & Games')}
        </button>

        <button
          type="button"
          onClick={() => navigate('/games?tab=pvp')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-red-900"
        >
          <Gamepad2 className="h-4 w-4" />
          {tr('Chơi WordCrush PvP', 'Play WordCrush 1v1')}
        </button>
      </div>

      <ArenaLeaderboardPanel
        profile={profile}
        onChallengePvP={() => navigate('/games?tab=pvp')}
      />
    </div>
  );
};
