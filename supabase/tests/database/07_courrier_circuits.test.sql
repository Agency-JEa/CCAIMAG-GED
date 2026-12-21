-- Tests phase 5 : courrier entrant et sortant, moteur de circuits, tâches, notifications.
-- Lancer : npx supabase test db
begin;
select plan(51);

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

-- ------------------------------------------------------------ jours ouvrés
select is(private.add_working_days('2026-12-18 10:00+01', 1), '2026-12-21 17:00+01'::timestamptz,
  'échéance : le week-end ne compte pas');
select is(private.add_working_days('2026-12-24 10:00+01', 1), '2026-12-28 17:00+01'::timestamptz,
  'échéance : Noël (férié) et le week-end ne comptent pas');

-- ------------------------------------------------------------ enregistrement du courrier entrant
select pg_temp.login('courrier@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, sender_label, recipient_label, document_date)
  values ('Demande de partenariat', pg_temp.typ('courrier'), pg_temp.cat('130'), pg_temp.dept('COUR'),
          'Société Ogooué Bois', 'CCAIMAG', date '2026-12-15')
  returning id)
insert into docs select 'entrant', id from x;
select lives_ok($$insert into public.mail_incoming (document_id, received_on, channel, sender_name, priority, sender_reference)
  values (pg_temp.doc('entrant'), date '2026-12-17', 'post', 'Société Ogooué Bois', 'urgent', 'OB/2026/44')$$,
  'agent du courrier : enregistre le courrier entrant sur son brouillon');
select is((select reference from public.mail_incoming where document_id = pg_temp.doc('entrant')), null,
  'numéro du courrier : pas avant l''enregistrement du fichier');
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('entrant'), pg_temp.path('entrant'), 'demande.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('entrant'), '{"size": 1200, "mimetype": "application/pdf"}');
reset role;

select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.mail_incoming (document_id, sender_name) values (pg_temp.doc('entrant'), 'Intrus')$$,
  '42501', null, 'agent de service : n''enregistre pas de courrier entrant');
reset role;

insert into docs select 'v_entrant', id from public.document_versions where document_id = pg_temp.doc('entrant');
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select public.verify_document_version(pg_temp.doc('v_entrant'), repeat('c', 64), 'application/pdf');
reset role;

select matches((select reference from public.mail_incoming where document_id = pg_temp.doc('entrant')), '^CE-2026-[0-9]{6}$',
  'courrier entrant : numéro CE attribué à l''enregistrement');
select is(pg_temp.step('entrant'), 'direction', 'circuit démarré : annotation par la Direction générale');
select is((select status from public.documents where id = pg_temp.doc('entrant')), 'in_progress', 'document : en cours');
select is((select count(*)::int from public.notifications where user_id = pg_temp.uid('dg@ccaimag.test')
           and document_id = pg_temp.doc('entrant') and kind = 'task'), 1, 'Direction générale : notifiée');

-- ------------------------------------------------------------ Direction générale
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.documents where id = pg_temp.doc('entrant')), 0,
  'agent de service : ne voit pas un courrier qui n''est pas encore chez lui');
select throws_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'assign_department', null,
  jsonb_build_object('department_id', pg_temp.dept('FORM')))$$, '42501', null, 'agent de service : n''agit pas sur la tâche de la DG');
reset role;

select pg_temp.login('dg@ccaimag.test');
select is((select count(*)::int from public.my_tasks() where document_id = pg_temp.doc('entrant')), 1, 'DG : tâche dans sa boîte');
select is((select array_agg(action order by sort_order) from public.workflow_available_actions(pg_temp.task('entrant'))),
  array['assign_department', 'close', 'take', 'instruct', 'comment'], 'DG : actions proposées');
select throws_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'close')$$, '23502', null,
  'classer sans suite : motif obligatoire');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'instruct', 'Préparer une réponse favorable.')$$,
  'DG : annote le courrier');
select throws_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'assign_department', null,
  jsonb_build_object('department_id', pg_temp.dept('RH')))$$, '42501', null,
  'affectation refusée : personne pour répartir le dossier dans ce service');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'assign_department', null,
  jsonb_build_object('department_id', pg_temp.dept('FORM')))$$, 'DG : affecte au service des formalités');
reset role;
select is(pg_temp.step('entrant'), 'service', 'dossier chez le chef de service');
select is((select department_id from public.documents where id = pg_temp.doc('entrant')), pg_temp.dept('FORM'),
  'document : rattaché au service affecté');

-- ------------------------------------------------------------ chef de service
-- Le dossier devient confidentiel : l'agent habilité au niveau 2 ne peut plus le recevoir.
update public.documents set confidentiality_rank = 3 where id = pg_temp.doc('entrant');
select pg_temp.login('chef.formalites@ccaimag.test');
select is((select jsonb_array_length(public.workflow_choices(pg_temp.task('entrant')) -> 'agents')), 1,
  'choix des agents : seuls les habilités au niveau du document');
select throws_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'assign_user', null,
  jsonb_build_object('user_id', pg_temp.uid('agent.formalites@ccaimag.test')))$$, '42501', null,
  'affectation refusée : agent non habilité au niveau du document');
reset role;
update public.documents set confidentiality_rank = 1 where id = pg_temp.doc('entrant');

select pg_temp.login('chef.formalites@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'assign_user', null,
  jsonb_build_object('user_id', pg_temp.uid('agent.formalites@ccaimag.test')))$$, 'chef : confie le dossier à un agent');
reset role;

-- ------------------------------------------------------------ traitement, visa, retour
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.my_tasks() where document_id = pg_temp.doc('entrant') and assigned_to_me), 1,
  'agent : le dossier est dans sa boîte, à son nom');
select ok(private.can_add_version(pg_temp.doc('entrant')), 'agent en traitement : peut joindre une version');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'submit')$$, 'agent : soumet au visa');
reset role;
select is(pg_temp.step('entrant'), 'visa', 'dossier au visa');
select is((select status from public.documents where id = pg_temp.doc('entrant')), 'pending_validation', 'document : en attente de validation');

select pg_temp.login('chef.formalites@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'request_changes')$$, '23502', null,
  'demande de correction : motif obligatoire');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'request_changes', 'Citer la référence de leur lettre.')$$,
  'chef : demande une correction');
reset role;
select is((select assigned_user_id from public.workflow_tasks where id = pg_temp.task('entrant')),
  pg_temp.uid('agent.formalites@ccaimag.test'), 'retour : au même agent');
select is((select kind from public.notifications where user_id = pg_temp.uid('agent.formalites@ccaimag.test')
           and document_id = pg_temp.doc('entrant') order by created_at desc, kind limit 1), 'returned',
  'retour : notification avec le motif');

-- ------------------------------------------------------------ courrier sortant en réponse
select pg_temp.login('agent.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, sender_label, recipient_label, document_date)
  values ('Réponse à la demande de partenariat', pg_temp.typ('courrier'), pg_temp.cat('130'), pg_temp.dept('FORM'),
          'CCAIMAG', 'Société Ogooué Bois', date '2026-12-18')
  returning id)
insert into docs select 'sortant', id from x;
select lives_ok($$insert into public.mail_outgoing (document_id, in_reply_to, recipient_name, recipient_email)
  values (pg_temp.doc('sortant'), pg_temp.doc('entrant'), 'Société Ogooué Bois', 'contact@ogooue-bois.test')$$,
  'agent : prépare le courrier sortant en réponse');
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('sortant'), pg_temp.path('sortant'), 'reponse.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('sortant'), '{"size": 1500, "mimetype": "application/pdf"}');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'submit')$$, 'agent : soumet de nouveau au visa');
reset role;
insert into docs select 'v_sortant', id from public.document_versions where document_id = pg_temp.doc('sortant');
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select public.verify_document_version(pg_temp.doc('v_sortant'), repeat('d', 64), 'application/pdf');
reset role;
select matches((select reference from public.mail_outgoing where document_id = pg_temp.doc('sortant')), '^CS-2026-[0-9]{6}$',
  'courrier sortant : numéro CS');
select is((select count(*)::int from public.document_relations where from_document_id = pg_temp.doc('sortant')
           and to_document_id = pg_temp.doc('entrant') and relation = 'reply_to'), 1, 'réponse liée au courrier entrant');
select is(pg_temp.step('sortant'), 'redaction', 'courrier sortant : en rédaction chez son auteur');

select pg_temp.login('chef.formalites@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('entrant'), 'approve')$$, 'chef : vise et clôt le courrier entrant');
reset role;
select is((select status from public.workflow_instances where document_id = pg_temp.doc('entrant')), 'completed', 'circuit entrant terminé');
select is((select status from public.documents where id = pg_temp.doc('entrant')), 'closed', 'courrier entrant : clos');
select is((select count(*)::int from public.notifications where user_id = pg_temp.uid('courrier@ccaimag.test')
           and document_id = pg_temp.doc('entrant') and kind = 'completed'), 1, 'auteur de l''enregistrement : prévenu de la clôture');

select pg_temp.login('agent.formalites@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('sortant'), 'submit')$$, 'agent : soumet sa réponse au visa');
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('sortant'), 'approve')$$, 'chef : vise la réponse');
reset role;
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('sortant'), 'approve')$$, 'DG : signe');
reset role;
select is((select signed_by from public.mail_outgoing where document_id = pg_temp.doc('sortant')), pg_temp.uid('dg@ccaimag.test'),
  'signature : signataire enregistré');

select pg_temp.login('courrier@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('sortant'), 'record_sending', null, '{"sent_on": "2026-12-18"}')$$,
  '22023', null, 'envoi : mode d''envoi obligatoire');
select lives_ok($$select public.workflow_perform(pg_temp.task('sortant'), 'record_sending', null,
  '{"sent_on": "2026-12-18", "channel": "email"}')$$, 'bureau du courrier : enregistre l''envoi');
reset role;
select is((select sent_channel from public.mail_outgoing where document_id = pg_temp.doc('sortant')), 'email', 'envoi enregistré');

-- ------------------------------------------------------------ protections
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.workflow_tasks (instance_id, step_id, assigned_user_id)
  select instance_id, step_id, (select auth.uid()) from public.workflow_tasks limit 1$$, '42501', null,
  'aucune tâche créée directement par l''API');
select throws_ok($$update public.notifications set title = 'Modifié' where user_id = (select auth.uid())$$, '42501', null,
  'notification : seule la date de lecture se modifie');
select ok(public.mark_notifications_read() > 0, 'notifications : tout marquer comme lu');
select is((select count(*)::int from public.notifications where user_id <> (select auth.uid())), 0,
  'notifications : chacun ne lit que les siennes');
reset role;

select * from finish();
rollback;
