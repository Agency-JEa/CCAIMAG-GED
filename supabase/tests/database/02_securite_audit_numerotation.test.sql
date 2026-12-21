-- Tests phase 2 : habilitations, portées par service, journal d'audit, numérotation.
-- Lancer : npx supabase test db
begin;
select plan(48);

create temp table ids on commit drop as
  select p.email, p.id, dm.department_id
  from public.profiles p left join public.department_members dm on dm.user_id = p.id and dm.is_primary;
create temp table depts on commit drop as select code, id from public.departments;
grant select on ids, depts to authenticated, anon;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create or replace function pg_temp.dept(p_code text) returns uuid language sql as $$
  select id from depts where code = p_code;
$$;

-- ---------------------------------------------------------------- habilitations
select throws_ok(
  $$update public.profiles set clearance_rank = 7 where email = 'agent.formalites@ccaimag.test'$$,
  '23503', null, 'habilitation : un rang sans niveau défini est refusé');

select pg_temp.login('dg@ccaimag.test');
select is(private.my_clearance(), 4::smallint, 'DG : habilitation 4');
select ok(private.cleared_for(4::smallint), 'DG : habilité au rang 4');
reset role;

select pg_temp.login('agent.formalites@ccaimag.test');
select is(private.my_clearance(), 2::smallint, 'agent : habilitation 2');
select ok(not private.cleared_for(3::smallint), 'agent : pas habilité au rang 3');
select ok(not private.cleared_for(null), 'rang inconnu : refusé');
-- La RLS filtre silencieusement les UPDATE non autorisés : on vérifie que rien n'a changé.
update public.confidentiality_levels set label = 'X' where rank = 1;
select is((select label from public.confidentiality_levels where rank = 1), 'Interne',
  'agent : niveau inchangé après tentative');
reset role;

select pg_temp.login('inactif@ccaimag.test');
select is(private.my_clearance(), 0::smallint, 'compte désactivé : habilitation 0');
reset role;

-- ------------------------------------------------------- portées par service
select pg_temp.login('agent.formalites@ccaimag.test');
select ok(private.has_permission_in('documents.read', pg_temp.dept('FORM')), 'agent : lit dans son service');
select ok(not private.has_permission_in('documents.read', pg_temp.dept('COUR')), 'agent : ne lit pas dans un autre service');
select ok(not private.has_permission_in('documents.read', null), 'agent : service inconnu refusé');
select ok(not private.has_permission_in('admin.users', pg_temp.dept('FORM')), 'agent : pas de droit d''administration');
reset role;

select pg_temp.login('dg@ccaimag.test');
select ok(private.has_permission_in('documents.read', pg_temp.dept('COUR')), 'DG : lit dans tous les services');
reset role;

select pg_temp.login('courrier@ccaimag.test');
select ok(not private.has_permission_in('mail.incoming.read', pg_temp.dept('COUR')),
  'courrier : portée « own » ne couvre pas tout le service');
select ok(private.can_on('mail.incoming.read', pg_temp.dept('COUR'), (select id from ids where email = 'courrier@ccaimag.test')),
  'courrier : voit ce dont il est responsable');
select ok(not private.can_on('mail.incoming.read', pg_temp.dept('COUR'), (select id from ids where email = 'dg@ccaimag.test')),
  'courrier : ne voit pas ce dont un autre est responsable');
select ok(private.has_permission_in('mail.incoming.register', pg_temp.dept('FORM')),
  'courrier : enregistre pour tous les services');
reset role;

select pg_temp.login('inactif@ccaimag.test');
select ok(not private.can_on('documents.read', pg_temp.dept('FORM'), (select id from ids where email = 'inactif@ccaimag.test')),
  'compte désactivé : aucun droit, même sur ses propres dossiers');
reset role;

-- ---------------------------------------------------------- journal d'audit
select pg_temp.login('admin@ccaimag.test');
insert into public.user_roles (user_id, role_id, department_id, granted_by)
  select (select id from ids where email = 'referent@ccaimag.test'), r.id, null,
    (select id from ids where email = 'admin@ccaimag.test')
  from public.roles r where r.code = 'agent_courrier';
select ok(exists (
  select 1 from public.audit_logs
  where action = 'user_roles.insert'
    and actor_id = (select id from ids where email = 'admin@ccaimag.test')
    and after ->> 'user_id' = (select id::text from ids where email = 'referent@ccaimag.test')),
  'audit : attribution de rôle journalisée avec son auteur');
select ok((select count(*) from public.audit_logs) > 0, 'admin : lit le journal');
select throws_ok($$insert into public.audit_logs (action) values ('faux.evenement')$$,
  '42501', null, 'admin : ne peut pas écrire dans le journal');
reset role;

select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.audit_logs), 0, 'agent : ne lit pas le journal');
select throws_ok($$insert into public.audit_logs (action) values ('faux.evenement')$$,
  '42501', null, 'agent : ne peut pas écrire dans le journal');
reset role;

-- Même le propriétaire de la base ne peut ni modifier ni effacer.
select throws_ok($$update public.audit_logs set action = 'efface'$$, '42501', null, 'journal : modification refusée');
select throws_ok($$delete from public.audit_logs$$, '42501', null, 'journal : suppression refusée');
select throws_ok($$truncate public.audit_logs$$, '42501', null, 'journal : vidage refusé');

-- Connexion et changement de mot de passe (déclencheurs du service Auth)
update auth.users set last_sign_in_at = now() + interval '1 minute' where email = 'chef.formalites@ccaimag.test';
update auth.users set encrypted_password = 'x' where email = 'chef.formalites@ccaimag.test';
select is(
  (select count(*)::int from public.audit_logs
   where actor_id = (select id from ids where email = 'chef.formalites@ccaimag.test')
     and action in ('auth.sign_in', 'auth.password_changed')
     and occurred_at >= now()),
  2, 'audit : connexion et changement de mot de passe journalisés');
select ok(not exists (select 1 from public.audit_logs where after::text like '%encrypted_password%'),
  'audit : aucune empreinte de mot de passe dans le journal');

-- --------------------------------------------------------------- numérotation
select is(private.next_reference_at('CE', '2027-03-01'::timestamptz), 'CE-2027-000001', 'numéro : premier de l''année');
select is(private.next_reference_at('CE', '2027-03-01'::timestamptz), 'CE-2027-000002', 'numéro : suivant sans collision');
select is(private.next_reference_at('CE', '2028-01-02'::timestamptz), 'CE-2028-000001', 'numéro : remise à zéro annuelle');
update private.numbering_counters set last_value = 999999 where series_code = 'CE' and year = 2028;
select throws_ok($$select private.next_reference_at('CE', '2028-06-01')$$, '22003', null, 'numéro : capacité dépassée refusée (pas de doublon)');

select pg_temp.login('courrier@ccaimag.test');
select ok(private.next_reference('CS') ~ '^CS-[0-9]{4}-[0-9]{6}$', 'numéro : format CS-ANNÉE-NNNNNN');
select throws_ok($$select private.next_reference_at('CS', '1999-01-01')$$, '42501', null, 'numéro antidaté : refusé aux agents');
select throws_ok($$select private.next_reference('ZZ')$$, '22023', null, 'numéro : série inconnue refusée');
select throws_ok($$select * from private.numbering_counters$$, '42501', null, 'compteurs : inaccessibles directement');
reset role;

select pg_temp.login('inactif@ccaimag.test');
select throws_ok($$select private.next_reference('CE')$$, '42501', null, 'numéro : refusé à un compte désactivé');
reset role;

-- --------------------------------------------- référentiels figés (relecture sécurité)
select pg_temp.login('admin@ccaimag.test');
select throws_ok($$update public.confidentiality_levels set rank = 9 where rank = 1$$, '42501', null,
  'admin : ne peut pas renuméroter un niveau (habilitations figées)');
select throws_ok($$update public.numbering_series set padding = 3 where code = 'CE'$$, '42501', null,
  'admin : ne peut pas raccourcir une série en service');
reset role;
set local role service_role;
select throws_ok($$insert into public.audit_logs (occurred_at, action) values ('2026-01-01', 'user_roles.delete')$$,
  '42501', null, 'clé secrète : aucune écriture directe dans le journal');
select throws_ok($$select public.log_app_event('user_roles.delete')$$, '22023', null,
  'clé secrète : action hors liste refusée');
select lives_ok($$select public.log_app_event('auth.sign_out')$$, 'clé secrète : événement autorisé accepté');
reset role;

-- ------------------------------------------------------ double authentification
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  select gen_random_uuid(), id, 'Test', 'totp', 'verified', now(), now(), 'X'
  from ids where email = 'chef.formalites@ccaimag.test';

-- Session au niveau aal1 (mot de passe seul) : aucun droit.
select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from ids where email = 'chef.formalites@ccaimag.test'),
  'role', 'authenticated', 'aal', 'aal1')::text, true);
set local role authenticated;
select is((select count(*)::int from public.profiles), 0, 'MFA activée, session aal1 : aucun profil visible');
select ok(not private.has_permission_in('documents.read', pg_temp.dept('FORM')), 'MFA activée, session aal1 : aucun droit');
select is(private.my_clearance(), 0::smallint, 'MFA activée, session aal1 : habilitation 0');
reset role;

-- Après saisie du code (aal2) : droits normaux.
select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from ids where email = 'chef.formalites@ccaimag.test'),
  'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select ok((select count(*)::int from public.profiles) > 0, 'MFA activée, session aal2 : profils visibles');
select ok(private.has_permission_in('documents.read', pg_temp.dept('FORM')), 'MFA activée, session aal2 : droits rétablis');
reset role;

delete from auth.mfa_factors where user_id = (select id from ids where email = 'chef.formalites@ccaimag.test');
select ok(exists (select 1 from public.audit_logs where action = 'auth.mfa_disabled'), 'audit : retrait de la double authentification journalisé');

select * from finish();
rollback;
