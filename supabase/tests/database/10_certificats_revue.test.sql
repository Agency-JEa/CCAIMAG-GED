-- Tests phase 6, corrections de la relecture : pièces figées et lisibles par le circuit, lecture du contenu, type exigé, remise, marchandises.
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
  select '2026/310/' || pg_temp.doc(p_name) || '/v-aaaaaaaaaaaa.pdf' $$;
-- Tâche ouverte du dossier (lue par le rôle de test, sans RLS).
create or replace function pg_temp.task(p_name text) returns uuid language sql security definer as $$
  select t.id from public.workflow_tasks t join public.workflow_instances i on i.id = t.instance_id
  where i.document_id = pg_temp.doc(p_name) and t.status = 'open' $$;
create or replace function pg_temp.step(p_name text) returns text language sql security definer as $$
  select s.code from public.workflow_instances i join public.workflow_steps s on s.id = i.current_step_id
  where i.document_id = pg_temp.doc(p_name) $$;
grant execute on function pg_temp.uid(text), pg_temp.cat(text), pg_temp.typ(text), pg_temp.dept(text),
  pg_temp.doc(text), pg_temp.path(text), pg_temp.task(text), pg_temp.step(text) to authenticated, service_role;
create or replace function pg_temp.company() returns uuid language sql as $$
  select id from public.companies where legal_name = 'Comptoir Ogooué Démo SARL' $$;
grant execute on function pg_temp.company() to authenticated, service_role;

-- Dépose et fait contrôler le fichier principal d'un document (comme le serveur).
create or replace function pg_temp.register(p_name text) returns void language plpgsql as $$
begin
  execute 'reset role';
  insert into docs select 'v_' || p_name, id from public.document_versions where document_id = pg_temp.doc(p_name);
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  execute 'set local role service_role';
  perform public.verify_document_version(pg_temp.doc('v_' || p_name), repeat(substr(md5(p_name), 1, 1), 64), 'application/pdf');
  execute 'reset role';
end $$;

-- Crée un document de l'agent connecté, avec un fichier en attente de contrôle.
create or replace function pg_temp.new_doc(p_name text, p_type text, p_rank smallint default 1) returns void language plpgsql as $$
begin
  with x as (
    insert into public.documents (title, type_id, category_id, department_id, company_id, confidentiality_rank, document_date)
    values ('Test ' || p_name, pg_temp.typ(p_type), pg_temp.cat('310'), pg_temp.dept('FORM'), pg_temp.company(), p_rank, current_date)
    returning id)
  insert into docs select p_name, id from x;
  insert into public.document_versions (document_id, storage_path, original_filename)
    values (pg_temp.doc(p_name), pg_temp.path(p_name), p_name || '.pdf');
  insert into storage.objects (bucket_id, name, metadata)
    values ('documents', pg_temp.path(p_name), '{"size": 900, "mimetype": "application/pdf"}');
end $$;
grant execute on function pg_temp.new_doc(text, text, smallint) to authenticated;
grant insert on docs to authenticated;

select pg_temp.login('agent.formalites@ccaimag.test');
select pg_temp.new_doc('co', 'demande_certificat_origine');
insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country, goods)
  values (pg_temp.doc('co'), pg_temp.company(), 'Comptoir Ogooué Démo SARL', 'Steel Co', 'Chine', '[{"description": "Manganèse"}]');
select pg_temp.new_doc('brouillon', 'piece_justificative');
select pg_temp.new_doc('facture', 'piece_justificative');
select pg_temp.new_doc('secrete', 'piece_justificative', 2::smallint);
select pg_temp.new_doc('note', 'note');
select pg_temp.new_doc('pas_demande', 'note');
reset role;
select pg_temp.register('facture');
select pg_temp.register('secrete');
select pg_temp.register('note');

-- ------------------------------------------------------------ M3, L2
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country, goods)
  values (pg_temp.doc('pas_demande'), pg_temp.company(), 'Comptoir', 'Steel Co', 'Chine', '[{"description": "Manganèse"}]')$$,
  '42501', null, 'M3 : une demande ne se greffe pas sur un autre type de document');
select throws_ok($$insert into public.mail_outgoing (document_id, recipient_name) values (pg_temp.doc('co'), 'Steel Co')$$,
  '42501', null, 'M3 : un courrier ne se greffe pas sur une demande');
select throws_ok($$update public.origin_certificate_requests set goods = '[{"description": "Manganèse", "junk": "x"}]' where document_id = pg_temp.doc('co')$$,
  '23514', null, 'L2 : champ de marchandise non prévu refusé');

-- ------------------------------------------------------------ M1, L3 : rattachement
select throws_ok($$insert into public.origin_certificate_attachments (document_id, request_document_id, kind)
  values (pg_temp.doc('brouillon'), pg_temp.doc('co'), 'facture')$$, '42501', null, 'M1 : pièce en brouillon refusée');
select throws_ok($$insert into public.origin_certificate_attachments (document_id, request_document_id, kind)
  values (pg_temp.doc('secrete'), pg_temp.doc('co'), 'facture')$$, '42501', null, 'M1 : pièce plus confidentielle que la demande refusée');
select throws_ok($$insert into public.origin_certificate_attachments (document_id, request_document_id, kind)
  values (pg_temp.doc('note'), pg_temp.doc('co'), 'autre')$$, '42501', null, 'L3 : seul le type pièce justificative se rattache');
select lives_ok($$insert into public.origin_certificate_attachments (document_id, request_document_id, kind)
  values (pg_temp.doc('facture'), pg_temp.doc('co'), 'facture')$$, 'pièce enregistrée de même niveau rattachée');
reset role;
select pg_temp.register('co');

-- ------------------------------------------------------------ M2 : métadonnées seules
select pg_temp.login('referent@ccaimag.test');
select is((select count(*)::int from public.origin_certificate_requests where document_id = pg_temp.doc('co')), 0,
  'M2 : le droit sur les métadonnées ne donne pas le contenu de la demande');
reset role;

-- ------------------------------------------------------------ circuit jusqu'à la remise
select pg_temp.login('agent.formalites@ccaimag.test');
select public.workflow_perform(pg_temp.task('co'), 'submit');
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select is((select count(*)::int from public.origin_certificate_attachments where request_document_id = pg_temp.doc('co')), 1,
  'M1 : le chef qui vise voit la pièce');
select public.workflow_perform(pg_temp.task('co'), 'approve');
reset role;
select pg_temp.login('dg@ccaimag.test');
select public.workflow_perform(pg_temp.task('co'), 'approve');
reset role;

-- ------------------------------------------------------------ M1 : pièce figée, L1
select pg_temp.login('agent.formalites@ccaimag.test');
select is(public.can_add_document_version(pg_temp.doc('facture')), false, 'M1 : plus de nouvelle version de la pièce après signature');
update public.documents set title = 'Fausse facture' where id = pg_temp.doc('facture');
update public.documents set status = 'cancelled' where id = pg_temp.doc('facture');
reset role;
select is((select title || ' ' || status from public.documents where id = pg_temp.doc('facture')), 'Test facture registered',
  'M1 : pièce ni renommée ni annulée après signature');
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('co'), 'record_delivery', null,
  '{"delivered_on": "2000-01-01", "delivered_to": "M. Ndong"}')$$, '22023', null, 'L1 : remise antérieure à la délivrance refusée');
reset role;

-- ------------------------------------------------------------ L4
select is((select prosecdef from pg_proc where oid = 'private.company_snapshot(uuid)'::regprocedure), false,
  'L4 : copie de l''entreprise avec les droits de l''agent');

select * from finish();
rollback;
