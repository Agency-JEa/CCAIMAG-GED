-- Tests phase 3 : référentiel consulaire (droits, numéro permanent, statuts motivés, import annulable).
-- Lancer : npx supabase test db
begin;
select plan(33);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon;
-- Nombre réel de fiches (seed plus ce qui a pu être saisi en local) : les lectures doivent tout voir.
create temp table total on commit drop as select count(*)::int as n from public.companies;
grant select on total to authenticated, anon;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- ------------------------------------------------------------------ lecture
select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.companies), (select n from total), 'agent du courrier : lit le référentiel');
select ok((select count(*) from public.company_history((select id from public.companies where consular_number = 'CONS-DEMO-0005'))) > 0,
  'agent du courrier : voit l''historique d''une fiche');
select throws_ok($$insert into public.companies (legal_name) values ('Intrus')$$, '42501', null,
  'agent du courrier : ne crée pas d''entreprise');
reset role;

select pg_temp.login('chef.formalites@ccaimag.test');
select is((select count(*)::int from public.companies), (select n from total), 'chef de service (rôle limité à son service) : lit le référentiel commun');
reset role;

select pg_temp.login('admin@ccaimag.test');
select is((select count(*)::int from public.companies), 0, 'administrateur technique : ne lit pas les fiches');
select is((select count(*)::int from public.company_history((select id from public.companies limit 1))), 0,
  'administrateur technique : pas d''historique de fiche');
reset role;

select pg_temp.login('inactif@ccaimag.test');
select is((select count(*)::int from public.companies), 0, 'compte désactivé : rien');
reset role;

-- ------------------------------------------------------------- création, numéro
select pg_temp.login('consulaire@ccaimag.test');
insert into public.companies (legal_name, city, province_code, tax_id) values ('Nouvelle Entreprise Test', 'Oyem', 'WNT', 'test-nif-1');
select ok((select consular_number from public.companies where legal_name = 'Nouvelle Entreprise Test') ~ '^CONS-[0-9]{4}-[0-9]{6}$',
  'création sans numéro : numéro consulaire attribué');
select is((select created_by from public.companies where legal_name = 'Nouvelle Entreprise Test'),
  (select id from ids where email = 'consulaire@ccaimag.test'), 'création : auteur enregistré');
select is((select count(*)::int from public.company_status_history h join public.companies c on c.id = h.company_id
  where c.legal_name = 'Nouvelle Entreprise Test'), 1, 'création : première ligne d''historique des statuts');
select throws_ok($$insert into public.companies (legal_name, tax_id) values ('Doublon NIF', 'TEST-NIF-1')$$, '23505', null,
  'NIF déjà utilisé (casse ignorée) : refusé');
select throws_ok($$insert into public.companies (legal_name, consular_number) values ('Doublon numéro', 'cons-demo-0001')$$, '23505', null,
  'numéro consulaire déjà attribué : refusé');
select throws_ok($$insert into public.companies (legal_name, import_batch_id) values ('Fausse provenance', gen_random_uuid())$$, '42501', null,
  'provenance d''import : non modifiable par un agent');
select throws_ok($$update public.companies set consular_number = 'AUTRE' where consular_number = 'CONS-DEMO-0001'$$, '42501', null,
  'numéro consulaire : permanent');
update public.companies set city = 'Port-Gentil Centre' where consular_number = 'CONS-DEMO-0002';
select is((select city from public.companies where consular_number = 'CONS-DEMO-0002'), 'Port-Gentil Centre', 'agent consulaire : modifie une fiche');
select throws_ok($$select public.change_company_status((select id from public.companies where consular_number = 'CONS-DEMO-0002'), 'struck_off', 'Essai sans droit')$$,
  '42501', null, 'agent consulaire : ne radie pas (droit dédié)');
select throws_ok($$update public.companies set status = 'suspended' where consular_number = 'CONS-DEMO-0002'$$, '23514', null,
  'statut changé sans motif : refusé');
select throws_ok($$delete from public.companies where consular_number = 'CONS-DEMO-0003'$$, '42501', null,
  'suppression d''une fiche : impossible');
select throws_ok($$insert into public.company_status_history (company_id, to_status, reason) select id, 'active', 'faux' from public.companies limit 1$$,
  '42501', null, 'historique des statuts : non falsifiable');
reset role;

-- ------------------------------------------------------------- statut motivé
select pg_temp.login('resp.consulaire@ccaimag.test');
select lives_ok($$select public.change_company_status((select id from public.companies where consular_number = 'CONS-DEMO-0002'),
  'suspended', 'Défaut de mise à jour du dossier', current_date - 3)$$, 'responsable : suspend avec motif');
select is((select status_changed_on from public.companies where consular_number = 'CONS-DEMO-0002'), current_date - 3,
  'suspension : date de décision retenue');
select is((select reason from public.company_status_history h join public.companies c on c.id = h.company_id
  where c.consular_number = 'CONS-DEMO-0002' order by h.created_at desc, h.from_status nulls first limit 1),
  'Défaut de mise à jour du dossier', 'suspension : motif historisé');
select throws_ok($$select public.change_company_status((select id from public.companies where consular_number = 'CONS-DEMO-0003'), 'struck_off', '  ')$$,
  '23514', null, 'radiation sans motif : refusée');

-- ------------------------------------------------------------- import annulable
insert into public.company_import_batches (file_name, row_count) values ('test.csv', 3);
insert into public.company_import_rows (batch_id, row_number, raw)
select b.id, n, '{}'::jsonb from public.company_import_batches b, generate_series(1, 3) n where b.file_name = 'test.csv';
-- Résultat de simulation (préparé par l'application) : 2 créations, 1 mise à jour.
select public.save_import_simulation((select id from public.company_import_batches where file_name = 'test.csv'),
  jsonb_build_array(
    jsonb_build_object('row_number', 1, 'outcome', 'create',
      'data', jsonb_build_object('legal_name', 'Import Un', 'city', 'Franceville', 'province_code', 'HOG')),
    jsonb_build_object('row_number', 2, 'outcome', 'create',
      'data', jsonb_build_object('legal_name', 'Import Deux', 'consular_number', 'IMP-2', 'status', 'struck_off')),
    jsonb_build_object('row_number', 3, 'outcome', 'update',
      'company_id', (select id from public.companies where consular_number = 'CONS-DEMO-0004'),
      'data', jsonb_build_object('consular_number', 'CONS-DEMO-0004', 'phone', '+241 99 99 99 99'),
      'changes', jsonb_build_object('phone', jsonb_build_object(
        'from', (select phone from public.companies where consular_number = 'CONS-DEMO-0004'), 'to', '+241 99 99 99 99')))));
reset role;

select pg_temp.login('consulaire@ccaimag.test');
select is((select count(*)::int from public.company_import_batches), 0, 'agent consulaire : ne voit pas les imports');
select throws_ok($$select public.apply_company_import((select id from public.company_import_batches limit 1))$$, '42501', null,
  'agent consulaire : n''applique pas un import');
reset role;

select pg_temp.login('resp.consulaire@ccaimag.test');
select is(public.apply_company_import((select id from public.company_import_batches where file_name = 'test.csv'), true)
  - 'skipped' - 'conflicts', '{"created": 2, "updated": 1}'::jsonb, 'import : 2 créations, 1 mise à jour');
select is((select status from public.companies where consular_number = 'IMP-2'), 'struck_off', 'import : statut d''origine repris');
select is((select phone from public.companies where consular_number = 'CONS-DEMO-0004'), '+241 99 99 99 99', 'import : fiche mise à jour');
update public.company_import_batches set status = 'simulated' where file_name = 'test.csv';
select is((select status from public.company_import_batches where file_name = 'test.csv'), 'applied', 'import appliqué : figé');
reset role;

-- Un agent retouche une fiche créée par l'import : l'annulation doit la conserver.
select pg_temp.login('consulaire@ccaimag.test');
update public.companies set notes = 'Complété à la main' where legal_name = 'Import Un';
reset role;

select pg_temp.login('resp.consulaire@ccaimag.test');
select is(public.rollback_company_import((select id from public.company_import_batches where file_name = 'test.csv')),
  '{"kept": 1, "removed": 1, "restored": 1}'::jsonb, 'annulation : 1 retirée, 1 restaurée, 1 conservée');
select is((select count(*)::int from public.companies where consular_number = 'IMP-2'), 0, 'annulation : fiche créée retirée');
select is((select phone from public.companies where consular_number = 'CONS-DEMO-0004'), '+241 01 00 00 04', 'annulation : valeur d''avant restaurée');
select is((select count(*)::int from public.companies where legal_name = 'Import Un'), 1, 'annulation : fiche retouchée conservée');
reset role;

select * from finish();
rollback;
