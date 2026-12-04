-- Google may provide a valid cycling recording with no distance summary. Preserve
-- its time without inventing mileage or labelling an outdoor workout as indoor.
begin;
set local lock_timeout = '3s';
alter table public.rides drop constraint rides_indoor_duration_distance_check;
alter table public.rides add constraint rides_indoor_duration_distance_check
 check ((distance_m is not null or indoor or source='google_health')
   and ((not indoor and source<>'google_health') or duration_s>0));
comment on column public.rides.distance_m is 'Recorded meters; NULL means unavailable for indoor cycling or a Google Health recording.';
-- Provider writes remain server-only under the existing INSERT/UPDATE policies.
commit;
