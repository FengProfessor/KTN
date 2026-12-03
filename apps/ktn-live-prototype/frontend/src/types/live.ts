export type HostMode = "semi_ai" | "full_ai";
export type AudienceMode = "parent" | "adult";
export type SourceMode = "simulator" | "tiktok_live";
export type TtsMode = "offline" | "edge";
export type TikTokStatus = "idle" | "connecting" | "connected" | "unavailable" | "error";
export type SafetyStatus = "clean" | "kid_screened" | "blocked";
export type EventType = "comment" | "gift" | "like" | "follow" | "join";
export type SimulateType = EventType | "scenario";
export type CardType = "radical" | "pinyin" | "greeting" | "trial" | "course";

export interface ConfigState {
  host_mode: HostMode;
  audience_mode: AudienceMode;
  source_mode: SourceMode;
  auto_moderate: boolean;
  tts_mode: TtsMode;
  tiktok_username: string | null;
  tiktok_status: TikTokStatus;
}

export interface MetricsState {
  viewers: number;
  peak_viewers: number;
  comments_total: number;
  comments_per_min: number;
  likes: number;
  gifts: number;
  gift_diamonds: number;
  leads_captured: number;
  kids_screened: number;
  blocked_count: number;
  ai_replies_count: number;
}

export interface PinyinCard {
  type: CardType;
  title: string;
  hanzi: string;
  pinyin: string;
  meaning: string;
  tip: string;
}

export interface LiveEvent {
  id: string;
  ts: string;
  type: EventType;
  user: string;
  text?: string | null;
  gift_name?: string | null;
  gift_count?: number | null;
  badge?: string | null;
  safety_status: SafetyStatus;
  reason?: string | null;
}

export interface ModerationItem {
  id: string;
  ts: string;
  trigger_event_id: string;
  user: string;
  text: string;
  proposed_reply: string;
  hanzi?: string | null;
  pinyin?: string | null;
  pinyin_card?: PinyinCard | null;
  audience_match: AudienceMode;
  engine_used: string;
  latency_ms: number;
}

export interface AiReply {
  id: string;
  ts: string;
  trigger_event_id: string;
  user: string;
  text: string;
  hanzi?: string | null;
  pinyin?: string | null;
  card?: PinyinCard | null;
  audio_url?: string | null;
  envelope?: number[] | null;
  engine_used: string;
  latency_ms: number;
  host_mode: HostMode;
  aigc_badge: boolean;
}

export interface FullState {
  config: ConfigState;
  metrics: MetricsState;
  moderation_queue: ModerationItem[];
  recent_events: LiveEvent[];
  ai_replies: AiReply[];
  active_card: PinyinCard | null;
}

export interface HealthStatus {
  ok: boolean;
  ai_engine: string;
  ollama_available: boolean;
  tts_engine: string;
  tiktok_adapter_available: boolean;
  version: string;
}

export interface ModeUpdatePayload {
  host_mode?: HostMode;
  audience_mode?: AudienceMode;
  auto_moderate?: boolean;
  tts_mode?: TtsMode;
  source_mode?: SourceMode;
  tiktok_username?: string | null;
}

export interface SimulatePayload {
  type: SimulateType;
  user?: string;
  text?: string;
  gift_name?: string;
  gift_count?: number;
  scenario_id?: string;
  step_delay_ms?: number;
}

export interface LeadPreviewPayload {
  name: string;
  phone: string;
  childAge: string;
  source: string;
  summary: string;
}

export type WsFrame =
  | { type: "snapshot"; data: FullState }
  | { type: "event"; event: LiveEvent }
  | { type: "moderation_pending"; item: ModerationItem }
  | { type: "ai_reply"; reply: AiReply }
  | { type: "metrics"; metrics: MetricsState }
  | { type: "mode_changed"; config: ConfigState };

export type ChoiceKey = "A" | "B" | "C" | "D";

export interface RadicalOption {
  key: ChoiceKey;
  hanzi: string;
  pinyin: string;
  meaning: string;
}

export interface RadicalPuzzle {
  id: string;
  left_radical_id?: string;
  left_radical: string;
  left_label: string;
  right_radical_id?: string;
  right_radical: string;
  right_label: string;
  answer_key: ChoiceKey;
  options: RadicalOption[];
  result_hanzi: string;
  result_pinyin: string;
  result_meaning: string;
  mechanism_story: string;
  audience: "parent" | "adult" | "both";
}

export interface LeaderboardEntry {
  user: string;
  hearts: number;
  correct_count: number;
  score: number;
  last_choice?: ChoiceKey | null;
  qualified_reward: boolean;
}

export interface GameWinner {
  user: string;
  hearts: number;
  correct_count: number;
  qualified_reward: boolean;
}

export interface HeartBurst {
  id: string;
  user: string;
  count: number;
  ts: string;
}

export interface GameState {
  active: boolean;
  phase: "open" | "revealed";
  round_number: number;
  round_index: number;
  total_puzzles: number;
  puzzle: RadicalPuzzle;
  vote_counts: Record<ChoiceKey, number>;
  vote_percents: Record<ChoiceKey, number>;
  total_votes: number;
  room_hearts: number;
  heart_goal: number;
  heart_progress_pct: number;
  min_user_hearts_for_reward: number;
  reward_unlocked: boolean;
  leaderboard: LeaderboardEntry[];
  recent_winners: GameWinner[];
  last_heart_burst: HeartBurst | null;
}

export type GameActionType =
  | "reveal"
  | "next"
  | "reset"
  | "set_goal"
  | "sim_game_wave"
  | "sim_heart_burst";
