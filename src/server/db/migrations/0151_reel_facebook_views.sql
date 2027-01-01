-- Plays of the same Reel on Facebook (Meta's facebook_views), kept apart from its Instagram views.
-- Null = not shared to Facebook, Facebook's number could not be read, or pulled before this was asked for.
alter table instagram_analytics add column if not exists facebook_views bigint check (facebook_views is null or facebook_views >= 0);
