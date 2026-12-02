begin;

alter table public.rides drop constraint rides_source_check;
alter table public.rides add constraint rides_source_check
 check (source in ('manual','gpx','tcx','csv','strava','fit','apple_health','garmin','wahoo','google_health'));

alter table public.training_workouts drop constraint training_workouts_source_check;
alter table public.training_workouts add constraint training_workouts_source_check
 check (source in ('manual','fit','strava','wahoo','google_health'));

create table public.google_health_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 subject text,
 tokens text,
 expires_at timestamptz,
 oauth_version uuid,
 operation_id uuid,
 busy_until timestamptz,
 window_end timestamptz,
 page_token text,
 last_synced_at timestamptz,
 check ((subject is null) = (tokens is null)),
 check ((tokens is null) = (expires_at is null)),
 check ((operation_id is null) = (busy_until is null)),
 check (page_token is null or window_end is not null)
);

create table public.google_health_oauth_states (
 user_id uuid primary key references public.google_health_connections(user_id) on delete cascade,
 state_hash text not null unique check (state_hash ~ '^[a-f0-9]{64}$'),
 verifier text not null,
 oauth_version uuid not null,
 expires_at timestamptz not null
);

alter table public.google_health_connections enable row level security;
alter table public.google_health_oauth_states enable row level security;
revoke all on public.google_health_connections, public.google_health_oauth_states from public, anon, authenticated;
grant select, insert, update, delete on public.google_health_connections, public.google_health_oauth_states to service_role;

create function public.delete_google_health_imports(account_id uuid, active_operation uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
 perform 1 from public.google_health_connections
 where user_id = account_id and operation_id = active_operation
 for update;
 if not found then
  raise exception 'Google Health connection changed';
 end if;
 delete from public.rides where user_id = account_id and source = 'google_health';
 delete from public.training_workouts where user_id = account_id and source = 'google_health';
 delete from public.google_health_connections where user_id = account_id;
end;
$$;

revoke all on function public.delete_google_health_imports(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_google_health_imports(uuid, uuid) to service_role;

commit;
