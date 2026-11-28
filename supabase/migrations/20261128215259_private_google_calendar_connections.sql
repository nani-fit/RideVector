-- Google OAuth credentials never appear in browser-readable rows or JWT metadata.
begin;
create table public.google_calendar_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 tokens text check(tokens is null or (tokens like 'v1.%' and char_length(tokens)<=32768)),
 expires_at bigint,
 calendar_id text check(char_length(calendar_id) between 1 and 1024),
 last_synced_at timestamptz,
 oauth_version uuid,
 operation_id uuid,
 busy_until timestamptz,
 check((tokens is null and expires_at is null) or (tokens is not null and expires_at is not null and expires_at>0)),
 check((operation_id is null)=(busy_until is null))
);
alter table public.google_calendar_connections enable row level security;
revoke all on public.google_calendar_connections from public,anon,authenticated;
grant select,insert,update,delete on public.google_calendar_connections to service_role;
create table public.google_calendar_oauth_states (
 state_hash text primary key check(state_hash ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 code_verifier text not null check(code_verifier ~ '^[A-Za-z0-9_-]{43}$'),
 oauth_version uuid not null,
 expires_at timestamptz not null
);
create index google_calendar_oauth_states_user_idx on public.google_calendar_oauth_states(user_id);
create index google_calendar_oauth_states_expiry_idx on public.google_calendar_oauth_states(expires_at);
alter table public.google_calendar_oauth_states enable row level security;
revoke all on public.google_calendar_oauth_states from public,anon,authenticated;
grant select,insert,delete on public.google_calendar_oauth_states to service_role;
commit;
