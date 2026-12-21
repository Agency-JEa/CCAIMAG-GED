-- Tests phase 7 : administration des comptes, anti-élévation, circuits, paramètres, journal,
-- tableau de bord, dépôts abandonnés.
-- Lancer : npx supabase test db
begin;
select plan(29);

create temp table ids on commit drop as select p.email, p.id from public.profiles p;
grant select on ids to authenticated, anon, service_role;

create or replace function pg_temp.login(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from ids where email = p_email), 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create or replace function pg_temp.uid(p_email text) returns uuid language sql as $$
  select id from ids where email = p_email $$;
grant execute on function pg_temp.uid(text) to authenticated;
create or replace function pg_temp.role(p_code text) returns uuid language sql as $$
  select id from public.roles where code = p_code $$;
grant execute on function pg_temp.role(text) to authenticated;
create or replace function pg_temp.perm(p_code text) returns uuid language sql as $$
  select id from public.permissions where code = p_code $$;
grant execute on function pg_temp.perm(text) to authenticated;
create or replace function pg_temp.profile(p_email text) returns text language sql security definer as $$
  select concat_ws('|', full_name, is_active, clearance_rank) from public.profiles where email = p_email $$;
grant execute on function pg_temp.profile(text) to authenticated;

-- ------------------------------------------------------------ comptes (admin.users)
select pg_temp.login('admin@ccaimag.test');
select lives_ok($$update public.profiles set job_title = 'Agent de guichet' where id = pg_temp.uid('consulaire@ccaimag.test')$$,
  'administration : modifie la fonction d''un agent');
select lives_ok($$update public.profiles set is_active = false where id = pg_temp.uid('consulaire@ccaimag.test')$$,
  'administration : désactive un compte');
select throws_ok($$update public.profiles set is_active = false where id = pg_temp.uid('admin@ccaimag.test')$$,
  '42501', null, 'administration : ne se désactive pas elle-même');
select throws_ok($$update public.profiles set clearance_rank = 3 where id = pg_temp.uid('referent@ccaimag.test')$$,
  '42501', null, 'administration technique : ne fixe pas les habilitations');
select throws_ok($$insert into public.department_members (user_id, department_id, is_primary)
  values (pg_temp.uid('admin@ccaimag.test'), (select id from public.departments where code = 'DG'), false)$$,
  '42501', null, 'administration : ne change pas ses propres rattachements');
select throws_ok($$insert into public.user_roles (user_id, role_id, granted_by)
  values (pg_temp.uid('referent@ccaimag.test'), pg_temp.role('direction_generale'), pg_temp.uid('admin@ccaimag.test'))$$,
  '42501', null, 'anti-élévation : pas de rôle portant un droit d''administration que l''on n''a pas');
select lives_ok($$insert into public.user_roles (user_id, role_id, granted_by)
  values (pg_temp.uid('referent@ccaimag.test'), pg_temp.role('agent_consulaire'), pg_temp.uid('admin@ccaimag.test'))$$,
  'administration : attribue un rôle métier');
-- Rôle propre à la Chambre : composable, sans droit d'administration manquant.
insert into public.roles (code, name, description, is_system) values ('test_lecteur', 'Lecteur de test', 'Test', false);
select throws_ok($$insert into public.role_permissions (role_id, permission_id, scope)
  values (pg_temp.role('test_lecteur'), pg_temp.perm('admin.clearances'), 'all')$$,
  '42501', null, 'anti-élévation : pas de droit d''administration non détenu dans un rôle composé');
reset role;
select pg_temp.login('admin@ccaimag.test');
select lives_ok($$insert into public.role_permissions (role_id, permission_id, scope)
  values (pg_temp.role('test_lecteur'), pg_temp.perm('documents.read'), 'department')$$,
  'administration : compose un rôle de la Chambre');
reset role;

-- ------------------------------------------------------------ agent ordinaire
select pg_temp.login('referent@ccaimag.test');
select lives_ok($$update public.profiles set phone = '+241 01 23 45 67' where id = pg_temp.uid('referent@ccaimag.test')$$,
  'agent : modifie son téléphone');
select throws_ok($$update public.profiles set clearance_rank = 4 where id = pg_temp.uid('referent@ccaimag.test')$$,
  '42501', null, 'agent : ne change pas sa propre habilitation');
update public.profiles set full_name = 'Pirate' where id = pg_temp.uid('agent.formalites@ccaimag.test');
reset role;
select is(split_part(pg_temp.profile('agent.formalites@ccaimag.test'), '|', 1), 'Éric Nguema', 'agent : ne modifie pas le compte d''un autre');

-- ------------------------------------------------------------ habilitations (admin.clearances, DG)
select pg_temp.login('dg@ccaimag.test');
select lives_ok($$update public.profiles set clearance_rank = 3 where id = pg_temp.uid('referent@ccaimag.test')$$,
  'Direction générale : fixe une habilitation jusqu''à la sienne');
select throws_ok($$update public.profiles set clearance_rank = 5 where id = pg_temp.uid('referent@ccaimag.test')$$,
  '42501', null, 'Direction générale : pas au-dessus de la sienne');
select throws_ok($$update public.profiles set is_active = false where id = pg_temp.uid('referent@ccaimag.test')$$,
  '42501', null, 'Direction générale : l''activation reste à l''administration');
reset role;

-- ------------------------------------------------------------ circuits et paramètres
select pg_temp.login('admin@ccaimag.test');
select lives_ok($$update public.workflow_steps set sla_days = 2 where code = 'visa' and workflow_id = (select id from public.workflows where code = 'certificat_origine')$$,
  'administration : change le délai d''une étape');
select throws_ok($$update public.workflow_steps set pool_permission = 'documents.read' where code = 'visa'$$,
  '42501', null, 'administration : la règle d''une étape ne change pas par l''API');
select throws_ok($$update public.app_settings set value = '"tard"' where key = 'circuits.heure_echeance'$$,
  '23514', null, 'paramètres : heure d''échéance contrôlée');
select lives_ok($$update public.app_settings set value = '16' where key = 'circuits.heure_echeance'$$,
  'paramètres : heure d''échéance modifiée');
select throws_ok($$update public.app_settings set value = '["inconnu"]' where key = 'securite.mfa_obligatoire_roles'$$,
  '23514', null, 'paramètres : liste de rôles contrôlée');
reset role;
select pg_temp.login('agent.formalites@ccaimag.test');
update public.workflow_steps set sla_days = 30 where code = 'visa';
reset role;
select is((select sla_days from public.workflow_steps where code = 'visa' and workflow_id = (select id from public.workflows where code = 'certificat_origine')),
  2, 'agent : ne change pas les délais');

-- ------------------------------------------------------------ journal
select pg_temp.login('admin@ccaimag.test');
select ok((select count(*) from public.search_audit('profiles.update')) > 0, 'journal : la modification d''un compte est tracée et retrouvée');
select ok(not exists (select 1 from public.search_audit() where coalesce(total_count, 0) > 0
                       and id in (select id from public.audit_logs where confidentiality_rank > 1)),
  'journal : rien au-dessus de l''habilitation de l''administrateur');
reset role;
select pg_temp.login('agent.formalites@ccaimag.test');
select is((select count(*)::int from public.search_audit()), 0, 'journal : réservé à audit.read');
reset role;

-- ------------------------------------------------------------ tableau de bord
select pg_temp.login('dg@ccaimag.test');
select ok((public.dashboard_stats(current_date - 30, current_date) ->> 'tasks_open') is not null, 'tableau de bord : indicateurs calculés');
select throws_ok($$select public.dashboard_stats(current_date, current_date - 1)$$, '22023', null, 'tableau de bord : période contrôlée');
reset role;
select pg_temp.login('inactif@ccaimag.test');
select is((public.dashboard_stats(current_date - 365, current_date) ->> 'documents')::int, 0, 'compte désactivé : aucun indicateur');
reset role;

-- ------------------------------------------------------------ dépôts abandonnés
select pg_temp.login('agent.formalites@ccaimag.test');
insert into public.documents (title, type_id, category_id, department_id)
  values ('Dépôt oublié', (select id from public.document_types where code = 'piece_justificative'),
          (select id from public.document_categories where code = '310'), (select id from public.departments where code = 'FORM'));
reset role;
update public.documents set created_at = now() - interval '2 days' where title = 'Dépôt oublié';
select private.close_abandoned_uploads();
select is((select status from public.documents where title = 'Dépôt oublié'), 'cancelled', 'brouillon vide de plus de 24 h abandonné, pas supprimé');
select ok(exists (select 1 from cron.job where jobname = 'ccaimag-depots-abandonnes'), 'tâche planifiée en place');

select * from finish();
rollback;
