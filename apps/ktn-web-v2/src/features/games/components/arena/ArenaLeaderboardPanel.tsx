import React, { useCallback, useEffect, useState } from 'react';
import {
  Trophy,
  Crown,
  Info,
  X,
  Users,
  Globe,
  RefreshCw,
  Swords,
  Target,
  Clock,
  ShieldCheck,
  Flame,
  Award,
} from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import { fetchArenaLeaderboard } from '../../arena/arenaClient';
import { formatResetCountdown, PERIOD_OPTIONS } from '../../arena/periods';
import { DIFFICULTY_LIST } from '../../arena/difficultyEngine';
import { KTN_RANK_TIERS } from '../../arena/scoringEngine';
import { MascotCheerDuo } from '../common/CheeringMascotRig';
import type {
  ArenaProfile,
  LeaderboardPeriod,
  LeaderboardResponse,
  LeaderboardScope,
  LeaderboardTrack,
} from '../../arena/types';

interface ArenaLeaderboardPanelProps {
  profile: ArenaProfile | null;
  onChallengePvP?: () => void;
}

export const ArenaLeaderboardPanel: React.FC<ArenaLeaderboardPanelProps> = ({
  profile,
  onChallengePvP,
}) => {
  const user = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [track, setTrack] = useState<LeaderboardTrack>('overall');
  const [viewMode, setViewMode] = useState<'full' | 'cohort' | 'classcup'>('full');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showFairRulesModal, setShowFairRulesModal] = useState(false);

  const activeClassCode = String(user?.classCode || profile?.classCode || '').trim();
  const hasClassCode = Boolean(activeClassCode);

  const loadLeaderboard = useCallback(async (opts?: { nocache?: boolean }) => {
    setLoading(true);
    try {
      const res = await fetchArenaLeaderboard({
        period,
        scope,
        track,
        classCode: activeClassCode || undefined,
        myEmail: user?.email || profile?.studentEmail,
        nocache: opts?.nocache,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [period, scope, track, activeClassCode, user?.email, profile?.studentEmail]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard, profile?.totalArenaPoints, profile?.mmr]);

  const entries = data?.entries || [];
  const me = data?.me || null;
  const meInEntries = Boolean(me && entries.some((e) => e.isMe || e.studentEmail === me.studentEmail));
  const cohort = data?.cohort || null;
  const rival = data?.rival || null;
  const classCup = data?.classCup || [];
  const top3 = entries.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]].filter(Boolean);

  return (
    <div className="space-y-4" data-testid="arena-leaderboard-panel">
      {/* Top Banner + 2-Row Compact Filter Controls */}
      <div className="rounded-3xl border border-[#E6D5B8] bg-gradient-to-br from-[#FFFDF9] via-[#FDF4E3] to-[#F7E7C6] p-3.5 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">BẢNG VÀNG KHOA BẢNG KHỔNG TỬ NHÍ</span>
            </div>
            <h3 className="mt-1 text-lg font-black text-red-950 sm:text-xl">
              Bảng Xếp Hạng Theo Chu Kỳ
            </h3>
            {data?.window && (
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-stone-700">
                <span>
                  {data.window.labelVi}: <strong>{data.window.subLabelVi}</strong>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-amber-900">
                  <Clock className="h-3 w-3" />
                  {formatResetCountdown(data.window.resetInMs)}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="leaderboard-fair-rules-btn"
              onClick={() => setShowFairRulesModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-extrabold text-amber-900 shadow-xs hover:bg-amber-50"
            >
              <Info className="h-3.5 w-3.5" />
              Cách tính điểm công bằng
            </button>
            <button
              type="button"
              onClick={() => loadLeaderboard({ nocache: true })}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>

        {/* Row 1: 5 Period Tabs + 3 View Switcher Tabs */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-[#CFA355]/50 bg-white/85 p-1"
            role="tablist"
            aria-label="Chu kỳ xếp hạng"
          >
            {PERIOD_OPTIONS.map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`lb-period-${p.id}`}
                  onClick={() => setPeriod(p.id)}
                  className={`rounded-xl px-2.5 py-1 text-xs font-extrabold transition-all sm:px-3 sm:py-1.5 ${
                    active
                      ? 'bg-red-800 text-white shadow-sm'
                      : 'text-stone-700 hover:bg-amber-50'
                  }`}
                >
                  {p.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-[#CFA355]/50 bg-white/85 p-1 text-[11px] font-extrabold">
            <button
              type="button"
              data-testid="lb-view-full"
              onClick={() => setViewMode('full')}
              className={`rounded-xl px-2.5 py-1 transition-all ${
                viewMode === 'full' ? 'bg-red-800 text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Bảng Kỳ
            </button>
            <button
              type="button"
              data-testid="lb-view-cohort"
              onClick={() => setViewMode('cohort')}
              className={`rounded-xl px-2.5 py-1 transition-all ${
                viewMode === 'cohort' ? 'bg-red-800 text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Khoa Bảng 30 bạn
            </button>
            <button
              type="button"
              data-testid="lb-view-classcup"
              onClick={() => setViewMode('classcup')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 transition-all ${
                viewMode === 'classcup' ? 'bg-red-800 text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Trophy className="h-3 w-3 shrink-0" />
              Cúp Lớp Học
            </button>
          </div>
        </div>

        {/* Row 2: Scope & Track Filters */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-stone-200 bg-white p-0.5 text-xs font-bold">
            <button
              type="button"
              data-testid="lb-scope-global"
              onClick={() => setScope('global')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                scope === 'global' ? 'bg-amber-100 text-amber-950' : 'text-stone-600'
              }`}
            >
              <Globe className="h-3.5 w-3.5 shrink-0" />
              Toàn trường
            </button>
            <button
              type="button"
              data-testid="lb-scope-class"
              disabled={!hasClassCode}
              title={!hasClassCode ? 'Tài khoản chưa gắn lớp học' : undefined}
              onClick={() => hasClassCode && setScope('class')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                scope === 'class' ? 'bg-amber-100 text-amber-950' : 'text-stone-600'
              } ${!hasClassCode ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              Lớp {activeClassCode || 'của bạn'}
            </button>
          </div>

          <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-stone-200 bg-white p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setTrack('overall')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                track === 'overall' ? 'bg-red-100 text-red-900' : 'text-stone-600'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" />
              Tổng hợp
            </button>
            <button
              type="button"
              onClick={() => setTrack('pvp')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                track === 'pvp' ? 'bg-red-100 text-red-900' : 'text-stone-600'
              }`}
            >
              <Swords className="h-3.5 w-3.5 shrink-0" />
              Đấu 1v1
            </button>
            <button
              type="button"
              onClick={() => setTrack('solo')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                track === 'solo' ? 'bg-red-100 text-red-900' : 'text-stone-600'
              }`}
            >
              <Target className="h-3.5 w-3.5 shrink-0" />
              Tự luyện
            </button>
          </div>
        </div>
      </div>

      {/* Slim Rival Motivational Strip */}
      <div className="rounded-2xl border border-amber-300/60 bg-white px-3.5 py-2 shadow-2xs">
        {rival ? (
          <div data-testid="leaderboard-rival-strip" className="flex items-center gap-2 text-xs font-bold text-stone-800">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <Flame className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              Người bạn xếp ngay trên (#{rival.rank}):{' '}
              <strong className="text-red-900">{rival.displayName}</strong> — Chỉ cần thêm{' '}
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono font-black text-emerald-800">
                {track === 'pvp' ? `+${rival.gapMmr} Khoa Bảng` : `+${rival.gapPoints} điểm`}
              </span>{' '}
              để vượt lên!
            </span>
          </div>
        ) : (
          <div data-testid="leaderboard-rival-strip" className="flex items-center gap-2 text-xs font-bold text-emerald-800">
            <Award className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {data?.me?.rank === 1
                ? 'Bạn đang giữ ngôi Trạng Nguyên #1 của kỳ này!'
                : 'Tham gia WordCrush hoặc 4 trò chơi kinh điển để ghi tên lên Bảng Vàng!'}
            </span>
          </div>
        )}
      </div>

      <MascotCheerDuo left="panda" right="dragon" mood="idle" compact variant="parchment" />

      {/* Cohort League 30-Player View */}
      {viewMode === 'cohort' && (
        <div
          data-testid="leaderboard-cohort-panel"
          className="overflow-hidden rounded-3xl border-2 border-[#CFA355]/70 bg-white shadow-sm"
        >
          {cohort ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 px-3 py-2.5 sm:px-4 sm:py-3">
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-wide text-amber-900">
                    {cohort.cohortNameVi}
                  </p>
                  <p className="text-[11px] font-semibold text-stone-600">
                    Top {cohort.promotionCut} Thăng Khoa · Vùng An Toàn · Từ #{cohort.demotionCut} Rớt Khoa vào 23:59 Chủ Nhật
                  </p>
                </div>
                {cohort.myCohortRank && (
                  <span
                    className={`max-w-full rounded-full px-3 py-1 text-xs font-black ${
                      cohort.zone === 'promotion'
                        ? 'bg-emerald-600 text-white'
                        : cohort.zone === 'demotion'
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    Vị trí bảng của bạn: #{cohort.myCohortRank} (
                    {cohort.zone === 'promotion'
                      ? 'Đang Thăng Khoa!'
                      : cohort.zone === 'demotion'
                      ? 'Cần bứt tốc!'
                      : 'An toàn'}
                    )
                  </span>
                )}
              </div>
              <div className="divide-y divide-stone-100">
                {cohort.entries.map((entry) => {
                  const isPromo = entry.cohortRank <= cohort.promotionCut;
                  const isDemo = entry.cohortRank >= cohort.demotionCut;
                  return (
                    <div
                      key={entry.studentEmail}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 text-sm sm:px-4 ${
                        entry.isMe
                          ? 'bg-amber-50/90 font-bold'
                          : isPromo
                          ? 'bg-emerald-50/35'
                          : isDemo
                          ? 'bg-rose-50/35'
                          : ''
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-black ${
                            isPromo
                              ? 'bg-emerald-600 text-white'
                              : isDemo
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {entry.cohortRank}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-stone-900">
                            {entry.displayName}{' '}
                            {entry.isMe && (
                              <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                Bạn
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-stone-500">
                            {entry.classCode} · {entry.rankTier.emoji} {entry.rankTier.nameVi}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-black text-red-900 sm:text-base">{entry.arenaPoints} điểm</p>
                        <p className="font-mono text-[11px] text-stone-500">Khoa Bảng {entry.mmr}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="px-4 py-8 text-center text-xs font-semibold text-stone-500">
              Chưa có dữ liệu bảng Khoa Bảng 30 bạn trong kỳ này.
            </p>
          )}
        </div>
      )}

      {/* Class-vs-Class Cup Fair Ranking View */}
      {viewMode === 'classcup' && (
        <div
          data-testid="leaderboard-classcup-panel"
          className="overflow-hidden rounded-3xl border-2 border-[#CFA355]/70 bg-white shadow-sm"
        >
          <div className="border-b border-amber-200 bg-gradient-to-r from-[#FFF8E7] to-[#F7E7C6] px-3 py-2.5 sm:px-4 sm:py-3">
            <h4 className="flex items-center gap-1.5 text-sm font-black text-red-950">
              <Trophy className="h-4 w-4 shrink-0 text-amber-700" />
              <span>Cúp Thi Đấu Giữa Các Lớp (Tính công bằng theo sĩ số)</span>
            </h4>
            <p className="mt-0.5 text-[11px] font-semibold text-stone-600">
              Cách tính cân bằng giúp lớp ít học viên vẫn đua sòng phẳng với lớp đông học viên.
            </p>
          </div>
          <div className="divide-y divide-stone-100">
            {classCup.map((cls) => (
              <div key={cls.classCode} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm sm:px-4 sm:py-3">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-100 font-mono text-xs font-black text-red-900">
                    #{cls.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-black text-stone-900">{cls.classCode}</p>
                    <p className="truncate text-[11px] text-stone-500">
                      {cls.activeStudents} bạn thi đấu · TB {cls.avgArenaPoints} điểm/bạn · Khoa Bảng TB {cls.avgMmr}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-black text-red-900 sm:text-base">{cls.fairCupScore} điểm Cúp</p>
                  <p className="font-mono text-[11px] text-stone-500">Tổng {cls.totalArenaPoints} điểm</p>
                </div>
              </div>
            ))}
            {classCup.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-stone-500">Chưa có dữ liệu lớp học trong kỳ này.</p>
            )}
          </div>
        </div>
      )}

      {/* Full Kỳ View: Stepped Top 3 Podium + Full Rankings Table */}
      {viewMode === 'full' && (
        <>
          {podiumOrder.length > 0 && (
            <div
              data-testid="leaderboard-podium"
              className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3 sm:items-end"
            >
              {podiumOrder.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const hasPvpMatches = entry.pvpWins + entry.pvpLosses > 0;
                return (
                  <div
                    key={entry.studentEmail}
                    className={`relative flex flex-col items-center justify-between rounded-3xl border-2 p-4 text-center shadow-sm ${
                      isFirst
                        ? 'order-first sm:order-none sm:min-h-[210px] sm:-mt-2 border-amber-400 bg-gradient-to-b from-[#FFF9E6] via-[#FFFDF8] to-[#FCEBC2] shadow-md'
                        : isSecond
                        ? 'sm:min-h-[182px] border-slate-300 bg-gradient-to-b from-slate-50 to-white'
                        : 'sm:min-h-[172px] border-orange-300 bg-gradient-to-b from-orange-50/70 to-white'
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <div className="flex items-center gap-1.5">
                        {isFirst && <Crown className="h-4 w-4 text-amber-600" />}
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                            isFirst
                              ? 'bg-amber-400 text-amber-950 shadow'
                              : isSecond
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-orange-200 text-orange-900'
                          }`}
                        >
                          #{entry.rank}
                        </span>
                      </div>

                      <span
                        className={`mt-2 flex h-10 w-10 items-center justify-center rounded-2xl text-xs font-black ring-2 ${
                          isFirst
                            ? 'bg-amber-100 text-amber-950 ring-amber-400'
                            : isSecond
                            ? 'bg-slate-100 text-slate-800 ring-slate-300'
                            : 'bg-orange-100 text-orange-900 ring-orange-300'
                        }`}
                      >
                        {entry.avatarInitials}
                      </span>

                      <p className="mt-2 text-base font-black text-stone-900">
                        {entry.displayName}
                        {entry.isMe && (
                          <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                            Bạn
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-semibold text-stone-500">
                        {entry.classCode || 'KTN'} · {entry.rankTier.emoji} {entry.rankTier.nameVi}
                      </p>
                    </div>

                    <div className="mt-2.5 flex flex-col items-center">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-black text-red-900">
                          {entry.arenaPoints}
                        </span>
                        <span className="text-xs font-bold text-stone-500">điểm</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] font-bold text-amber-800">
                        Khoa Bảng {entry.mmr} ·{' '}
                        {hasPvpMatches
                          ? `${entry.pvpWins} thắng / ${entry.pvpLosses} thua (${entry.winRate}%)`
                          : 'Chưa đấu 1v1'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Rankings Table */}
          <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left text-sm sm:table-auto">
                <thead className="border-b border-stone-200 bg-[#FAF6F0] text-[11px] font-extrabold uppercase text-stone-600">
                  <tr>
                    <th className="w-14 whitespace-nowrap px-2.5 py-2.5 sm:w-auto sm:px-4 sm:py-3">Hạng</th>
                    <th className="px-2.5 py-2.5 sm:px-4 sm:py-3">Học viên</th>
                    <th className="hidden px-2.5 py-2.5 sm:table-cell sm:px-4 sm:py-3">Danh Hiệu</th>
                    <th className="w-[84px] whitespace-nowrap px-2.5 py-2.5 text-right sm:w-auto sm:px-4 sm:py-3">Điểm Kỳ</th>
                    <th className="hidden px-2.5 py-2.5 text-right sm:table-cell sm:px-4 sm:py-3">Cấp cao nhất</th>
                    <th className="hidden px-2.5 py-2.5 text-right md:table-cell sm:px-4 sm:py-3">Đấu 1v1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {entries.map((entry) => {
                    const hasPvpMatches = entry.pvpWins + entry.pvpLosses > 0;
                    return (
                      <tr
                        key={entry.studentEmail}
                        className={`transition-colors ${
                          entry.isMe ? 'bg-amber-50/90 font-semibold' : 'hover:bg-stone-50/70'
                        }`}
                      >
                        <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-black text-stone-800 sm:px-4 sm:py-3">
                          #{entry.rank}
                        </td>
                        <td className="min-w-0 px-2.5 py-2.5 sm:px-4 sm:py-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-red-100 text-[11px] font-black text-red-900 sm:h-8 sm:w-8 sm:text-xs">
                              {entry.avatarInitials}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-stone-900">
                                {entry.displayName}{' '}
                                {entry.isMe && (
                                  <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                    Bạn
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-[11px] text-stone-500">{entry.classCode || 'KTN'}</p>
                              <p className="mt-0.5 truncate text-[11px] font-semibold text-amber-800 sm:hidden">
                                {entry.rankTier.emoji} {entry.rankTier.nameVi} · {entry.mmr}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-2.5 py-2.5 sm:table-cell sm:px-4 sm:py-3">
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 sm:px-2.5 sm:text-xs">
                            {entry.rankTier.emoji} {entry.rankTier.nameVi} · {entry.mmr}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-sm font-black text-red-900 sm:px-4 sm:py-3 sm:text-base">
                          {entry.arenaPoints}
                        </td>
                        <td className="hidden px-2.5 py-2.5 text-right sm:table-cell sm:px-4 sm:py-3">
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-700">
                            Cấp {entry.bestDifficulty}
                          </span>
                        </td>
                        <td className="hidden px-2.5 py-2.5 text-right font-mono text-xs text-stone-600 md:table-cell sm:px-4 sm:py-3">
                          {hasPvpMatches
                            ? `${entry.pvpWins} thắng / ${entry.pvpLosses} thua (${entry.winRate}%)`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {entries.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-stone-500">
                        {scope === 'class' && !hasClassCode
                          ? 'Tài khoản của bạn chưa gắn lớp học nên chưa có bảng xếp hạng theo lớp.'
                          : 'Chưa có lượt thi đấu trong kỳ này. Hãy là người đầu tiên ghi tên lên Bảng Vàng!'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {me && !meInEntries && (
              <div
                data-testid="leaderboard-my-pinned-row"
                className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-amber-300 bg-amber-50/90 px-3 py-2.5 text-sm sm:px-4"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="font-mono font-black text-red-900">#{me.rank}</span>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-red-100 text-[11px] font-black text-red-900">
                    {me.avatarInitials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-stone-900">
                      {me.displayName}{' '}
                      <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        Hạng của bạn
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-stone-600">
                      {me.classCode || 'KTN'} · {me.rankTier.emoji} {me.rankTier.nameVi} · {me.mmr}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-black text-red-900">{me.arenaPoints} điểm</p>
                  <p className="font-mono text-[11px] text-stone-600">
                    Cấp {me.bestDifficulty}
                    {me.pvpWins + me.pvpLosses > 0
                      ? ` · ${me.pvpWins} thắng / ${me.pvpLosses} thua`
                      : ''}
                  </p>
                </div>
              </div>
            )}

            {onChallengePvP && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-[#FAF6F0] px-4 py-3">
                <span className="text-xs font-semibold text-stone-600">
                  Muốn thăng hạng Khoa Bảng & nhận thêm nhiều điểm?
                </span>
                <button
                  type="button"
                  onClick={onChallengePvP}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-black text-white hover:bg-red-900"
                >
                  <Swords className="h-3.5 w-3.5" />
                  Vào Đấu Trường WordCrush 1v1
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Fair Scoring Formula Explanation Modal */}
      {showFairRulesModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="fair-scoring-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-2 border-[#C89B4B] bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <h4 className="text-lg font-black text-stone-900">
                  Cách Tính Điểm Công Bằng
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowFairRulesModal(false)}
                className="rounded-xl p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-stone-700 sm:text-sm">
              <div className="rounded-2xl bg-emerald-50 p-3.5">
                <p className="font-extrabold text-emerald-900">
                  1. Hai bảng điểm rõ ràng: Điểm Khoa Bảng & Điểm Chu Kỳ
                </p>
                <p className="mt-1">
                  • <strong>Điểm Khoa Bảng (tích lũy lâu dài, không xóa theo tuần)</strong>: tăng khi thắng đấu 1v1 WordCrush (thắng bạn xếp hạng cao được cộng nhiều điểm hơn).
                  <br />• <strong>Điểm Chu Kỳ</strong>: cộng dồn trong từng kỳ <strong>Ngày / Tuần / Tháng / Quý / Năm</strong> khi bé chơi 4 trò chơi kinh điển hoặc đấu 1v1.
                </p>
              </div>

              <div className="rounded-2xl bg-amber-50 p-3.5">
                <p className="font-extrabold text-amber-950">
                  2. Hệ số 5 cấp độ thử thách (Hán tự & Pinyin)
                </p>
                <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {DIFFICULTY_LIST.map((d) => (
                    <div key={d.tier} className="rounded-xl bg-white px-2.5 py-1.5 border border-amber-200">
                      <strong>
                        {d.badgeEmoji} Cấp {d.tier} ({d.nameVi}) — ×{d.multiplier} điểm
                      </strong>
                      <p className="text-[11px] text-stone-600">{d.subtitleVi}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-stone-50 p-3.5">
                <p className="font-extrabold text-stone-900">3. Nguyên tắc thi đấu công bằng</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>
                    <strong>Ngưỡng chính xác 50%</strong>: Trả lời đúng dưới 50% nhận <strong>0 điểm</strong> để khuyến khích suy nghĩ cẩn thận.
                  </li>
                  <li>
                    <strong>Khuyến khích luyện đều mỗi ngày</strong>: 10 ván đầu nhận 100%, ván 11–20 còn 60%, ván 21–30 còn 30%, từ ván 31 còn 10%.
                  </li>
                  <li>
                    <strong>Thử thách đúng sức</strong>: Học viên đã đạt hạng cao nhưng chơi lại cấp quá dễ (thấp hơn ≥2 bậc) chỉ nhận 45% điểm để khuyến khích thử sức mới.
                  </li>
                  <li>
                    <strong>Công bằng khi đấu 1v1</strong>: Thắng được cộng điểm, thua sát nút (≥85% điểm đối thủ) được giảm 25% mức trừ; bỏ dở trận bị trừ nhiều hơn; đấu với máy tính theo hệ số 0.85×.
                  </li>
                </ul>
              </div>

              <div>
                <p className="mb-1.5 font-extrabold text-stone-900">7 Bậc Danh Hiệu Khoa Bảng:</p>
                <div className="flex flex-wrap gap-1.5">
                  {KTN_RANK_TIERS.map((r) => (
                    <span
                      key={r.id}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${r.badgeClass}`}
                    >
                      {r.emoji} {r.nameVi} ({r.minMmr}+)
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
