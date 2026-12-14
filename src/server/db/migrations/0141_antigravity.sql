-- Antigravity (agy) as the alternative to Claude Code: its own switch, daily cap, day counter, status row and catalog
-- suggestion. Mirrors 0037 and 0039. Reseeding never overwrites an edit.
insert into settings (key, value, updated_by) values
  ('antigravity.enabled', 'false', 'system'),
  ('antigravity.daily_cap', '200', 'system'),
  ('antigravity.run_token_limit', '3000000', 'system')
on conflict (key) do nothing;

create table if not exists antigravity_daily_calls (
  day date primary key,
  calls integer not null check (calls >= 0)
);
revoke delete, truncate on antigravity_daily_calls from aistudio_app;
create trigger antigravity_daily_calls_no_decrease before update on antigravity_daily_calls
  for each row execute function claude_code_daily_calls_no_decrease();

create table if not exists antigravity_status (
  id boolean primary key default true check (id),
  result text check (result in ('ready', 'not_found', 'not_logged_in', 'limit_reached', 'failed')),
  result_at timestamptz,
  auth text check (auth ~ '^[A-Za-z_]{1,24}$'),
  test_at timestamptz
);
insert into antigravity_status (id) values (true) on conflict (id) do nothing;
revoke insert, delete, truncate on antigravity_status from aistudio_app;

insert into model_catalog_defaults (id, provider, model_id, label, base_url, is_free, capabilities, note) values
  ('antigravity', 'antigravity', 'default', 'Antigravity (this machine)', null, true,
   '{"structuredOutput":true,"toolUse":false,"vision":false,"nativeWebSearch":false,"contextWindow":200000}',
   'Free: your Google subscription through the agy program on this machine. Sign in on the Models page.')
on conflict (id) do nothing;
