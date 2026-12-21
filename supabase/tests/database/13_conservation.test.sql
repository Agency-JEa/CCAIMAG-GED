-- Tests phase 8 : règles de conservation, gel, revue à double validation, élimination,
-- versement aux archives, texte extrait et recherche.
-- Lancer : npx supabase test db
begin;
select plan(35);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon, service_role;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create temp table docs on commit drop as
  select d.registration_number as num, d.id, d.current_version_id from public.documents d where d.registration_number is not null;
grant select on docs to authenticated;
create or replace function pg_temp.doc(p_num text) returns uuid language sql as $$
  select id from docs where num = 'CCAIMAG-2026-' || p_num $$;
grant execute on function pg_temp.doc(text) to authenticated;
create or replace function pg_temp.review(p_num text) returns uuid language sql security definer as $$
  select id from public.retention_reviews where document_id = (select id from docs where num = 'CCAIMAG-2026-' || p_num)
  order by opened_at desc limit 1 $$;
grant execute on function pg_temp.review(text) to authenticated;
create or replace function pg_temp.hold(p_num text) returns uuid language sql security definer as $$
  select id from public.legal_holds where document_id = (select id from docs where num = 'CCAIMAG-2026-' || p_num)
  and released_at is null $$;
grant execute on function pg_temp.hold(text) to authenticated;
create or replace function pg_temp.status(p_num text) returns text language sql security definer as $$
  select status from public.documents where id = (select id from docs where num = 'CCAIMAG-2026-' || p_num) $$;
grant execute on function pg_temp.status(text) to authenticated;

-- ------------------------------------------------------------ règles
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.retention_rules (type_id, duration_years, start_event, disposition)
  values ((select id from public.document_types where code = 'note'), 0, 'registration', 'destroy')$$,
  '42501', null, 'règle : un agent ne fixe pas la conservation');
select pg_temp.login('referent@ccaimag.test');
select lives_ok($$insert into public.retention_rules (type_id, duration_years, start_event, disposition, notes)
  values ((select id from public.document_types where code = 'note'), 0, 'registration', 'destroy', 'Test')$$,
  'règle : le référent documentaire crée une règle par type');
select is((select disposition from public.document_retention(pg_temp.doc('000003'))), 'destroy',
  'règle de type prioritaire sur la catégorie');
select is((select due_on from public.document_retention(pg_temp.doc('000003'))),
  (select (registered_at at time zone 'Africa/Libreville')::date from public.documents where id = pg_temp.doc('000003')),
  'échéance calculée depuis l''enregistrement');
select throws_ok($$update public.retention_rules set type_id = null, category_id = (select id from public.document_categories where code = '100')
  where notes = 'Test'$$, '42501', null, 'règle : la cible ne change pas');

-- ------------------------------------------------------------ gel
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.legal_holds (document_id, reason) values (pg_temp.doc('000006'), 'Litige en cours')$$,
  '42501', null, 'gel : un agent ne gèle pas');
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$insert into public.legal_holds (document_id, reason) values (pg_temp.doc('000003'), 'Contentieux avec un ressortissant')$$,
  'gel : la Direction générale gèle un document');
select pg_temp.login('referent@ccaimag.test');
select is(public.open_due_reviews() >= 0, true, 'ouverture des revues à la demande');
select is(pg_temp.review('000003'), null, 'gel : aucune revue ouverte sur un document gelé');
select pg_temp.login('dg@ccaimag.test');
select throws_ok($$update public.legal_holds set release_reason = '' where id = pg_temp.hold('000003')$$,
  '23514', null, 'gel : levée motivée');
select lives_ok($$update public.legal_holds set release_reason = 'Affaire classée' where id = pg_temp.hold('000003')$$,
  'gel : levée avec motif');

-- ------------------------------------------------------------ revue
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.open_due_reviews()$$, '42501', null, 'revue : un agent n''ouvre pas les revues');
select pg_temp.login('referent@ccaimag.test');
select is(public.open_due_reviews() >= 1, true, 'revue ouverte à l''échéance');
select isnt(pg_temp.review('000003'), null, 'revue du document arrivé à échéance');
select is((select count(*) from public.notifications where kind = 'retention'
  and user_id = (select id from ids where email = 'referent@ccaimag.test')) >= 1, true, 'revue : décideurs prévenus');
select throws_ok($$select public.decide_retention_review(pg_temp.review('000003'), 'keep', null)$$,
  '23514', null, 'revue : conservation motivée');
select throws_ok($$select public.decide_retention_review(pg_temp.review('000003'), 'postpone', 'Attendre la fin de l''audit', current_date - 1)$$,
  '23514', null, 'revue : report à une date future');
select is(public.decide_retention_review(pg_temp.review('000003'), 'approve', 'Délai écoulé'), 'approved_once',
  'revue : première validation');
select throws_ok($$select public.decide_retention_review(pg_temp.review('000003'), 'approve', null)$$,
  '23514', null, 'revue : la seconde validation revient à une autre personne');
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.decide_retention_review(pg_temp.review('000003'), 'approve', null)$$,
  '42501', null, 'revue : un agent ne valide pas');
select pg_temp.login('dg@ccaimag.test');
insert into public.legal_holds (document_id, reason) values (pg_temp.doc('000003'), 'Nouvelle réclamation');
select throws_ok($$select public.decide_retention_review(pg_temp.review('000003'), 'approve', null)$$,
  '23514', null, 'revue : pas de validation sur un document gelé');
update public.legal_holds set release_reason = 'Réclamation retirée' where id = pg_temp.hold('000003');
-- Le gel a annulé la première validation : deux nouvelles validations sont nécessaires.
select pg_temp.login('referent@ccaimag.test');
select is(public.decide_retention_review(pg_temp.review('000003'), 'approve', 'Délai écoulé'), 'approved_once',
  'revue : après le gel, tout recommence');
select pg_temp.login('dg@ccaimag.test');
select is(public.decide_retention_review(pg_temp.review('000003'), 'approve', null), 'approved', 'revue : seconde validation');

-- ------------------------------------------------------------ élimination
select is((select count(*) from public.destruction_targets(pg_temp.review('000003'))), 1::bigint,
  'élimination : fichiers à effacer');
select throws_ok($$select public.confirm_destruction(pg_temp.review('000003'))$$,
  '23514', null, 'élimination : constat refusé tant que le fichier existe');
reset role;
set local storage.allow_delete_query = 'true';
delete from storage.objects o using public.document_versions v
  where v.storage_path = o.name and o.bucket_id = 'documents' and v.document_id = pg_temp.doc('000003');
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$select public.confirm_destruction(pg_temp.review('000003'))$$, 'élimination constatée');
select is(pg_temp.status('000003'), 'destroyed', 'la fiche reste, marquée éliminée');
select is(private.can_read_document_file(pg_temp.doc('000003')), false, 'fichier éliminé : plus de lecture');
select is((select count(*) from public.archive_events where document_id = pg_temp.doc('000003') and event = 'destroyed'),
  1::bigint, 'registre des éliminations');

-- ------------------------------------------------------------ versement aux archives
-- Point de départ connu, quel que soit l'état laissé par des essais à l'écran : 000004 clos.
reset role;
delete from public.archive_records where document_id = pg_temp.doc('000004');
update public.documents set status = 'closed' where id = pg_temp.doc('000004');
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.archive_documents(array[pg_temp.doc('000005')], null)$$,
  '42501', null, 'versement : réservé à la gestion des archives');
select pg_temp.login('referent@ccaimag.test');
select is(public.archive_documents(array[pg_temp.doc('000004')], 'Salle 2, boîte 14'), 1, 'versement d''un courrier clos');
select is(pg_temp.status('000004'), 'archived', 'document archivé');
select throws_ok($$select public.archive_documents(array[pg_temp.doc('000009')], null)$$,
  '23514', null, 'versement : jamais un dossier en cours');

-- ------------------------------------------------------------ texte extrait et recherche
reset role;
update public.document_texts set status = 'done', method = 'pdftotext', content = 'Contrat de palmiers exotiques'
  where version_id = (select current_version_id from docs where num = 'CCAIMAG-2026-000006');
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*) from public.search_documents('palmiers')), 1::bigint,
  'recherche dans le texte du fichier');
select pg_temp.login('referent@ccaimag.test');
select is((select count(*) from public.search_documents('palmiers')), 0::bigint,
  'texte du fichier introuvable pour qui ne lit que les métadonnées');

select * from finish();
rollback;
