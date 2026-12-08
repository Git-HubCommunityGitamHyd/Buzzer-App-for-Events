-- Multiple-choice options for prepared questions. Empty means an open answer; otherwise
-- `answer` holds the correct option's text.
alter table prompts add column options text[] not null default '{}';
