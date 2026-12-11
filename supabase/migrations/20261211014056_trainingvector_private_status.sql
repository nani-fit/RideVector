begin;

create schema trainingvector_private;
revoke all on schema trainingvector_private from public, anon, authenticated;
grant usage on schema trainingvector_private to service_role;

create table trainingvector_private.status_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table trainingvector_private.status_owner enable row level security;
revoke all on trainingvector_private.status_owner from public, anon, authenticated, service_role;

-- The API supplies an ID obtained from Supabase Auth. This function independently
-- checks the owner before reading account counts or provider connection flags.
create function trainingvector_private.status_snapshot(account_id uuid)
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
    select jsonb_build_object(
      'totalUsers', count(*),
      'newSignups', count(*) filter (where created_at >= now() - interval '7 days'),
      'connections', jsonb_build_object(
        'strava', exists(select 1 from public.strava_connections where user_id = account_id),
        'wahoo', exists(select 1 from public.wahoo_connections where user_id = account_id),
        'whoop', exists(select 1 from public.whoop_connections where user_id = account_id),
        'googleHealth', exists(select 1 from public.google_health_connections where user_id = account_id and subject is not null),
        'googleCalendar', exists(select 1 from public.google_calendar_connections where user_id = account_id and tokens is not null)
      )
    )
    from auth.users
    where deleted_at is null and not is_anonymous
  );
end;
$$;

revoke all on function trainingvector_private.status_snapshot(uuid) from public, anon, authenticated;
grant execute on function trainingvector_private.status_snapshot(uuid) to service_role;

create function public.trainingvector_status_snapshot(account_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select trainingvector_private.status_snapshot(account_id);
$$;

revoke all on function public.trainingvector_status_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.trainingvector_status_snapshot(uuid) to service_role;

commit;
