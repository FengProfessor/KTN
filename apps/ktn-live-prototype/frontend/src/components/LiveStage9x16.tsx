import logoPng from "@ktn-assets/logo.png";
import courtyardBg from "@ktn-game-assets/courtyard-battlefield.webp";
import jiangshiAmber from "@ktn-game-assets/jiangshi-amber.webp";
import jiangshiCrimson from "@ktn-game-assets/jiangshi-crimson.webp";
import { Eye, Gift, Heart, Sparkles, Volume2, VolumeX } from "lucide-react";
import type { AiReply, ConfigState, LiveEvent, MetricsState, PinyinCard } from "../types/live";

interface LiveStage9x16Props {
  config: ConfigState;
  metrics: MetricsState;
  recentEvents: LiveEvent[];
  aiReplies: AiReply[];
  activeCard: PinyinCard | null;
  muted: boolean;
  mouthLevel: number;
  isSpeaking: boolean;
  onLike: () => void;
  onGift: () => void;
  onToggleMute: () => void;
  onOpenLeadDrawer: () => void;
  onOpenOperator: () => void;
}

export function LiveStage9x16({
  config,
  metrics,
  recentEvents,
  aiReplies,
  activeCard,
  muted,
  mouthLevel,
  isSpeaking,
  onLike,
  onGift,
  onToggleMute,
  onOpenLeadDrawer,
  onOpenOperator,
}: LiveStage9x16Props) {
  const isFullAi = config.host_mode === "full_ai";
  const isAdult = config.audience_mode === "adult";

  const displayCard: PinyinCard = activeCard ?? (
    isAdult
      ? {
          type: "greeting",
          title: "Mẫu câu giao tiếp",
          hanzi: "你好",
          pinyin: "nǐ hǎo",
          meaning: "Xin chào — Giao tiếp công sở & Nhập hàng 1 kèm 1",
          tip: "Thanh 3 + Thanh 3 đọc thành 2 + 3",
        }
      : {
          type: "radical",
          title: "Chiết tự Bộ thủ",
          hanzi: "好",
          pinyin: "hǎo",
          meaning: "Tốt / Hay — Bộ Nữ (女) ghép Bộ Tử (子)",
          tip: "Trải nghiệm 7 ngày Pinyin & 214 Bộ thủ",
        }
  );

  const latestReply = aiReplies.length > 0 ? aiReplies[aiReplies.length - 1] : null;
  const replyText = latestReply
    ? latestReply.text
    : isAdult
      ? "Sẵn sàng giải đáp lộ trình tiếng Trung công sở, nhập hàng và luyện đọc mẫu câu."
      : "Cô sẵn sàng giải đáp Pinyin, 214 Bộ thủ và lớp trải nghiệm 7 ngày cho bé.";

  const cleanEvents = recentEvents.filter((ev) => ev.safety_status === "clean").slice(-16);

  const mouthHeightPx = Math.max(3, Math.round(3 + mouthLevel * 8));

  return (
    <main
      data-testid="live-stage"
      data-stage="9:16"
      aria-label="Sân khấu trực tiếp 9:16"
      className="relative flex flex-col justify-between overflow-hidden rounded-2xl border-2 border-ktn-crimson/35 bg-ktn-crimsonDeep text-white shadow-2xl w-full max-w-[390px] h-[min(calc(100dvh-8px),760px)] min-h-[480px] lg:w-[410px] lg:h-[740px] lg:max-w-none shrink-0"
    >
      {/* Top HUD (0% - 10% H) */}
      <header className="shrink-0 px-2.5 pt-2 pb-1.5 flex items-center justify-between gap-1.5 bg-gradient-to-b from-black/65 to-transparent z-20 min-w-0">
        <div
          data-testid="brand-pill"
          className="flex items-center gap-1.5 min-w-0 bg-ktn-paper text-ktn-ink px-2 py-1 rounded-full shadow-sm"
        >
          <img
            src={logoPng}
            alt="Logo Khổng Tử Nhí"
            className="w-6 h-6 rounded-full object-cover shrink-0 border border-ktn-crimson/30"
          />
          <span className="text-[11px] font-bold truncate text-ktn-crimsonDark">Khổng Tử Nhí</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isFullAi && (
            <span
              data-testid="aigc-badge"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-ktn-amber text-white text-[10px] font-bold shadow"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>AIGC</span>
            </span>
          )}
          <span
            data-testid="viewer-count"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 text-white text-[11px] font-semibold"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>{metrics.viewers}</span>
          </span>
          <button
            type="button"
            data-testid="operator-mobile-toggle"
            onClick={onOpenOperator}
            className="lg:hidden min-h-[38px] px-2.5 rounded-full bg-ktn-paper text-ktn-ink text-[11px] font-bold shadow flex items-center shrink-0"
          >
            Điều phối
          </button>
        </div>
      </header>

      {/* Teacher Stage (>50% stage area, unoccluded 12%-45% face/board zone + 45%-65% interactive band) */}
      <section
        data-testid="teacher-stage"
        className="flex-[58] min-h-0 relative mx-2 rounded-xl overflow-hidden flex flex-col justify-between p-2 border border-white/15 bg-gradient-to-b from-ktn-crimson via-ktn-crimsonDark to-ktn-crimsonDeep"
      >
        <img
          src={courtyardBg}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none select-none"
        />

        {/* Host & Audience Strip */}
        <div className="relative z-10 flex items-center justify-between gap-1.5 min-w-0 shrink-0">
          <span
            data-testid="stage-host-label"
            className="px-2 py-0.5 rounded-full bg-black/45 text-ktn-paper text-[11px] font-semibold truncate min-w-0"
          >
            {isFullAi ? "Nhân vật số · Tiểu Khổng Tử" : "Cô Minh Khuê · Trực tiếp"}
          </span>
          <span
            data-testid="stage-audience-label"
            className="px-2 py-0.5 rounded-full bg-ktn-amber text-white text-[10px] font-bold shrink-0"
          >
            {isAdult ? "Người lớn 1 kèm 1" : "Phụ huynh & Bé 5–18t"}
          </span>
        </div>

        {/* Unoccluded Center Face / Board Zone (12%-45% H) */}
        <div className="relative z-10 flex-1 min-h-[68px] flex items-center justify-center py-1">
          {isFullAi ? (
            <div className="flex flex-col items-center justify-center gap-1">
              <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-ktn-paper/95 border-2 border-ktn-amber p-1 shadow-lg flex items-center justify-center">
                <img
                  src={jiangshiAmber}
                  alt="MC Tiểu Khổng Tử"
                  className="w-full h-full object-contain rounded-full"
                />
                <div
                  aria-hidden="true"
                  className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-5 rounded-full bg-ktn-crimson transition-all duration-75"
                  style={{ height: `${mouthHeightPx}px` }}
                />
              </div>
              <span className="text-[10px] font-semibold text-ktn-amberSoft bg-black/35 px-2 py-0.5 rounded-full">
                {isSpeaking ? "Đang phản hồi tự động..." : "Lớp trực tiếp tự động"}
              </span>
            </div>
          ) : (
            <div className="w-full max-w-[260px] rounded-xl border border-ktn-amber/40 bg-black/25 backdrop-blur-[1px] px-3 py-2 text-center">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-ktn-amberSoft">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Giáo viên giảng bài trực tiếp</span>
              </div>
              <p className="mt-0.5 font-hanzi text-lg sm:text-xl font-bold text-white tracking-wider">
                {isAdult ? "学好汉语 · 1 对 1" : "汉字基础 · 214 Bộ thủ"}
              </p>
            </div>
          )}
        </div>

        {/* Interactive Band (45%-65% H): Non-overlapping Flex */}
        <div className="relative z-10 shrink-0 flex flex-col gap-1.5 min-w-0">
          <div className="flex items-end gap-2 min-w-0">
            {!isFullAi && (
              <div
                data-testid="mascot-cohost"
                className="w-[66px] shrink-0 rounded-xl bg-ktn-paper text-ktn-ink p-1.5 shadow-md border border-ktn-amber/70 flex flex-col items-center"
              >
                <img
                  src={jiangshiCrimson}
                  alt="Trợ lý Tiểu Khổng Tử"
                  className="w-9 h-9 object-contain"
                />
                <div
                  aria-hidden="true"
                  className="w-5 rounded-full bg-ktn-crimson transition-all duration-75 mt-0.5"
                  style={{ height: `${mouthHeightPx}px` }}
                />
                <span className="text-[9px] font-bold text-ktn-crimsonDark mt-0.5 leading-none text-center">
                  Tiểu Khổng Tử
                </span>
              </div>
            )}

            <div
              data-testid="active-card"
              className="flex-1 min-w-0 rounded-xl bg-ktn-paper text-ktn-ink px-2.5 py-1.5 shadow-md border border-ktn-amber/70"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wide text-ktn-crimsonDark truncate max-w-full">
                  {displayCard.title}
                </span>
                <span className="font-hanzi text-sm font-bold text-ktn-crimson min-w-0 [overflow-wrap:anywhere]">
                  {displayCard.hanzi} {displayCard.pinyin ? `· ${displayCard.pinyin}` : ""}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-ktn-ink font-medium line-clamp-2 [overflow-wrap:anywhere]">
                {displayCard.meaning}
              </p>
            </div>
          </div>

          <div
            data-testid="ai-reply-bubble"
            className="w-full min-w-0 rounded-xl bg-ktn-paper text-ktn-ink px-2.5 py-1.5 shadow-md border-l-4 border-ktn-crimson max-h-[64px] overflow-y-auto ktn-scroll"
          >
            <p className="text-[11px] sm:text-xs leading-snug text-ktn-ink [overflow-wrap:anywhere]">
              {latestReply ? (
                <>
                  <span className="font-bold text-ktn-crimsonDark">
                    {isFullAi ? "Trợ lý lớp: " : "Cô giáo: "}
                  </span>
                  <span>{replyText}</span>
                </>
              ) : (
                <span>{replyText}</span>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* TikTok Dead Zones: Bottom Chat HUD + Right Action Rail + Primary CTA */}
      <footer className="shrink-0 flex flex-col gap-1.5 px-2 pt-1.5 pb-2 z-20 min-w-0">
        <div className="flex items-end gap-2 min-w-0">
          <div
            data-testid="bottom-chat-hud"
            className="flex-1 min-w-0 h-[106px] sm:h-[126px] overflow-y-auto ktn-scroll flex flex-col justify-end gap-1 pr-0.5"
          >
            {cleanEvents.length === 0 ? (
              <div className="rounded-lg bg-black/40 px-2 py-1 text-[11px] text-ktn-amberSoft [overflow-wrap:anywhere]">
                {isAdult
                  ? "Chào mừng anh chị đến với lớp tiếng Trung giao tiếp thực chiến!"
                  : "Chào mừng ba mẹ đến với lớp học tiếng Trung Khổng Tử Nhí!"}
              </div>
            ) : (
              cleanEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg bg-black/45 px-2 py-1 text-[11px] leading-snug text-white min-w-0 max-w-full [overflow-wrap:anywhere]"
                >
                  {ev.type === "comment" && (
                    <>
                      <span className="font-bold text-amber-300">{ev.user}: </span>
                      <span>{ev.text}</span>
                    </>
                  )}
                  {ev.type === "gift" && (
                    <span className="text-amber-200 font-semibold">
                      🎁 {ev.user} tặng {ev.gift_count ?? 1} × {ev.gift_name ?? "Quà tri thức"}
                    </span>
                  )}
                  {ev.type === "like" && (
                    <span className="text-rose-200">♥ {ev.user} đã thả tim</span>
                  )}
                  {ev.type === "follow" && (
                    <span className="text-amber-200">★ {ev.user} vừa theo dõi lớp</span>
                  )}
                  {ev.type === "join" && (
                    <span className="text-emerald-200">👋 {ev.user} vừa tham gia</span>
                  )}
                </div>
              ))
            )}
          </div>

          <div
            data-testid="right-action-rail"
            className="shrink-0 w-11 flex flex-col items-center gap-1.5"
          >
            <button
              type="button"
              onClick={onLike}
              aria-label="Thả tim"
              className="w-11 min-h-[38px] rounded-full bg-black/50 hover:bg-ktn-crimson text-white flex items-center justify-center shadow"
            >
              <Heart className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGift}
              aria-label="Tặng quà"
              className="w-11 min-h-[38px] rounded-full bg-black/50 hover:bg-ktn-amber text-white flex items-center justify-center shadow"
            >
              <Gift className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? "Bật tiếng" : "Tắt tiếng"}
              className="w-11 min-h-[38px] rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center shadow"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="button"
          data-testid="lead-drawer-trigger"
          onClick={onOpenLeadDrawer}
          className="w-full min-h-[42px] rounded-xl bg-ktn-amber hover:bg-amber-500 text-white font-bold text-xs sm:text-sm px-3 flex items-center justify-center shadow-lg"
        >
          {isAdult ? "Đăng ký tư vấn lộ trình 1 kèm 1" : "Đăng ký học thử 7 ngày & Webinar"}
        </button>
      </footer>
    </main>
  );
}
