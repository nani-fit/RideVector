-- WHOOP health records are read on demand. Store only encrypted OAuth credentials and control state.
create table public.whoop_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 token_ciphertext text not null,
 operation_id uuid,
 busy_until timestamptz,
 check ((operation_id is null) = (busy_until is null))
);
alter table public.whoop_connections enable row level security;
revoke all on public.whoop_connections from public, anon, authenticated;
grant select, insert, update, delete on public.whoop_connections to service_role;

create table public.whoop_oauth_states (
 user_id uuid primary key references auth.users(id) on delete cascade,
 state_hash text not null unique check (state_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null
);
create index whoop_oauth_states_expiry_idx on public.whoop_oauth_states(expires_at);
alter table public.whoop_oauth_states enable row level security;
revoke all on public.whoop_oauth_states from public, anon, authenticated;
grant select, insert, update, delete on public.whoop_oauth_states to service_role;
