-- Tests : poste « base de données et adhésions » (droits, barème, enregistrement, paiement, suivi).
-- Lancer : npx supabase test db
begin;
select plan(33);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
-- L'agent consulaire tient ce poste, avec ce seul rôle, le temps du test.
delete from public.user_roles where user_id = (select id from ids where email = 'consulaire@ccaimag.test');
insert into public.user_roles (user_id, role_id)
select i.id, r.id from ids i, public.roles r where i.email = 'consulaire@ccaimag.test' and r.code = 'gestion_adhesions';

create temp table y on commit drop as select extract(year from current_date)::int as n;
grant select on y to authenticated;
create temp table d (k text, id uuid) on commit drop;
grant select, insert on d to authenticated;

select is((select count(*)::int from public.ref_sectors where is_active), 5, 'cinq sections');
select is((select count(*)::int from public.ref_categories), 29, 'vingt-neuf catégories');

-- ------------------------------------------------------------------ droits
select pg_temp.login('courrier@ccaimag.test');
select throws_ok($$insert into public.membership_applications (kind, entity_type, year) values ('new', 'company', 2026)$$,
  '42501', null, 'agent du courrier : ne crée pas de dossier');
reset role;

select pg_temp.login('consulaire@ccaimag.test');
select throws_ok($$update public.membership_applications set amount = 1$$, '42501', null, 'le montant ne se saisit pas');
select throws_ok($$delete from public.membership_applications$$, '42501', null, 'un dossier ne se supprime pas');
select is_empty($$update public.ref_membership_fees set national_amount = 1 returning code$$, 'le poste ne modifie pas le barème');

-- ------------------------------------------------------------------ inscription
with n as (
  insert into public.membership_applications (kind, entity_type, year, form, fee_code, fee_regime)
  values ('new', 'company', (select n from y), jsonb_build_object('legal_name', 'Essai Adhésion pgTAP', 'legal_form_code', 'SARL',
    'sector_code', 'IND', 'employees_men', '12', 'email', '', 'status', 'struck_off', 'contacts',
    jsonb_build_array(jsonb_build_object('role', 'Gérant', 'full_name', 'Ada Test', 'phone', '077000000'))), 'SARL', 'foreign')
  returning id)
insert into d select 'new', id from n;
select is((select amount from public.membership_applications where id = (select id from d where k = 'new')), 70000::numeric, 'montant lu dans le barème');
select matches((select reference from public.membership_applications where id = (select id from d where k = 'new')), '^ADH-[0-9]{4}-[0-9]{6}$', 'numéro de dossier attribué');
select throws_ok($$update public.membership_applications set status = 'registered' where id = (select id from d where k = 'new')$$,
  '42501', null, 'pas d''enregistrement hors de la fonction');
select throws_ok($$select public.register_membership_application((select id from d where k = 'new'))$$, '22023', null, 'catégorie exigée');
update public.membership_applications set form = form || '{"category_code": "COM_1"}' where id = (select id from d where k = 'new');
select throws_ok($$select public.register_membership_application((select id from d where k = 'new'))$$, '23514', null, 'catégorie d''une autre section refusée');
update public.membership_applications set form = form || '{"category_code": "IND_2"}' where id = (select id from d where k = 'new');
select lives_ok($$insert into d select 'co', public.register_membership_application((select id from d where k = 'new'))$$, 'inscription enregistrée');
select is((select category_code || ' ' || employees_men || ' ' || status || ' ' || coalesce(email, 'vide') from public.companies where id = (select id from d where k = 'co')),
  'IND_2 12 active vide', 'fiche créée depuis le formulaire, statut jamais repris du formulaire');
select is((select full_name from public.company_contacts where company_id = (select id from d where k = 'co') and is_primary), 'Ada Test', 'contact créé');
select is((select status || ' ' || amount from public.company_memberships where company_id = (select id from d where k = 'co')), 'due 70000', 'cotisation à régler');
select is((select last_paid_year from public.company_followup where id = (select id from d where k = 'co')), null, 'suivi : jamais réglée');
select ok((select missing @> array['e-mail', 'NIF'] from public.company_followup where id = (select id from d where k = 'co')), 'suivi : informations manquantes');
select throws_ok($$select public.register_membership_application((select id from d where k = 'new'))$$, '22023', null, 'pas deux fois');
select throws_ok($$update public.membership_applications set form = '{}' where id = (select id from d where k = 'new')$$, '23514', null, 'contenu figé');

-- ------------------------------------------------------------------ paiement ensuite
select throws_ok($$update public.membership_applications set payment_method = 'cash', paid_on = current_date + 1 where id = (select id from d where k = 'new')$$,
  '23514', null, 'paiement futur refusé');
update public.membership_applications set payment_method = 'airtel', paid_on = current_date, receipt_reference = 'R1', pieces = '{statuts}' where id = (select id from d where k = 'new');
select is((select status || ' ' || receipt_reference from public.company_memberships where company_id = (select id from d where k = 'co')), 'paid R1', 'cotisation réglée');

select throws_ok($$update public.membership_applications set signed_on = current_date - 9 where id = (select id from d where k = 'new')$$, '23514', null, 'date de signature figée');
select throws_ok($$update public.membership_applications set registered_at = now() - interval '9 days' where id = (select id from d where k = 'new')$$, '42501', null, 'trace d''enregistrement non modifiable');
select ok((select registered_by = auth.uid() and registered_at is not null from public.membership_applications where id = (select id from d where k = 'new')), 'trace d''enregistrement posée par la base');
select throws_ok($$update public.company_memberships set amount = 1 where company_id = (select id from d where k = 'co')$$, '23514', null, 'montant non modifiable depuis la fiche');
reset role;
-- Agent qui modifie les fiches sans voir les dossiers d'adhésion.
delete from public.user_roles where user_id = (select id from public.profiles where email = 'agent.formalites@ccaimag.test');
insert into public.user_roles (user_id, role_id) select p.id, r.id from public.profiles p, public.roles r where p.email = 'agent.formalites@ccaimag.test' and r.code = 'agent_consulaire';
select pg_temp.login('agent.formalites@ccaimag.test');
select throws_ok($$update public.company_memberships set amount = 1 where company_id = (select id from d where k = 'co')$$, '23514', null, 'même sans voir le dossier : refusé');
reset role;
select pg_temp.login('consulaire@ccaimag.test');

-- ------------------------------------------------------------------ réinscription
select throws_ok($$insert into public.membership_applications (kind, entity_type, year, company_id) values ('renewal', 'company', (select n from y), (select id from d where k = 'co'))$$,
  '23505', null, 'une seule adhésion par an');
with n as (
  insert into public.membership_applications (kind, entity_type, year, company_id, form, fee_code, fee_regime)
  values ('renewal', 'company', (select n + 1 from y), (select id from d where k = 'co'),
    '{"legal_name": "Essai Adhésion pgTAP", "sector_code": "SER", "category_code": "SER_5", "phone": "066000000"}', 'SARL', 'national') returning id)
insert into d select 'ren', id from n;
reset role;
update public.ref_membership_fees set national_amount = 55000 where code = 'SARL';
select pg_temp.login('consulaire@ccaimag.test');
select is(public.register_membership_application((select id from d where k = 'ren')), (select id from d where k = 'co'), 'réinscription sur la même fiche');
select is((select category_code || ' ' || phone || ' ' || employees_men from public.companies where id = (select id from d where k = 'co')), 'SER_5 066000000 12',
  'fiche mise à jour, le reste conservé');
select is((select m.amount || ' ' || a.amount from public.company_memberships m join public.membership_applications a on a.company_id = m.company_id and a.year = m.year where a.id = (select id from d where k = 'ren')),
  '55000 55000', 'barème changé entre-temps : dossier et cotisation au même montant');
with n as (insert into public.membership_applications (kind, entity_type, year) values ('new', 'cooperative', (select n from y)) returning id)
insert into d select 'can', id from n;
select lives_ok($$select public.cancel_membership_application((select id from d where k = 'can'))$$, 'abandon d''un dossier');
reset role;

select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.membership_applications), 0, 'dossiers invisibles sans le droit');
select throws_ok($$select public.register_membership_application((select id from d where k = 'can'))$$, '42501', null, 'enregistrement refusé sans le droit');
reset role;

select * from finish();
rollback;
