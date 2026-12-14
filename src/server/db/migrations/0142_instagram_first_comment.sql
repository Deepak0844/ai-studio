-- The drafted first comment on a posted Reel: claimed once, then posted or failed, never retried (see db/instagram-first-comment.ts).
alter table instagram_posts add column if not exists comment_state text check (comment_state in ('claimed', 'posted', 'failed'));
alter table instagram_posts add column if not exists comment_reason text check (char_length(comment_reason) <= 300);
