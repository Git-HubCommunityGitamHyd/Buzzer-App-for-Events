-- Projector stage: a theme per event, what the stage shows, answer reveal per question,
-- and pictures for prepared questions.

-- Theme ids are validated in the app (src/lib/themes.ts), so new themes need no migration.
alter table events add column theme text not null default 'gh-dark';
-- 'live' follows the game; 'rounds' and 'board' are overview slides the host puts up.
alter table events add column stage_view text not null default 'live' check (stage_view in ('live', 'rounds', 'board'));

alter table questions add column revealed boolean not null default false;

-- Uploaded pictures, addressed by the SHA-256 of their bytes so the same file is stored once.
create table images (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  type text not null check (type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  data bytea not null,
  created_at timestamptz not null default now()
);

alter table prompts add column image_id text references images(id) on delete set null;
