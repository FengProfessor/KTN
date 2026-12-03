import { MultiColorHanzi } from "@/features/radicals/components/MultiColorHanzi";
import { getHanziAnatomy } from "@/features/radicals/data/hanziAnatomy";
import { getHanziPartName } from "@/features/radicals/data/radicalPartNames";
import { RadicalPictographSvg } from "@/features/radicals/data/radicalPictographs";
import { getRadicalAccentColor } from "@/features/radicals/data/radicals214";
import logoPng from "@ktn-assets/logo.png";
import { Award, CheckCircle2, Flame, Gift, Heart, Plus, Sparkles, Trophy } from "lucide-react";
import { useState } from "react";
import type { FloatingHeartItem } from "../hooks/useGameSession";
import type { ChoiceKey, GameState, LiveEvent } from "../types/live";

interface RadicalGameStageProps {
  gameState: GameState | null;
  floatingHearts: FloatingHeartItem[];
  recentEvents: LiveEvent[];
  obsMode?: boolean;
  onOpenLeadDrawer?: () => void;
  onOpenOperator?: () => void;
}

const RANK_BADGES = ["🥇", "🥈", "🥉"];
const MORPH_STEPS = [0, 50, 100] as const;

const CHAR_TO_RADICAL_ID: Record<string, string> = {
  女: "nv",
  子: "zi",
  日: "ri",
  月: "yue",
  亻: "ren",
  人: "ren",
  木: "mu_wood",
  宀: "mian",
  氵: "shui",
  目: "mu_eye",
  门: "men",
  口: "kou",
  田: "tian",
  力: "li",
  火: "huo",
  言: "yan",
};

function formatNumber(n: number): string {
  return n.toLocaleString("vi-VN");
}

export function RadicalGameStage({
  gameState,
  floatingHearts,
  recentEvents,
  obsMode = false,
  onOpenLeadDrawer,
  onOpenOperator,
}: RadicalGameStageProps) {
  const [morphIdx, setMorphIdx] = useState(0);
  const morphProgress = MORPH_STEPS[morphIdx];

  if (!gameState) {
    return (
      <main
        data-testid="game-stage"
        className={`relative flex items-center justify-center rounded-2xl w-full max-w-[390px] h-[min(calc(100dvh-8px),760px)] min-h-[540px] lg:w-[410px] lg:h-[740px] ${
          obsMode ? "bg-transparent" : "bg-[#FAF8F5] text-stone-800 border border-stone-200 shadow-xl"
        }`}
      >
        <div className="px-4 py-2 rounded-xl bg-white/95 border border-stone-200 text-stone-700 text-xs font-semibold shadow-sm">
          Đang tải App Khổng Tử Nhí · Ghép Bộ Thủ...
        </div>
      </main>
    );
  }

  const {
    puzzle,
    phase,
    round_number,
    total_puzzles,
    vote_counts,
    vote_percents,
    total_votes,
    room_hearts,
    heart_goal,
    heart_progress_pct,
    min_user_hearts_for_reward,
    reward_unlocked,
    leaderboard,
    recent_winners,
  } = gameState;

  const leftId = puzzle.left_radical_id ?? CHAR_TO_RADICAL_ID[puzzle.left_radical] ?? "ren";
  const rightId = puzzle.right_radical_id ?? CHAR_TO_RADICAL_ID[puzzle.right_radical] ?? "zi";
  const leftColor = getRadicalAccentColor(leftId);
  const rightColor = getRadicalAccentColor(rightId);
  const resultAnatomy = getHanziAnatomy(puzzle.result_hanzi);

  const cleanComments = recentEvents
    .filter((ev) => ev.safety_status === "clean" && ev.type === "comment")
    .slice(-2);

  const morphLabel =
    morphProgress === 0 ? "Tranh tượng hình" : morphProgress === 50 ? "Gợi nét chữ" : "Chữ Hán chuẩn";

  return (
    <main
      data-testid="game-stage"
      data-obs={obsMode ? "1" : "0"}
      aria-label="App Khổng Tử Nhí — Ghép Bộ Thủ 9:16"
      className={`relative flex flex-col justify-between overflow-hidden w-full max-w-[390px] h-[min(calc(100dvh-8px),760px)] min-h-[540px] lg:w-[410px] lg:h-[740px] lg:max-w-none shrink-0 ${
        obsMode
          ? "bg-transparent text-stone-900"
          : "rounded-3xl border border-stone-200 bg-[#FAF8F5] text-stone-900 shadow-2xl"
      }`}
    >
      {/* Floating Animated Hearts Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-24 top-16 overflow-hidden z-30"
      >
        {floatingHearts.map((item) => (
          <div
            key={item.id}
            className="ktn-float-heart absolute bottom-0 flex items-center gap-1"
            style={{ left: `${item.leftPct}%` }}
          >
            <span className="text-xl drop-shadow-[0_2px_6px_rgba(225,29,72,0.5)]">❤️</span>
            {item.user && item.count > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600/95 text-[10px] font-bold text-white shadow whitespace-nowrap">
                {item.user} +{formatNumber(item.count)}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* TOP ZONE: KTN App Brand + Heart Milestone + BXH Lượt Tim */}
      <header className="relative z-20 px-2.5 pt-2.5 pb-1 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 bg-white border border-stone-200/90 px-2.5 py-1 rounded-full shadow-sm">
            <img
              src={logoPng}
              alt="Khổng Tử Nhí"
              className="w-5 h-5 rounded-full object-cover border border-red-200"
            />
            <span className="text-[11px] font-bold text-red-900">App Khổng Tử Nhí</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          </div>

          <div className="flex items-center gap-1">
            <span className="px-2 py-1 rounded-full bg-white border border-stone-200 text-stone-700 text-[10px] font-bold shadow-sm">
              Câu {round_number}/{total_puzzles}
            </span>
            {!obsMode && onOpenOperator && (
              <button
                type="button"
                onClick={onOpenOperator}
                className="lg:hidden min-h-[32px] px-2.5 rounded-full bg-red-800 text-white text-[11px] font-bold shadow-sm"
              >
                Điều phối
              </button>
            )}
          </div>
        </div>

        {/* Heart Milestone Bar */}
        <div
          data-testid="heart-milestone-card"
          className={`rounded-2xl px-2.5 py-1.5 border shadow-sm transition-all ${
            reward_unlocked
              ? "ktn-pulse-gold bg-gradient-to-r from-amber-300 via-amber-200 to-emerald-200 text-stone-900 border-amber-400"
              : "bg-white/95 border-stone-200 text-stone-800"
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 truncate">
              {reward_unlocked ? (
                <>
                  <Gift className="w-3.5 h-3.5 shrink-0 text-red-800" />
                  <span className="truncate text-red-950">ĐẠT MỐC! Mở quà Web 7 Ngày (0đ)</span>
                </>
              ) : (
                <>
                  <Flame className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span className="truncate">Mốc Hưởng Ứng Mở Quà 7 Ngày</span>
                </>
              )}
            </span>
            <span className="tabular-nums shrink-0 inline-flex items-center gap-1 text-red-800">
              <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
              {formatNumber(room_hearts)} / {formatNumber(heart_goal)}
            </span>
          </div>

          <div className="mt-1 h-2 w-full rounded-full bg-stone-200/80 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                reward_unlocked
                  ? "bg-gradient-to-r from-emerald-600 to-red-700"
                  : "bg-gradient-to-r from-rose-500 via-red-700 to-amber-500"
              }`}
              style={{ width: `${Math.max(4, heart_progress_pct)}%` }}
            />
          </div>

          <div className="mt-0.5 flex items-center justify-between text-[10px] text-stone-600">
            <span className="truncate font-medium">
              {reward_unlocked
                ? "Bảng Vàng đã mở suất chấm chữa trực tiếp!"
                : `Đáp đúng + ≥${formatNumber(min_user_hearts_for_reward)} tim vào Bảng Vàng nhận quà`}
            </span>
            <span className="tabular-nums font-bold text-stone-800">{heart_progress_pct}%</span>
          </div>
        </div>

        {/* Live Heart Leaderboard (Top 3) */}
        <div
          data-testid="heart-leaderboard"
          className="rounded-2xl bg-white/95 border border-stone-200 px-2.5 py-1.5 shadow-sm"
        >
          <div className="flex items-center justify-between text-[10px] font-bold text-amber-800 mb-1">
            <span className="inline-flex items-center gap-1">
              <Trophy className="w-3 h-3 text-amber-600" /> BXH Lượt Tim Phòng Live
            </span>
            <span className="text-stone-400 font-medium">
              {leaderboard.length > 0 ? "Cập nhật trực tiếp" : "Chờ lượt tim đầu tiên"}
            </span>
          </div>

          {leaderboard.length === 0 ? (
            <div className="text-[11px] text-stone-500">
              Thả tim & bình luận A/B/C/D để lên BXH ngay!
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1">
              {leaderboard.slice(0, 3).map((entry, idx) => (
                <div
                  key={entry.user}
                  className={`rounded-xl px-1.5 py-1 border text-[10px] flex flex-col min-w-0 ${
                    entry.qualified_reward
                      ? "bg-amber-50 border-amber-300"
                      : "bg-[#FAF8F5] border-stone-200/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-0.5 font-bold text-stone-900 truncate">
                    <span className="truncate">
                      {RANK_BADGES[idx] ?? `#${idx + 1}`} {entry.user}
                    </span>
                    {entry.qualified_reward && (
                      <Award className="w-3 h-3 text-amber-600 shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-rose-600 font-semibold tabular-nums mt-0.5">
                    <span>❤️ {formatNumber(entry.hearts)}</span>
                    <span className="text-emerald-700 font-bold">
                      {entry.correct_count > 0 ? `✓${entry.correct_count}` : entry.last_choice ?? "·"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* CENTERPIECE: Real KTN App "Ghép Bộ Thủ" Hero Card */}
      <section className="relative z-20 flex-1 min-h-0 px-2.5 flex flex-col justify-center gap-2">
        {phase === "open" ? (
          <div className="rounded-3xl bg-white/95 border border-stone-200/90 shadow-md p-2.5 flex flex-col gap-2">
            {/* Forge Header + Tranh ↔ Chữ Morph Toggle */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-800 text-white text-[10px] font-bold">
                <Sparkles className="w-3 h-3" /> GHÉP BỘ THỦ KTN
              </span>
              <button
                type="button"
                data-testid="morph-toggle-btn"
                onClick={() => setMorphIdx((prev) => (prev + 1) % MORPH_STEPS.length)}
                className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-bold hover:bg-amber-100 transition-colors"
              >
                Tranh ↔ Chữ: {morphLabel}
              </button>
            </div>

            {/* Real KTN Pictograph Radical Slots */}
            <div className="flex items-center justify-center gap-1.5">
              {/* Left Radical Card */}
              <div
                className="ktn-float-gentle flex-1 rounded-2xl border-2 bg-[#FAF8F5] p-1.5 flex flex-col items-center shadow-2xs"
                style={{ borderColor: leftColor }}
              >
                <RadicalPictographSvg
                  radicalId={leftId}
                  char={puzzle.left_radical}
                  morphProgress={morphProgress}
                  accentColor={leftColor}
                  className="w-[62px] h-[62px]"
                />
                <div className="mt-0.5 flex items-baseline gap-1 max-w-full">
                  <span className="font-hanzi text-sm font-bold" style={{ color: leftColor }}>
                    {puzzle.left_radical}
                  </span>
                  <span className="text-[10px] font-semibold text-stone-700 truncate">
                    {puzzle.left_label}
                  </span>
                </div>
              </div>

              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-500">
                <Plus className="w-3.5 h-3.5" />
              </span>

              {/* Right Radical Card */}
              <div
                className="ktn-float-gentle flex-1 rounded-2xl border-2 bg-[#FAF8F5] p-1.5 flex flex-col items-center shadow-2xs"
                style={{ borderColor: rightColor, animationDelay: "0.4s" }}
              >
                <RadicalPictographSvg
                  radicalId={rightId}
                  char={puzzle.right_radical}
                  morphProgress={morphProgress}
                  accentColor={rightColor}
                  className="w-[62px] h-[62px]"
                />
                <div className="mt-0.5 flex items-baseline gap-1 max-w-full">
                  <span className="font-hanzi text-sm font-bold" style={{ color: rightColor }}>
                    {puzzle.right_radical}
                  </span>
                  <span className="text-[10px] font-semibold text-stone-700 truncate">
                    {puzzle.right_label}
                  </span>
                </div>
              </div>

              <span className="text-base font-bold text-stone-400">=</span>

              {/* Mystery Output Slot */}
              <div className="w-[62px] h-[86px] shrink-0 rounded-2xl border-2 border-dashed border-red-300 bg-red-50/60 flex flex-col items-center justify-center">
                <span className="text-2xl font-black text-red-700 leading-none">?</span>
                <span className="mt-1 text-[10px] font-bold text-red-800">A·B·C·D</span>
              </div>
            </div>

            {/* 2x2 A/B/C/D Live Poll with MultiColorHanzi */}
            <div data-testid="abcd-vote-grid" className="grid grid-cols-2 gap-1.5">
              {puzzle.options.map((opt) => {
                const key = opt.key as ChoiceKey;
                const count = vote_counts[key] ?? 0;
                const pct = vote_percents[key] ?? 0;
                return (
                  <div
                    key={key}
                    data-testid={`option-card-${key}`}
                    className="relative overflow-hidden rounded-2xl bg-[#FAF8F5] border border-stone-200 px-2 py-1.5"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-gradient-to-r from-amber-200/75 to-amber-100/40 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-1">
                      <span className="w-5 h-5 rounded-lg bg-red-800 text-white font-black text-[11px] flex items-center justify-center shrink-0">
                        {key}
                      </span>
                      <MultiColorHanzi char={opt.hanzi} size={32} />
                      <span className="text-[10px] font-bold text-stone-700 tabular-nums">
                        {pct}% ({count})
                      </span>
                    </div>
                    <div className="relative z-10 mt-0.5 text-[10px] text-stone-700 font-semibold truncate">
                      {opt.pinyin} · {opt.meaning}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-center text-[10px] text-stone-500 font-medium">
              Gõ <strong className="text-red-800">A / B / C / D</strong> trên bình luận · Đã nhận{" "}
              <strong className="text-stone-800 tabular-nums">{total_votes}</strong> lượt hợp lệ
            </div>
          </div>
        ) : (
          /* REVEALED PHASE: Authentic KTN Multi-Color Hanzi Discovery Card */
          <div
            data-testid="reveal-card"
            className="rounded-3xl bg-white/95 border-2 border-emerald-300 shadow-lg p-3 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" /> ĐÁP ÁN CHÍNH XÁC: {puzzle.answer_key}
              </span>
              <span className="text-[10px] font-bold text-red-800">
                App Khổng Tử Nhí · Ghép Bộ Thủ
              </span>
            </div>

            {/* Collision Pictographs -> MultiColorHanzi Hero */}
            <div className="flex items-center justify-center gap-2 py-0.5">
              <div
                className="ktn-collide-left rounded-2xl border bg-[#FAF8F5] p-1.5 flex flex-col items-center"
                style={{ borderColor: leftColor }}
              >
                <RadicalPictographSvg
                  radicalId={leftId}
                  char={puzzle.left_radical}
                  morphProgress={0}
                  accentColor={leftColor}
                  compact={true}
                  className="w-10 h-10"
                />
                <span className="text-[10px] font-bold text-stone-700 mt-0.5">{puzzle.left_label}</span>
              </div>

              <span className="text-base font-black text-stone-400">+</span>

              <div
                className="ktn-collide-right rounded-2xl border bg-[#FAF8F5] p-1.5 flex flex-col items-center"
                style={{ borderColor: rightColor }}
              >
                <RadicalPictographSvg
                  radicalId={rightId}
                  char={puzzle.right_radical}
                  morphProgress={0}
                  accentColor={rightColor}
                  compact={true}
                  className="w-10 h-10"
                />
                <span className="text-[10px] font-bold text-stone-700 mt-0.5">{puzzle.right_label}</span>
              </div>

              <span className="text-base font-black text-emerald-600">➔</span>

              <div className="ktn-burst-glow rounded-2xl bg-emerald-50/70 border-2 border-emerald-300 px-3 py-1 flex flex-col items-center shadow-sm">
                <MultiColorHanzi char={puzzle.result_hanzi} size={62} />
                <span className="text-xs font-bold text-red-800 -mt-1">{puzzle.result_pinyin}</span>
              </div>
            </div>

            {/* Color-Coded Component Breakdown + Easy Mechanism Story */}
            <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span className="text-xs font-bold text-stone-900">{puzzle.result_meaning}</span>
                {resultAnatomy && (
                  <span className="inline-flex flex-wrap items-center gap-1 text-[11px]">
                    <span className="text-stone-400">·</span>
                    {resultAnatomy.parts.map((part, idx) => (
                      <span key={`${puzzle.result_hanzi}-p-${idx}`} className="inline-flex items-center gap-1">
                        {idx > 0 && <span className="text-stone-400">+</span>}
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            color: part.color,
                            backgroundColor: `${part.color}18`,
                          }}
                        >
                          {part.glyph} {getHanziPartName(part, false)}
                        </span>
                      </span>
                    ))}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-stone-700">
                {puzzle.mechanism_story}
              </p>
            </div>

            {/* Bảng Vàng Người Thắng */}
            <div className="rounded-2xl bg-[#FAF8F5] border border-stone-200 px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold text-emerald-800 mb-1">
                <span>🏆 Bảng Vàng Đáp Đúng ({recent_winners.length})</span>
                <span>
                  {reward_unlocked
                    ? "Đã đủ mốc mở quà 7 ngày!"
                    : `Cần thêm ${formatNumber(Math.max(0, heart_goal - room_hearts))} tim mở quà`}
                </span>
              </div>
              {recent_winners.length === 0 ? (
                <div className="text-[11px] text-stone-500">Chưa có ai chọn đúng câu này.</div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {recent_winners.slice(0, 5).map((w) => (
                    <span
                      key={w.user}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        w.qualified_reward
                          ? "bg-amber-300 text-stone-900 border border-amber-500 shadow-2xs"
                          : "bg-white text-emerald-800 border border-emerald-300"
                      }`}
                    >
                      {w.qualified_reward ? "🎁" : "✓"} {w.user} (❤️{formatNumber(w.hearts)})
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* BOTTOM ZONE: Clean Live Comments & Web-only CTA */}
      {obsMode ? (
        <footer className="relative z-20 px-3 pb-2.5 text-center">
          <div className="inline-block rounded-full bg-white/90 border border-stone-300 px-3 py-1 text-[11px] font-semibold text-stone-800 shadow-sm">
            Mở trang Khổng Tử Nhí ở hồ sơ kênh để nhận suất học thử 7 ngày
          </div>
        </footer>
      ) : (
        <footer className="relative z-20 px-2.5 pb-2.5 pt-0.5 flex flex-col gap-1.5">
          <div className="space-y-1 max-h-[52px] overflow-hidden">
            {cleanComments.length === 0 ? (
              <div className="rounded-xl bg-white/90 border border-stone-200 px-2.5 py-1 text-[11px] text-stone-600 truncate">
                Bố mẹ & anh chị gõ A, B, C, D và thả tim để trải nghiệm Ghép Bộ Thủ KTN!
              </div>
            ) : (
              cleanComments.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-white/90 border border-stone-200 px-2.5 py-0.5 text-[11px] text-stone-800 truncate"
                >
                  <span className="font-bold text-red-800">{ev.user}: </span>
                  <span>{ev.text}</span>
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            data-testid="game-lead-cta"
            onClick={onOpenLeadDrawer}
            className="w-full min-h-[40px] rounded-2xl bg-gradient-to-r from-red-800 to-amber-600 hover:from-red-900 hover:to-amber-700 text-white font-bold text-xs sm:text-sm px-3 flex items-center justify-center shadow-md"
          >
            {reward_unlocked
              ? "🎁 Nhận Quà Web 7 Ngày (0đ) & Lịch Chấm Chữa"
              : "Đăng ký học thử 7 ngày & Webinar Phụ huynh"}
          </button>
        </footer>
      )}
    </main>
  );
}
