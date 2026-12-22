-- Chance to rank: one relevance search of an idea's search phrase, scored Easy, Medium or Hard. One row per channel and phrase
-- (the phrase folded to lower case with single spaces), reused for 7 days by the app. Only counts and the app's own reason are
-- kept, never YouTube text; rows are still deleted after 30 days like the other research data (YouTube's retention rule).
-- The app role gets the default grants.
alter table ideas add column if not exists search_phrase text check (search_phrase is null or char_length(search_phrase) between 1 and 80);

create table if not exists keyword_checks (
  channel_id text not null references youtube_channels (channel_id) on delete cascade,
  phrase_key text not null check (char_length(phrase_key) between 1 and 80),
  label text not null check (label in ('easy', 'medium', 'hard')),
  beatable integer not null check (beatable between 0 and 10),
  results integer not null check (results between 0 and 10),
  own_subs bigint,
  reason text not null check (char_length(reason) <= 200),
  checked_at timestamptz not null default now(),
  primary key (channel_id, phrase_key)
);
create index if not exists keyword_checks_checked_idx on keyword_checks (checked_at);
