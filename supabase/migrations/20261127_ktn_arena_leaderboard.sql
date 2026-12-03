-- ============================================================================
-- KHỔNG TỬ NHÍ — ARENA, ĐẤU TRƯỜNG WORDCRUSH HÁN TỰ & BẢNG XẾP HẠNG ONLINE
-- Kỳ BXH: Ngày / Tuần / Tháng / Quý / Năm (Asia/Ho_Chi_Minh)
-- ============================================================================

-- 1. Hồ sơ Arena học viên (keyed by email đồng nhất với ktn_students)
CREATE TABLE IF NOT EXISTS public.ktn_arena_profiles (
  student_email       TEXT PRIMARY KEY,
  display_name        TEXT NOT NULL DEFAULT 'Học viên KTN',
  class_code          TEXT DEFAULT '',
  mmr                 INTEGER NOT NULL DEFAULT 1000,
  rd                  DOUBLE PRECISION NOT NULL DEFAULT 200,
  volatility          DOUBLE PRECISION NOT NULL DEFAULT 0.06,
  peak_mmr            INTEGER NOT NULL DEFAULT 1000,
  pvp_wins            INTEGER NOT NULL DEFAULT 0,
  pvp_losses          INTEGER NOT NULL DEFAULT 0,
  pvp_draws           INTEGER NOT NULL DEFAULT 0,
  pvp_streak          INTEGER NOT NULL DEFAULT 0,
  best_pvp_streak     INTEGER NOT NULL DEFAULT 0,
  solo_games_played   INTEGER NOT NULL DEFAULT 0,
  total_arena_points  INTEGER NOT NULL DEFAULT 0,
  best_difficulty     INTEGER NOT NULL DEFAULT 1 CHECK (best_difficulty BETWEEN 1 AND 5),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_arena_profiles_mmr ON public.ktn_arena_profiles (mmr DESC);
CREATE INDEX IF NOT EXISTS idx_ktn_arena_profiles_class ON public.ktn_arena_profiles (class_code, mmr DESC);

-- 2. Phiên chơi do worker cấp phát (chống gian lận & idempotent)
CREATE TABLE IF NOT EXISTS public.ktn_arena_sessions (
  id                  TEXT PRIMARY KEY,
  student_email       TEXT NOT NULL,
  mode                TEXT NOT NULL,
  play_type           TEXT NOT NULL CHECK (play_type IN ('solo', 'pvp')),
  difficulty          INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  level_id            TEXT NOT NULL DEFAULT 'hsk1',
  seed                BIGINT NOT NULL,
  bot_tier            INTEGER CHECK (bot_tier IS NULL OR bot_tier BETWEEN 1 AND 5),
  match_id            TEXT,
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at        TIMESTAMPTZ,
  raw_score           INTEGER NOT NULL DEFAULT 0,
  accuracy            DOUBLE PRECISION NOT NULL DEFAULT 0,
  best_combo          INTEGER NOT NULL DEFAULT 0,
  duration_ms         INTEGER NOT NULL DEFAULT 0,
  arena_points_delta  INTEGER NOT NULL DEFAULT 0,
  mmr_delta           INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_ktn_arena_sessions_email_started
  ON public.ktn_arena_sessions (student_email, started_at DESC);

-- 3. Nhật ký biến động điểm (+/- AP, +/- MMR) phục vụ BXH Ngày/Tuần/Tháng/Quý/Năm
CREATE TABLE IF NOT EXISTS public.ktn_arena_score_events (
  id                  TEXT PRIMARY KEY,
  student_email       TEXT NOT NULL,
  session_id          TEXT UNIQUE,
  mode                TEXT NOT NULL,
  play_type           TEXT NOT NULL CHECK (play_type IN ('solo', 'pvp')),
  difficulty          INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  level_id            TEXT NOT NULL DEFAULT 'hsk1',
  points_delta        INTEGER NOT NULL DEFAULT 0,
  mmr_delta           INTEGER NOT NULL DEFAULT 0,
  raw_score           INTEGER NOT NULL DEFAULT 0,
  accuracy            DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_win              BOOLEAN,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_arena_events_created_email
  ON public.ktn_arena_score_events (created_at DESC, student_email);

-- 4. Hàng đợi ghép trận PvP
CREATE TABLE IF NOT EXISTS public.ktn_arena_match_queue (
  student_email       TEXT PRIMARY KEY,
  display_name        TEXT NOT NULL DEFAULT 'Học viên KTN',
  class_code          TEXT DEFAULT '',
  difficulty          INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  level_id            TEXT NOT NULL DEFAULT 'hsk1',
  mmr                 INTEGER NOT NULL DEFAULT 1000,
  status              TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'matched', 'cancelled')),
  match_id            TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '45 seconds')
);

-- 5. Trận đấu WordCrush PvP (Người vs Người hoặc Người vs Bot 5 cấp)
CREATE TABLE IF NOT EXISTS public.ktn_arena_matches (
  id                      TEXT PRIMARY KEY,
  game_mode               TEXT NOT NULL DEFAULT 'wordcrush-pvp',
  difficulty              INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
  level_id                TEXT NOT NULL DEFAULT 'hsk1',
  board_seed              BIGINT NOT NULL,
  duration_sec            INTEGER NOT NULL DEFAULT 90,
  player1_email           TEXT NOT NULL,
  player1_name            TEXT NOT NULL DEFAULT 'Học viên 1',
  player1_mmr             INTEGER NOT NULL DEFAULT 1000,
  player1_score           INTEGER NOT NULL DEFAULT 0,
  player1_words_crushed   INTEGER NOT NULL DEFAULT 0,
  player1_best_combo      INTEGER NOT NULL DEFAULT 0,
  player1_accuracy        DOUBLE PRECISION NOT NULL DEFAULT 100,
  player1_done            BOOLEAN NOT NULL DEFAULT FALSE,
  player1_forfeited       BOOLEAN NOT NULL DEFAULT FALSE,
  player1_ap_delta        INTEGER NOT NULL DEFAULT 0,
  player1_mmr_delta       INTEGER NOT NULL DEFAULT 0,
  player2_email           TEXT,
  player2_is_bot          BOOLEAN NOT NULL DEFAULT FALSE,
  player2_bot_id          TEXT,
  player2_bot_tier        INTEGER CHECK (player2_bot_tier IS NULL OR player2_bot_tier BETWEEN 1 AND 5),
  player2_name            TEXT NOT NULL DEFAULT 'Bot AI',
  player2_mmr             INTEGER NOT NULL DEFAULT 1000,
  player2_score           INTEGER NOT NULL DEFAULT 0,
  player2_words_crushed   INTEGER NOT NULL DEFAULT 0,
  player2_best_combo      INTEGER NOT NULL DEFAULT 0,
  player2_accuracy        DOUBLE PRECISION NOT NULL DEFAULT 100,
  player2_done            BOOLEAN NOT NULL DEFAULT FALSE,
  player2_forfeited       BOOLEAN NOT NULL DEFAULT FALSE,
  player2_ap_delta        INTEGER NOT NULL DEFAULT 0,
  player2_mmr_delta       INTEGER NOT NULL DEFAULT 0,
  status                  TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('waiting_room', 'active', 'finished', 'abandoned')),
  winner_side             TEXT CHECK (winner_side IN ('p1', 'p2', 'draw')),
  started_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at                 TIMESTAMPTZ NOT NULL,
  finished_at             TIMESTAMPTZ
);

-- 6. RPC tổng hợp BXH theo múi giờ Asia/Ho_Chi_Minh (day/week/month/quarter/year)
CREATE OR REPLACE FUNCTION public.get_ktn_arena_leaderboard(
  p_period TEXT DEFAULT 'week',
  p_scope TEXT DEFAULT 'global',
  p_class_code TEXT DEFAULT NULL,
  p_track TEXT DEFAULT 'overall',
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  rank BIGINT,
  student_email TEXT,
  display_name TEXT,
  class_code TEXT,
  mmr INTEGER,
  arena_points BIGINT,
  games_played BIGINT,
  pvp_wins BIGINT,
  pvp_losses BIGINT,
  best_difficulty INTEGER,
  avg_accuracy DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH tz_bounds AS (
    SELECT
      CASE p_period
        WHEN 'day'     THEN (date_trunc('day',     NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        WHEN 'week'    THEN (date_trunc('week',    NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        WHEN 'month'   THEN (date_trunc('month',   NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        WHEN 'quarter' THEN (date_trunc('quarter', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        WHEN 'year'    THEN (date_trunc('year',    NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        ELSE                (date_trunc('week',    NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
      END AS period_start
  ),
  agg AS (
    SELECT
      e.student_email,
      GREATEST(0, COALESCE(SUM(e.points_delta), 0))::BIGINT AS period_ap,
      COUNT(*)::BIGINT AS games_count,
      COUNT(*) FILTER (WHERE e.play_type = 'pvp' AND e.is_win = TRUE)::BIGINT AS wins_count,
      COUNT(*) FILTER (WHERE e.play_type = 'pvp' AND e.is_win = FALSE)::BIGINT AS losses_count,
      COALESCE(MAX(e.difficulty), 1)::INTEGER AS max_diff,
      COALESCE(AVG(e.accuracy), 0)::DOUBLE PRECISION AS avg_acc
    FROM public.ktn_arena_score_events e
    CROSS JOIN tz_bounds b
    WHERE e.created_at >= b.period_start
      AND (
        p_track = 'overall'
        OR (p_track = 'pvp' AND e.play_type = 'pvp')
        OR (p_track = 'solo' AND e.play_type = 'solo')
      )
    GROUP BY e.student_email
  ),
  combined AS (
    SELECT
      p.student_email,
      p.display_name,
      p.class_code,
      p.mmr,
      COALESCE(a.period_ap, 0)::BIGINT AS arena_points,
      COALESCE(a.games_count, 0)::BIGINT AS games_played,
      COALESCE(a.wins_count, p.pvp_wins, 0)::BIGINT AS pvp_wins,
      COALESCE(a.losses_count, p.pvp_losses, 0)::BIGINT AS pvp_losses,
      GREATEST(COALESCE(a.max_diff, 1), p.best_difficulty)::INTEGER AS best_difficulty,
      COALESCE(a.avg_acc, 0)::DOUBLE PRECISION AS avg_accuracy
    FROM public.ktn_arena_profiles p
    LEFT JOIN agg a ON a.student_email = p.student_email
    WHERE (
      p_scope = 'global'
      OR (p_scope = 'class' AND p_class_code IS NOT NULL AND UPPER(p.class_code) = UPPER(p_class_code))
    )
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN p_track = 'pvp' THEN mmr ELSE arena_points END DESC,
        arena_points DESC,
        mmr DESC,
        pvp_wins DESC
    ) AS rank,
    student_email,
    display_name,
    class_code,
    mmr,
    arena_points,
    games_played,
    pvp_wins,
    pvp_losses,
    best_difficulty,
    ROUND(avg_accuracy::NUMERIC, 1)::DOUBLE PRECISION AS avg_accuracy
  FROM combined
  ORDER BY rank ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

ALTER TABLE public.ktn_arena_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_arena_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_arena_score_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_arena_match_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_arena_matches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_arena_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_arena_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_arena_score_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_arena_match_queue FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_arena_matches FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_arena_profiles TO service_role;
GRANT ALL ON TABLE public.ktn_arena_sessions TO service_role;
GRANT ALL ON TABLE public.ktn_arena_score_events TO service_role;
GRANT ALL ON TABLE public.ktn_arena_match_queue TO service_role;
GRANT ALL ON TABLE public.ktn_arena_matches TO service_role;

REVOKE ALL ON FUNCTION public.get_ktn_arena_leaderboard(TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ktn_arena_leaderboard(TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;
