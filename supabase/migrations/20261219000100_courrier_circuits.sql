-- Phase 5 : courrier entrant, courrier sortant, moteur de circuits, tâches, notifications.
--
-- Principes (analyse de phase 0, section 6) :
-- - un courrier est un document de la GED enrichi d'une ligne mail_incoming ou mail_outgoing :
--   droits, recherche, versions et journal restent communs ;
-- - les circuits sont des données (workflows, workflow_steps, workflow_transitions), versionnés :
--   un dossier en cours termine sur la version avec laquelle il a commencé ;
-- - une seule porte pour faire avancer un dossier : public.workflow_perform, qui vérifie le droit,
--   ferme la tâche, crée la suivante, calcule l'échéance, met à jour le statut du document,
--   journalise et notifie, dans une seule transaction ;
-- - une tâche donne accès en lecture au document, toujours plafonné par l'habilitation :
--   une affectation à quelqu'un qui n'est pas habilité est refusée.
--
-- SECURITY DEFINER : les fonctions du moteur écrivent dans des tables fermées aux agents
-- (instances, tâches, actions, notifications) et doivent connaître les droits d'autres agents
-- (à qui confier la tâche suivante). Elles revérifient toutes le droit de l'agent connecté en
-- tête, search_path vide ; les fonctions qui portent sur un autre agent sont internes (execute
-- retiré à authenticated).

-- ===========================================================================
-- 1. Jours fériés et jours ouvrés
-- ===========================================================================
create table public.holidays (
  day date primary key,
  label text not null check (char_length(trim(label)) between 2 and 120),
  is_provisional boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.holidays enable row level security;
revoke all on public.holidays from anon, authenticated;
grant select, insert, update, delete on public.holidays to authenticated;
create policy holidays_select on public.holidays for select to authenticated using ((select private.is_active_user()));
create policy holidays_insert on public.holidays for insert to authenticated with check ((select private.has_permission('admin.settings')));
create policy holidays_update on public.holidays for update to authenticated
  using ((select private.has_permission('admin.settings'))) with check ((select private.has_permission('admin.settings')));
create policy holidays_delete on public.holidays for delete to authenticated using ((select private.has_permission('admin.settings')));
create trigger holidays_audit after insert or update or delete on public.holidays
  for each row execute function private.audit_row();

-- Proposition à valider : jours fériés fixes seulement. Les fêtes mobiles (lundi de Pâques,
-- Ascension, Pentecôte, Aïd el-Fitr, Aïd el-Kébir) sont ajoutées chaque année par l'administration.
insert into public.holidays (day, label) values
  ('2026-01-01', 'Jour de l''an'), ('2026-04-17', 'Journée des droits de la femme'),
  ('2026-05-01', 'Fête du travail'), ('2026-08-16', 'Fête de l''indépendance'),
  ('2026-08-17', 'Fête de l''indépendance'), ('2026-11-01', 'Toussaint'), ('2026-12-25', 'Noël'),
  ('2027-01-01', 'Jour de l''an'), ('2027-04-17', 'Journée des droits de la femme'),
  ('2027-05-01', 'Fête du travail'), ('2027-08-16', 'Fête de l''indépendance'),
  ('2027-08-17', 'Fête de l''indépendance'), ('2027-11-01', 'Toussaint'), ('2027-12-25', 'Noël')
on conflict (day) do nothing;

insert into public.app_settings (key, value, description, is_provisional) values
  ('circuits.alerte_echeance_heures', '24', 'Nombre d''heures avant l''échéance d''une tâche où son titulaire est prévenu.', true),
  ('circuits.heure_echeance', '17', 'Heure (Libreville) à laquelle une échéance tombe le dernier jour ouvré.', true)
on conflict (key) do nothing;

-- Échéance : n jours ouvrés après p_from (samedi, dimanche et jours fériés exclus), à l'heure
-- fixée par le paramètre circuits.heure_echeance, heure de Libreville.
create or replace function private.add_working_days(p_from timestamptz, p_days integer)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := (p_from at time zone 'Africa/Libreville')::date;
  v_left integer := greatest(coalesce(p_days, 0), 0);
  v_hour integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'circuits.heure_echeance'), 17);
begin
  while v_left > 0 loop
    v_day := v_day + 1;
    if extract(isodow from v_day) < 6 and not exists (select 1 from public.holidays h where h.day = v_day) then
      v_left := v_left - 1;
    end if;
  end loop;
  return (v_day + make_time(v_hour, 0, 0)) at time zone 'Africa/Libreville';
end;
$$;
revoke all on function private.add_working_days(timestamptz, integer) from public, anon;
grant execute on function private.add_working_days(timestamptz, integer) to authenticated;

-- ===========================================================================
-- 2. Courrier
-- ===========================================================================
create table public.mail_incoming (
  document_id uuid primary key references public.documents (id) on delete restrict,
  reference text unique,
  received_on date not null default ((now() at time zone 'Africa/Libreville')::date)
    check (received_on between date '2000-01-01' and ((now() at time zone 'Africa/Libreville')::date + 1)),
  channel text not null default 'post' check (channel in ('post', 'hand', 'email', 'courier', 'other')),
  sender_name text not null check (char_length(trim(sender_name)) between 2 and 300),
  sender_reference text check (char_length(sender_reference) <= 100),
  sender_company_id uuid references public.companies (id) on delete restrict,
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  response_due_on date check (response_due_on >= date '2000-01-01'),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index mail_incoming_company_idx on public.mail_incoming (sender_company_id);

create table public.mail_outgoing (
  document_id uuid primary key references public.documents (id) on delete restrict,
  reference text unique,
  in_reply_to uuid references public.documents (id) on delete restrict,
  recipient_name text not null check (char_length(trim(recipient_name)) between 2 and 300),
  recipient_company_id uuid references public.companies (id) on delete restrict,
  recipient_address text check (char_length(recipient_address) <= 500),
  recipient_email text check (recipient_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(recipient_email) <= 254),
  signed_by uuid references public.profiles (id),
  signed_at timestamptz,
  sent_on date,
  sent_channel text check (sent_channel in ('post', 'hand', 'email', 'courier', 'other')),
  sent_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index mail_outgoing_reply_idx on public.mail_outgoing (in_reply_to);

-- Colonnes système (numéro, signature, envoi, auteur) : jamais fournies par un agent.
create or replace function private.prepare_mail()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.reference := null;
      new.created_by := (select auth.uid());
      new.created_at := now();
      if tg_table_name = 'mail_outgoing' then
        new.signed_by := null; new.signed_at := null; new.sent_on := null; new.sent_channel := null; new.sent_by := null;
      end if;
    else
      new.reference := old.reference;
      new.created_by := old.created_by;
      new.created_at := old.created_at;
      new.document_id := old.document_id;
      if tg_table_name = 'mail_outgoing' then
        new.in_reply_to := old.in_reply_to;
        new.signed_by := old.signed_by; new.signed_at := old.signed_at; new.sent_on := old.sent_on;
        new.sent_channel := old.sent_channel; new.sent_by := old.sent_by;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.prepare_mail() from public, anon, authenticated;
create trigger mail_incoming_prepare before insert or update on public.mail_incoming
  for each row execute function private.prepare_mail();
create trigger mail_outgoing_prepare before insert or update on public.mail_outgoing
  for each row execute function private.prepare_mail();

-- ===========================================================================
-- 3. Circuits (données)
-- ===========================================================================
create table public.workflows (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[a-z_]{3,40}$'),
  version integer not null default 1 check (version >= 1),
  label text not null,
  applies_to text not null check (applies_to in ('mail_incoming', 'mail_outgoing')),
  is_active boolean not null default true,
  is_provisional boolean not null default true,
  created_at timestamptz not null default now(),
  unique (code, version)
);
-- Une seule version active par circuit.
create unique index workflows_active_idx on public.workflows (code) where is_active;

create table public.workflow_steps (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete restrict,
  code text not null check (code ~ '^[a-z_]{2,40}$'),
  label text not null,
  position integer not null,
  -- pool : agents du service qui détiennent pool_permission (service fixé par pool_department_code,
  --        sinon service responsable du dossier) ; chosen_user : agent désigné par l'action
  --        (ou, au retour, celui qui a tenu l'étape la dernière fois) ; initiator : auteur du dossier.
  assignee_kind text not null check (assignee_kind in ('pool', 'chosen_user', 'initiator')),
  pool_permission text references public.permissions (code),
  pool_department_code text,
  sla_days integer not null default 2 check (sla_days between 0 and 60),
  document_status text not null check (document_status in ('in_progress', 'pending_validation', 'validated')),
  allows_edit boolean not null default false,
  is_initial boolean not null default false,
  unique (workflow_id, code),
  check (assignee_kind <> 'pool' or pool_permission is not null)
);

create table public.workflow_transitions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete restrict,
  from_step_id uuid not null references public.workflow_steps (id) on delete restrict,
  action text not null check (action ~ '^[a-z_]{2,40}$'),
  label text not null,
  to_step_id uuid references public.workflow_steps (id) on delete restrict,
  outcome text check (outcome in ('completed', 'rejected')),
  required_permission text references public.permissions (code),
  requires_comment boolean not null default false,
  payload_kind text check (payload_kind in ('department', 'user', 'sending')),
  effect text check (effect in ('sign')),
  tone text not null default 'primary' check (tone in ('primary', 'secondary', 'danger')),
  position integer not null default 0,
  unique (from_step_id, action),
  check ((to_step_id is null) = (outcome is not null))
);

create table public.workflow_instances (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows (id) on delete restrict,
  document_id uuid not null references public.documents (id) on delete restrict,
  department_id uuid not null references public.departments (id),
  current_step_id uuid references public.workflow_steps (id),
  status text not null default 'running' check (status in ('running', 'completed', 'rejected', 'cancelled')),
  initiator_id uuid not null references public.profiles (id),
  started_at timestamptz not null default now(),
  due_at timestamptz,
  completed_at timestamptz
);
create unique index workflow_instances_running_idx on public.workflow_instances (document_id) where status = 'running';
create index workflow_instances_document_idx on public.workflow_instances (document_id);

create table public.workflow_tasks (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid not null references public.workflow_instances (id) on delete restrict,
  step_id uuid not null references public.workflow_steps (id),
  assigned_user_id uuid references public.profiles (id),
  assigned_department_id uuid references public.departments (id),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  taken_by uuid references public.profiles (id),
  taken_at timestamptz,
  due_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id),
  due_soon_notified_at timestamptz,
  overdue_notified_at timestamptz,
  created_at timestamptz not null default now(),
  check (assigned_user_id is not null or assigned_department_id is not null)
);
create index workflow_tasks_instance_idx on public.workflow_tasks (instance_id);
create index workflow_tasks_open_user_idx on public.workflow_tasks (assigned_user_id) where status = 'open';
create index workflow_tasks_open_department_idx on public.workflow_tasks (assigned_department_id) where status = 'open';
create unique index workflow_tasks_one_open_idx on public.workflow_tasks (instance_id) where status = 'open';

-- Actions : trace immuable de chaque geste (aucune modification, aucune suppression).
create table public.workflow_actions (
  id bigint generated always as identity primary key,
  instance_id uuid not null references public.workflow_instances (id) on delete restrict,
  task_id uuid references public.workflow_tasks (id),
  action text not null,
  actor_id uuid references public.profiles (id),
  comment text check (char_length(comment) <= 4000),
  from_step_id uuid references public.workflow_steps (id),
  to_step_id uuid references public.workflow_steps (id),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index workflow_actions_instance_idx on public.workflow_actions (instance_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('task', 'returned', 'rejected', 'completed', 'due_soon', 'overdue', 'instruction')),
  title text not null check (char_length(title) <= 300),
  body text check (char_length(body) <= 1000),
  document_id uuid references public.documents (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- Circuits du pilote (proposition, à valider : questions 4 et 5 de la phase 0)
-- ---------------------------------------------------------------------------
do $$
declare
  w_in uuid; w_out uuid;
  s_dg uuid; s_chef uuid; s_trait uuid; s_visa uuid;
  o_red uuid; o_visa uuid; o_sign uuid; o_envoi uuid;
begin
  insert into public.workflows (code, label, applies_to) values ('courrier_entrant', 'Courrier entrant', 'mail_incoming') returning id into w_in;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, pool_department_code, sla_days, document_status, is_initial)
    values (w_in, 'direction', 'Annotation par la Direction générale', 1, 'pool', 'workflow.instruct', 'DG', 1, 'in_progress', true) returning id into s_dg;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status)
    values (w_in, 'service', 'Répartition par le chef de service', 2, 'pool', 'workflow.assign', 1, 'in_progress') returning id into s_chef;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, sla_days, document_status, allows_edit)
    values (w_in, 'traitement', 'Traitement', 3, 'chosen_user', 5, 'in_progress', true) returning id into s_trait;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status)
    values (w_in, 'visa', 'Visa du chef de service', 4, 'pool', 'workflow.approve', 2, 'pending_validation') returning id into s_visa;

  insert into public.workflow_transitions (workflow_id, from_step_id, action, label, to_step_id, outcome, required_permission, requires_comment, payload_kind, tone, position) values
    (w_in, s_dg, 'assign_department', 'Affecter à un service', s_chef, null, 'workflow.assign', false, 'department', 'primary', 1),
    (w_in, s_dg, 'close', 'Classer sans suite', null, 'completed', 'workflow.instruct', true, null, 'secondary', 2),
    (w_in, s_chef, 'assign_user', 'Confier à un agent', s_trait, null, 'workflow.assign', false, 'user', 'primary', 1),
    (w_in, s_chef, 'process_self', 'Traiter moi-même', s_trait, null, 'workflow.assign', false, null, 'secondary', 2),
    (w_in, s_chef, 'return', 'Retourner à la Direction générale', s_dg, null, null, true, null, 'secondary', 3),
    (w_in, s_trait, 'submit', 'Soumettre au visa', s_visa, null, null, false, null, 'primary', 1),
    (w_in, s_trait, 'return', 'Retourner au chef de service', s_chef, null, null, true, null, 'secondary', 2),
    (w_in, s_visa, 'approve', 'Viser et clore', null, 'completed', 'workflow.approve', false, null, 'primary', 1),
    (w_in, s_visa, 'request_changes', 'Demander une correction', s_trait, null, null, true, null, 'secondary', 2);

  insert into public.workflows (code, label, applies_to) values ('courrier_sortant', 'Courrier sortant', 'mail_outgoing') returning id into w_out;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, sla_days, document_status, allows_edit, is_initial)
    values (w_out, 'redaction', 'Rédaction', 1, 'initiator', 3, 'in_progress', true, true) returning id into o_red;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status)
    values (w_out, 'visa', 'Visa du chef de service', 2, 'pool', 'workflow.approve', 2, 'pending_validation') returning id into o_visa;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, pool_department_code, sla_days, document_status)
    values (w_out, 'signature', 'Signature de la Direction générale', 3, 'pool', 'workflow.approve', 'DG', 2, 'pending_validation') returning id into o_sign;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, pool_department_code, sla_days, document_status)
    values (w_out, 'envoi', 'Envoi par le bureau du courrier', 4, 'pool', 'workflow.tasks', 'COUR', 1, 'validated') returning id into o_envoi;

  insert into public.workflow_transitions (workflow_id, from_step_id, action, label, to_step_id, outcome, required_permission, requires_comment, payload_kind, effect, tone, position) values
    (w_out, o_red, 'submit', 'Soumettre au visa', o_visa, null, null, false, null, null, 'primary', 1),
    (w_out, o_visa, 'approve', 'Viser et transmettre pour signature', o_sign, null, 'workflow.approve', false, null, null, 'primary', 1),
    (w_out, o_visa, 'request_changes', 'Demander une correction', o_red, null, null, true, null, null, 'secondary', 2),
    (w_out, o_visa, 'reject', 'Refuser', null, 'rejected', 'workflow.reject', true, null, null, 'danger', 3),
    (w_out, o_sign, 'approve', 'Signer', o_envoi, null, 'workflow.approve', false, null, 'sign', 'primary', 1),
    (w_out, o_sign, 'request_changes', 'Demander une correction', o_red, null, null, true, null, null, 'secondary', 2),
    (w_out, o_sign, 'reject', 'Refuser', null, 'rejected', 'workflow.reject', true, null, null, 'danger', 3),
    (w_out, o_envoi, 'record_sending', 'Enregistrer l''envoi', null, 'completed', null, false, 'sending', null, 'primary', 1);
end;
$$;

-- ===========================================================================
-- 4. Droits du moteur
-- ===========================================================================
-- Un agent (pas forcément celui qui est connecté) détient-il une permission dans un service,
-- au sens strict : rôle donné pour ce service, ou rôle général et appartenance au service ?
-- La portée « tous » ne fait pas entrer la Direction générale dans les files des services.
-- Interne : jamais exécutable par les agents.
create or replace function private.user_holds_in(p_user uuid, p_code text, p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pe on pe.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = p_user
      and pr.is_active
      and pe.code = p_code
      and (ur.expires_at is null or ur.expires_at > now())
      and (ur.department_id = p_department_id
           or (ur.department_id is null and exists (
                 select 1 from public.department_members dm
                 where dm.user_id = p_user and dm.department_id = p_department_id)))
  );
$$;
revoke all on function private.user_holds_in(uuid, text, uuid) from public, anon, authenticated;

-- Un agent peut-il tenir une tâche ouverte ? Désigné nommément, ou membre de la file de l'étape ;
-- toujours actif et habilité au niveau du document ; une tâche prise par un collègue lui revient.
create or replace function private.user_can_hold_task(p_user uuid, p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workflow_tasks t
    join public.workflow_instances i on i.id = t.instance_id
    join public.documents d on d.id = i.document_id
    join public.workflow_steps s on s.id = t.step_id
    join public.profiles pr on pr.id = p_user
    where t.id = p_task_id
      and t.status = 'open'
      and pr.is_active
      and pr.clearance_rank >= d.confidentiality_rank
      and (t.taken_by is null or t.taken_by = p_user)
      and (
        t.assigned_user_id = p_user
        or (t.assigned_user_id is null and s.assignee_kind = 'pool'
            and private.user_holds_in(p_user, s.pool_permission, t.assigned_department_id))
      )
  );
$$;
revoke all on function private.user_can_hold_task(uuid, uuid) from public, anon, authenticated;

-- Même question pour l'agent connecté (double authentification exigée).
create or replace function private.my_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mfa_satisfied() and private.user_can_hold_task((select auth.uid()), p_task_id);
$$;
revoke all on function private.my_task(uuid) from public, anon;
grant execute on function private.my_task(uuid) to authenticated;

-- Accès au document par le circuit : tâche ouverte qu'il peut tenir, ou tâche qu'il a tenue.
-- L'habilitation est revérifiée par les appelants (cleared_for).
create or replace function private.has_workflow_access(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mfa_satisfied() and private.is_active_user() and exists (
    select 1
    from public.workflow_instances i
    join public.workflow_tasks t on t.instance_id = i.id
    where i.document_id = p_document_id
      and (t.assigned_user_id = (select auth.uid())
           or t.taken_by = (select auth.uid())
           or t.completed_by = (select auth.uid())
           or (t.status = 'open' and private.user_can_hold_task((select auth.uid()), t.id)))
  );
$$;
revoke all on function private.has_workflow_access(uuid) from public, anon;
grant execute on function private.has_workflow_access(uuid) to authenticated;

-- Tâche ouverte, tenue par l'agent connecté, sur une étape où le dossier se modifie (rédaction,
-- traitement) : ouvre l'ajout de versions et la correction des métadonnées.
create or replace function private.has_edit_task(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workflow_instances i
    join public.workflow_tasks t on t.instance_id = i.id and t.status = 'open'
    join public.workflow_steps s on s.id = t.step_id and s.allows_edit
    where i.document_id = p_document_id and i.status = 'running'
      and private.my_task(t.id)
  );
$$;
revoke all on function private.has_edit_task(uuid) from public, anon;
grant execute on function private.has_edit_task(uuid) to authenticated;

-- ===========================================================================
-- 5. Documents : statuts du circuit et accès par tâche
-- ===========================================================================
create or replace function private.prepare_document()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_agent uuid := (select auth.uid());
  v_type public.document_types%rowtype;
  v_category public.document_categories%rowtype;
  v_field text;
  v_missing text[] := '{}';
begin
  if tg_op = 'INSERT' and v_agent is not null then
    new.created_by := v_agent;
    new.status := 'draft';
    new.registration_number := null;
    new.registered_at := null;
    new.current_version_id := null;
    new.version_count := 0;
  -- Les fonctions du moteur (propriétaire postgres) font avancer le statut ; un agent, jamais.
  elsif tg_op = 'UPDATE' and v_agent is not null and current_user = 'authenticated' then
    -- Colonnes gérées par la base seulement.
    new.registration_number := old.registration_number;
    new.registered_at := old.registered_at;
    new.current_version_id := old.current_version_id;
    new.version_count := old.version_count;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Seule transition permise à un agent en phase 4 : abandon de son propre brouillon.
    if new.status is distinct from old.status
       and not (old.status = 'draft' and new.status = 'cancelled' and old.created_by = v_agent) then
      raise exception 'Changement de statut non autorisé.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.status = 'cancelled' then
    return new;
  end if;

  -- Catégorie et type actifs (à la création ou quand ils changent), et compatibles.
  select * into v_category from public.document_categories where id = new.category_id;
  select * into v_type from public.document_types where id = new.type_id;
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id or new.type_id is distinct from old.type_id then
    if not v_category.is_active then
      raise exception 'Catégorie de classement inactive.' using errcode = 'check_violation';
    end if;
    if not v_type.is_active then
      raise exception 'Type de document inactif.' using errcode = 'check_violation';
    end if;
  end if;
  if v_type.category_id is not null
     and v_type.category_id <> new.category_id
     and v_type.category_id is distinct from v_category.parent_id then
    raise exception 'Le type « % » ne s''utilise pas dans la catégorie %.', v_type.label, v_category.code
      using errcode = 'check_violation';
  end if;

  if new.document_date is not null
     and (new.document_date < date '1850-01-01' or new.document_date > (now() at time zone 'Africa/Libreville')::date + 1) then
    raise exception 'Date du document hors période plausible.' using errcode = 'check_violation';
  end if;

  -- Mots-clés : minuscules, sans doublon ni vide, 60 caractères au plus.
  select coalesce(array_agg(k order by first_pos), '{}') into new.keywords
  from (
    select k, min(pos) as first_pos
    from unnest(new.keywords) with ordinality as u(raw, pos)
    cross join lateral (select lower(regexp_replace(trim(raw), '\s+', ' ', 'g')) as k) n
    where k <> ''
    group by k
  ) s;
  if exists (select 1 from unnest(new.keywords) k where length(k) > 60) then
    raise exception 'Mot-clé trop long (60 caractères au plus).' using errcode = 'check_violation';
  end if;

  foreach v_field in array v_type.required_fields loop
    if (v_field = 'subject' and nullif(trim(new.subject), '') is null)
       or (v_field = 'description' and nullif(trim(new.description), '') is null)
       or (v_field = 'document_date' and new.document_date is null)
       or (v_field = 'sender_label' and nullif(trim(new.sender_label), '') is null)
       or (v_field = 'recipient_label' and nullif(trim(new.recipient_label), '') is null)
       or (v_field = 'company_id' and new.company_id is null)
       or (v_field = 'keywords' and cardinality(new.keywords) = 0) then
      v_missing := v_missing || v_field;
    end if;
  end loop;
  if cardinality(v_missing) > 0 then
    raise exception 'Métadonnées obligatoires manquantes pour ce type : %.', array_to_string(v_missing, ', ')
      using errcode = 'not_null_violation';
  end if;

  new.search_text := private.normalize_search(
    new.registration_number, new.title, new.subject, new.description, new.sender_label,
    new.recipient_label, array_to_string(new.keywords, ' '));
  return new;
end;
$$;

-- Statuts d'un document en vie (métadonnées modifiables) et statuts où un fichier peut encore
-- changer (pas après la signature).
create or replace function private.can_edit_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id
      and d.status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
      and private.cleared_for(d.confidentiality_rank)
      and (private.can_on('documents.update_metadata', d.department_id, d.created_by)
           or private.has_edit_task(d.id))
  );
$$;

create or replace function private.can_add_version(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id
      and private.cleared_for(d.confidentiality_rank)
      and (
        (d.status = 'draft' and d.created_by = (select auth.uid()) and d.version_count = 0)
        or (d.status in ('registered', 'in_progress', 'pending_validation')
            and (private.can_on('documents.update_metadata', d.department_id, d.created_by)
                 or private.has_edit_task(d.id)))
      )
  );
$$;

create or replace function private.can_read_document_file(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id
      and d.status <> 'cancelled'
      and private.cleared_for(d.confidentiality_rank)
      and ((d.created_by = (select auth.uid()) and (d.status = 'draft' or private.holds_document_right()))
           or private.has_permission_in('documents.read', d.department_id)
           or (d.status <> 'draft' and private.has_workflow_access(d.id)))
  );
$$;

drop policy documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      (created_by = (select auth.uid())
        and (status in ('draft', 'cancelled') or private.holds_document_right()))
      or (status not in ('draft', 'cancelled') and (
            private.has_permission_in('documents.read', department_id)
         or private.has_permission_in('documents.read_metadata', department_id)
         or private.has_workflow_access(id)))
    )
  );

drop policy documents_update on public.documents;
create policy documents_update on public.documents
  for update to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      (status = 'draft' and created_by = (select auth.uid()))
      or (status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
          and (private.can_on('documents.update_metadata', department_id, created_by) or private.has_edit_task(id)))
    )
  )
  with check (
    private.cleared_for(confidentiality_rank)
    and (company_id is null or private.holds_permission('companies.read'))
    and (
      (status in ('draft', 'cancelled') and created_by = (select auth.uid())
        and private.can_on('documents.create', department_id, created_by))
      or (status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
          and (private.can_on('documents.update_metadata', department_id, created_by) or private.has_edit_task(id)))
    )
  );

create or replace function public.verify_document_version(p_version_id uuid, p_sha256 text, p_mime_type text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.document_versions%rowtype;
  v_document public.documents%rowtype;
  v_type public.document_types%rowtype;
  v_size bigint;
  v_object_mime text;
  v_number integer;
  v_was_draft boolean;
  v_discarded text[] := '{}';
begin
  select * into v_version from public.document_versions where id = p_version_id for update;
  if not found or v_version.status <> 'pending' then
    raise exception 'Version introuvable ou déjà contrôlée.' using errcode = 'invalid_parameter_value';
  end if;
  if p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Empreinte invalide.' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_document from public.documents where id = v_version.document_id for update;
  if v_document.status not in ('draft', 'registered', 'in_progress', 'pending_validation') then
    raise exception 'Ce document n''accepte plus de fichier.' using errcode = 'check_violation';
  end if;
  if v_document.status <> 'draft' and v_version.created_at < v_document.registered_at then
    raise exception 'Ce dépôt a été préparé avant l''enregistrement du document : déposez une nouvelle version.'
      using errcode = 'check_violation';
  end if;
  select * into v_type from public.document_types where id = v_document.type_id;

  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype' into v_size, v_object_mime
  from storage.objects o where o.bucket_id = 'documents' and o.name = v_version.storage_path;
  if v_size is null then
    raise exception 'Fichier absent du stockage.' using errcode = 'invalid_parameter_value';
  end if;
  if v_size > v_type.max_size_mb::bigint * 1024 * 1024 then
    raise exception 'Fichier trop volumineux pour ce type (% Mo au maximum).', v_type.max_size_mb
      using errcode = 'check_violation';
  end if;
  if v_object_mime is distinct from p_mime_type then
    raise exception 'Type de fichier déclaré incohérent.' using errcode = 'check_violation';
  end if;

  select coalesce(max(version_number), 0) + 1 into v_number
  from public.document_versions where document_id = v_document.id;

  update public.document_versions
    set status = 'verified', version_number = v_number, mime_type = p_mime_type,
        size_bytes = v_size, sha256 = p_sha256, verified_at = now()
    where id = p_version_id;

  v_was_draft := v_document.status = 'draft';
  update public.documents
    set current_version_id = p_version_id,
        version_count = version_count + 1,
        status = case when status = 'draft' then 'registered' else status end,
        registration_number = coalesce(registration_number, private.next_reference_at('DOC', now())),
        registered_at = coalesce(registered_at, now())
    where id = v_document.id
    returning * into v_document;

  -- Premier fichier : les autres réservations du brouillon ne pourront plus servir.
  if v_was_draft then
    with r as (
      update public.document_versions
        set status = 'rejected', rejection_reason = 'Réservation non utilisée à l''enregistrement.'
        where document_id = v_document.id and status = 'pending'
        returning storage_path
    )
    select coalesce(array_agg(storage_path), '{}') into v_discarded from r;
  end if;

  return jsonb_build_object('registration_number', v_document.registration_number,
                            'version_number', v_number,
                            'discarded_paths', to_jsonb(v_discarded));
end;
$$;

-- Journal : les tables du courrier portent le niveau de leur document.
create or replace function private.audit_document_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'search_text' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'search_text' end;
  v_row jsonb := coalesce(v_new, v_old);
  v_noise text[] := array['updated_at', 'updated_by'];
  v_rank smallint;
begin
  if tg_op = 'UPDATE' and (v_old - v_noise) = (v_new - v_noise) then
    return null;
  end if;

  if tg_table_name = 'documents' then
    v_rank := greatest((v_old ->> 'confidentiality_rank')::smallint, (v_new ->> 'confidentiality_rank')::smallint);
  elsif tg_table_name in ('document_versions', 'mail_incoming', 'mail_outgoing') then
    select d.confidentiality_rank into v_rank from public.documents d where d.id = (v_row ->> 'document_id')::uuid;
  else
    select max(d.confidentiality_rank) into v_rank from public.documents d
    where d.id in ((v_row ->> 'from_document_id')::uuid, (v_row ->> 'to_document_id')::uuid);
  end if;

  insert into public.audit_logs (actor_id, action, resource_type, resource_id, before, after, context, confidentiality_rank)
  values ((select auth.uid()), tg_table_name || '.' || lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'document_id'),
          v_old, v_new, private.request_context(), v_rank);
  return null;
end;
$$;
create trigger mail_incoming_audit after insert or update or delete on public.mail_incoming
  for each row execute function private.audit_document_row();
create trigger mail_outgoing_audit after insert or update or delete on public.mail_outgoing
  for each row execute function private.audit_document_row();

-- Historique d'un document : ajoute le courrier et le circuit ; accès par tâche.
create or replace function public.document_history(p_document_id uuid, p_limit integer default 200)
returns table (occurred_at timestamptz, action text, resource_type text, actor_name text, before jsonb, after jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select a.occurred_at, a.action, a.resource_type, p.full_name, a.before, a.after
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where exists (
      select 1 from public.documents d
      where d.id = p_document_id
        and private.cleared_for(d.confidentiality_rank)
        and ((d.created_by = (select auth.uid())
               and (d.status in ('draft', 'cancelled') or private.holds_document_right()))
             or (d.status not in ('draft', 'cancelled') and (
                   private.has_permission_in('documents.read', d.department_id)
                or private.has_permission_in('documents.read_metadata', d.department_id)
                or private.has_workflow_access(d.id))))
    )
    and (a.confidentiality_rank is null or private.cleared_for(a.confidentiality_rank))
    and (
      (a.resource_type in ('documents', 'mail_incoming', 'mail_outgoing') and a.resource_id = p_document_id::text)
      or (a.resource_type = 'document_versions'
          and coalesce(a.after ->> 'document_id', a.before ->> 'document_id') = p_document_id::text)
      or (a.resource_type = 'document_relations'
          and p_document_id::text in (coalesce(a.after, a.before) ->> 'from_document_id',
                                      coalesce(a.after, a.before) ->> 'to_document_id'))
    )
  order by a.occurred_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- ===========================================================================
-- 6. RLS du courrier et du moteur
-- ===========================================================================
alter table public.mail_incoming enable row level security;
alter table public.mail_outgoing enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_steps enable row level security;
alter table public.workflow_transitions enable row level security;
alter table public.workflow_instances enable row level security;
alter table public.workflow_tasks enable row level security;
alter table public.workflow_actions enable row level security;
alter table public.notifications enable row level security;

revoke all on public.mail_incoming, public.mail_outgoing, public.workflows, public.workflow_steps,
  public.workflow_transitions, public.workflow_instances, public.workflow_tasks, public.workflow_actions,
  public.notifications from anon, authenticated;
grant select on public.mail_incoming, public.mail_outgoing, public.workflows, public.workflow_steps,
  public.workflow_transitions, public.workflow_instances, public.workflow_tasks, public.workflow_actions,
  public.notifications to authenticated;
grant insert (document_id, received_on, channel, sender_name, sender_reference, sender_company_id, priority, response_due_on)
  on public.mail_incoming to authenticated;
grant update (received_on, channel, sender_name, sender_reference, sender_company_id, priority, response_due_on)
  on public.mail_incoming to authenticated;
grant insert (document_id, in_reply_to, recipient_name, recipient_company_id, recipient_address, recipient_email)
  on public.mail_outgoing to authenticated;
grant update (recipient_name, recipient_company_id, recipient_address, recipient_email)
  on public.mail_outgoing to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Le courrier se lit avec son document (la RLS des documents s'applique dans la sous-requête).
create policy mail_incoming_select on public.mail_incoming for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy mail_outgoing_select on public.mail_outgoing for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

-- Enregistrement : sur son propre brouillon, avec le droit d'enregistrer le courrier entrant.
create policy mail_incoming_insert on public.mail_incoming for insert to authenticated
  with check (
    private.holds_permission('mail.incoming.register')
    and exists (select 1 from public.documents d
                where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid()))
    and (sender_company_id is null or private.holds_permission('companies.read'))
  );
create policy mail_incoming_update on public.mail_incoming for update to authenticated
  using (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid()))
    or private.can_edit_document(document_id)
  )
  with check (sender_company_id is null or private.holds_permission('companies.read'));

-- Courrier sortant : droit de rédiger pour le service du document ; réponse à un document visible.
create policy mail_outgoing_insert on public.mail_outgoing for insert to authenticated
  with check (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid())
              and private.has_permission_in('mail.outgoing.create', d.department_id))
    and (in_reply_to is null or exists (select 1 from public.documents r
                                        where r.id = in_reply_to and r.status not in ('draft', 'cancelled')))
    and (recipient_company_id is null or private.holds_permission('companies.read'))
  );
create policy mail_outgoing_update on public.mail_outgoing for update to authenticated
  using (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid()))
    or (private.has_edit_task(document_id))
  )
  with check (recipient_company_id is null or private.holds_permission('companies.read'));

-- Circuits : lisibles par les agents actifs ; aucune écriture par l'API (administration : phase 7).
create policy workflows_select on public.workflows for select to authenticated using ((select private.is_active_user()));
create policy workflow_steps_select on public.workflow_steps for select to authenticated using ((select private.is_active_user()));
create policy workflow_transitions_select on public.workflow_transitions for select to authenticated using ((select private.is_active_user()));

-- Instances, tâches et actions : visibles avec le document. Écriture : workflow_perform seulement.
create policy workflow_instances_select on public.workflow_instances for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy workflow_tasks_select on public.workflow_tasks for select to authenticated
  using (exists (select 1 from public.workflow_instances i where i.id = instance_id));
create policy workflow_actions_select on public.workflow_actions for select to authenticated
  using (exists (select 1 from public.workflow_instances i where i.id = instance_id));

-- Notifications : chacun les siennes, seule la date de lecture se modifie.
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ===========================================================================
-- 7. Moteur
-- ===========================================================================
create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_document_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body, document_id)
  values (p_user, p_kind, left(p_title, 300), left(p_body, 1000), p_document_id);
$$;
revoke all on function private.notify(uuid, text, text, text, uuid) from public, anon, authenticated;

-- Libellé court d'un dossier pour les notifications : référence du courrier, sinon numéro.
create or replace function private.dossier_label(p_document_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(mi.reference, mo.reference, d.registration_number, 'Dossier') || ' · ' || d.title
  from public.documents d
  left join public.mail_incoming mi on mi.document_id = d.id
  left join public.mail_outgoing mo on mo.document_id = d.id
  where d.id = p_document_id;
$$;
revoke all on function private.dossier_label(uuid) from public, anon, authenticated;

-- Crée la tâche d'une étape et prévient ceux qui peuvent la tenir. Refuse une étape que personne
-- d'habilité ne peut tenir (service sans responsable, agent non habilité au niveau du document).
create or replace function private.create_task(p_instance_id uuid, p_step_id uuid, p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_instance public.workflow_instances%rowtype;
  v_step public.workflow_steps%rowtype;
  v_document public.documents%rowtype;
  v_department uuid;
  v_user uuid;
  v_due timestamptz;
  v_task uuid;
  v_response date;
  v_holders integer := 0;
  r record;
begin
  select * into v_instance from public.workflow_instances where id = p_instance_id;
  select * into v_step from public.workflow_steps where id = p_step_id;
  select * into v_document from public.documents where id = v_instance.document_id;

  if v_step.assignee_kind = 'pool' then
    v_department := coalesce((select id from public.departments where code = v_step.pool_department_code and is_active),
                             v_instance.department_id);
  elsif v_step.assignee_kind = 'initiator' then
    v_user := v_instance.initiator_id;
  else
    -- Agent désigné, sinon celui qui a tenu l'étape la dernière fois (retour pour correction).
    v_user := coalesce(p_user, (
      select t.completed_by from public.workflow_tasks t
      where t.instance_id = p_instance_id and t.step_id = p_step_id and t.status = 'done'
      order by t.completed_at desc limit 1));
    if v_user is null then
      raise exception 'Désignez l''agent qui traitera ce dossier.' using errcode = 'invalid_parameter_value';
    end if;
    if not private.user_holds_in(v_user, 'workflow.tasks', v_instance.department_id) then
      raise exception 'Cet agent ne fait pas partie du service responsable du dossier.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if v_user is not null and not exists (
    select 1 from public.profiles p where p.id = v_user and p.is_active and p.clearance_rank >= v_document.confidentiality_rank
  ) then
    raise exception 'Cet agent n''est pas habilité au niveau de confidentialité de ce document.' using errcode = 'insufficient_privilege';
  end if;

  v_due := private.add_working_days(now(), v_step.sla_days);
  if v_step.code = 'traitement' then
    select response_due_on into v_response from public.mail_incoming where document_id = v_document.id;
    if v_response is not null then
      v_due := least(v_due, (v_response + time '17:00') at time zone 'Africa/Libreville');
    end if;
  end if;

  insert into public.workflow_tasks (instance_id, step_id, assigned_user_id, assigned_department_id, due_at)
  values (p_instance_id, p_step_id, v_user, case when v_user is null then v_department end, v_due)
  returning id into v_task;

  for r in select p.id from public.profiles p where p.is_active and private.user_can_hold_task(p.id, v_task) loop
    v_holders := v_holders + 1;
    perform private.notify(r.id, 'task', v_step.label || ' : ' || private.dossier_label(v_document.id),
                           'Échéance : ' || to_char(v_due at time zone 'Africa/Libreville', 'DD/MM/YYYY à HH24"h"'), v_document.id);
  end loop;
  if v_holders = 0 then
    raise exception 'Personne n''est habilité à recevoir ce dossier à l''étape « % » dans ce service.', v_step.label
      using errcode = 'insufficient_privilege';
  end if;

  update public.workflow_instances set current_step_id = p_step_id where id = p_instance_id;
  update public.documents set status = v_step.document_status where id = v_document.id and status <> v_step.document_status;
  return v_task;
end;
$$;
revoke all on function private.create_task(uuid, uuid, uuid) from public, anon, authenticated;

-- Écrit l'action dans la trace du circuit et dans le journal (au niveau du document).
create or replace function private.log_workflow_action(
  p_instance_id uuid, p_task_id uuid, p_action text, p_actor uuid, p_comment text,
  p_from_step uuid, p_to_step uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents%rowtype;
begin
  insert into public.workflow_actions (instance_id, task_id, action, actor_id, comment, from_step_id, to_step_id, payload)
  values (p_instance_id, p_task_id, p_action, p_actor, nullif(trim(p_comment), ''), p_from_step, p_to_step, coalesce(p_payload, '{}'));
  select d.* into v_document from public.documents d join public.workflow_instances i on i.document_id = d.id where i.id = p_instance_id;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, after, context, confidentiality_rank)
  values (p_actor, 'workflow.' || p_action, 'documents', v_document.id::text,
          jsonb_build_object('instance_id', p_instance_id, 'task_id', p_task_id,
                             'from_step', (select label from public.workflow_steps where id = p_from_step),
                             'to_step', (select label from public.workflow_steps where id = p_to_step),
                             'comment', nullif(trim(p_comment), '')) || coalesce(p_payload, '{}'),
          private.request_context(), v_document.confidentiality_rank);
end;
$$;
revoke all on function private.log_workflow_action(uuid, uuid, text, uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;

-- Démarre le circuit d'un courrier à son enregistrement (premier fichier contrôlé).
create or replace function private.start_workflow(p_document_id uuid, p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents%rowtype;
  v_workflow public.workflows%rowtype;
  v_step uuid;
  v_instance uuid;
  v_response date;
begin
  select * into v_document from public.documents where id = p_document_id;
  select * into v_workflow from public.workflows where code = p_code and is_active;
  if not found then
    raise exception 'Circuit % introuvable.', p_code using errcode = 'invalid_parameter_value';
  end if;
  select id into v_step from public.workflow_steps where workflow_id = v_workflow.id and is_initial;
  select response_due_on into v_response from public.mail_incoming where document_id = p_document_id;

  insert into public.workflow_instances (workflow_id, document_id, department_id, initiator_id, due_at)
  values (v_workflow.id, p_document_id, v_document.department_id, v_document.created_by,
          (v_response + time '17:00') at time zone 'Africa/Libreville')
  returning id into v_instance;
  perform private.log_workflow_action(v_instance, null, 'start', v_document.created_by, null, null, v_step, '{}');
  perform private.create_task(v_instance, v_step, null);
  return v_instance;
end;
$$;
revoke all on function private.start_workflow(uuid, text) from public, anon, authenticated;

-- Enregistrement d'un courrier : numéro CE / CS, lien de réponse, démarrage du circuit.
create or replace function private.on_document_registered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reply uuid;
begin
  if exists (select 1 from public.mail_incoming where document_id = new.id) then
    update public.mail_incoming set reference = private.next_reference_at('CE', now()) where document_id = new.id;
    perform private.start_workflow(new.id, 'courrier_entrant');
  elsif exists (select 1 from public.mail_outgoing where document_id = new.id) then
    update public.mail_outgoing set reference = private.next_reference_at('CS', now())
      where document_id = new.id returning in_reply_to into v_reply;
    if v_reply is not null then
      insert into public.document_relations (from_document_id, to_document_id, relation, created_by)
      values (new.id, v_reply, 'reply_to', new.created_by)
      on conflict do nothing;
    end if;
    perform private.start_workflow(new.id, 'courrier_sortant');
  end if;
  return null;
end;
$$;
revoke all on function private.on_document_registered() from public, anon, authenticated;
create trigger documents_registered_mail
  after update of status on public.documents
  for each row when (old.status = 'draft' and new.status = 'registered')
  execute function private.on_document_registered();

-- ---------------------------------------------------------------------------
-- Porte d'entrée unique : faire avancer un dossier.
-- p_action : une transition de l'étape courante, ou take / release / comment / instruct.
-- p_payload : { department_id } (affecter à un service), { user_id } (confier à un agent),
--             { sent_on, channel } (enregistrer l'envoi).
-- ---------------------------------------------------------------------------
create or replace function public.workflow_perform(p_task_id uuid, p_action text, p_comment text default null, p_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_task public.workflow_tasks%rowtype;
  v_instance public.workflow_instances%rowtype;
  v_step public.workflow_steps%rowtype;
  v_transition public.workflow_transitions%rowtype;
  v_document public.documents%rowtype;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  v_department uuid;
  v_user uuid;
  v_sent_on date;
  v_channel text;
  v_logged jsonb := '{}'::jsonb;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'Session requise.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_comment) > 4000 then
    raise exception 'Commentaire trop long (4 000 caractères au plus).' using errcode = 'check_violation';
  end if;

  select * into v_task from public.workflow_tasks where id = p_task_id for update;
  if not found or not private.my_task(p_task_id) then
    raise exception 'Cette tâche n''est pas à vous ou n''est plus ouverte.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_instance from public.workflow_instances where id = v_task.instance_id for update;
  select * into v_step from public.workflow_steps where id = v_task.step_id;
  select * into v_document from public.documents where id = v_instance.document_id;

  -- Gestes sans changement d'étape.
  if p_action = 'take' then
    if v_task.taken_by is not null then
      raise exception 'Tâche déjà prise en charge.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_tasks set taken_by = v_uid, taken_at = now() where id = p_task_id;
    perform private.log_workflow_action(v_instance.id, p_task_id, 'take', v_uid, null, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  elsif p_action = 'release' then
    if v_task.taken_by is distinct from v_uid or v_task.assigned_user_id is not null then
      raise exception 'Rien à libérer.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_tasks set taken_by = null, taken_at = null where id = p_task_id;
    perform private.log_workflow_action(v_instance.id, p_task_id, 'release', v_uid, null, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  elsif p_action in ('comment', 'instruct') then
    if v_comment is null then
      raise exception 'Écrivez le texte de l''annotation.' using errcode = 'not_null_violation';
    end if;
    if p_action = 'instruct' and not private.has_permission_in('workflow.instruct', v_instance.department_id) then
      raise exception 'Vous ne pouvez pas donner d''instruction.' using errcode = 'insufficient_privilege';
    end if;
    perform private.log_workflow_action(v_instance.id, p_task_id, p_action, v_uid, v_comment, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  end if;

  select * into v_transition from public.workflow_transitions where from_step_id = v_step.id and action = p_action;
  if not found then
    raise exception 'Action impossible à cette étape.' using errcode = 'invalid_parameter_value';
  end if;
  if v_transition.required_permission is not null
     and not private.has_permission_in(v_transition.required_permission, v_instance.department_id) then
    raise exception 'Vous n''avez pas le droit de faire cette action.' using errcode = 'insufficient_privilege';
  end if;
  if v_transition.requires_comment and v_comment is null then
    raise exception 'Un motif est obligatoire pour cette action.' using errcode = 'not_null_violation';
  end if;

  if v_transition.payload_kind = 'department' then
    begin
      v_department := (v_payload ->> 'department_id')::uuid;
    exception when others then
      v_department := null;
    end;
    if v_department is null or not exists (select 1 from public.departments where id = v_department and is_active) then
      raise exception 'Choisissez le service.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_instances set department_id = v_department where id = v_instance.id;
    update public.documents set department_id = v_department where id = v_document.id;
    v_instance.department_id := v_department;
    v_logged := jsonb_build_object('department', (select name from public.departments where id = v_department));
  elsif v_transition.payload_kind = 'user' then
    begin
      v_user := (v_payload ->> 'user_id')::uuid;
    exception when others then
      v_user := null;
    end;
    if v_user is null then
      raise exception 'Choisissez l''agent.' using errcode = 'invalid_parameter_value';
    end if;
    v_logged := jsonb_build_object('user', (select full_name from public.profiles where id = v_user));
  elsif v_transition.payload_kind = 'sending' then
    begin
      v_sent_on := (v_payload ->> 'sent_on')::date;
    exception when others then
      v_sent_on := null;
    end;
    v_channel := v_payload ->> 'channel';
    if v_sent_on is null or v_sent_on > (now() at time zone 'Africa/Libreville')::date + 1 or v_sent_on < date '2000-01-01' then
      raise exception 'Indiquez la date d''envoi.' using errcode = 'invalid_parameter_value';
    end if;
    if v_channel is null or v_channel not in ('post', 'hand', 'email', 'courier', 'other') then
      raise exception 'Indiquez le mode d''envoi.' using errcode = 'invalid_parameter_value';
    end if;
    update public.mail_outgoing set sent_on = v_sent_on, sent_channel = v_channel, sent_by = v_uid where document_id = v_document.id;
    v_logged := jsonb_build_object('sent_on', v_sent_on, 'channel', v_channel);
  end if;
  if p_action = 'process_self' then
    v_user := v_uid;
  end if;

  if v_transition.effect = 'sign' then
    update public.mail_outgoing set signed_by = v_uid, signed_at = now() where document_id = v_document.id;
  end if;

  update public.workflow_tasks
    set status = 'done', completed_at = now(), completed_by = v_uid,
        taken_by = coalesce(taken_by, v_uid), taken_at = coalesce(taken_at, now())
    where id = p_task_id;
  perform private.log_workflow_action(v_instance.id, p_task_id, p_action, v_uid, v_comment, v_step.id, v_transition.to_step_id, v_logged);

  if v_transition.to_step_id is not null then
    v_next := private.create_task(v_instance.id, v_transition.to_step_id, v_user);
    -- Retour en arrière : la personne qui reprend le dossier voit le motif dans sa notification.
    if p_action in ('return', 'request_changes') then
      update public.notifications set kind = 'returned', body = left('Motif : ' || v_comment, 1000)
        where id in (select n.id from public.notifications n
                     where n.document_id = v_document.id and n.kind = 'task' and n.created_at = now());
    end if;
    return jsonb_build_object('status', 'running', 'task_id', v_next);
  end if;

  update public.workflow_instances
    set status = v_transition.outcome, completed_at = now(), current_step_id = null
    where id = v_instance.id;
  update public.documents set status = 'closed' where id = v_document.id;
  if v_instance.initiator_id <> v_uid then
    perform private.notify(v_instance.initiator_id,
      case v_transition.outcome when 'rejected' then 'rejected' else 'completed' end,
      case v_transition.outcome when 'rejected' then 'Refusé : ' else 'Terminé : ' end || private.dossier_label(v_document.id),
      v_comment, v_document.id);
  end if;
  return jsonb_build_object('status', v_transition.outcome);
end;
$$;
revoke all on function public.workflow_perform(uuid, text, text, jsonb) from public, anon;
grant execute on function public.workflow_perform(uuid, text, text, jsonb) to authenticated;

-- Actions que l'agent connecté peut faire sur une tâche (l'interface n'affiche que celles-ci).
create or replace function public.workflow_available_actions(p_task_id uuid)
returns table (action text, label text, requires_comment boolean, payload_kind text, tone text, sort_order integer)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select t.*, i.department_id from public.workflow_tasks t
    join public.workflow_instances i on i.id = t.instance_id
    where t.id = p_task_id and private.my_task(t.id)
  )
  select tr.action, tr.label, tr.requires_comment, tr.payload_kind, tr.tone, tr.position as sort_order
  from t join public.workflow_transitions tr on tr.from_step_id = t.step_id
  where tr.required_permission is null or private.has_permission_in(tr.required_permission, t.department_id)
  union all
  select 'take', 'Prendre en charge', false, null, 'secondary', 90 from t where t.taken_by is null and t.assigned_user_id is null
  union all
  select 'release', 'Rendre au service', false, null, 'secondary', 91 from t where t.taken_by is not null and t.assigned_user_id is null
  union all
  select 'instruct', 'Annoter', true, null, 'secondary', 92 from t where private.has_permission_in('workflow.instruct', t.department_id)
  union all
  select 'comment', 'Ajouter une observation', true, null, 'secondary', 93 from t
  order by 6;
$$;
revoke all on function public.workflow_available_actions(uuid) from public, anon;
grant execute on function public.workflow_available_actions(uuid) to authenticated;

-- Choix proposés pour une affectation : services où quelqu'un peut répartir le dossier, agents
-- du service habilités au niveau du document. Rien si la tâche n'est pas à l'agent connecté.
create or replace function public.workflow_choices(p_task_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select t.id, i.department_id, d.confidentiality_rank
    from public.workflow_tasks t
    join public.workflow_instances i on i.id = t.instance_id
    join public.documents d on d.id = i.document_id
    where t.id = p_task_id and private.my_task(t.id)
  )
  select jsonb_build_object(
    'departments', coalesce((
      select jsonb_agg(jsonb_build_object('id', dep.id, 'code', dep.code, 'name', dep.name) order by dep.name)
      from public.departments dep, t
      where dep.is_active and exists (
        select 1 from public.profiles p
        where p.is_active and p.clearance_rank >= t.confidentiality_rank
          and private.user_holds_in(p.id, 'workflow.assign', dep.id))), '[]'::jsonb),
    'agents', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name)
      from public.profiles p, t
      where p.is_active and p.clearance_rank >= t.confidentiality_rank
        and private.user_holds_in(p.id, 'workflow.tasks', t.department_id)), '[]'::jsonb))
  from t;
$$;
revoke all on function public.workflow_choices(uuid) from public, anon;
grant execute on function public.workflow_choices(uuid) to authenticated;

-- Boîte de tâches : tâches ouvertes que l'agent connecté peut tenir.
create or replace function public.my_tasks()
returns table (
  task_id uuid, document_id uuid, reference text, registration_number text, title text, kind text,
  step_label text, priority text, confidentiality_rank smallint, due_at timestamptz, created_at timestamptz,
  assigned_to_me boolean, taken_by_name text, department_name text, correspondent text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, d.id, coalesce(mi.reference, mo.reference), d.registration_number, d.title,
         w.applies_to, s.label, mi.priority, d.confidentiality_rank, t.due_at, t.created_at,
         (t.assigned_user_id = (select auth.uid()) or t.taken_by = (select auth.uid())),
         tp.full_name, dep.name, coalesce(mi.sender_name, mo.recipient_name)
  from public.workflow_tasks t
  join public.workflow_instances i on i.id = t.instance_id
  join public.workflows w on w.id = i.workflow_id
  join public.workflow_steps s on s.id = t.step_id
  join public.documents d on d.id = i.document_id
  join public.departments dep on dep.id = i.department_id
  left join public.mail_incoming mi on mi.document_id = d.id
  left join public.mail_outgoing mo on mo.document_id = d.id
  left join public.profiles tp on tp.id = t.taken_by
  where t.status = 'open' and private.my_task(t.id)
  order by (mi.priority = 'urgent') desc nulls last, t.due_at nulls last;
$$;
revoke all on function public.my_tasks() from public, anon;
grant execute on function public.my_tasks() to authenticated;

-- Liste du courrier (SECURITY INVOKER : la RLS des documents décide de ce qui est visible).
create or replace function public.search_mail(
  p_kind text,
  p_query text default null,
  p_state text default null,
  p_priority text default null,
  p_limit integer default 25,
  p_offset integer default 0)
returns table (
  document_id uuid, reference text, registration_number text, title text, correspondent text,
  mail_date date, priority text, document_status text, instance_status text, step_label text,
  holder text, due_at timestamptz, overdue boolean, confidentiality_rank smallint, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (
    select d.id, coalesce(mi.reference, mo.reference) as reference, d.registration_number, d.title,
           coalesce(mi.sender_name, mo.recipient_name) as correspondent,
           coalesce(mi.received_on, mo.sent_on, (d.registered_at at time zone 'Africa/Libreville')::date) as mail_date,
           mi.priority, d.status as document_status, i.status as instance_status, s.label as step_label,
           coalesce(up.full_name, tp.full_name, dep.name) as holder, t.due_at,
           coalesce(t.due_at < now(), false) as overdue, d.confidentiality_rank, d.registered_at, d.search_text,
           coalesce(mi.sender_reference, '') as sender_reference
    from public.documents d
    left join public.mail_incoming mi on p_kind = 'incoming' and mi.document_id = d.id
    left join public.mail_outgoing mo on p_kind = 'outgoing' and mo.document_id = d.id
    left join public.workflow_instances i on i.document_id = d.id and i.id = (
      select i2.id from public.workflow_instances i2 where i2.document_id = d.id order by i2.started_at desc limit 1)
    left join public.workflow_steps s on s.id = i.current_step_id
    left join public.workflow_tasks t on t.instance_id = i.id and t.status = 'open'
    left join public.profiles up on up.id = t.assigned_user_id
    left join public.profiles tp on tp.id = t.taken_by
    left join public.departments dep on dep.id = t.assigned_department_id
    where (mi.document_id is not null or mo.document_id is not null)
      and d.status <> 'cancelled'
  ), filtered as (
    select * from base b
    where (p_query is null or not exists (
             select 1 from regexp_split_to_table(private.normalize_search(p_query), '\s+') w
             where w <> '' and position(w in private.normalize_search(b.reference, b.correspondent, b.sender_reference) || ' ' || coalesce(b.search_text, '')) = 0))
      and (p_priority is null or b.priority = p_priority)
      and (p_state is null
           or (p_state = 'running' and b.instance_status = 'running')
           or (p_state = 'overdue' and b.instance_status = 'running' and b.overdue)
           or (p_state = 'done' and b.instance_status in ('completed', 'rejected'))
           or (p_state = 'draft' and b.document_status = 'draft'))
  )
  select f.id, f.reference, f.registration_number, f.title, f.correspondent, f.mail_date, f.priority,
         f.document_status, f.instance_status, f.step_label, f.holder, f.due_at, f.overdue,
         f.confidentiality_rank, count(*) over ()
  from filtered f
  order by (f.priority = 'urgent' and f.instance_status = 'running') desc nulls last,
           f.mail_date desc nulls last, f.registered_at desc nulls last
  limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.search_mail(text, text, text, text, integer, integer) from public, anon;
grant execute on function public.search_mail(text, text, text, text, integer, integer) to authenticated;

-- Notifications : tout marquer comme lu.
create or replace function public.mark_notifications_read()
returns integer
language sql
security invoker
set search_path = ''
as $$
  with u as (
    update public.notifications set read_at = now()
    where user_id = (select auth.uid()) and read_at is null
    returning 1
  )
  select count(*)::integer from u;
$$;
revoke all on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

-- ===========================================================================
-- 8. Échéances : prévenir avant et après (tâche planifiée toutes les 15 minutes)
-- ===========================================================================
create or replace function public.notify_task_deadlines()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hours integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'circuits.alerte_echeance_heures'), 24);
  v_count integer := 0;
  r record;
  u record;
begin
  -- Échéance proche : ceux qui peuvent tenir la tâche.
  for r in
    select t.id, t.due_at, i.document_id, s.label from public.workflow_tasks t
    join public.workflow_instances i on i.id = t.instance_id
    join public.workflow_steps s on s.id = t.step_id
    where t.status = 'open' and t.due_soon_notified_at is null
      and t.due_at > now() and t.due_at <= now() + make_interval(hours => v_hours)
    for update of t skip locked
  loop
    for u in select p.id from public.profiles p where p.is_active and private.user_can_hold_task(p.id, r.id) loop
      perform private.notify(u.id, 'due_soon', 'Échéance proche : ' || private.dossier_label(r.document_id),
        r.label || ', à traiter avant le ' || to_char(r.due_at at time zone 'Africa/Libreville', 'DD/MM/YYYY à HH24"h"'), r.document_id);
      v_count := v_count + 1;
    end loop;
    update public.workflow_tasks set due_soon_notified_at = now() where id = r.id;
  end loop;

  -- En retard : le titulaire, puis les responsables du service (droit de répartir).
  for r in
    select t.id, t.due_at, i.document_id, i.department_id, s.label, d.confidentiality_rank from public.workflow_tasks t
    join public.workflow_instances i on i.id = t.instance_id
    join public.workflow_steps s on s.id = t.step_id
    join public.documents d on d.id = i.document_id
    where t.status = 'open' and t.overdue_notified_at is null and t.due_at <= now()
    for update of t skip locked
  loop
    for u in
      select p.id from public.profiles p
      where p.is_active and (private.user_can_hold_task(p.id, r.id)
            or (p.clearance_rank >= r.confidentiality_rank and private.user_holds_in(p.id, 'workflow.assign', r.department_id)))
    loop
      perform private.notify(u.id, 'overdue', 'En retard : ' || private.dossier_label(r.document_id),
        r.label || ', échéance dépassée depuis le ' || to_char(r.due_at at time zone 'Africa/Libreville', 'DD/MM/YYYY à HH24"h"'), r.document_id);
      v_count := v_count + 1;
    end loop;
    update public.workflow_tasks set overdue_notified_at = now() where id = r.id;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.notify_task_deadlines() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'ccaimag-echeances';
select cron.schedule('ccaimag-echeances', '*/15 * * * *', 'select public.notify_task_deadlines()');

-- ===========================================================================
-- 9. Temps réel : la cloche des notifications se met à jour sans recharger la page
-- ===========================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
