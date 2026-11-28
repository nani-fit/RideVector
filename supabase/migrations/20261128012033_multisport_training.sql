-- Non-cycling recordings stay separate from cycling mileage, records and coach.
create table public.training_workouts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 160),
 sport text not null check(sport in ('running','strength','elliptical','walking','swimming','rowing','yoga','other')),
 provider_type text check(char_length(provider_type)<=100),
 started_at timestamptz not null,
 duration_s integer not null check(duration_s between 1 and 604800),
 distance_m numeric(12,2) check(distance_m between 0 and 10000000),
 average_hr numeric(6,2) check(average_hr between 0 and 300),
 calories numeric(10,2) check(calories between 0 and 100000),
 source text not null check(source in ('manual','fit','strava','wahoo')),
 source_id text not null,
 created_at timestamptz not null default now(),
 unique(user_id,source,source_id)
);
create index training_workouts_user_started_idx on public.training_workouts(user_id,started_at desc);
alter table public.training_workouts enable row level security;
revoke all on public.training_workouts from public,anon,authenticated;
grant select,insert,update,delete on public.training_workouts to authenticated;
grant all on public.training_workouts to service_role;
create policy workouts_read on public.training_workouts for select to authenticated using ((select auth.uid())=user_id);
create policy workouts_insert on public.training_workouts for insert to authenticated with check ((select auth.uid())=user_id and source in ('manual','fit'));
create policy workouts_update on public.training_workouts for update to authenticated using ((select auth.uid())=user_id and source in ('manual','fit')) with check ((select auth.uid())=user_id and source in ('manual','fit'));
create policy workouts_delete on public.training_workouts for delete to authenticated using ((select auth.uid())=user_id);
