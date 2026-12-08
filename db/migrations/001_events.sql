-- Everything hangs off an event: its teams, rounds, question list, the questions asked
-- during play, buzzes and scores. Ended events stay as a record of who played and how.

create extension if not exists pgcrypto;

-- Singleton: organisation branding plus a version counter that every game write bumps,
-- so live screens know when to pull a fresh snapshot.
create table app_state (
  id smallint primary key default 1 check (id = 1),
  version bigint not null default 0,
  org_name text not null default 'GitHub Community GITAM Hyd',
  org_url text not null default 'https://ghcgitamhyd.club'
);
insert into app_state (id) values (1);

-- draft: being set up, teams can't sign in. open: teams sign in, host waits in the lobby.
-- live: questions are being asked. ended: read-only record.
create table events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tagline text not null default '',
  event_date text not null default '',
  venue text not null default '',
  status text not null default 'draft' check (status in ('draft', 'open', 'live', 'ended')),
  show_leaderboard boolean not null default true,
  current_round_id uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
-- Only one event can take sign-ins and buzzes at a time.
create unique index one_active_event on events ((true)) where status in ('open', 'live');

create table teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,
  username text not null,
  password_hash text not null,
  color text not null default '#3fb950',
  sound text not null default 'classic',
  members text[] not null default '{}',
  first_seen timestamptz,
  last_seen timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, username)
);
create unique index teams_event_name on teams (event_id, lower(name));

-- First answer scores correct/wrong points; later teams in the queue answer as steals.
create table rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,
  position int not null default 0,
  correct_points int not null default 5,
  wrong_points int not null default -3,
  steal_points int not null default 3,
  steal_wrong_points int not null default 0,
  created_at timestamptz not null default now()
);
create index rounds_event_idx on rounds (event_id, position);
alter table events add constraint events_current_round_fk
  foreign key (current_round_id) references rounds(id) on delete set null;

-- Optional question list for a round. Question N asked in a round shows prompt N to the
-- host (text) and scorer (answer). Never sent to team devices.
create table prompts (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references rounds(id) on delete cascade,
  position int not null,
  text text not null,
  answer text not null default ''
);
create index prompts_round_idx on prompts (round_id, position);

-- A question as it was asked during play.
create table questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  round_id uuid references rounds(id) on delete set null,
  number int not null,
  status text not null default 'open' check (status in ('locked', 'open', 'closed')),
  created_at timestamptz not null default clock_timestamp(),
  opened_at timestamptz
);
create index questions_event_idx on questions (event_id, created_at desc);

-- buzzed_at uses clock_timestamp(): the database clock decides the order, not the phones.
create table buzzes (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  buzzed_at timestamptz not null default clock_timestamp(),
  result text check (result in ('correct', 'wrong')),
  unique (question_id, team_id)
);

create table score_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  round_id uuid references rounds(id) on delete set null,
  question_id uuid references questions(id) on delete set null,
  buzz_id uuid references buzzes(id) on delete set null,
  kind text not null check (kind in ('correct', 'wrong', 'steal_correct', 'steal_wrong', 'adjust')),
  points int not null,
  note text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index score_events_event_idx on score_events (event_id, team_id);
create index score_events_question_idx on score_events (question_id, created_at desc);
