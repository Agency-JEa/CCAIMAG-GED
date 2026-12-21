-- Tests phase 8 : corrections de la relecture de sécurité (conservation).
-- Lancer : npx supabase test db
begin;
select plan(12);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon, service_role;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.uid(p_email text) returns uuid language sql as $$ select id from ids where email = p_email $$;
create temp table docs on commit drop as
  select d.registration_number as num, d.id from public.documents d where d.registration_number is not null;
grant select on docs to authenticated, service_role;
create or replace function pg_temp.doc(p_num text) returns uuid language sql as $$
  select id from docs where num = 'CCAIMAG-2026-' || p_num $$;
grant execute on function pg_temp.doc(text) to authenticated, service_role;
create or replace function pg_temp.review(p_num text) returns public.retention_reviews language sql security definer as $$
  select * from public.retention_reviews where document_id = (select id from docs where num = 'CCAIMAG-2026-' || p_num)
  order by opened_at desc limit 1 $$;
grant execute on function pg_temp.review(text) to authenticated;

-- Point de départ connu : revues de test sur 000005 (validée deux fois) et 000006 (une validation).
reset role;
delete from public.retention_reviews where document_id in (pg_temp.doc('000005'), pg_temp.doc('000006'));
insert into public.retention_reviews (document_id, due_on, disposition, status, first_approver, first_approved_at,
  second_approver, second_approved_at)
values (pg_temp.doc('000005'), current_date, 'destroy', 'approved', pg_temp.uid('referent@ccaimag.test'), now(),
        pg_temp.uid('dg@ccaimag.test'), now()),
       (pg_temp.doc('000006'), current_date, 'destroy', 'approved_once', pg_temp.uid('referent@ccaimag.test'), now(),
        null, null);

-- ------------------------------------------------------------ 1. gel et élimination engagée
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$insert into public.legal_holds (document_id, reason) values (pg_temp.doc('000006'), 'Contentieux ouvert')$$,
  'gel posé sur un document en cours de validation');
select is((pg_temp.review('000006')).status, 'open', 'le gel annule les validations déjà données');
select is((pg_temp.review('000006')).first_approver, null, 'première validation effacée');

select pg_temp.login('referent@ccaimag.test');
select ok((select count(*) from public.destruction_targets((pg_temp.review('000005')).id)) > 0,
  'élimination engagée : fichiers renvoyés');
select isnt((pg_temp.review('000005')).destruction_started_at, null, 'élimination réservée');
select pg_temp.login('dg@ccaimag.test');
select throws_ok($$insert into public.legal_holds (document_id, reason) values (pg_temp.doc('000005'), 'Trop tard')$$,
  '23514', null, 'gel refusé une fois l''élimination engagée');

-- ------------------------------------------------------------ 2. qui lève le gel d'un autre ne valide pas
select pg_temp.login('referent@ccaimag.test');
select lives_ok($$update public.legal_holds set release_reason = 'Contentieux clos'
  where document_id = pg_temp.doc('000006') and released_at is null$$, 'le référent lève le gel posé par la Direction');
select throws_ok($$select public.decide_retention_review((pg_temp.review('000006')).id, 'approve')$$,
  '23514', null, 'qui a levé le gel d''un autre ne valide pas l''élimination');
select pg_temp.login('dg@ccaimag.test');
select is(public.decide_retention_review((pg_temp.review('000006')).id, 'approve'), 'approved_once',
  'la personne qui avait gelé peut valider');

-- ------------------------------------------------------------ 3. texte effacé
reset role;
update public.document_texts set status = 'destroyed', content = null
  where document_id = pg_temp.doc('000007');
set local role service_role;
select throws_ok($$update public.document_texts set status = 'done', content = 'réécrit' where document_id = pg_temp.doc('000007')$$,
  '23514', null, 'le texte d''un fichier éliminé ne se réécrit pas');
reset role;

-- ------------------------------------------------------------ 4 et 7. droits
select is(has_function_privilege('anon', 'public.confirm_destruction(uuid)', 'execute'), false,
  'confirm_destruction : pas pour les visiteurs');
select is(has_table_privilege('service_role', 'public.archive_events', 'truncate'), false,
  'registre : pas de TRUNCATE pour la clé de service');

select * from finish();
rollback;
