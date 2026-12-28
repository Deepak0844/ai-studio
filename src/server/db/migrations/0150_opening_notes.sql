-- What the owner saw in the first 3 seconds of a strong and a weak Short of the same watched channel, in the owner's own words.
-- The hook writer reads the newest ones. No YouTube text or numbers are kept here, only the video's id.
create table if not exists opening_notes (
  owner_channel_id text not null references youtube_channels (channel_id) on delete cascade,
  video_id         text not null check (video_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  strong           boolean not null,
  note             text not null check (char_length(note) between 1 and 300),
  created_at       timestamptz not null default now(),
  primary key (owner_channel_id, video_id)
);
