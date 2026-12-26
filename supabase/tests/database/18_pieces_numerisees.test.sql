-- Tests : scans joints aux pièces d'un dossier d'adhésion, et recherche de doublons.
begin;
select plan(16);
create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
delete from public.user_roles where user_id = (select id from ids where email = 'consulaire@ccaimag.test');
insert into public.user_roles (user_id, role_id)
select i.id, r.id from ids i, public.roles r where i.email = 'consulaire@ccaimag.test' and r.code = 'gestion_adhesions';
create temp table d (k text, id uuid) on commit drop;
grant select, insert on d to authenticated;

-- Documents déposés par l'agent : deux contrôlés, un brouillon, un d'une autre entreprise.
select pg_temp.login('consulaire@ccaimag.test');
with n as (
  insert into public.documents (title, type_id, category_id, department_id, confidentiality_rank)
  select t.k, (select id from public.document_types where code = 'piece_justificative'), (select id from public.document_categories where code = '210'),
    (select m.department_id from public.department_members m where m.user_id = auth.uid() limit 1), 2
  from (values ('scan-a'), ('scan-b'), ('scan-brouillon'), ('scan-autre')) t(k)
  returning id, title)
insert into d select title, id from n;
with n as (
  insert into public.membership_applications (kind, entity_type, year, form, fee_code, fee_regime)
  values ('new', 'company', 2026, '{"legal_name": "Zorglub Négoce pgTAP", "sector_code": "IND", "category_code": "IND_2"}', 'SARL', 'national') returning id)
insert into d select 'app', id from n;
reset role;
insert into public.companies (consular_number, legal_name, sector_code) values ('PGTAP-SCAN-1', 'Autre société', 'IND');
update public.documents set status = 'registered' where id in (select id from d where k in ('scan-a', 'scan-b', 'scan-autre'));
update public.documents set company_id = (select id from public.companies where consular_number = 'PGTAP-SCAN-1') where id = (select id from d where k = 'scan-autre');

select pg_temp.login('consulaire@ccaimag.test');
select lives_ok($$insert into public.membership_application_files (application_id, document_id, piece)
  values ((select id from d where k = 'app'), (select id from d where k = 'scan-a'), 'statuts')$$, 'scan joint avant la création de la fiche');
select is((select pieces from public.membership_applications where id = (select id from d where k = 'app')), array['statuts'], 'pièce cochée avec le scan');
select lives_ok($$insert into public.membership_application_files (application_id, document_id, piece)
  values ((select id from d where k = 'app'), (select id from d where k = 'scan-b'), 'formulaire')$$, 'formulaire signé joint');
select is((select pieces from public.membership_applications where id = (select id from d where k = 'app')), array['statuts'], 'le formulaire n''est pas une pièce à cocher');
select throws_ok($$insert into public.membership_application_files (application_id, document_id, piece)
  values ((select id from d where k = 'app'), (select id from d where k = 'scan-brouillon'), 'statuts')$$, '42501', null, 'fichier pas encore contrôlé : refusé');
select throws_ok($$insert into public.membership_application_files (application_id, document_id, piece)
  values ((select id from d where k = 'app'), (select id from d where k = 'scan-autre'), 'statuts')$$, '42501', null, 'document d''une autre entreprise : refusé');
select throws_ok($$update public.membership_application_files set piece = 'cnss_cnamgs'$$, '42501', null, 'un lien ne se modifie pas');
insert into d select 'co', public.register_membership_application((select id from d where k = 'app'));
select is((select count(*)::int from public.documents where id in (select id from d where k in ('scan-a', 'scan-b')) and company_id = (select id from d where k = 'co')),
  2, 'à l''enregistrement, les scans rejoignent la fiche');
select isnt((select company_id from public.documents where id = (select id from d where k = 'scan-autre')), (select id from d where k = 'co'), 'les autres documents ne bougent pas');
select is((select count(*)::int from public.similar_companies('zorglub negoce pgtab') where id = (select id from d where k = 'co')), 1, 'doublon retrouvé malgré une faute de frappe');
select is((select count(*)::int from public.similar_companies('zorglub negoce pgtab', (select id from d where k = 'co')) where id = (select id from d where k = 'co')), 0, 'la fiche en cours n''est pas son propre doublon');
-- Réinscription avec un scan de la société, puis changement d'entreprise.
reset role;
insert into public.membership_applications (kind, entity_type, year, company_id) values ('renewal', 'company', 2027, (select id from d where k = 'co'));
insert into public.membership_application_files (application_id, document_id, piece)
  select a.id, (select id from d where k = 'scan-autre'), 'statuts' from public.membership_applications a where a.year = 2027 and a.company_id = (select id from d where k = 'co');
update public.documents set company_id = (select id from d where k = 'co') where id = (select id from d where k = 'scan-autre');
select pg_temp.login('consulaire@ccaimag.test');
select throws_ok($$update public.membership_applications set company_id = (select id from public.companies where consular_number = 'PGTAP-SCAN-1') where year = 2027 and company_id = (select id from d where k = 'co')$$,
  '23514', null, 'un dossier ne change pas d''entreprise avec ses scans');
reset role;

select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.membership_application_files), 0, 'scans invisibles sans le droit');
select throws_ok($$insert into public.membership_application_files (application_id, document_id, piece)
  values ((select id from d where k = 'app'), (select id from d where k = 'scan-a'), 'statuts')$$, '42501', null, 'ajout refusé sans le droit');
reset role;

select pg_temp.login('consulaire@ccaimag.test');
delete from public.membership_application_files where document_id = (select id from d where k = 'scan-a');
select is((select count(*)::int from public.membership_application_files where application_id = (select id from d where k = 'app')), 1, 'scan retiré du dossier');
select is((select status from public.documents where id = (select id from d where k = 'scan-a')), 'registered', 'le document reste dans la GED');
reset role;
select * from finish();
rollback;
