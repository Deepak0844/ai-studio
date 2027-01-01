-- Average watch time of the Reel's copy on the Facebook Page. Null = no copy found, or the login may not read Page insights.
alter table instagram_analytics add column if not exists facebook_avg_watch_ms bigint check (facebook_avg_watch_ms is null or facebook_avg_watch_ms >= 0);
