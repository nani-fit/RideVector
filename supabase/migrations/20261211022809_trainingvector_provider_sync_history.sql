begin;

create table trainingvector_private.provider_sync_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('strava', 'wahoo', 'whoop', 'googleHealth', 'googleCalendar')),
  completed_at timestamptz not null default clock_timestamp(),
  outcome text not null check (outcome in ('success', 'partial', 'error')),
  duration_ms integer not null check (duration_ms between 0 and 180000),
  item_count integer check (item_count >= 0),
  reason text check (reason in ('authorization', 'busy', 'rate_limit', 'timeout', 'unavailable', 'request_failed', 'incomplete')),
  check (
    (outcome = 'success' and item_count is not null and reason is null)
    or (outcome = 'partial' and item_count is not null and reason is not null and reason = 'incomplete')
    or (outcome = 'error' and item_count is null and reason is not null and reason <> 'incomplete')
  )
);
create index provider_sync_attempts_history
  on trainingvector_private.provider_sync_attempts (user_id, provider, completed_at desc, id desc);
alter table trainingvector_private.provider_sync_attempts enable row level security;
revoke all on trainingvector_private.provider_sync_attempts from public, anon, authenticated, service_role;

create function trainingvector_private.record_provider_sync(
  account_id uuid, provider_key text, result text, elapsed integer, items integer, result_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from trainingvector_private.status_owner
    where user_id = account_id
  ) then
    return false;
  end if;

  insert into trainingvector_private.provider_sync_attempts
    (user_id, provider, outcome, duration_ms, item_count, reason)
  values (account_id, provider_key, result, elapsed, items, result_reason);

  -- Keep the latest success even when a provider has been inactive for months.
  delete from trainingvector_private.provider_sync_attempts as attempt
  where attempt.user_id = account_id
    and attempt.provider = provider_key
    and attempt.completed_at < now() - interval '30 days'
    and attempt.id is distinct from (
      select success.id from trainingvector_private.provider_sync_attempts as success
      where success.user_id = account_id and success.provider = provider_key and success.outcome = 'success'
      order by success.completed_at desc, success.id desc limit 1
    );

  return true;
end;
$$;

create function public.trainingvector_record_provider_sync(
  account_id uuid, provider_key text, result text, elapsed integer, items integer, result_reason text
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select trainingvector_private.record_provider_sync(account_id, provider_key, result, elapsed, items, result_reason);
$$;

revoke all on function trainingvector_private.record_provider_sync(uuid, text, text, integer, integer, text) from public, anon, authenticated;
revoke all on function public.trainingvector_record_provider_sync(uuid, text, text, integer, integer, text) from public, anon, authenticated;
grant execute on function trainingvector_private.record_provider_sync(uuid, text, text, integer, integer, text) to service_role;
grant execute on function public.trainingvector_record_provider_sync(uuid, text, text, integer, integer, text) to service_role;

create function trainingvector_private.provider_sync_status(account_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with providers(provider, saved_success) as (
    values
      ('strava', (select last_synced_at from public.strava_connections where user_id = account_id)),
      ('wahoo', (select last_synced_at from public.wahoo_connections where user_id = account_id)),
      ('whoop', null::timestamptz),
      ('googleHealth', (select last_synced_at from public.google_health_connections where user_id = account_id)),
      ('googleCalendar', (select last_synced_at from public.google_calendar_connections where user_id = account_id))
  )
  select jsonb_object_agg(provider, jsonb_build_object(
    'lastSuccess', greatest(saved_success, sync.last_success),
    'weeklyRuns', sync.weekly_runs,
    'weeklyErrors', sync.weekly_errors,
    'weeklyPartial', sync.weekly_partial,
    'lastError', last_error.event,
    'attempts', coalesce(recent.events, '[]'::jsonb)
  ))
  from providers
  cross join lateral (
    select max(completed_at) filter (where outcome = 'success') as last_success,
      count(*) filter (where completed_at >= now() - interval '7 days') as weekly_runs,
      count(*) filter (where completed_at >= now() - interval '7 days' and outcome = 'error') as weekly_errors,
      count(*) filter (where completed_at >= now() - interval '7 days' and outcome = 'partial') as weekly_partial
    from trainingvector_private.provider_sync_attempts
    where user_id = account_id and provider_sync_attempts.provider = providers.provider
  ) as sync
  left join lateral (
    select jsonb_build_object('at', completed_at, 'reason', reason) as event
    from trainingvector_private.provider_sync_attempts
    where user_id = account_id and provider_sync_attempts.provider = providers.provider
      and outcome = 'error' and completed_at >= now() - interval '7 days'
    order by completed_at desc, id desc limit 1
  ) as last_error on true
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'at', completed_at, 'outcome', outcome, 'durationMs', duration_ms, 'items', item_count, 'reason', reason
    ) order by completed_at desc, id desc) as events
    from (
      select id, completed_at, outcome, duration_ms, item_count, reason
      from trainingvector_private.provider_sync_attempts
      where user_id = account_id and provider_sync_attempts.provider = providers.provider
        and completed_at >= now() - interval '7 days'
      order by completed_at desc, id desc limit 8
    ) as latest
  ) as recent
  where exists (
    select 1 from trainingvector_private.status_owner
    join auth.users on auth.users.id = status_owner.user_id
    where status_owner.user_id = account_id and auth.users.deleted_at is null
  );
$$;

revoke all on function trainingvector_private.provider_sync_status(uuid) from public, anon, authenticated;
grant execute on function trainingvector_private.provider_sync_status(uuid) to service_role;

create or replace function public.trainingvector_status_snapshot(account_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select trainingvector_private.status_snapshot(account_id) ||
    jsonb_build_object('providerSync', trainingvector_private.provider_sync_status(account_id));
$$;

commit;
