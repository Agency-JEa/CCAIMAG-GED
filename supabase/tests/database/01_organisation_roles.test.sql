-- Tests RLS et autorisations : organisation et rôles (phase 1).
-- Lancer : npx supabase test db
begin;
select plan(18);

create temp table ids on commit drop as select email, id from public.profiles;
grant select on ids to authenticated, anon;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Toutes les tables exposées ont la RLS active
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0, 'RLS activée sur toutes les tables de public');

-- Anonyme : aucun accès
set local role anon;
select throws_ok('select count(*) from public.profiles', '42501', null, 'anonyme : profils refusés');
select throws_ok('select count(*) from public.user_roles', '42501', null, 'anonyme : rôles refusés');
reset role;

-- Agent de service
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.user_roles), 1, 'agent : ne voit que son propre rôle');
select ok(exists (select 1 from public.my_permissions() where code = 'documents.read' and scope = 'department'),
  'agent : documents.read limité à son service');
select ok(not exists (select 1 from public.my_permissions() where code like 'admin.%'), 'agent : aucune permission admin');
select throws_ok(
  $$insert into public.user_roles (user_id, role_id, granted_by)
    select (select id from ids where email = 'agent.formalites@ccaimag.test'), id,
           (select id from ids where email = 'agent.formalites@ccaimag.test')
    from public.roles where code = 'admin_technique'$$,
  '42501', null, 'agent : ne peut pas s''attribuer un rôle');
select throws_ok(
  $$update public.profiles set clearance_rank = 9 where email = 'agent.formalites@ccaimag.test'$$,
  '42501', null, 'agent : ne peut pas relever sa propre habilitation');
select lives_ok(
  $$update public.profiles set phone = '+241 00 00 00 00' where email = 'agent.formalites@ccaimag.test'$$,
  'agent : peut modifier son téléphone');
reset role;

-- Compte désactivé
select pg_temp.login('inactif@ccaimag.test');
select is((select count(*)::int from public.profiles), 0, 'inactif : ne voit aucun profil');
select is((select count(*)::int from public.my_permissions()), 0, 'inactif : aucune permission');
reset role;

-- Administrateur technique
select pg_temp.login('admin@ccaimag.test');
select throws_ok(
  $$insert into public.user_roles (user_id, role_id, granted_by)
    select (select id from ids where email = 'admin@ccaimag.test'), id, (select id from ids where email = 'admin@ccaimag.test')
    from public.roles where code = 'direction_generale'$$,
  '42501', null, 'admin : ne peut pas s''attribuer un rôle');
select lives_ok(
  $$insert into public.user_roles (user_id, role_id, granted_by)
    select (select id from ids where email = 'referent@ccaimag.test'), id, (select id from ids where email = 'admin@ccaimag.test')
    from public.roles where code = 'agent_courrier'$$,
  'admin : peut attribuer un rôle à un autre agent');
select throws_ok(
  $$insert into public.role_permissions (role_id, permission_id, scope)
    select r.id, p.id, 'all' from public.roles r, public.permissions p
    where r.code = 'admin_technique' and p.code = 'documents.read'$$,
  '42501', null, 'admin : ne peut pas élargir les permissions de son propre rôle');
reset role;

-- Un rôle d'administration ne peut pas être limité à un service
select throws_ok(
  $$insert into public.user_roles (user_id, role_id, department_id)
    select (select id from ids where email = 'chef.formalites@ccaimag.test'), r.id, d.id
    from public.roles r, public.departments d where r.code = 'admin_technique' and d.code = 'FORM'$$,
  '23514', null, 'un rôle d''administration limité à un service est refusé');

-- Un rôle limité à un service ne donne pas de droit global
insert into public.permissions (code, module, description) values ('test.scoped', 'test', 'test');
insert into public.roles (code, name) values ('test_scoped', 'test');
insert into public.role_permissions (role_id, permission_id, scope)
  select r.id, p.id, 'all' from public.roles r, public.permissions p where r.code = 'test_scoped' and p.code = 'test.scoped';
insert into public.user_roles (user_id, role_id, department_id)
  select (select id from ids where email = 'agent.formalites@ccaimag.test'), r.id, d.id
  from public.roles r, public.departments d where r.code = 'test_scoped' and d.code = 'FORM';
select pg_temp.login('agent.formalites@ccaimag.test');
select ok(not private.has_permission('test.scoped'), 'rôle limité à un service : pas de droit global');
reset role;

-- TRUNCATE (qui ignore la RLS) est retiré
select ok(not has_table_privilege('anon', 'public.user_roles', 'TRUNCATE'), 'anonyme : TRUNCATE retiré');
select ok(not has_table_privilege('authenticated', 'public.user_roles', 'TRUNCATE'), 'connecté : TRUNCATE retiré');

select * from finish();
rollback;
