set local lock_timeout = '3s';
alter table public.rides
  add column average_hr smallint check (average_hr between 1 and 300);
