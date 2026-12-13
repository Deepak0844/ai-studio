-- Instagram numbers from "Run now" and the scheduled analytics pull. One row per posted Reel (or account) per pull day, the
-- same day the YouTube snapshots use. A failed row may be replaced by the next pull that day; a good one never is.
-- The app role gets the default grants.
create table if not exists instagram_analytics (
  post_id uuid not null references instagram_posts (id) on delete cascade,
  day date not null,
  views bigint,
  reach bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saved bigint,
  interactions bigint,
  avg_watch_ms bigint,
  total_watch_ms bigint,
  error text check (error is null or length(error) <= 500),
  pulled_at timestamptz not null default now(),
  primary key (post_id, day)
);

-- followers is the count at pull time; reach and views cover the 7 days before it.
create table if not exists instagram_account_analytics (
  account_id uuid not null references instagram_accounts (id) on delete cascade,
  day date not null,
  followers bigint,
  reach bigint,
  views bigint,
  error text check (error is null or length(error) <= 500),
  pulled_at timestamptz not null default now(),
  primary key (account_id, day)
);
