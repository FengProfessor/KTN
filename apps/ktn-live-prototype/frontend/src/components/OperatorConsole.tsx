import { useEffect, useState, type FormEvent } from "react";
import type {
  ConfigState,
  GameActionType,
  GameState,
  HealthStatus,
  LiveEvent,
  MetricsState,
  ModeUpdatePayload,
  ModerationItem,
  SimulatePayload,
} from "../types/live";
import { hasVisibleText, stripInvisibleEdges } from "../utils/text";

interface OperatorConsoleProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  config: ConfigState;
  metrics: MetricsState;
  moderationQueue: ModerationItem[];
  recentEvents: LiveEvent[];
  health: HealthStatus | null;
  wsConnected: boolean;
  pendingModIds?: Record<string, boolean>;
  stageView?: "teach" | "game";
  onChangeStageView?: (view: "teach" | "game") => void;
  gameState?: GameState | null;
  onGameAction?: (
    action: GameActionType,
    extra?: { heart_goal?: number; min_user_hearts?: number }
  ) => Promise<void>;
  onUpdateMode: (patch: ModeUpdatePayload) => void;
  onSimulate: (payload: SimulatePayload) => Promise<void>;
  onDecideModeration: (id: string, action: "approve" | "reject") => Promise<void>;
}

const SCENARIO_BUTTONS: Array<{ id: string; label: string }> = [
  { id: "parent_qa", label: "Kịch bản Phụ huynh" },
  { id: "adult_office", label: "Kịch bản Người lớn" },
  { id: "kid_screen", label: "Sàng lọc Trẻ nhỏ" },
  { id: "toxic_spam", label: "Chặn Spam / Zalo" },
  { id: "gift_wave", label: "Sóng Quà & Tim" },
];

export function OperatorConsole({
  mobileOpen,
  onCloseMobile,
  config,
  metrics,
  moderationQueue,
  recentEvents,
  health,
  wsConnected,
  pendingModIds = {},
  stageView = "teach",
  onChangeStageView,
  gameState,
  onGameAction,
  onUpdateMode,
  onSimulate,
  onDecideModeration,
}: OperatorConsoleProps) {
  const [simUser, setSimUser] = useState("Phụ huynh Minh");
  const [simComment, setSimComment] = useState("");
  const [tiktokUsername, setTiktokUsername] = useState(config.tiktok_username ?? "");

  useEffect(() => {
    setTiktokUsername(config.tiktok_username ?? "");
  }, [config.tiktok_username]);

  const filteredEvents = recentEvents.filter((ev) => ev.safety_status !== "clean").slice(-6);

  const resolveSimUser = (fallback: string) => {
    const cleaned = stripInvisibleEdges(simUser);
    return cleaned && hasVisibleText(cleaned) ? cleaned : fallback;
  };

  const handleSendComment = async (e: FormEvent) => {
    e.preventDefault();
    const text = stripInvisibleEdges(simComment);
    if (!text || !hasVisibleText(text)) {
      return;
    }
    setSimComment("");
    await onSimulate({
      type: "comment",
      user: resolveSimUser("Khách xem live"),
      text,
    });
  };

  return (
    <aside
      data-testid="operator-console"
      role="complementary"
      aria-label="Bảng điều phối và giả lập phiên live"
      className={
        mobileOpen
          ? "fixed inset-0 z-50 bg-black/60 flex justify-end p-2 lg:static lg:inset-auto lg:bg-transparent lg:p-0 lg:flex-1 lg:max-w-[780px] lg:h-[740px]"
          : "hidden lg:flex lg:flex-col lg:flex-1 lg:max-w-[780px] lg:h-[740px]"
      }
    >
      <div className="w-full max-w-[380px] lg:max-w-none h-full overflow-y-auto ktn-scroll rounded-2xl bg-white border border-ktn-crimson/20 shadow-xl p-3 sm:p-4 flex flex-col gap-3">
        {/* Console Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-200">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-ktn-crimsonDark truncate">
              Bảng Điều Phối & Giả Lập Live KTN
            </h1>
            <p className="text-[11px] text-ktn-muted truncate">
              WS: {wsConnected ? "Đang kết nối" : "Đang thử lại"} · AI: {health?.ai_engine ?? "offline_ktn"} · TTS:{" "}
              {health?.tts_engine ?? config.tts_mode}
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden min-h-[38px] px-3 rounded-lg border border-gray-300 bg-ktn-paper text-ktn-ink text-xs font-bold shrink-0"
          >
            Đóng
          </button>
        </div>

        {/* Stage Mode Switcher: Teach vs Radical Game Arena + OBS Overlay */}
        {onChangeStageView && (
          <div className="rounded-xl bg-ktn-paper p-2 border border-ktn-amber/40 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="tab-teach-mode"
              onClick={() => onChangeStageView("teach")}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold border ${
                stageView === "teach"
                  ? "bg-ktn-crimson text-white border-ktn-crimson"
                  : "bg-white text-ktn-ink border-gray-300"
              }`}
            >
              🎓 Dạy & Tư vấn
            </button>
            <button
              type="button"
              data-testid="tab-game-mode"
              onClick={() => onChangeStageView("game")}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold border ${
                stageView === "game"
                  ? "bg-ktn-amber text-white border-ktn-amber shadow"
                  : "bg-white text-ktn-ink border-gray-300"
              }`}
            >
              🎮 Game Bộ Thủ & BXH Tim
            </button>
            <a
              href="/?mode=game&obs=1"
              target="_blank"
              rel="noreferrer"
              className="ml-auto min-h-[36px] px-2.5 rounded-lg text-xs font-bold border border-ktn-crimson/35 bg-white text-ktn-crimsonDark inline-flex items-center hover:bg-ktn-amberSoft"
            >
              🎥 Mở OBS Trong Suốt
            </a>
          </div>
        )}

        {/* Radical Game Arena Controls (Visible in Game Mode) */}
        {stageView === "game" && onGameAction && (
          <div
            data-testid="game-control-panel"
            className="rounded-xl bg-gradient-to-br from-amber-50 to-rose-50 p-2.5 border-2 border-ktn-amber/60 flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-ktn-crimsonDark">
                🎮 Điều khiển Đấu Trường Bộ Thủ{" "}
                {gameState
                  ? `(Câu ${gameState.round_number}/${gameState.total_puzzles} · ${
                      gameState.phase === "open" ? "Đang bình chọn" : "Đã mở đáp án"
                    })`
                  : ""}
              </div>
              <div className="flex items-center gap-1 text-[11px]">
                <span className="text-ktn-muted font-semibold">Mốc quà:</span>
                {[1000, 3000, 5000].map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => void onGameAction("set_goal", { heart_goal: goal })}
                    className={`px-2 py-0.5 rounded font-bold border ${
                      gameState?.heart_goal === goal
                        ? "bg-ktn-crimson text-white border-ktn-crimson"
                        : "bg-white text-ktn-ink border-gray-300"
                    }`}
                  >
                    {goal.toLocaleString("vi-VN")}❤️
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="game-sim-wave-btn"
                onClick={() => void onGameAction("sim_game_wave")}
                className="min-h-[36px] px-2.5 rounded-lg bg-ktn-crimson hover:bg-ktn-crimsonDark text-white text-xs font-bold"
              >
                ▶ Chạy Sóng Game A/B/C/D
              </button>
              <button
                type="button"
                data-testid="game-heart-burst-btn"
                onClick={() => void onGameAction("sim_heart_burst")}
                className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                ❤️ +1.250 Tim (Test BXH)
              </button>
              <button
                type="button"
                data-testid="game-reveal-btn"
                onClick={() => void onGameAction("reveal")}
                className="min-h-[36px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                ✨ Mở Đáp Án & Giải Thích
              </button>
              <button
                type="button"
                data-testid="game-next-btn"
                onClick={() => void onGameAction("next")}
                className="min-h-[36px] px-2.5 rounded-lg bg-ktn-amber hover:bg-amber-600 text-white text-xs font-bold"
              >
                ⏭ Câu Tiếp Theo
              </button>
              <button
                type="button"
                data-testid="game-reset-btn"
                onClick={() => void onGameAction("reset")}
                className="min-h-[36px] px-2.5 rounded-lg bg-white border border-gray-300 text-ktn-ink text-xs font-semibold"
              >
                ↺ Reset Game
              </button>
            </div>
          </div>
        )}

        {/* Mode & Audience Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-ktn-canvas p-2.5 border border-gray-200">
            <span className="block text-[11px] font-bold text-ktn-muted mb-1.5">Chế độ dẫn live</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="mode-semi-ai"
                onClick={() => onUpdateMode({ host_mode: "semi_ai" })}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold border ${
                  config.host_mode === "semi_ai"
                    ? "bg-ktn-crimson text-white border-ktn-crimson"
                    : "bg-white text-ktn-ink border-gray-300"
                }`}
              >
                Bán AI (Cô + Trợ lý)
              </button>
              <button
                type="button"
                data-testid="mode-full-ai"
                onClick={() => onUpdateMode({ host_mode: "full_ai" })}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold border ${
                  config.host_mode === "full_ai"
                    ? "bg-ktn-amber text-white border-ktn-amber"
                    : "bg-white text-ktn-ink border-gray-300"
                }`}
              >
                100% AI (AIGC)
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-ktn-canvas p-2.5 border border-gray-200">
            <span className="block text-[11px] font-bold text-ktn-muted mb-1.5">Đối tượng phiên live</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="aud-parent"
                onClick={() => onUpdateMode({ audience_mode: "parent" })}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold border ${
                  config.audience_mode === "parent"
                    ? "bg-ktn-crimson text-white border-ktn-crimson"
                    : "bg-white text-ktn-ink border-gray-300"
                }`}
              >
                Phụ huynh (5–18t)
              </button>
              <button
                type="button"
                data-testid="aud-adult"
                onClick={() => onUpdateMode({ audience_mode: "adult" })}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold border ${
                  config.audience_mode === "adult"
                    ? "bg-ktn-amber text-white border-ktn-amber"
                    : "bg-white text-ktn-ink border-gray-300"
                }`}
              >
                Người lớn (1:1)
              </button>
            </div>
          </div>
        </div>

        {/* Source, Auto-Moderate & TTS */}
        <div className="rounded-xl bg-ktn-canvas p-2.5 border border-gray-200 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateMode({ auto_moderate: !config.auto_moderate })}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold border ${
              config.auto_moderate
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-white text-ktn-ink border-gray-300"
            }`}
          >
            {config.auto_moderate ? "Tự động duyệt: BẬT" : "Duyệt thủ công (Bán AI)"}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateMode({ tts_mode: config.tts_mode === "offline" ? "edge" : "offline" })
            }
            className="min-h-[38px] px-3 rounded-lg text-xs font-bold border bg-white text-ktn-ink border-gray-300"
          >
            Giọng đọc: {config.tts_mode === "offline" ? "Offline CPU" : "Edge TTS"}
          </button>

          <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
            <select
              aria-label="Nguồn sự kiện"
              value={config.source_mode}
              onChange={(e) =>
                onUpdateMode({
                  source_mode: e.target.value as "simulator" | "tiktok_live",
                  tiktok_username: tiktokUsername.trim() || null,
                })
              }
              className="min-h-[38px] rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-ktn-ink"
            >
              <option value="simulator">Giả lập cục bộ</option>
              <option value="tiktok_live">TikTok Live Room</option>
            </select>
            {config.source_mode === "tiktok_live" && (
              <input
                type="text"
                aria-label="TikTok username"
                value={tiktokUsername}
                onChange={(e) => setTiktokUsername(e.target.value)}
                onBlur={() =>
                  onUpdateMode({
                    source_mode: "tiktok_live",
                    tiktok_username: tiktokUsername.trim() || null,
                  })
                }
                placeholder="@khongtunhi"
                className="min-h-[38px] flex-1 min-w-0 rounded-lg border border-gray-300 bg-white px-2 text-xs"
              />
            )}
          </div>
        </div>

        {/* Telemetry Grid */}
        <div
          data-testid="telemetry-grid"
          className="grid grid-cols-4 gap-2 text-center"
        >
          <div className="rounded-xl bg-ktn-paper border border-gray-200 p-2">
            <div className="text-[10px] text-ktn-muted">Mắt xem</div>
            <div className="text-sm font-bold text-ktn-ink">
              {metrics.viewers} <span className="text-[10px] font-normal">/ {metrics.peak_viewers}</span>
            </div>
          </div>
          <div className="rounded-xl bg-ktn-paper border border-gray-200 p-2">
            <div className="text-[10px] text-ktn-muted">Bình luận</div>
            <div className="text-sm font-bold text-ktn-ink">
              {metrics.comments_total}{" "}
              <span className="text-[10px] font-normal">({metrics.comments_per_min}/p)</span>
            </div>
          </div>
          <div className="rounded-xl bg-ktn-paper border border-gray-200 p-2">
            <div className="text-[10px] text-ktn-muted">Quà / Tim</div>
            <div className="text-sm font-bold text-ktn-amber">
              {metrics.gifts} / {metrics.likes}
            </div>
          </div>
          <div
            data-testid="leads-captured-count"
            className="rounded-xl bg-emerald-50 border border-emerald-200 p-2"
          >
            <div className="text-[10px] text-emerald-700 font-semibold">Lead thu về</div>
            <div className="text-sm font-bold text-emerald-800">{metrics.leads_captured}</div>
          </div>
          <div className="rounded-xl bg-ktn-paper border border-gray-200 p-2">
            <div className="text-[10px] text-ktn-muted">AI trả lời</div>
            <div className="text-sm font-bold text-ktn-crimsonDark">{metrics.ai_replies_count}</div>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-2">
            <div className="text-[10px] text-amber-800">Lọc trẻ nhỏ</div>
            <div className="text-sm font-bold text-amber-900">{metrics.kids_screened}</div>
          </div>
          <div className="rounded-xl bg-red-50 border border-red-200 p-2">
            <div className="text-[10px] text-red-700">Đã chặn R1</div>
            <div className="text-sm font-bold text-red-800">{metrics.blocked_count}</div>
          </div>
          <div className="rounded-xl bg-ktn-paper border border-gray-200 p-2">
            <div className="text-[10px] text-ktn-muted">Kim cương</div>
            <div className="text-sm font-bold text-ktn-ink">{metrics.gift_diamonds}</div>
          </div>
        </div>

        {/* Simulator Injector */}
        <div className="rounded-xl bg-ktn-canvas p-2.5 border border-gray-200 flex flex-col gap-2">
          <form onSubmit={handleSendComment} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <label htmlFor="sim-user-input" className="sr-only">
                Tên người xem giả lập
              </label>
              <input
                id="sim-user-input"
                type="text"
                value={simUser}
                onChange={(e) => setSimUser(e.target.value)}
                placeholder="Tên người xem"
                className="w-32 sm:w-36 min-h-[38px] rounded-lg border border-gray-300 bg-white px-2.5 text-xs"
              />
              <label htmlFor="sim-comment-input" className="sr-only">
                Bình luận giả lập
              </label>
              <input
                id="sim-comment-input"
                data-testid="sim-comment-input"
                type="text"
                value={simComment}
                onChange={(e) => setSimComment(e.target.value)}
                placeholder="Bình luận giả lập..."
                className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-gray-300 bg-white px-2.5 text-xs"
              />
              <button
                type="submit"
                data-testid="sim-send-btn"
                className="min-h-[38px] px-3 rounded-lg bg-ktn-crimson hover:bg-ktn-crimsonDark text-white text-xs font-bold shrink-0"
              >
                Gửi bình luận
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="sim-gift-btn"
              onClick={() =>
                void onSimulate({
                  type: "gift",
                  user: resolveSimUser("Ba Bé Na"),
                  gift_name: "Hoa hồng",
                  gift_count: 1,
                })
              }
              className="min-h-[38px] px-2.5 rounded-lg bg-ktn-amber text-white text-xs font-bold"
            >
              🎁 Tặng Hoa hồng
            </button>
            <button
              type="button"
              onClick={() =>
                void onSimulate({ type: "like", user: resolveSimUser("Mẹ An"), gift_count: 3 })
              }
              className="min-h-[38px] px-2.5 rounded-lg bg-white border border-gray-300 text-ktn-ink text-xs font-semibold"
            >
              ♥ +3 Tim
            </button>
            <button
              type="button"
              onClick={() =>
                void onSimulate({ type: "join", user: resolveSimUser("Phụ huynh mới") })
              }
              className="min-h-[38px] px-2.5 rounded-lg bg-white border border-gray-300 text-ktn-ink text-xs font-semibold"
            >
              👋 Vào lớp
            </button>
            {SCENARIO_BUTTONS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => void onSimulate({ type: "scenario", scenario_id: sc.id })}
                className="min-h-[38px] px-2.5 rounded-lg bg-ktn-paper border border-ktn-crimson/30 text-ktn-crimsonDark text-xs font-semibold hover:bg-ktn-amberSoft"
              >
                ▶ {sc.label}
              </button>
            ))}
          </div>
        </div>

        {/* Semi-AI Moderation Queue */}
        <div
          data-testid="moderation-queue"
          className="rounded-xl bg-ktn-canvas p-2.5 border border-gray-200 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-ktn-crimsonDark">
              Hàng đợi duyệt Bán AI ({moderationQueue.length})
            </h2>
            <span className="text-[11px] text-ktn-muted">Giáo viên duyệt trước khi AI đọc</span>
          </div>

          {moderationQueue.length === 0 ? (
            <p className="text-xs text-ktn-muted py-2">
              Chưa có câu hỏi chờ duyệt. Ở chế độ Bán AI, bình luận sạch sẽ xuất hiện tại đây.
            </p>
          ) : (
            <div className="flex flex-col gap-2 max-h-[190px] overflow-y-auto ktn-scroll">
              {moderationQueue.map((item) => {
                const isPending = Boolean(pendingModIds[item.id]);
                return (
                <div
                  key={item.id}
                  className="rounded-xl bg-white border border-gray-200 p-2.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-ktn-ink truncate">{item.user}</div>
                      <div className="text-xs text-ktn-muted [overflow-wrap:anywhere]">{item.text}</div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-ktn-amberSoft text-ktn-amber font-semibold shrink-0">
                      {item.engine_used}
                    </span>
                  </div>
                  <div className="rounded-lg bg-ktn-paper px-2 py-1.5 text-xs text-ktn-ink [overflow-wrap:anywhere]">
                    <span className="font-semibold text-ktn-crimsonDark">Đề xuất: </span>
                    {item.proposed_reply}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`mod-approve-${item.id}`}
                      disabled={isPending}
                      onClick={() => void onDecideModeration(item.id, "approve")}
                      className="min-h-[38px] flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold"
                    >
                      Duyệt
                    </button>
                    <button
                      type="button"
                      data-testid={`mod-reject-${item.id}`}
                      disabled={isPending}
                      onClick={() => void onDecideModeration(item.id, "reject")}
                      className="min-h-[38px] flex-1 rounded-lg bg-gray-200 hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed text-ktn-ink text-xs font-bold"
                    >
                      Từ chối
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* R1 Safety & Minor Screening Audit Log (Operator Only) */}
        {filteredEvents.length > 0 && (
          <div className="rounded-xl bg-red-50/70 border border-red-200 p-2.5 flex flex-col gap-1">
            <h3 className="text-xs font-bold text-ktn-crimsonDark">
              Nhật ký R1 (Chặn vi phạm / Sàng lọc trẻ nhỏ)
            </h3>
            {filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="text-[11px] text-ktn-ink flex items-center justify-between gap-2 min-w-0"
              >
                <span className="truncate">
                  [{ev.safety_status}] {ev.user}: {ev.text ?? ev.gift_name ?? ev.type}
                </span>
                <span className="text-[10px] text-ktn-crimsonDark font-semibold shrink-0">
                  {ev.reason ?? "filtered"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
