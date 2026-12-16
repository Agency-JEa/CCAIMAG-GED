-- Tests phase 3 : enregistrement de la simulation d'un import et journal des exports.
-- Lancer : npx supabase test db
begin;
select plan(21);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

select pg_temp.login('resp.consulaire@ccaimag.test');
insert into public.company_import_batches (file_name, row_count) values ('simu.csv', 2);
insert into public.company_import_rows (batch_id, row_number, raw)
select b.id, n, '["x"]'::jsonb from public.company_import_batches b, generate_series(2, 3) n where b.file_name = 'simu.csv';

select throws_ok(
  $$select public.save_import_simulation((select id from public.company_import_batches where file_name = 'simu.csv'),
    '[{"row_number": 2, "data": {"legal_name": "A"}, "outcome": "create", "messages": []}]'::jsonb, '{}'::jsonb)$$,
  '22023', null, 'simulation incomplète : refusée');
select is((select status from public.company_import_batches where file_name = 'simu.csv'), 'uploaded', 'simulation incomplète : lot inchangé');

select is(public.save_import_simulation((select id from public.company_import_batches where file_name = 'simu.csv'),
  '[{"row_number": 2, "data": {"legal_name": "A"}, "outcome": "create", "messages": ["Sans numéro"]},
    {"row_number": 3, "data": {"legal_name": "B"}, "outcome": "error", "messages": ["Un", "Deux"]}]'::jsonb,
  '{"create": 1, "error": 1}'::jsonb), 2, 'simulation : deux lignes enregistrées');
select is((select status from public.company_import_batches where file_name = 'simu.csv'), 'simulated', 'simulation : lot simulé');
select is((select messages from public.company_import_rows r join public.company_import_batches b on b.id = r.batch_id
           where b.file_name = 'simu.csv' and r.row_number = 3), array['Un', 'Deux'], 'simulation : remarques conservées');
select throws_ok($$select public.save_import_simulation(gen_random_uuid(), '[]'::jsonb, '{}'::jsonb)$$, '22023', null,
  'simulation : lot inconnu refusé');
reset role;

-- Un agent sans droit d'import ne voit pas les lignes : rien n'est enregistré.
select pg_temp.login('consulaire@ccaimag.test');
select throws_ok(
  format($$select public.save_import_simulation(%L, '[{"row_number": 2, "outcome": "error"}]'::jsonb, '{}'::jsonb)$$,
    (select id from public.company_import_batches where file_name = 'simu.csv')),
  '42501', null, 'agent consulaire : ne peut pas enregistrer une simulation');
reset role;

-- ------------------------------------------------- corrections de la relecture
select pg_temp.login('resp.consulaire@ccaimag.test');
-- M1 : plus d'écriture directe des lignes ni de passage direct à « simulé ».
select throws_ok($$update public.company_import_rows set outcome = 'create'$$, '42501', null,
  'lignes d''import : plus modifiables directement');
update public.company_import_batches set status = 'uploaded' where file_name = 'simu.csv';
select throws_ok($$update public.company_import_batches set status = 'simulated' where file_name = 'simu.csv'$$, '42501', null,
  'lot : l''état simulé ne s''obtient que par la simulation');
-- L4 : statistiques recalculées par la base, celles du client ignorées.
select public.save_import_simulation((select id from public.company_import_batches where file_name = 'simu.csv'),
  '[{"row_number": 2, "outcome": "create", "data": {"legal_name": "A"}},
    {"row_number": 3, "outcome": "error", "data": {}, "messages": ["x"]}]'::jsonb, '{"create": 999}'::jsonb);
select is((select stats->>'create' from public.company_import_batches where file_name = 'simu.csv'), '1',
  'statistiques : recalculées par la base');
-- L2 : chemin du fichier figé une fois renseigné.
update public.company_import_batches set status = 'uploaded', file_path = 'a/simu.csv' where file_name = 'simu.csv';
select throws_ok($$update public.company_import_batches set file_path = 'b/autre.csv' where file_name = 'simu.csv'$$, '42501', null,
  'fichier d''origine : chemin figé');
-- L3 : pas plus de lignes que le lot n'en annonce.
select throws_ok(
  $$insert into public.company_import_rows (batch_id, row_number, raw)
    select id, 99, '[]'::jsonb from public.company_import_batches where file_name = 'simu.csv'$$,
  '23514', null, 'lignes : plafond du lot respecté');

-- M1 + M2 + H1 sur un vrai lot : mise à jour mal ciblée refusée, valeur retouchée non écrasée,
-- fiche enrichie depuis l'import conservée à l'annulation.
insert into public.company_import_batches (file_name, row_count) values ('revue.csv', 4);
insert into public.company_import_rows (batch_id, row_number, raw)
select b.id, n, '[]'::jsonb from public.company_import_batches b, generate_series(1, 4) n where b.file_name = 'revue.csv';
select public.save_import_simulation((select id from public.company_import_batches where file_name = 'revue.csv'),
  jsonb_build_array(
    jsonb_build_object('row_number', 1, 'outcome', 'update',
      'company_id', (select id from public.companies where consular_number = 'CONS-DEMO-0003'),
      'data', jsonb_build_object('consular_number', 'CONS-DEMO-0006', 'city', 'Piratée'),
      'changes', jsonb_build_object('city', jsonb_build_object('from', (select city from public.companies where consular_number = 'CONS-DEMO-0003'), 'to', 'Piratée'))),
    jsonb_build_object('row_number', 2, 'outcome', 'update',
      'company_id', (select id from public.companies where consular_number = 'CONS-DEMO-0006'),
      'data', jsonb_build_object('consular_number', 'CONS-DEMO-0006', 'city', 'Ville du fichier', 'trade_name', 'Sigle du fichier'),
      'changes', jsonb_build_object(
        'city', jsonb_build_object('from', 'Valeur périmée', 'to', 'Ville du fichier'),
        'trade_name', jsonb_build_object('from', (select trade_name from public.companies where consular_number = 'CONS-DEMO-0006'), 'to', 'Sigle du fichier'))),
    jsonb_build_object('row_number', 3, 'outcome', 'create', 'data', jsonb_build_object('legal_name', 'Revue Enrichie')),
    jsonb_build_object('row_number', 4, 'outcome', 'create', 'data', jsonb_build_object('legal_name', 'Revue Nue'))));
select is(public.apply_company_import((select id from public.company_import_batches where file_name = 'revue.csv'), true),
  '{"created": 2, "updated": 1, "conflicts": 1, "skipped": 0}'::jsonb, 'revue : une ligne mal ciblée refusée');
select isnt((select city from public.companies where consular_number = 'CONS-DEMO-0003'), 'Piratée', 'M1 : fiche visée par erreur intacte');
select isnt((select city from public.companies where consular_number = 'CONS-DEMO-0006'), 'Ville du fichier', 'M2 : valeur retouchée depuis la simulation non écrasée');
select is((select trade_name from public.companies where consular_number = 'CONS-DEMO-0006'), 'Sigle du fichier', 'M2 : valeur inchangée remplacée');
insert into public.company_memberships (company_id, year, status)
  values ((select id from public.companies where legal_name = 'Revue Enrichie'), 2026, 'due');
select is(public.rollback_company_import((select id from public.company_import_batches where file_name = 'revue.csv')),
  '{"removed": 1, "restored": 1, "kept": 1}'::jsonb, 'H1 : fiche enrichie conservée à l''annulation');
select is((select count(*)::int from public.company_memberships m join public.companies c on c.id = m.company_id
           where c.legal_name = 'Revue Enrichie'), 1, 'H1 : adhésion ajoutée depuis l''import préservée');
reset role;

-- M1 : un import ne crée pas de fiche radiée sans le droit de statut (rôle d'import seul).
insert into public.roles (code, name, description) values ('test_import_seul', 'Import seul', 'test');
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.code = 'test_import_seul' and p.code in ('companies.read', 'companies.write', 'companies.import');
delete from public.user_roles where user_id = (select id from ids where email = 'consulaire@ccaimag.test');
insert into public.user_roles (user_id, role_id)
select (select id from ids where email = 'consulaire@ccaimag.test'), id from public.roles where code = 'test_import_seul';
select pg_temp.login('consulaire@ccaimag.test');
insert into public.company_import_batches (file_name, row_count) values ('statut.csv', 1);
insert into public.company_import_rows (batch_id, row_number, raw)
select id, 1, '[]'::jsonb from public.company_import_batches where file_name = 'statut.csv';
select public.save_import_simulation((select id from public.company_import_batches where file_name = 'statut.csv'),
  '[{"row_number": 1, "outcome": "create", "data": {"legal_name": "Statut Forcé", "status": "struck_off"}}]'::jsonb);
select public.apply_company_import((select id from public.company_import_batches where file_name = 'statut.csv'));
reset role;
select is((select status from public.companies where legal_name = 'Statut Forcé'), 'active', 'M1 : statut du fichier ignoré sans le droit de statut');

-- Journal : l'export est une action admise, une action inventée est refusée.
set local role service_role;
select lives_ok($$select public.log_app_event('companies.exported', null, '{"count": 1}'::jsonb)$$, 'journal : export tracé');
select throws_ok($$select public.log_app_event('companies.deleted_everything')$$, '22023', null, 'journal : action inventée refusée');
reset role;

select * from finish();
rollback;
