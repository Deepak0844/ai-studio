-- A $0 call (Claude Code on the subscription, a local voice) cut off by a worker restart stays 'pending' for good: the
-- reconciler runs the step again and only parks calls with money reserved. So only those may block a delete too.
-- Same function as 0140 except for the reserved_micro_usd check; create or replace keeps its grants.
create or replace function delete_video(target uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform 1 from videos where id = target for update;
  if not found then return 'not_found'; end if;
  if exists (select 1 from uploads where video_id = target and (status = 'uploaded' or youtube_id is not null))
     or exists (select 1 from instagram_posts where video_id = target and state in ('posted', 'check_instagram')) then
    return 'published';
  end if;
  if exists (select 1 from uploads where video_id = target and status in ('publish_approved', 'uploading'))
     or exists (select 1 from instagram_posts where video_id = target and state in ('scheduled', 'posting'))
     or exists (select 1 from stage_runs where video_id = target and status in ('queued', 'running'))
     or exists (select 1 from spend_intents i join stage_runs r on r.id = i.stage_run_id
                 where r.video_id = target and i.status in ('pending', 'unknown') and i.reserved_micro_usd > 0) then
    return 'busy';
  end if;
  delete from spend_intents where stage_run_id in (select id from stage_runs where video_id = target);
  update stage_runs set retry_of = null where video_id = target;
  delete from stage_runs where video_id = target;
  delete from approvals where video_id = target;
  delete from notifications where video_id = target;
  delete from videos where id = target;
  return 'deleted';
end $$;
