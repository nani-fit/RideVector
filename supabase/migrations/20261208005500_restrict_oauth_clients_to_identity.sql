begin;

set local lock_timeout = '5s';

-- Normal RideVector sessions keep owner access. OAuth client JWTs can confirm
-- identity, but cannot satisfy RideVector's data-access predicates.
do $$
declare
  relation regclass;
begin
  foreach relation in array array[
    'public.rides'::regclass,
    'public.ride_details'::regclass,
    'public.training_workouts'::regclass,
    'public.training_sessions'::regclass,
    'public.races'::regclass,
    'public.rider_settings'::regclass,
    'public.rider_zones'::regclass,
    'public.coach_profiles'::regclass,
    'public.coach_checkins'::regclass,
    'public.workspace_preferences'::regclass
  ] loop
    execute format(
      'create policy local_session_only on %s as restrictive for all to authenticated using (not ((select auth.jwt()) ? ''client_id'')) with check (not ((select auth.jwt()) ? ''client_id''))',
      relation
    );
  end loop;
end
$$;

commit;
