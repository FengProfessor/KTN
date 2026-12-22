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
import { useI18n } from '@/i18n';
import { useAuthStore } from '@/stores/useAuthStore';
import { fetchArenaClassActivity, fetchArenaLeaderboard } from '../../arena/arenaClient';
import { PERIOD_OPTIONS } from '../../arena/periods';
import {
  formatLocalizedResetCountdown,
  getLocalizedCohortName,
  getLocalizedPeriodLabel,
  getLocalizedRankTierName,
  getLocalizedTierName,
  getLocalizedTierSubtitle,
  getLocalizedWindowLabels,
} from '../../arena/arenaI18n';
import { DIFFICULTY_LIST } from '../../arena/difficultyEngine';
import { KTN_RANK_TIERS } from '../../arena/scoringEngine';
import { MascotCheerDuo } from '../common/CheeringMascotRig';
import type {
  ArenaClassActivityResponse,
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
  const { lang, tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [track, setTrack] = useState<LeaderboardTrack>('overall');
  const [viewMode, setViewMode] = useState<'full' | 'cohort' | 'classcup'>('full');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showFairRulesModal, setShowFairRulesModal] = useState(false);

  const isStaffViewer = user?.role === 'teacher' || user?.role === 'admin';
  const [classActivity, setClassActivity] = useState<ArenaClassActivityResponse | null>(null);
  const classCupCodes =
    user?.role === 'admin' && Array.isArray(data?.classCup)
      ? data.classCup.map((c) => c.classCode)
      : [];
  const enrolledClassList = Array.from(
    new Set(
      [
        user?.classCode,
        ...(Array.isArray(user?.enrolledClasses) ? user.enrolledClasses : []),
        ...(Array.isArray(user?.assignedClasses) ? user.assignedClasses : []),
        profile?.classCode,
        ...classCupCodes,
      ]
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const [selectedClassCode, setSelectedClassCode] = useState<string>(enrolledClassList[0] || '');
  useEffect(() => {
    if (enrolledClassList.length > 0 && !enrolledClassList.includes(selectedClassCode)) {
      setSelectedClassCode(enrolledClassList[0]);
    }
  }, [enrolledClassList.join(','), selectedClassCode]);
  const activeClassCode = selectedClassCode || enrolledClassList[0] || '';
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

  useEffect(() => {
    let cancelled = false;
    if (!isStaffViewer || scope !== 'class' || !activeClassCode) {
      setClassActivity(null);
      return;
    }
    fetchArenaClassActivity({ classCode: activeClassCode, period })
      .then((res) => {
        if (!cancelled) setClassActivity(res);
      })
      .catch(() => {
        if (!cancelled) setClassActivity(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isStaffViewer, scope, activeClassCode, period]);

  const entries = data?.entries || [];
  const me = data?.me || null;
  const meInEntries = Boolean(me && entries.some((e) => e.isMe || e.studentEmail === me.studentEmail));
  const cohort = data?.cohort || null;
  const rival = data?.rival || null;
  const classCup = data?.classCup || [];
  const top3 = entries.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]].filter(Boolean);
  const localizedWindow = data?.window
    ? getLocalizedWindowLabels(data.window.labelVi, data.window.subLabelVi, lang)
    : null;

  return (
    <div className="space-y-4" data-testid="arena-leaderboard-panel">
      {/* Top Banner + 2-Row Compact Filter Controls */}
      <div className="rounded-3xl border border-[#E6D5B8] bg-gradient-to-br from-[#FFFDF9] via-[#FDF4E3] to-[#F7E7C6] p-3.5 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {tr('BẢNG VÀNG KHOA BẢNG KHỔNG TỬ NHÍ', 'LITTLE KONGZI HALL OF FAME')}
              </span>
            </div>
            <h3 className="mt-1 text-lg font-black text-red-950 sm:text-xl">
              {tr('Bảng Xếp Hạng Theo Chu Kỳ', 'Periodic Leaderboard')}
            </h3>
            {data?.window && localizedWindow && (
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-stone-700">
                <span>
                  {localizedWindow.label}: <strong>{localizedWindow.subLabel}</strong>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] text-amber-900">
                  <Clock className="h-3 w-3" />
                  {formatLocalizedResetCountdown(data.window.resetInMs, lang)}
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
              {tr('Cách tính điểm công bằng', 'Fair Scoring Rules')}
            </button>
            <button
              type="button"
              onClick={() => loadLeaderboard({ nocache: true })}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {tr('Làm mới', 'Refresh')}
            </button>
          </div>
        </div>

        {/* Row 1: 5 Period Tabs + 3 View Switcher Tabs */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-[#CFA355]/50 bg-white/85 p-1"
            role="tablist"
            aria-label={tr('Chu kỳ xếp hạng', 'Ranking period')}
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
                  {getLocalizedPeriodLabel(p.id, lang, p.shortLabel)}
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
              {tr('Bảng Kỳ', 'Standings')}
            </button>
            <button
              type="button"
              data-testid="lb-view-cohort"
              onClick={() => setViewMode('cohort')}
              className={`rounded-xl px-2.5 py-1 transition-all ${
                viewMode === 'cohort' ? 'bg-red-800 text-white shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tr('Khoa Bảng 30 bạn', '30-Student Division')}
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
              {tr('Cúp Lớp Học', 'Class Cup')}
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
              {tr('Toàn trường', 'School-wide')}
            </button>
            <button
              type="button"
              data-testid="lb-scope-class"
              disabled={!hasClassCode}
              title={!hasClassCode ? tr('Tài khoản chưa gắn lớp học', 'Account has no assigned class') : undefined}
              onClick={() => hasClassCode && setScope('class')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                scope === 'class' ? 'bg-amber-100 text-amber-950' : 'text-stone-600'
              } ${!hasClassCode ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              {scope === 'class' && enrolledClassList.length > 1 ? tr('Theo lớp:', 'By class:') : `${tr('Lớp', 'Class')} ${activeClassCode || tr('của bạn', 'Yours')}`}
            </button>
            {scope === 'class' && enrolledClassList.length > 1 && (
              <select
                aria-label={tr('Chọn lớp xếp hạng', 'Select class leaderboard')}
                value={activeClassCode}
                onChange={(e) => setSelectedClassCode(e.target.value)}
                className="rounded-lg border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[11px] font-bold text-stone-700"
              >
                {enrolledClassList.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            )}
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
              {tr('Tổng hợp', 'Overall')}
            </button>
            <button
              type="button"
              onClick={() => setTrack('pvp')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                track === 'pvp' ? 'bg-red-100 text-red-900' : 'text-stone-600'
              }`}
            >
              <Swords className="h-3.5 w-3.5 shrink-0" />
              {tr('Đấu 1v1', '1v1 Arena')}
            </button>
            <button
              type="button"
              onClick={() => setTrack('solo')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                track === 'solo' ? 'bg-red-100 text-red-900' : 'text-stone-600'
              }`}
            >
              <Target className="h-3.5 w-3.5 shrink-0" />
              {tr('Tự luyện', 'Solo')}
            </button>
          </div>
        </div>
      </div>

      {/* Slim Rival Motivational Strip (students only) */}
      {!isStaffViewer && (
      <div className="rounded-2xl border border-amber-300/60 bg-white px-3.5 py-2 shadow-2xs">
        {rival ? (
          <div data-testid="leaderboard-rival-strip" className="flex items-center gap-2 text-xs font-bold text-stone-800">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <Flame className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              {tr(`Người bạn xếp ngay trên (#${rival.rank}):`, `Right ahead of you (#${rival.rank}):`)}{' '}
              <strong className="text-red-900">{rival.displayName}</strong> — {tr('Chỉ cần thêm', 'Need only')}{' '}
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono font-black text-emerald-800">
                {track === 'pvp'
                  ? `+${rival.gapMmr} ${tr('Khoa Bảng', 'Rating')}`
                  : `+${rival.gapPoints} ${tr('điểm', 'pts')}`}
              </span>{' '}
              {tr('để vượt lên!', 'to overtake!')}
            </span>
          </div>
        ) : (
          <div data-testid="leaderboard-rival-strip" className="flex items-center gap-2 text-xs font-bold text-emerald-800">
            <Award className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {data?.me?.rank === 1
                ? tr('Bạn đang giữ ngôi Trạng Nguyên #1 của kỳ này!', 'You are holding the #1 Grand Champion spot this period!')
                : tr('Tham gia WordCrush hoặc 4 trò chơi kinh điển để ghi tên lên Bảng Vàng!', 'Play WordCrush or the 4 classic games to claim your spot on the Hall of Fame!')}
            </span>
          </div>
        )}
      </div>
      )}

      {isStaffViewer && scope === 'class' && classActivity && classActivity.totalStudents > 0 && (
        <div
          data-testid="teacher-class-arena-activity"
          className="rounded-2xl border border-amber-300/80 bg-amber-50/75 p-3 text-xs shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-black text-red-950">
              <Users className="h-4 w-4 text-red-800" />
              <span>
                {tr(
                  `Theo dõi lớp ${classActivity.classCode}: ${classActivity.activeCount}/${classActivity.totalStudents} học viên đã luyện tập kỳ này`,
                  `Class ${classActivity.classCode} participation: ${classActivity.activeCount}/${classActivity.totalStudents} active this period`
                )}
              </span>
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900 ring-1 ring-amber-200">
              {Math.round((classActivity.activeCount / Math.max(1, classActivity.totalStudents)) * 100)}%
            </span>
          </div>
          {classActivity.inactiveStudents.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-700">
              <span className="font-bold text-stone-600">
                {tr('Chưa vào luyện kỳ này:', 'Not practiced yet:')}
              </span>
              {classActivity.inactiveStudents.slice(0, 10).map((stu) => (
                <span
                  key={stu.studentEmail}
                  data-testid="teacher-inactive-arena-student"
                  className="rounded-lg border border-amber-200 bg-white px-2 py-0.5 font-semibold text-stone-800"
                >
                  {stu.displayName}
                </span>
              ))}
              {classActivity.inactiveStudents.length > 10 && (
                <span className="font-semibold text-stone-500">
                  +{classActivity.inactiveStudents.length - 10}
                </span>
              )}
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] font-bold text-emerald-800">
              {tr(
                'Tuyệt vời! 100% học viên của lớp đều đã tham gia luyện từ trên Đấu trường kỳ này.',
                'Awesome! 100% of students in this class have practiced in the Arena this period.'
              )}
            </p>
          )}
        </div>
      )}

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
                    {getLocalizedCohortName(cohort.cohortNameVi, lang)}
                  </p>
                  <p className="text-[11px] font-semibold text-stone-600">
                    {tr(
                      `Top ${cohort.promotionCut} Thăng Khoa · Vùng An Toàn · Từ #${cohort.demotionCut} Rớt Khoa vào 23:59 Chủ Nhật`,
                      `Top ${cohort.promotionCut} Promote · Safe Zone · From #${cohort.demotionCut} Relegate Sunday 23:59`
                    )}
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
                    {tr('Vị trí bảng của bạn:', 'Your division rank:')} #{cohort.myCohortRank} (
                    {cohort.zone === 'promotion'
                      ? tr('Đang Thăng Khoa!', 'Promotion Zone!')
                      : cohort.zone === 'demotion'
                      ? tr('Cần bứt tốc!', 'Needs a boost!')
                      : tr('An toàn', 'Safe')}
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
                                {tr('Bạn', 'You')}
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-stone-500">
                            {entry.classCode} · {entry.rankTier.emoji}{' '}
                            {getLocalizedRankTierName(entry.rankTier.id, lang, entry.rankTier.nameVi)}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-black text-red-900 sm:text-base">
                          {entry.arenaPoints} {tr('điểm', 'pts')}
                        </p>
                        <p className="font-mono text-[11px] text-stone-500">
                          {tr('Khoa Bảng', 'Rating')} {entry.mmr}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="px-4 py-8 text-center text-xs font-semibold text-stone-500">
              {tr('Chưa có dữ liệu bảng Khoa Bảng 30 bạn trong kỳ này.', 'No 30-student division data for this period yet.')}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-sm font-black text-red-950">
                <Trophy className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  {tr(
                    'Cúp Thi Đấu Giữa Các Lớp (Tính công bằng theo sĩ số)',
                    'Inter-Class Cup (Normalized fairly by class size)'
                  )}
                </span>
              </h4>
              <span
                data-testid="classcup-active-track-badge"
                className="rounded-full border border-amber-300 bg-white/90 px-2.5 py-0.5 text-[11px] font-extrabold text-red-900"
              >
                {track === 'pvp'
                  ? tr('Hạng mục: Đấu 1v1', 'Track: 1v1 Arena')
                  : track === 'solo'
                  ? tr('Hạng mục: Tự luyện', 'Track: Solo Practice')
                  : tr('Hạng mục: Tổng hợp', 'Track: Overall')}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-stone-600">
              {tr(
                'Cách tính cân bằng giúp lớp ít học viên vẫn đua sòng phẳng với lớp đông học viên.',
                'Balanced scoring ensures smaller classes compete fairly alongside larger classes.'
              )}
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
                      {cls.activeStudents} {tr('bạn thi đấu', 'active learners')} · {tr('TB', 'Avg')}{' '}
                      {cls.avgArenaPoints} {tr('điểm/bạn', 'pts/student')} · {tr('Khoa Bảng TB', 'Avg Rating')}{' '}
                      {cls.avgMmr}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-black text-red-900 sm:text-base">
                    {cls.fairCupScore} {tr('điểm Cúp', 'Cup pts')}
                  </p>
                  <p className="font-mono text-[11px] text-stone-500">
                    {tr('Tổng', 'Total')} {cls.totalArenaPoints} {tr('điểm', 'pts')}
                  </p>
                </div>
              </div>
            ))}
            {classCup.length === 0 && (
              <p className="px-4 py-6 text-center text-xs text-stone-500">
                {tr('Chưa có dữ liệu lớp học trong kỳ này.', 'No class data for this period yet.')}
              </p>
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
                            {tr('Bạn', 'You')}
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-semibold text-stone-500">
                        {entry.classCode || 'KTN'} · {entry.rankTier.emoji}{' '}
                        {getLocalizedRankTierName(entry.rankTier.id, lang, entry.rankTier.nameVi)}
                      </p>
                    </div>

                    <div className="mt-2.5 flex flex-col items-center">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-black text-red-900">
                          {entry.arenaPoints}
                        </span>
                        <span className="text-xs font-bold text-stone-500">{tr('điểm', 'pts')}</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] font-bold text-amber-800">
                        {tr('Khoa Bảng', 'Rating')} {entry.mmr} ·{' '}
                        {hasPvpMatches
                          ? `${entry.pvpWins} ${tr('thắng', 'W')} / ${entry.pvpLosses} ${tr('thua', 'L')} (${entry.winRate}%)`
                          : tr('Chưa đấu 1v1', 'No 1v1 yet')}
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
                    <th className="w-14 whitespace-nowrap px-2.5 py-2.5 sm:w-auto sm:px-4 sm:py-3">
                      {tr('Hạng', 'Rank')}
                    </th>
                    <th className="px-2.5 py-2.5 sm:px-4 sm:py-3">{tr('Học viên', 'Student')}</th>
                    <th className="hidden px-2.5 py-2.5 sm:table-cell sm:px-4 sm:py-3">
                      {tr('Danh Hiệu', 'Title')}
                    </th>
                    <th className="w-[84px] whitespace-nowrap px-2.5 py-2.5 text-right sm:w-auto sm:px-4 sm:py-3">
                      {tr('Điểm Kỳ', 'Period Pts')}
                    </th>
                    <th className="hidden px-2.5 py-2.5 text-right sm:table-cell sm:px-4 sm:py-3">
                      {tr('Cấp cao nhất', 'Best Tier')}
                    </th>
                    <th className="hidden px-2.5 py-2.5 text-right md:table-cell sm:px-4 sm:py-3">
                      {tr('Đấu 1v1', '1v1 Record')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {entries.map((entry) => {
                    const hasPvpMatches = entry.pvpWins + entry.pvpLosses > 0;
                    const rankTitle = getLocalizedRankTierName(entry.rankTier.id, lang, entry.rankTier.nameVi);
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
                                    {tr('Bạn', 'You')}
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-[11px] text-stone-500">{entry.classCode || 'KTN'}</p>
                              <p className="mt-0.5 truncate text-[11px] font-semibold text-amber-800 sm:hidden">
                                {entry.rankTier.emoji} {rankTitle} · {entry.mmr}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-2.5 py-2.5 sm:table-cell sm:px-4 sm:py-3">
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 sm:px-2.5 sm:text-xs">
                            {entry.rankTier.emoji} {rankTitle} · {entry.mmr}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-sm font-black text-red-900 sm:px-4 sm:py-3 sm:text-base">
                          {entry.arenaPoints}
                        </td>
                        <td className="hidden px-2.5 py-2.5 text-right sm:table-cell sm:px-4 sm:py-3">
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-bold text-stone-700">
                            {tr('Cấp', 'Tier')} {entry.bestDifficulty}
                          </span>
                        </td>
                        <td className="hidden px-2.5 py-2.5 text-right font-mono text-xs text-stone-600 md:table-cell sm:px-4 sm:py-3">
                          {hasPvpMatches
                            ? `${entry.pvpWins} ${tr('thắng', 'W')} / ${entry.pvpLosses} ${tr('thua', 'L')} (${entry.winRate}%)`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {entries.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-stone-500">
                        {scope === 'class' && !hasClassCode
                          ? tr(
                              'Tài khoản của bạn chưa gắn lớp học nên chưa có bảng xếp hạng theo lớp.',
                              'Your account is not assigned to a class yet, so class rankings are unavailable.'
                            )
                          : tr(
                              'Chưa có lượt thi đấu trong kỳ này. Hãy là người đầu tiên ghi tên lên Bảng Vàng!',
                              'No matches played in this period yet. Be the first on the Hall of Fame!'
                            )}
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
                        {tr('Hạng của bạn', 'Your Rank')}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-stone-600">
                      {me.classCode || 'KTN'} · {me.rankTier.emoji}{' '}
                      {getLocalizedRankTierName(me.rankTier.id, lang, me.rankTier.nameVi)} · {me.mmr}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-black text-red-900">
                    {me.arenaPoints} {tr('điểm', 'pts')}
                  </p>
                  <p className="font-mono text-[11px] text-stone-600">
                    {tr('Cấp', 'Tier')} {me.bestDifficulty}
                    {me.pvpWins + me.pvpLosses > 0
                      ? ` · ${me.pvpWins} ${tr('thắng', 'W')} / ${me.pvpLosses} ${tr('thua', 'L')}`
                      : ''}
                  </p>
                </div>
              </div>
            )}

            {onChallengePvP && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-[#FAF6F0] px-4 py-3">
                <span className="text-xs font-semibold text-stone-600">
                  {tr(
                    'Muốn thăng hạng Khoa Bảng & nhận thêm nhiều điểm?',
                    'Want to climb the Hall of Fame and earn bonus points?'
                  )}
                </span>
                <button
                  type="button"
                  onClick={onChallengePvP}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-black text-white hover:bg-red-900"
                >
                  <Swords className="h-3.5 w-3.5" />
                  {tr('Vào Đấu Trường WordCrush 1v1', 'Enter WordCrush 1v1 Arena')}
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
                  {tr('Cách Tính Điểm Công Bằng', 'Fair Scoring Rules')}
                </h4>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng quy tắc tính điểm', 'Close fair scoring rules')}
                onClick={() => setShowFairRulesModal(false)}
                className="rounded-xl p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-stone-700 sm:text-sm">
              <div className="rounded-2xl bg-emerald-50 p-3.5">
                <p className="font-extrabold text-emerald-900">
                  {tr(
                    '1. Hai bảng điểm rõ ràng: Điểm Khoa Bảng & Điểm Chu Kỳ',
                    '1. Two Clear Scores: Hall of Fame Rating & Period Points'
                  )}
                </p>
                <p className="mt-1">
                  •{' '}
                  <strong>
                    {tr(
                      'Điểm Khoa Bảng (tích lũy lâu dài, không xóa theo tuần)',
                      'Hall of Fame Rating (long-term progress, never reset weekly)'
                    )}
                  </strong>
                  :{' '}
                  {tr(
                    'tăng khi thắng đấu 1v1 WordCrush (thắng bạn xếp hạng cao được cộng nhiều điểm hơn).',
                    'increases when you win 1v1 WordCrush matches (beating higher-rated opponents grants more points).'
                  )}
                  <br />• <strong>{tr('Điểm Chu Kỳ', 'Period Points')}</strong>:{' '}
                  {tr('cộng dồn trong từng kỳ ', 'accumulated within each ')}
                  <strong>{tr('Ngày / Tuần / Tháng / Quý / Năm', 'Day / Week / Month / Quarter / Year')}</strong>{' '}
                  {tr(
                    'khi bé chơi 4 trò chơi kinh điển hoặc đấu 1v1.',
                    'as you play the 4 classic games or 1v1 matches.'
                  )}
                </p>
              </div>

              <div className="rounded-2xl bg-amber-50 p-3.5">
                <p className="font-extrabold text-amber-950">
                  {tr(
                    '2. Hệ số 5 cấp độ thử thách (Hán tự & Pinyin)',
                    '2. 5 Difficulty Tier Multipliers (Hanzi & Pinyin)'
                  )}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {DIFFICULTY_LIST.map((d) => (
                    <div key={d.tier} className="rounded-xl bg-white px-2.5 py-1.5 border border-amber-200">
                      <strong>
                        {d.badgeEmoji} {tr('Cấp', 'Tier')} {d.tier} ({getLocalizedTierName(d.tier, lang, d.nameVi)}) — ×
                        {d.multiplier} {tr('điểm', 'pts')}
                      </strong>
                      <p className="text-[11px] text-stone-600">
                        {getLocalizedTierSubtitle(d.tier, lang, d.subtitleVi)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-stone-50 p-3.5">
                <p className="font-extrabold text-stone-900">
                  {tr('3. Nguyên tắc thi đấu công bằng', '3. Fair Play Principles')}
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>
                    <strong>{tr('Ngưỡng chính xác 50%', '50% accuracy threshold')}</strong>:{' '}
                    {tr(
                      'Trả lời đúng dưới 50% nhận 0 điểm để khuyến khích suy nghĩ cẩn thận.',
                      'Scoring under 50% accuracy awards 0 points to encourage careful thinking.'
                    )}
                  </li>
                  <li>
                    <strong>{tr('Khuyến khích luyện đều mỗi ngày', 'Steady daily practice')}</strong>:{' '}
                    {tr(
                      '10 ván đầu nhận 100%, ván 11–20 còn 60%, ván 21–30 còn 30%, từ ván 31 còn 10%.',
                      'First 10 rounds earn 100%, rounds 11–20 earn 60%, rounds 21–30 earn 30%, and 31+ earn 10%.'
                    )}
                  </li>
                  <li>
                    <strong>{tr('Thử thách đúng sức', 'Right-sized challenge')}</strong>:{' '}
                    {tr(
                      'Học viên đã đạt hạng cao nhưng chơi lại cấp quá dễ (thấp hơn ≥2 bậc) chỉ nhận 45% điểm để khuyến khích thử sức mới.',
                      'Higher-rated students replaying tiers ≥2 levels below their rank earn 45% points to encourage new challenges.'
                    )}
                  </li>
                  <li>
                    <strong>{tr('Công bằng khi đấu 1v1', '1v1 match fairness')}</strong>:{' '}
                    {tr(
                      'Thắng được cộng điểm, thua sát nút (≥85% điểm đối thủ) được giảm 25% mức trừ; bỏ dở trận bị trừ nhiều hơn; đấu với máy tính theo hệ số 0.85×.',
                      'Wins award points, close defeats (≥85% opponent score) reduce the rating drop by 25%, forfeiting loses more, and practice partner matches scale at 0.85×.'
                    )}
                  </li>
                </ul>
              </div>

              <div>
                <p className="mb-1.5 font-extrabold text-stone-900">
                  {tr('7 Bậc Danh Hiệu Khoa Bảng:', '7 Hall of Fame Titles:')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {KTN_RANK_TIERS.map((r) => (
                    <span
                      key={r.id}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${r.badgeClass}`}
                    >
                      {r.emoji} {getLocalizedRankTierName(r.id, lang, r.nameVi)} ({r.minMmr}+)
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
