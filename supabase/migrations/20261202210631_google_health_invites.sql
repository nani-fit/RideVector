begin;

create table public.google_health_invites (
 user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.google_health_invites enable row level security;
revoke all on public.google_health_invites from public, anon, authenticated;
grant select on public.google_health_invites to service_role;

commit;
