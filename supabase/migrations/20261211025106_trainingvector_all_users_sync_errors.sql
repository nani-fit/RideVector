begin;

create index provider_sync_attempts_errors_by_date
  on trainingvector_private.provider_sync_attempts (completed_at desc, id desc)
  where outcome = 'error';

create or replace function trainingvector_private.record_provider_sync(
  account_id uuid, provider_key text, result text, elapsed integer, items integer, result_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_owner boolean := exists (
    select 1 from trainingvector_private.status_owner where user_id = account_id
  );
begin
  -- Owner history includes all outcomes. The cross-account view needs only failures.
  if not is_owner and result is distinct from 'error' then
    return false;
  end if;

  insert into trainingvector_private.provider_sync_attempts
    (user_id, provider, outcome, duration_ms, item_count, reason)
  values (account_id, provider_key, result, elapsed, items, result_reason);

  if result = 'error' then
    delete from trainingvector_private.provider_sync_attempts
    where id in (
      select id from trainingvector_private.provider_sync_attempts
      where outcome = 'error' and completed_at < now() - interval '30 days'
      order by completed_at, id limit 100 for update skip locked
    );
  end if;

  if is_owner then
    -- Preserve the owner's latest full success when trimming personal history.
    delete from trainingvector_private.provider_sync_attempts as attempt
    where attempt.user_id = account_id
      and attempt.provider = provider_key
      and attempt.completed_at < now() - interval '30 days'
      and attempt.id is distinct from (
        select success.id from trainingvector_private.provider_sync_attempts as success
        where success.user_id = account_id and success.provider = provider_key and success.outcome = 'success'
        order by success.completed_at desc, success.id desc limit 1
      );
  end if;

  return true;
end;
$$;

create function trainingvector_private.all_users_sync_errors(
  account_id uuid, provider_filter text, date_from date, date_through date, reason_filter text, before_id bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from trainingvector_private.status_owner as owner
    join auth.users as account on account.id = owner.user_id
    where owner.user_id = account_id and account.deleted_at is null
  ) then
    return null;
  end if;

  return (
    with matching as not materialized (
      select id, user_id, provider, completed_at, reason, duration_ms
      from trainingvector_private.provider_sync_attempts
      where outcome = 'error'
        and completed_at >= greatest(date_from::timestamp at time zone 'UTC', now() - interval '30 days')
        and completed_at < ((date_through + 1)::timestamp at time zone 'UTC')
        and (provider_filter is null or provider = provider_filter)
        and (reason_filter is null or reason = reason_filter)
    ), totals as (
      select count(*) as errors, count(distinct user_id) as accounts from matching
    ), page as (
      select id, provider, completed_at, reason, duration_ms from matching
      where before_id is null or id < before_id
      order by id desc limit 51
    ), visible as (
      select * from page order by id desc limit 50
    )
    select jsonb_build_object(
      'totalErrors', totals.errors,
      'affectedAccounts', totals.accounts,
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'at', completed_at, 'provider', provider, 'reason', reason, 'durationMs', duration_ms
        ) order by id desc) from visible
      ), '[]'::jsonb),
      'nextCursor', case when (select count(*) from page) > 50 then (select min(id)::text from visible) end
    )
    from totals
  );
end;
$$;

create function public.trainingvector_all_users_sync_errors(
  account_id uuid, provider_filter text, date_from date, date_through date, reason_filter text, before_id bigint
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select trainingvector_private.all_users_sync_errors(account_id, provider_filter, date_from, date_through, reason_filter, before_id);
$$;

revoke all on function trainingvector_private.all_users_sync_errors(uuid, text, date, date, text, bigint) from public, anon, authenticated;
revoke all on function public.trainingvector_all_users_sync_errors(uuid, text, date, date, text, bigint) from public, anon, authenticated;
grant execute on function trainingvector_private.all_users_sync_errors(uuid, text, date, date, text, bigint) to service_role;
grant execute on function public.trainingvector_all_users_sync_errors(uuid, text, date, date, text, bigint) to service_role;

commit;
