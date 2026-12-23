-- Posting times from the owner's own posts: views read exactly 24 h and 48 h after a Short or Reel goes live, one row per
-- post and mark. A failed read keeps its error and is replaced by a later good read; a good row is never touched again.
-- Only counts are kept, never platform text. The app role gets the default grants.
create table if not exists post_checks (
  platform text not null check (platform in ('youtube', 'instagram')),
  target_id text not null,  -- youtube channel_id, or instagram_accounts.id
  post_ref text not null,   -- youtube video id, or instagram_posts.id
  live_at timestamptz not null,
  mark_h smallint not null check (mark_h in (24, 48)),
  views bigint check (views is null or views >= 0),
  error text check (error is null or char_length(error) <= 300),
  checked_at timestamptz not null default now(),
  primary key (platform, post_ref, mark_h)
);
create index if not exists post_checks_target_idx on post_checks (platform, target_id, live_at);
