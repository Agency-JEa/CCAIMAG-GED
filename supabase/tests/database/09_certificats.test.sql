-- Tests phase 6 : demandes de certificat d'origine, pièces, circuit, délivrance.
-- Lancer : npx supabase test db
begin;
select plan(30);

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

-- ------------------------------------------------------------ saisie d'une demande
select pg_temp.login('agent.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, company_id)
  values ('Certificat d''origine, bois débités vers la France', pg_temp.typ('demande_certificat_origine'),
          pg_temp.cat('310'), pg_temp.dept('FORM'), pg_temp.company())
  returning id)
insert into docs select 'co', id from x;

select throws_ok($$insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country, goods)
  values (pg_temp.doc('co'), pg_temp.company(), 'Comptoir', 'Bois de France', 'France', '[]')$$, '23514', null,
  'marchandises : au moins une ligne');
select throws_ok($$insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country, goods)
  values (pg_temp.doc('co'), pg_temp.company(), 'Comptoir', 'Bois de France', 'France', '[{"description": "Okoumé", "hs_code": "44AB"}]')$$, '23514', null,
  'marchandises : code SH contrôlé');
select lives_ok($$insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country,
    transport_mode, invoice_reference, goods)
  values (pg_temp.doc('co'), pg_temp.company(), 'Comptoir Ogooué Démo SARL', 'Bois de France SA', 'France', 'sea', 'FAC-2026-118',
    '[{"description": "Okoumé débité", "hs_code": "4407.29", "quantity": "120", "unit": "m3", "gross_weight": "84000"}]')$$,
  'agent des formalités : saisit la demande sur son brouillon');
select is((select company_snapshot ->> 'consular_number' is not null from public.origin_certificate_requests where document_id = pg_temp.doc('co')),
  true, 'instantané de l''entreprise pris par la base');
select is((select certificate_number from public.origin_certificate_requests where document_id = pg_temp.doc('co')), null,
  'pas de numéro de certificat à la saisie');

-- Pièce : un document de la GED rattaché à la demande.
with x as (
  insert into public.documents (title, type_id, category_id, department_id, company_id)
  values ('Facture FAC-2026-118', pg_temp.typ('piece_justificative'), pg_temp.cat('310'), pg_temp.dept('FORM'), pg_temp.company())
  returning id)
insert into docs select 'facture', id from x;
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('facture'), pg_temp.path('facture'), 'facture.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('facture'), '{"size": 900, "mimetype": "application/pdf"}');
reset role;
select pg_temp.register('facture');
select pg_temp.login('agent.formalites@ccaimag.test');
select lives_ok($$insert into public.origin_certificate_attachments (document_id, request_document_id, kind)
  values (pg_temp.doc('facture'), pg_temp.doc('co'), 'facture')$$, 'pièce enregistrée rattachée à la demande');

insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('co'), pg_temp.path('co'), 'demande.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('co'), '{"size": 1200, "mimetype": "application/pdf"}');
reset role;

select pg_temp.login('courrier@ccaimag.test');
update public.origin_certificate_requests set destination_country = 'Chine' where document_id = pg_temp.doc('co');
reset role;
select is((select destination_country from public.origin_certificate_requests where document_id = pg_temp.doc('co')), 'France',
  'bureau du courrier : ne touche pas à la demande d''un autre');

select pg_temp.register('co');
select is(pg_temp.step('co'), 'instruction', 'demande enregistrée : circuit démarré à l''instruction');

-- ------------------------------------------------------------ instruction
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select correspondent from public.my_tasks() where document_id = pg_temp.doc('co')), 'Comptoir Ogooué Démo SARL',
  'boîte de tâches : l''entreprise apparaît');
select lives_ok($$update public.origin_certificate_requests set remarks = 'Pièces complètes.' where document_id = pg_temp.doc('co')$$,
  'instruction : la demande se complète');
select lives_ok($$select public.workflow_perform(pg_temp.task('co'), 'submit')$$, 'agent : soumet au visa');
update public.origin_certificate_requests set destination_country = 'Chine' where document_id = pg_temp.doc('co');
reset role;
select is((select destination_country from public.origin_certificate_requests where document_id = pg_temp.doc('co')), 'France',
  'après l''instruction : la demande ne change plus');

-- ------------------------------------------------------------ visa, signature
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('co'), 'approve')$$, '42501', null, 'agent : ne vise pas');
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('co'), 'approve')$$, 'chef : vise');
reset role;
select is(pg_temp.step('co'), 'signature', 'demande à la signature de la DG');
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$select public.workflow_perform(pg_temp.task('co'), 'approve')$$, 'DG : signe');
reset role;
select matches((select certificate_number from public.origin_certificate_requests where document_id = pg_temp.doc('co')),
  '^CO-2026-[0-9]{6}$', 'certificat : numéro CO attribué à la signature');
select is((select signed_by from public.origin_certificate_requests where document_id = pg_temp.doc('co')),
  pg_temp.uid('dg@ccaimag.test'), 'signataire enregistré');
select is(pg_temp.step('co'), 'remise', 'certificat prêt à remettre');

-- ------------------------------------------------------------ remise
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('co'), 'record_delivery', null, jsonb_build_object('delivered_on', (now() at time zone 'Africa/Libreville')::date))$$,
  '22023', null, 'remise : le bénéficiaire est obligatoire');
select lives_ok($$select public.workflow_perform(pg_temp.task('co'), 'record_delivery', null,
  jsonb_build_object('delivered_on', (now() at time zone 'Africa/Libreville')::date, 'delivered_to', 'M. Ndong, transitaire'))$$, 'remise enregistrée');
reset role;
select is((select status from public.documents where id = pg_temp.doc('co')), 'closed', 'dossier clos');
select is((select delivered_to from public.origin_certificate_requests where document_id = pg_temp.doc('co')),
  'M. Ndong, transitaire', 'bénéficiaire de la remise enregistré');

-- ------------------------------------------------------------ rejet motivé
select pg_temp.login('agent.formalites@ccaimag.test');
with x as (
  insert into public.documents (title, type_id, category_id, department_id, company_id)
  values ('Certificat d''origine, manganèse', pg_temp.typ('demande_certificat_origine'), pg_temp.cat('310'),
          pg_temp.dept('FORM'), pg_temp.company())
  returning id)
insert into docs select 'co2', id from x;
insert into public.origin_certificate_requests (document_id, company_id, exporter_name, consignee_name, destination_country, goods)
  values (pg_temp.doc('co2'), pg_temp.company(), 'Comptoir Ogooué Démo SARL', 'Steel Co', 'Chine', '[{"description": "Manganèse"}]');
insert into public.document_versions (document_id, storage_path, original_filename)
  values (pg_temp.doc('co2'), pg_temp.path('co2'), 'demande2.pdf');
insert into storage.objects (bucket_id, name, metadata)
  values ('documents', pg_temp.path('co2'), '{"size": 1200, "mimetype": "application/pdf"}');
reset role;
select pg_temp.register('co2');
select pg_temp.login('agent.formalites@ccaimag.test');
select public.workflow_perform(pg_temp.task('co2'), 'submit');
reset role;
select pg_temp.login('chef.formalites@ccaimag.test');
select throws_ok($$select public.workflow_perform(pg_temp.task('co2'), 'reject')$$, '23502', null, 'rejet : motif obligatoire');
select lives_ok($$select public.workflow_perform(pg_temp.task('co2'), 'reject', 'Facture absente.')$$, 'chef : rejette avec motif');
reset role;
select is((select certificate_number from public.origin_certificate_requests where document_id = pg_temp.doc('co2')), null,
  'demande rejetée : aucun numéro de certificat');
select ok(exists (select 1 from public.notifications where user_id = pg_temp.uid('agent.formalites@ccaimag.test')
  and document_id = pg_temp.doc('co2') and kind = 'rejected' and body = 'Facture absente.'), 'l''agent est prévenu du rejet et du motif');

-- ------------------------------------------------------------ recherche
select pg_temp.login('agent.formalites@ccaimag.test');
select ok(exists (select 1 from public.search_certificates('ogooue france') where document_id = pg_temp.doc('co'))
  and not exists (select 1 from public.search_certificates('ogooue france') where document_id = pg_temp.doc('co2')),
  'recherche : entreprise et destination, sans accents');
select is((select array_agg(document_id) from public.search_certificates(null, 'rejected') where document_id in (pg_temp.doc('co'), pg_temp.doc('co2'))),
  array[pg_temp.doc('co2')], 'filtre : demandes rejetées');
reset role;
select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.search_certificates()), 0, 'bureau du courrier : ne voit pas les demandes');
reset role;

select * from finish();
rollback;
