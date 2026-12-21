-- Tests des corrections de la relecture de sécurité de la GED (migration 20261218000300).
-- Lancer : npx supabase test db
begin;
select plan(13);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
create temp table docs (name text primary key, id uuid) on commit drop;
grant select on ids to authenticated, anon, service_role;
grant select, insert on docs to authenticated, service_role;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.as_server() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role": "service_role"}', true);
  set local role service_role;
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

-- Un brouillon du chef de service avec deux réservations, les deux fichiers « déposés ».
select pg_temp.login('chef.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, document_date, confidentiality_rank)
  values ('Note de revue', pg_temp.typ('note'), pg_temp.cat('330'), pg_temp.dept('FORM'), date '2026-12-10', 1)
  returning id)
insert into docs select 'note', id from x;
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('note'), pg_temp.path('note', 'aaaaaaaaaaaa'), 'a.pdf'),
         (pg_temp.doc('note'), pg_temp.path('note', 'bbbbbbbbbbbb'), 'b.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('note', 'aaaaaaaaaaaa'), '{"size": 1200, "mimetype": "application/pdf"}'),
         ('documents', pg_temp.path('note', 'bbbbbbbbbbbb'), '{"size": 1200, "mimetype": "application/pdf"}');
select is((select count(*)::int from storage.objects where bucket_id = 'documents' and name like '%' || pg_temp.doc('note') || '%'), 2,
  'stockage : l''auteur relit ses propres dépôts en attente');
reset role;
insert into docs select 'v_' || right(split_part(v.storage_path, '/', 4), 5), v.id
  from public.document_versions v where v.document_id = pg_temp.doc('note');

-- H3 : le premier fichier enregistre le document et refuse l'autre réservation.
select pg_temp.as_server();
select is(public.verify_document_version(pg_temp.doc('v_a.pdf'), repeat('a', 64), 'application/pdf') -> 'discarded_paths',
  jsonb_build_array(pg_temp.path('note', 'bbbbbbbbbbbb')),
  'enregistrement : l''autre réservation du brouillon est écartée');
select throws_ok($$select public.verify_document_version(pg_temp.doc('v_b.pdf'), repeat('b', 64), 'application/pdf')$$,
  '22023', null, 'réservation écartée : ne peut plus devenir une version');
-- H2 : refuser une version déjà contrôlée ne fait rien et le dit.
select is(public.reject_document_version(pg_temp.doc('v_a.pdf'), 'Appel concurrent'), false,
  'refus d''une version contrôlée : sans effet, signalé au serveur');
reset role;
select is((select status from public.document_versions where id = pg_temp.doc('v_a.pdf')), 'verified',
  'la version contrôlée reste intacte');

-- H1 : plus aucune lecture directe du stockage par un lecteur, même autorisé.
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.documents where id = pg_temp.doc('note')), 1, 'agent de service : voit la fiche');
select is((select count(*)::int from storage.objects where bucket_id = 'documents' and name = pg_temp.path('note', 'aaaaaaaaaaaa')), 0,
  'stockage : aucune lecture directe, passage obligé par le contrôle journalisé');
select is(public.can_add_document_version(pg_temp.doc('note')), false, 'agent de service : n''ajoute pas de version');
reset role;

-- M1 : l'historique respecte le plafond de chaque ligne du journal.
select pg_temp.login('chef.formalites@ccaimag.test');
update public.documents set confidentiality_rank = 3, description = 'Passage confidentiel' where id = pg_temp.doc('note');
update public.documents set confidentiality_rank = 1, description = null where id = pg_temp.doc('note');
select ok((select count(*) from public.document_history(pg_temp.doc('note')) where after ->> 'confidentiality_rank' = '3') > 0,
  'historique : le chef habilité voit le passage confidentiel');
reset role;
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.document_history(pg_temp.doc('note'))
           where after ->> 'confidentiality_rank' = '3' or before ->> 'confidentiality_rank' = '3'), 0,
  'historique : un agent moins habilité ne voit pas les états confidentiels passés');
reset role;

-- M2 : brouillon abandonné, dépôts en attente refusés ; plafond de brouillons ouverts.
select pg_temp.login('chef.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, document_date)
  values ('À abandonner', pg_temp.typ('note'), pg_temp.cat('330'), pg_temp.dept('FORM'), current_date)
  returning id)
insert into docs select 'abandon', id from x;
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('abandon'), pg_temp.path('abandon', 'cccccccccccc'), 'c.pdf');
update public.documents set status = 'cancelled' where id = pg_temp.doc('abandon');
select is((select status from public.document_versions where document_id = pg_temp.doc('abandon')), 'rejected',
  'brouillon abandonné : dépôt en attente refusé');
insert into public.documents (title, type_id, category_id, department_id, document_date)
  select 'Brouillon ' || g, pg_temp.typ('note'), pg_temp.cat('330'), pg_temp.dept('FORM'), current_date
  from generate_series(1, 20 - (select count(*)::int from public.documents where status = 'draft' and created_by = (select auth.uid()))) g;
select throws_ok($$insert into public.documents (title, type_id, category_id, department_id, document_date)
  values ('Un de trop', pg_temp.typ('note'), pg_temp.cat('330'), pg_temp.dept('FORM'), current_date)$$,
  '23514', null, 'plafond : 20 brouillons ouverts par agent');
reset role;

-- M4 : un auteur qui perd ses droits documentaires perd l'accès à ses documents enregistrés.
delete from public.user_roles where user_id = (select id from ids where email = 'chef.formalites@ccaimag.test');
select pg_temp.login('chef.formalites@ccaimag.test');
select is((select count(*)::int from public.documents where id = pg_temp.doc('note')), 0,
  'auteur sans droit documentaire : n''accède plus au document enregistré');
reset role;

select * from finish();
rollback;
