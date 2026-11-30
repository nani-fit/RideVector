set local lock_timeout = '5s';

alter table public.training_sessions
  drop constraint training_sessions_session_type_check,
  add constraint training_sessions_session_type_check check (session_type in (
    'cycling', 'easy', 'endurance', 'tempo', 'intervals', 'rest',
    'running', 'strength', 'elliptical', 'walking', 'swimming', 'rowing', 'yoga', 'other'
  ));

alter table public.training_workouts
  add column detail_payload jsonb
  constraint training_workouts_detail_payload_check check (
    detail_payload is null or (
      source = 'fit'
      and jsonb_typeof(detail_payload) = 'object'
      and octet_length(detail_payload::text) < 2000000
    )
  );
