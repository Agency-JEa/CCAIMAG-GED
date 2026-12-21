-- Tests de la relecture de sécurité de la phase 5 (migration 20261219000200).
-- Lancer : npx supabase test db
begin;
select plan(16);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
create temp table docs (name text primary key, id uuid) on commit drop;
grant select on ids to authenticated, anon, service_role;
grant select, insert on docs to authenticated, service_role;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.uid(p_email text) returns uuid language sql as $$
  select id from ids where email = p_email $$;
create or replace function pg_temp.cat(p_code text) returns uuid language sql as $$
  select id from public.document_categories where code = p_code $$;
create or replace function pg_temp.typ(p_code text) returns uuid language sql as $$
  select id from public.document_types where code = p_code $$;
create or replace function pg_temp.dept(p_code text) returns uuid language sql as $$
  select id from public.departments where code = p_code $$;
create or replace function pg_temp.doc(p_name text) returns uuid language sql as $$
  select id from docs where name = p_name $$;
create or replace function pg_temp.path(p_name text) returns text language sql as $$
  select '2026/130/' || pg_temp.doc(p_name) || '/v-aaaaaaaaaaaa.pdf' $$;
-- Tâche ouverte du dossier (lue par le rôle de test, sans RLS).
create or replace function pg_temp.task(p_name text) returns uuid language sql security definer as $$
  select t.id from public.workflow_tasks t join public.workflow_instances i on i.id = t.instance_id
  where i.document_id = pg_temp.doc(p_name) and t.status = 'open' $$;
create or replace function pg_temp.step(p_name text) returns text language sql security definer as $$
  select s.code from public.workflow_instances i join public.workflow_steps s on s.id = i.current_step_id
  where i.document_id = pg_temp.doc(p_name) $$;
grant execute on function pg_temp.uid(text), pg_temp.cat(text), pg_temp.typ(text), pg_temp.dept(text),
  pg_temp.doc(text), pg_temp.path(text), pg_temp.task(text), pg_temp.step(text) to authenticated, service_role;

-- ------------------------------------------------------------ mise en place : courrier entrant chez un agent
select pg_temp.login('courrier@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, sender_label, recipient_label, document_date)
  values ('Offre de partenariat secrète', pg_temp.typ('courrier'), pg_temp.cat('130'), pg_temp.dept('COUR'),
          'Société Nyanga', 'CCAIMAG', date '2026-12-15')
  returning id)
insert into docs select 'm', id from x;
insert into public.mail_incoming (document_id, received_on, channel, sender_name, priority)
  values (pg_temp.doc('m'), date '2026-12-17', 'post', 'Société Nyanga', 'normal');
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('m'), pg_temp.path('m'), 'offre.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('m'), '{"size": 1200, "mimetype": "application/pdf"}');
reset role;
insert into docs select 'v_m', id from public.document_versions where document_id = pg_temp.doc('m');
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select public.verify_document_version(pg_temp.doc('v_m'), repeat('d', 64), 'application/pdf');
reset role;

select pg_temp.login('dg@ccaimag.test');
select public.workflow_perform(pg_temp.task('m'), 'assign_department', null, jsonb_build_object('department_id', pg_temp.dept('FORM')));
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select public.workflow_perform(pg_temp.task('m'), 'assign_user', null,
  jsonb_build_object('user_id', pg_temp.uid('agent.formalites@ccaimag.test')));
reset role;

-- ------------------------------------------------------------ H1 : l'étape de traitement ne touche ni niveau ni service
select pg_temp.login('agent.formalites@ccaimag.test');
select lives_ok($$update public.documents set description = 'Analyse en cours' where id = pg_temp.doc('m')$$,
  'agent en traitement : corrige la description');
select throws_ok($$update public.documents set confidentiality_rank = 0 where id = pg_temp.doc('m')$$, '42501', null,
  'agent en traitement : ne baisse pas le niveau de confidentialité');
select throws_ok($$update public.documents set department_id = pg_temp.dept('RH') where id = pg_temp.doc('m')$$, '42501', null,
  'agent en traitement : ne déplace pas le dossier vers un autre service');
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select throws_ok($$update public.documents set department_id = pg_temp.dept('COUR') where id = pg_temp.doc('m')$$, '42501', null,
  'chef de service : le service ne change que par le circuit');
reset role;

-- ------------------------------------------------------------ H2 : l'auteur ne retouche plus le courrier parti en circuit
select pg_temp.login('courrier@ccaimag.test');
update public.documents set title = 'Titre modifié' where id = pg_temp.doc('m');
update public.mail_incoming set sender_name = 'Autre expéditeur', priority = 'urgent' where document_id = pg_temp.doc('m');
select ok(not private.can_edit_document(pg_temp.doc('m')), 'bureau du courrier : ne modifie plus un courrier en circuit');
select ok(not private.can_add_version(pg_temp.doc('m')), 'bureau du courrier : ne remplace pas le fichier');
reset role;
select is((select title from public.documents where id = pg_temp.doc('m')), 'Offre de partenariat secrète', 'intitulé inchangé');
select is((select sender_name || '/' || priority from public.mail_incoming where document_id = pg_temp.doc('m')),
  'Société Nyanga/normal', 'expéditeur et priorité inchangés');

select pg_temp.login('agent.formalites@ccaimag.test');
select public.workflow_perform(pg_temp.task('m'), 'submit');
select ok(not private.can_add_version(pg_temp.doc('m')), 'au visa : plus aucun fichier ne change, même pour l''agent');
select ok(not private.has_edit_task(pg_temp.doc('m')), 'au visa : l''agent ne modifie plus');
reset role;

-- ------------------------------------------------------------ M2 : notifications et habilitation
update public.documents set confidentiality_rank = 3 where id = pg_temp.doc('m');
select is((select count(*)::int from public.notifications n join public.profiles p on p.id = n.user_id
           where n.document_id = pg_temp.doc('m') and p.clearance_rank < 3
             and (n.title like '%secrète%' or n.body is not null)), 0,
  'relèvement du niveau : intitulé effacé des notifications des non-habilités');
select pg_temp.login('chef.formalites@ccaimag.test');
select public.workflow_perform(pg_temp.task('m'), 'approve', 'Réponse envoyée au partenaire secret.');
reset role;
select is((select count(*)::int from public.notifications where user_id = pg_temp.uid('courrier@ccaimag.test')
           and document_id = pg_temp.doc('m') and kind <> 'task'
           and (title like '%secrète%' or body like '%secret%')), 0,
  'fin du circuit : l''initiateur non habilité ne reçoit ni intitulé ni motif');
select ok(exists (select 1 from public.notifications where user_id = pg_temp.uid('courrier@ccaimag.test')
           and document_id = pg_temp.doc('m') and title like 'Dossier CE-%'), 'il reçoit seulement le numéro');

-- ------------------------------------------------------------ M1 : l'accès par le circuit cesse avec le rôle
update public.documents set confidentiality_rank = 1 where id = pg_temp.doc('m');
select pg_temp.login('agent.formalites@ccaimag.test');
select ok(private.has_workflow_access(pg_temp.doc('m')), 'agent ayant traité : garde l''accès au dossier');
reset role;
delete from public.user_roles where user_id = pg_temp.uid('agent.formalites@ccaimag.test');
select pg_temp.login('agent.formalites@ccaimag.test');
select ok(not private.has_workflow_access(pg_temp.doc('m')), 'agent sans rôle : perd l''accès donné par le circuit');
reset role;

-- ------------------------------------------------------------ L1
select throws_ok($$set local role authenticated; select private.add_working_days(now(), 100000)$$, '42501', null,
  'calcul des jours ouvrés : réservé au moteur');

select * from finish();
rollback;
