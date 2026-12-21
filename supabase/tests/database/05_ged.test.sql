-- Tests phase 4 : gestion documentaire (droits par profil, habilitation, dépôt, contrôle, journal).
-- Lancer : npx supabase test db
begin;
select plan(44);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
create temp table docs (name text primary key, id uuid) on commit drop;
grant select on ids to authenticated, anon, service_role;
grant select, insert on docs to authenticated, service_role;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.cat(p_code text) returns uuid language sql as $$
  select id from public.document_categories where code = p_code $$;
create or replace function pg_temp.typ(p_code text) returns uuid language sql as $$
  select id from public.document_types where code = p_code $$;
create or replace function pg_temp.dept(p_code text) returns uuid language sql as $$
  select id from public.departments where code = p_code $$;
create or replace function pg_temp.doc(p_name text) returns uuid language sql as $$
  select id from docs where name = p_name $$;
create or replace function pg_temp.path(p_name text, p_tag text) returns text language sql as $$
  select '2026/330/' || pg_temp.doc(p_name) || '/v-' || p_tag || '.pdf' $$;
grant execute on function pg_temp.cat(text), pg_temp.typ(text), pg_temp.dept(text), pg_temp.doc(text),
  pg_temp.path(text, text) to authenticated, service_role;

-- Fichier « déposé » dans le stockage (le serveur de stockage n'est pas sollicité par les tests).
create or replace function pg_temp.stored(p_path text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('documents', p_path, '{"size": 1200, "mimetype": "application/pdf"}'::jsonb);
$$;

-- ------------------------------------------------------------ plan de classement
select is((select count(*)::int from public.document_categories where created_at = (select min(created_at) from public.document_categories)), 38, 'plan de classement : 9 catégories et 29 sous-catégories livrées par la migration');
select is((select count(*)::int from public.document_categories where parent_id is null), 9, 'neuf catégories principales');

select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.document_categories (code, label) values ('999', 'Intrus')$$, '42501', null,
  'agent de service : ne modifie pas le plan de classement');
reset role;

select pg_temp.login('referent@ccaimag.test');
select lives_ok($$insert into public.document_categories (code, label, parent_id) values ('940', 'Courrier interne', pg_temp.cat('900'))$$,
  'référent documentaire : ajoute une sous-catégorie sans toucher au code');
select throws_ok($$insert into public.document_categories (code, label, parent_id) values ('941', 'Trop profond', pg_temp.cat('940'))$$,
  '23514', null, 'plan de classement : deux niveaux seulement');
reset role;

-- ------------------------------------------------------------ création
select pg_temp.login('chef.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, document_date, confidentiality_rank, keywords)
  values ('Note sur les délais de délivrance', pg_temp.typ('note'), pg_temp.cat('330'), pg_temp.dept('FORM'),
          date '2026-12-10', 1, array['  Délais ', 'délais', 'Formalités'])
  returning id)
insert into docs select 'note', id from x;
select is((select status from public.documents where id = pg_temp.doc('note')), 'draft', 'création : brouillon imposé');
select is((select keywords from public.documents where id = pg_temp.doc('note')), array['délais', 'formalités'],
  'mots-clés : normalisés, sans doublon');
select throws_ok($$insert into public.documents (title, type_id, category_id, department_id, document_date)
  values ('Hors service', pg_temp.typ('note'), pg_temp.cat('810'), pg_temp.dept('FIN'), current_date)$$,
  '42501', null, 'chef de service : n''enregistre pas pour un autre service');
select throws_ok($$insert into public.documents (title, type_id, category_id, department_id)
  values ('Sans émetteur', pg_temp.typ('courrier'), pg_temp.cat('330'), pg_temp.dept('FORM'))$$,
  '23502', null, 'métadonnées obligatoires du type exigées');
select throws_ok($$insert into public.documents (title, type_id, category_id, department_id, document_date)
  values ('Mauvais classement', pg_temp.typ('certificat_origine'), pg_temp.cat('330'), pg_temp.dept('FORM'), current_date)$$,
  '23514', null, 'type incompatible avec la catégorie : refusé');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, confidentiality_rank)
  values ('Rapport confidentiel', pg_temp.typ('rapport'), pg_temp.cat('330'), pg_temp.dept('FORM'), 3)
  returning id)
insert into docs select 'confidentiel', id from x;
reset role;

select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.documents (title, type_id, category_id, department_id, confidentiality_rank)
  values ('Au-dessus de mon habilitation', pg_temp.typ('rapport'), pg_temp.cat('330'), pg_temp.dept('FORM'), 3)$$,
  '42501', null, 'habilitation : pas de document plus confidentiel que la sienne');
select is((select count(*)::int from public.documents where id = pg_temp.doc('note')), 0,
  'brouillon : invisible des collègues');
reset role;

-- ------------------------------------------------------------ dépôt réservé et contrôle
select pg_temp.login('chef.formalites@ccaimag.test');
select throws_ok($$insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('note'), pg_temp.path('confidentiel', 'aaaaaaaaaaaa'), 'note.pdf')$$,
  '23514', null, 'version : chemin d''un autre document refusé');
select lives_ok($$insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('note'), pg_temp.path('note', 'aaaaaaaaaaaa'), 'note.pdf')$$, 'version : réservation du chemin');
select is((select status from public.document_versions where document_id = pg_temp.doc('note')), 'pending',
  'version : en attente de contrôle');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('documents', pg_temp.path('note', 'zzzzzzzzzzzz'))$$,
  '42501', null, 'stockage : dépôt refusé hors chemin réservé');
select lives_ok($$insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('note', 'aaaaaaaaaaaa'), '{"size": 1200, "mimetype": "application/pdf"}')$$,
  'stockage : dépôt au chemin réservé');
select throws_ok($$select public.verify_document_version(gen_random_uuid(), repeat('a', 64), 'application/pdf')$$, '42501', null, 'contrôle : un agent ne valide pas lui-même son fichier');
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('confidentiel'), pg_temp.path('confidentiel', 'bbbbbbbbbbbb'), 'rapport.pdf');
reset role;
select pg_temp.stored(pg_temp.path('confidentiel', 'bbbbbbbbbbbb'));
-- Le rôle serveur n'a aucun droit sur les tables : identifiants préparés avant.
insert into docs select 'v_' || d.name, v.id from docs d join public.document_versions v on v.document_id = d.id;

select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select is(public.verify_document_version(pg_temp.doc('v_note'), repeat('a', 64), 'application/pdf') ->> 'version_number', '1',
  'contrôle par le serveur : version 1');
select public.verify_document_version(pg_temp.doc('v_confidentiel'), repeat('b', 64), 'application/pdf');
reset role;
select matches((select registration_number from public.documents where id = pg_temp.doc('note')), '^CCAIMAG-[0-9]{4}-[0-9]{6}$',
  'numéro d''enregistrement attribué au contrôle');
select is((select status from public.documents where id = pg_temp.doc('note')), 'registered', 'document enregistré');

-- ------------------------------------------------------------ lecture par profil
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.documents where id in (pg_temp.doc('note'), pg_temp.doc('confidentiel'))), 1,
  'agent de service : voit le document de son service, pas le confidentiel');
select is((select count(*)::int from public.search_documents(p_query => 'delais delivrance')), 1,
  'recherche : sans accents, tous les mots');
select ok((select count(*) from public.document_history(pg_temp.doc('note'))) > 0, 'historique visible');
update public.documents set title = 'Modifié par l''agent' where id = pg_temp.doc('note');
select is((select title from public.documents where id = pg_temp.doc('note')), 'Note sur les délais de délivrance',
  'agent de service : ne modifie pas les métadonnées');
reset role;

select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.documents where id = pg_temp.doc('note')), 0, 'agent du courrier : ne lit pas les documents des services');
select is((select count(*)::int from public.document_history(pg_temp.doc('note'))), 0, 'agent du courrier : pas d''historique');
reset role;

select pg_temp.login('referent@ccaimag.test');
select is((select count(*)::int from public.documents where id = pg_temp.doc('note')), 1, 'référent : voit les métadonnées');
select throws_ok($$select * from public.document_file_access((select current_version_id from public.documents where id = pg_temp.doc('note')), 'download')$$,
  '42501', null, 'référent : pas d''accès au fichier');
select is((select count(*)::int from storage.objects where name = pg_temp.path('note', 'aaaaaaaaaaaa')), 0,
  'référent : objet du stockage invisible');
reset role;

select pg_temp.login('dg@ccaimag.test');
select is((select count(*)::int from public.documents where id in (pg_temp.doc('note'), pg_temp.doc('confidentiel'))), 2,
  'direction générale : voit tout, dans la limite de son habilitation');
select is((select original_filename from public.document_file_access((select current_version_id from public.documents where id = pg_temp.doc('confidentiel')), 'preview')),
  'rapport.pdf', 'direction générale : accès au fichier');
select is((select count(*)::int from storage.objects where name = pg_temp.path('confidentiel', 'bbbbbbbbbbbb')), 0,
  'direction générale : pas de lecture directe du stockage, le serveur sert le fichier après contrôle');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'documents.previewed' and resource_id = pg_temp.doc('confidentiel')::text), 1,
  'consultation tracée');

-- ------------------------------------------------------------ modification
select pg_temp.login('chef.formalites@ccaimag.test');
update public.documents set title = 'Note sur les délais (révisée)' where id = pg_temp.doc('note');
select is((select title from public.documents where id = pg_temp.doc('note')), 'Note sur les délais (révisée)', 'chef de service : modifie');
select throws_ok($$update public.documents set registration_number = 'X' where id = pg_temp.doc('note')$$, '42501', null,
  'numéro d''enregistrement : non modifiable');
select throws_ok($$update public.documents set confidentiality_rank = 4 where id = pg_temp.doc('note')$$, '42501', null,
  'habilitation : pas de passage au-dessus de la sienne');
select lives_ok($$insert into public.document_relations (from_document_id, to_document_id, relation)
  values (pg_temp.doc('confidentiel'), pg_temp.doc('note'), 'related')$$, 'lien entre documents');
reset role;

select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.document_relations
           where pg_temp.doc('note') in (from_document_id, to_document_id)), 0, 'lien vers un document non habilité : invisible');
reset role;

-- ------------------------------------------------------------ journal plafonné
select pg_temp.login('admin@ccaimag.test');
select is((select count(*)::int from public.audit_logs where resource_id = pg_temp.doc('confidentiel')::text), 0,
  'journal : un lecteur non habilité ne voit pas les traces d''un document confidentiel');
select ok((select count(*) from public.audit_logs where resource_id = pg_temp.doc('note')::text) > 0,
  'journal : traces d''un document interne visibles');
reset role;

-- ------------------------------------------------------------ portée « own » et brouillon abandonné
select pg_temp.login('courrier@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, sender_label, recipient_label, document_date)
  values ('Courrier pour les finances', pg_temp.typ('courrier'), pg_temp.cat('820'), pg_temp.dept('FIN'),
          'Trésor public', 'CCAIMAG', current_date)
  returning id)
insert into docs select 'courrier', id from x;
select is((select count(*)::int from public.documents where id = pg_temp.doc('courrier')), 1,
  'agent du courrier : enregistre pour un service et voit son dépôt');
select throws_ok($$update public.documents set status = 'registered' where id = pg_temp.doc('courrier')$$, '42501', null,
  'statut : un agent n''enregistre pas sans fichier contrôlé');
update public.documents set status = 'cancelled' where id = pg_temp.doc('courrier');
select is((select status from public.documents where id = pg_temp.doc('courrier')), 'cancelled', 'brouillon abandonné par son auteur');
reset role;

select * from finish();
rollback;
