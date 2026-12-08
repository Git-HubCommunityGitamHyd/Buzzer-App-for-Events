-- Tech Trivia Buzzer schema. Idempotent: safe to run on every deploy (npm run db:migrate).

create extension if not exists pgcrypto;

-- Singleton row with event copy shown on the public page, plus a version counter
-- that every game mutation bumps so live streams know when to push a new snapshot.
create table if not exists app_state (
  id smallint primary key default 1 check (id = 1),
  version bigint not null default 0,
  event_name text not null default 'Tech Trivia',
  tagline text not null default 'Buzz first. Answer right. Climb the board.',
  event_date text not null default '',
  venue text not null default '',
  show_leaderboard_to_teams boolean not null default true
);
insert into app_state (id) values (1) on conflict do nothing;

create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text not null unique,
  password_hash text not null,
  color text not null default '#3fb950',
  sound text not null default 'classic',
  created_at timestamptz not null default now()
);

-- Points: first team to answer gets correct_points / wrong_points (wrong is usually negative).
-- Any later team in the buzz queue answers as a "steal" with steal_points / steal_wrong_points.
create table if not exists rounds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  position int not null default 0,
  correct_points int not null default 5,
  wrong_points int not null default -3,
  steal_points int not null default 3,
  steal_wrong_points int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'lobby' check (status in ('lobby', 'live', 'ended')),
  current_round_id uuid references rounds(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
-- At most one session that teams can join at a time.
create unique index if not exists one_active_session on sessions ((true)) where status in ('lobby', 'live');

create table if not exists session_teams (
  session_id uuid not null references sessions(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (session_id, team_id)
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  round_id uuid references rounds(id) on delete set null,
  number int not null,
  status text not null default 'open' check (status in ('locked', 'open', 'closed')),
  created_at timestamptz not null default now(),
  opened_at timestamptz
);
create index if not exists questions_session_idx on questions (session_id, created_at desc);

-- buzzed_at uses clock_timestamp() so order is decided by the database clock, not by devices.
create table if not exists buzzes (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  buzzed_at timestamptz not null default clock_timestamp(),
  result text check (result in ('correct', 'wrong')),
  unique (question_id, team_id)
);

create table if not exists score_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  round_id uuid references rounds(id) on delete set null,
  question_id uuid references questions(id) on delete set null,
  buzz_id uuid references buzzes(id) on delete set null,
  kind text not null check (kind in ('correct', 'wrong', 'steal_correct', 'steal_wrong', 'adjust')),
  points int not null,
  note text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists score_events_session_idx on score_events (session_id, created_at);
