-- Run as postgres after the migration. Synthetic users and rows always roll back.
begin;
insert into auth.users(id,email) values
 ('97000000-0000-4000-8000-000000000001','workspace-qa-a@example.invalid'),
 ('97000000-0000-4000-8000-000000000002','workspace-qa-b@example.invalid');
set local role authenticated;
set local request.jwt.claims='{"sub":"97000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.workspace_preferences(user_id,section_order,onboarding_seen)
values ('97000000-0000-4000-8000-000000000001','{"overview":["overview-dashboard-recap"]}',true);
do $$ begin
 if not exists(select 1 from public.workspace_preferences where onboarding_seen) then raise exception 'Owner read failed'; end if;
 update public.workspace_preferences set section_order='{"training":["training-workouts-panel"]}';
 if not found then raise exception 'Owner update failed'; end if;
 begin update public.workspace_preferences set user_id='97000000-0000-4000-8000-000000000002'; raise exception 'Ownership reassignment allowed'; exception when insufficient_privilege then null; end;
 begin update public.workspace_preferences set section_order='[]'; raise exception 'Invalid layout accepted'; exception when check_violation then null; end;
end $$;
set local request.jwt.claims='{"sub":"97000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
 if exists(select 1 from public.workspace_preferences where user_id='97000000-0000-4000-8000-000000000001') then raise exception 'Cross-account read allowed'; end if;
 update public.workspace_preferences set onboarding_seen=false where user_id='97000000-0000-4000-8000-000000000001'; if found then raise exception 'Cross-account edit allowed'; end if;
 begin insert into public.workspace_preferences(user_id) values ('97000000-0000-4000-8000-000000000001'); raise exception 'Cross-account insert allowed'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
 begin perform user_id from public.workspace_preferences; raise exception 'Anonymous read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if not(select relrowsecurity from pg_class where oid='public.workspace_preferences'::regclass) then raise exception 'RLS disabled'; end if;
end $$;
rollback;
select 'PASS: private workspace preferences; all synthetic rows rolled back' as result;
