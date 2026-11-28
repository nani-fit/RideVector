create table public.workspace_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 section_order jsonb not null default '{}'::jsonb check(jsonb_typeof(section_order)='object' and octet_length(section_order::text)<=16384),
 onboarding_seen boolean not null default false
);
alter table public.workspace_preferences enable row level security;
revoke all on public.workspace_preferences from public,anon,authenticated;
grant select,insert,update on public.workspace_preferences to authenticated;
grant all on public.workspace_preferences to service_role;
create policy workspace_preferences_read on public.workspace_preferences for select to authenticated using ((select auth.uid())=user_id);
create policy workspace_preferences_insert on public.workspace_preferences for insert to authenticated with check ((select auth.uid())=user_id);
create policy workspace_preferences_update on public.workspace_preferences for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
