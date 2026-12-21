-- Tests de la relecture de sécurité de la phase 7 : un compte plus puissant que soi
-- sur l'administration ne se modifie pas, ses rôles d'administration ne se retirent pas.
-- Lancer : npx supabase test db
begin;
select plan(7);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon, service_role;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.uid(p_email text) returns uuid language sql as $$
  select id from ids where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create or replace function pg_temp.role(p_code text) returns uuid language sql as $$
  select id from public.roles where code = p_code $$;
grant execute on function pg_temp.role(text) to authenticated;
create or replace function pg_temp.roles_of(p_email text) returns bigint language sql security definer as $$
  select count(*) from public.user_roles where user_id = (select id from ids where email = p_email) $$;
grant execute on function pg_temp.roles_of(text) to authenticated;

select pg_temp.login('admin@ccaimag.test');
select throws_ok($$update public.profiles set is_active = false where id = pg_temp.uid('dg@ccaimag.test')$$,
  '42501', null, 'administration technique : ne désactive pas la Direction générale');
select throws_ok($$update public.profiles set full_name = 'Autre nom' where id = pg_temp.uid('dg@ccaimag.test')$$,
  '42501', null, 'administration technique : ne renomme pas la Direction générale');
select throws_ok($$delete from public.user_roles where user_id = pg_temp.uid('dg@ccaimag.test')
  and role_id = pg_temp.role('direction_generale')$$,
  '42501', null, 'administration technique : ne retire pas le rôle Direction générale');
select lives_ok($$update public.profiles set job_title = 'Agent de formalités' where id = pg_temp.uid('agent.formalites@ccaimag.test')$$,
  'administration technique : modifie toujours un agent ordinaire');
select lives_ok($$delete from public.user_roles where user_id = pg_temp.uid('agent.formalites@ccaimag.test')
  and role_id = pg_temp.role('agent_service')$$,
  'administration technique : retire toujours un rôle ordinaire');
reset role;
select is(pg_temp.roles_of('dg@ccaimag.test'), 1::bigint, 'le rôle Direction générale est toujours là');
select is((select is_active from public.profiles where email = 'dg@ccaimag.test'), true, 'la Direction générale reste active');

select * from finish();
rollback;
