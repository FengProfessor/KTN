-- ============================================================================
-- KHỔNG TỬ NHÍ — ARENA v2 SCALE ROLLUPS & GHOST REPLAY STORAGE
-- Hỗ trợ: bảng tổng hợp kỳ (O(log N) query) + kho Ghost Replay người thật
-- ============================================================================

create table if not exists public.ktn_arena_period_standings (
  period_key text not null,
  track text not null check (track in ('overall', 'pvp', 'solo')),
  student_email text not null references public.ktn_arena_profiles(student_email) on delete cascade,
  class_code text not null default '',
  arena_points integer not null default 0,
  games_played integer not null default 0,
  pvp_wins integer not null default 0,
  pvp_losses integer not null default 0,
  best_difficulty smallint not null default 1,
  accuracy_sum integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (period_key, track, student_email)
);

create index if not exists idx_ktn_arena_period_standings_rank
  on public.ktn_arena_period_standings(period_key, track, arena_points desc);

create table if not exists public.ktn_arena_ghost_replays (
  id text primary key,
  student_email text not null,
  display_name text not null,
  mmr integer not null default 1000,
  difficulty smallint not null check (difficulty between 1 and 5),
  level_id text not null default 'lo1',
  duration_sec integer not null default 90,
  final_score integer not null default 0,
  words_crushed integer not null default 0,
  best_combo integer not null default 0,
  accuracy smallint not null default 90,
  timeline jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ktn_arena_ghost_lookup
  on public.ktn_arena_ghost_replays(level_id, difficulty, created_at desc);

create or replace function public.upsert_ktn_arena_period_standing(
  p_period_key text,
  p_track text,
  p_student_email text,
  p_class_code text,
  p_points_delta integer,
  p_is_win boolean,
  p_difficulty smallint,
  p_accuracy integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.ktn_arena_period_standings (
    period_key, track, student_email, class_code,
    arena_points, games_played, pvp_wins, pvp_losses,
    best_difficulty, accuracy_sum, updated_at
  )
  values (
    p_period_key,
    p_track,
    lower(p_student_email),
    coalesce(p_class_code, ''),
    greatest(0, p_points_delta),
    1,
    case when p_is_win is true then 1 else 0 end,
    case when p_is_win is false then 1 else 0 end,
    greatest(1, least(5, p_difficulty)),
    greatest(0, least(100, p_accuracy)),
    now()
  )
  on conflict (period_key, track, student_email) do update
  set
    class_code = excluded.class_code,
    arena_points = greatest(0, public.ktn_arena_period_standings.arena_points + p_points_delta),
    games_played = public.ktn_arena_period_standings.games_played + 1,
    pvp_wins = public.ktn_arena_period_standings.pvp_wins + (case when p_is_win is true then 1 else 0 end),
    pvp_losses = public.ktn_arena_period_standings.pvp_losses + (case when p_is_win is false then 1 else 0 end),
    best_difficulty = greatest(public.ktn_arena_period_standings.best_difficulty, excluded.best_difficulty),
    accuracy_sum = public.ktn_arena_period_standings.accuracy_sum + excluded.accuracy_sum,
    updated_at = now();
end;
$$;

alter table public.ktn_arena_period_standings enable row level security;
alter table public.ktn_arena_ghost_replays enable row level security;

revoke all on table public.ktn_arena_period_standings from public, anon, authenticated;
revoke all on table public.ktn_arena_ghost_replays from public, anon, authenticated;

grant all on table public.ktn_arena_period_standings to service_role;
grant all on table public.ktn_arena_ghost_replays to service_role;

revoke all on function public.upsert_ktn_arena_period_standing(text, text, text, text, integer, boolean, smallint, integer) from public, anon, authenticated;
grant execute on function public.upsert_ktn_arena_period_standing(text, text, text, text, integer, boolean, smallint, integer) to service_role;
