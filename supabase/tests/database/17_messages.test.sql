-- Tests : envois groupés ciblés et messages individuels.
begin;
select plan(26);
create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated;
create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
delete from public.user_roles where user_id = (select id from ids where email = 'consulaire@ccaimag.test');
insert into public.user_roles (user_id, role_id)
select i.id, r.id from ids i, public.roles r where i.email = 'consulaire@ccaimag.test' and r.code = 'gestion_adhesions';
-- Jeu isolé : une province où seules ces fiches comptent.
insert into public.ref_provinces (code, label) values ('TST', 'Province de test');
insert into public.companies (consular_number, legal_name, sector_code, category_code, province_code, email, mailing_opt_out, status) values
  ('PGTAP-MSG-0', 'Test A', 'IND', 'IND_1', 'TST', 'a@pgtap.test', false, 'active'),
  ('PGTAP-MSG-1', 'Test A bis', 'IND', 'IND_1', 'TST', 'A@pgtap.test', false, 'active'),
  ('PGTAP-MSG-2', 'Test B', 'COM', 'COM_1', 'TST', 'b@pgtap.test', false, 'active'),
  ('PGTAP-MSG-3', 'Test C', 'COM', 'COM_1', 'TST', 'c@pgtap.test', true, 'active'),
  ('PGTAP-MSG-4', 'Test D', 'COM', 'COM_2', 'TST', null, false, 'active'),
  ('PGTAP-MSG-5', 'Test E', 'COM', 'COM_2', 'TST', 'e@pgtap.test', false, 'suspended');
insert into public.company_memberships (company_id, year, status, amount, paid_on)
select id, extract(year from now() at time zone 'Africa/Libreville')::int, 'paid', 1, current_date from public.companies where legal_name = 'Test B' and province_code = 'TST';
update public.companies set phone = '077 00 00 01' where consular_number = 'PGTAP-MSG-2';
create temp table m (id uuid) on commit drop;
grant select, insert on m to authenticated;

select pg_temp.login('courrier@ccaimag.test');
select is((public.mailing_audience('{"province": "TST"}') ->> 'targeted')::int, 0, 'sans le droit : audience vide');
select throws_ok($$select public.create_mailing('Objet', 'Corps du message', '{}', true)$$, '42501', null, 'sans le droit : pas d''envoi');
reset role;

select pg_temp.login('consulaire@ccaimag.test');
select is(public.mailing_audience('{"province": "TST"}'), '{"targeted": 5, "reachable": 2, "without_email": 1, "opted_out": 1}'::jsonb,
  'audience : suspendue exclue, doublon compté une fois, opposition respectée');
select is((public.mailing_audience('{"province": "TST", "sector": "IND"}') ->> 'reachable')::int, 1, 'ciblage par section');
select is((public.mailing_audience('{"province": "TST", "category": "COM_2"}') ->> 'reachable')::int, 0, 'ciblage par catégorie');
select is((public.mailing_audience('{"province": "TST", "dues": "paid"}') ->> 'targeted')::int, 1, 'ciblage : à jour');
select is((public.mailing_audience('{"province": "TST", "dues": "late"}') ->> 'targeted')::int, 4, 'ciblage : non réglées');
select throws_ok($$select public.create_mailing('Objet', 'Corps du message', '{"province": "TST", "category": "COM_2"}', true)$$, '22023', null, 'aucun destinataire : refusé');
insert into m select public.create_mailing('Objet', 'Corps du message', '{"province": "TST"}', true);
select is((select recipient_count from public.mailings where id = (select id from m)), 2, 'destinataires figés');
select throws_ok($$insert into public.mailing_recipients (mailing_id, legal_name, email) values ((select id from m), 'Intrus', 'x@pgtap.test')$$, '42501', null, 'pas d''ajout après coup');
select throws_ok($$update public.mailings set body = 'Autre texte' where id = (select id from m)$$, '42501', null, 'texte figé');
select lives_ok($$insert into public.company_messages (company_id, channel, recipient, body)
  select id, 'whatsapp', '24177000001', 'Bonjour' from public.companies where legal_name = 'Test B' and province_code = 'TST'$$, 'message individuel tracé');
select throws_ok($$insert into public.company_messages (company_id, channel, recipient, body)
  select id, 'whatsapp', '24177999999', 'Bonjour' from public.companies where consular_number = 'PGTAP-MSG-2'$$, '23514', null, 'numéro étranger à la fiche : refusé');
select throws_ok($$insert into public.company_messages (company_id, channel, recipient, body)
  select id, 'whatsapp', '33977000001', 'Bonjour' from public.companies where consular_number = 'PGTAP-MSG-2'$$, '23514', null, 'même numéro, autre pays : refusé');
update public.mailing_recipients set attempted_at = now() where mailing_id = (select id from m);
update public.mailing_recipients set attempted_at = null where mailing_id = (select id from m);
select is((select count(*)::int from public.mailing_recipients where mailing_id = (select id from m) and attempted_at is null), 0, 'heure de tentative ineffaçable');
select lives_ok($$select 1 from public.companies where mailing_opt_out and email in ('C@PGTAP.TEST')$$, 'recherche des désinscrits');
select throws_ok($$update public.mailings set recipient_count = 0 where id = (select id from m)$$, '42501', null, 'liste impossible à rouvrir');
select throws_ok($$update public.mailings set finished_at = now() where id = (select id from m)$$, '23514', null, 'fin refusée tant qu''il reste des destinataires');
-- Envoi fabriqué sans passer par create_mailing.
insert into public.mailings (subject, body, filters, is_simulated) values ('Fabriqué', 'Corps du message', '{"province": "TST"}', false);
select throws_ok($$insert into public.mailing_recipients (mailing_id, legal_name, email) select id, 'Victime', 'victime@pgtap.test' from public.mailings where subject = 'Fabriqué'$$, '42501', null, 'adresse extérieure refusée');
select throws_ok($$insert into public.mailing_recipients (mailing_id, company_id, legal_name, email)
  select m.id, c.id, c.legal_name, c.email from public.mailings m, public.companies c where m.subject = 'Fabriqué' and c.consular_number = 'PGTAP-MSG-3'$$, '42501', null, 'entreprise désinscrite refusée');
select throws_ok($$insert into public.mailing_recipients (mailing_id, company_id, legal_name, email)
  select m.id, c.id, c.legal_name, c.email from public.mailings m, public.companies c where m.subject = 'Fabriqué' and c.consular_number = 'PGTAP-MSG-5'$$, '42501', null, 'entreprise suspendue refusée');
reset role;
update public.companies set mailing_opt_out = true where consular_number = 'PGTAP-MSG-1';
select pg_temp.login('consulaire@ccaimag.test');
select is((public.mailing_audience('{"province": "TST"}') ->> 'reachable')::int, 1, 'une adresse désinscrite l''est pour toutes ses fiches');
select lives_ok($$update public.mailing_recipients set status = 'sent' where mailing_id = (select id from m)$$, 'suivi de l''envoi');
reset role;

select pg_temp.login('resp.consulaire@ccaimag.test');
select is_empty($$update public.mailing_recipients set status = 'sent' where mailing_id = (select id from m) returning id$$, 'l''envoi d''une autre personne n''est pas modifiable');
reset role;
select pg_temp.login('courrier@ccaimag.test');
select is((select count(*)::int from public.mailings), 0, 'envois invisibles sans le droit');
select is((select count(*)::int from public.company_messages), 0, 'messages invisibles sans le droit');
reset role;
select * from finish();
rollback;
