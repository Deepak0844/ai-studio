-- Views that went past the first frame (YouTube's engagedViews): their share of all views is how many stayed to watch.
alter table video_analytics add column if not exists engaged_views bigint check (engaged_views is null or engaged_views >= 0);
-- How a phrase went for small channels in the last year: Shorts tried, how many passed 10,000 views, and the middle one's views.
-- Null = checked before this was counted, so it is searched again.
alter table keyword_checks add column if not exists small_tried integer check (small_tried between 0 and 50);
alter table keyword_checks add column if not exists small_passed integer check (small_passed between 0 and small_tried);
alter table keyword_checks add column if not exists small_middle bigint check (small_middle >= 0);
-- A cited video's views over its own channel's usual views; null = not known.
alter table idea_evidence add column if not exists x_median numeric check (x_median >= 0);
