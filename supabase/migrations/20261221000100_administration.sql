-- Phase 7 : administration et pilotage.
--
-- 1. Comptes : activation et coordonnées par l'administration (admin.users), habilitation par
--    un droit dédié (admin.clearances, proposé pour la Direction générale), jamais sur soi,
--    jamais au-dessus de sa propre habilitation.
-- 2. Anti-élévation : on n'attribue pas un rôle, et on ne compose pas un rôle, qui porte un
--    droit d'administration que l'on ne détient pas soi-même ; on ne change pas ses propres
--    rattachements.
-- 3. Circuits : libellé et délai des étapes administrables (admin.settings), tracés.
-- 4. Paramètres : valeurs contrôlées pour les clés connues.
-- 5. Journal d'audit consultable (audit.read), recherche paginée.
-- 6. Tableau de bord : indicateurs calculés avec les droits de l'agent (SECURITY INVOKER).
-- 7. Dépôts jamais terminés : refusés après 24 h, brouillons vides abandonnés, sans suppression.

-- ===========================================================================
-- 1. Comptes et habilitations
-- ===========================================================================
insert into public.permissions (code, module, description) values
  ('admin.clearances', 'admin', 'Fixer l''habilitation (niveau de confidentialité) des agents, jusqu''à la sienne');

-- Proposition à valider : la Direction générale fixe les habilitations.
insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, 'all' from public.roles r, public.permissions p
where r.code = 'direction_generale' and p.code = 'admin.clearances';

grant update (is_active, clearance_rank) on public.profiles to authenticated;

create policy profiles_update_admin on public.profiles for update to authenticated
  using (id <> (select auth.uid())
         and ((select private.has_permission('admin.users')) or (select private.has_permission('admin.clearances'))))
  with check (id <> (select auth.uid()));

-- Garde des colonnes sensibles. SECURITY INVOKER : current_user reste celui de l'appelant.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_self boolean := new.id = (select auth.uid());
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.is_active is distinct from old.is_active
     and (v_self or not private.has_permission('admin.users')) then
    raise exception 'Seule l''administration active ou désactive un compte, jamais le sien.' using errcode = 'insufficient_privilege';
  end if;
  if new.clearance_rank is distinct from old.clearance_rank then
    if v_self or not private.has_permission('admin.clearances') then
      raise exception 'Vous ne pouvez pas changer cette habilitation.' using errcode = 'insufficient_privilege';
    end if;
    if new.clearance_rank > private.my_clearance() or old.clearance_rank > private.my_clearance() then
      raise exception 'Une habilitation ne se fixe pas au-dessus de la vôtre.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if not v_self
     and (new.full_name, new.job_title, new.phone) is distinct from (old.full_name, old.job_title, old.phone)
     and not private.has_permission('admin.users') then
    raise exception 'Vous ne pouvez pas modifier ce compte.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_profile_update() from public, anon;
grant execute on function private.guard_profile_update() to authenticated;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_update();

-- Rattachements : jamais les siens  (un seul service principal par agent : index déjà en place).
drop policy department_members_write on public.department_members;
create policy department_members_insert on public.department_members for insert to authenticated
  with check ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()));
create policy department_members_update on public.department_members for update to authenticated
  using ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()))
  with check ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()));
create policy department_members_delete on public.department_members for delete to authenticated
  using ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()));

-- ===========================================================================
-- 2. Anti-élévation : droits d'administration que l'on ne détient pas
-- ===========================================================================
create or replace function private.missing_admin_rights(p_role_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.code order by p.code), '{}')
  from public.role_permissions rp
  join public.permissions p on p.id = rp.permission_id
  where rp.role_id = p_role_id and p.code like 'admin.%' and not private.has_permission(p.code);
$$;
revoke all on function private.missing_admin_rights(uuid) from public, anon;
grant execute on function private.missing_admin_rights(uuid) to authenticated;

create or replace function private.guard_role_grant()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and cardinality(private.missing_admin_rights(new.role_id)) > 0 then
    raise exception 'Ce rôle porte des droits d''administration que vous ne détenez pas : vous ne pouvez pas l''attribuer.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_role_grant() from public, anon;
grant execute on function private.guard_role_grant() to authenticated;
create trigger user_roles_guard_grant before insert or update on public.user_roles
  for each row execute function private.guard_role_grant();

create or replace function private.guard_role_permission()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_code text;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  select p.code into v_code from public.permissions p where p.id = new.permission_id;
  if v_code like 'admin.%' and not private.has_permission(v_code) then
    raise exception 'Vous ne pouvez pas donner à un rôle un droit d''administration que vous ne détenez pas.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_role_permission() from public, anon;
grant execute on function private.guard_role_permission() to authenticated;
create trigger role_permissions_guard before insert or update on public.role_permissions
  for each row execute function private.guard_role_permission();

-- ===========================================================================
-- 3. Circuits : libellé et délai des étapes
-- ===========================================================================
grant update (label, sla_days) on public.workflow_steps to authenticated;
create policy workflow_steps_update on public.workflow_steps for update to authenticated
  using ((select private.has_permission('admin.settings')))
  with check ((select private.has_permission('admin.settings')));
alter table public.workflow_steps add constraint workflow_steps_label_check
  check (char_length(trim(label)) between 2 and 120);
create trigger workflow_steps_audit after update on public.workflow_steps
  for each row execute function private.audit_row();

-- ===========================================================================
-- 4. Paramètres : valeurs contrôlées
-- ===========================================================================
create or replace function private.check_app_setting()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_int integer;
begin
  if new.key in ('circuits.heure_echeance', 'circuits.alerte_echeance_heures') then
    if jsonb_typeof(new.value) <> 'number' or (new.value #>> '{}') !~ '^[0-9]{1,3}$' then
      raise exception 'Valeur attendue : un nombre entier.' using errcode = 'check_violation';
    end if;
    v_int := (new.value #>> '{}')::integer;
    if new.key = 'circuits.heure_echeance' and v_int not between 8 and 20 then
      raise exception 'L''heure d''échéance se situe entre 8 h et 20 h.' using errcode = 'check_violation';
    end if;
    if new.key = 'circuits.alerte_echeance_heures' and v_int not between 1 and 168 then
      raise exception 'L''alerte se donne de 1 à 168 heures avant l''échéance.' using errcode = 'check_violation';
    end if;
  elsif new.key like 'organisation.%' then
    if jsonb_typeof(new.value) <> 'string' or char_length(trim(new.value #>> '{}')) not between 2 and 200 then
      raise exception 'Valeur attendue : un texte de 2 à 200 caractères.' using errcode = 'check_violation';
    end if;
    if new.key = 'organisation.fuseau_horaire' and (new.value #>> '{}') <> 'Africa/Libreville' then
      raise exception 'Le fuseau horaire est fixé à Africa/Libreville.' using errcode = 'check_violation';
    end if;
  elsif new.key = 'securite.mfa_obligatoire_roles' then
    if jsonb_typeof(new.value) <> 'array'
       or exists (select 1 from jsonb_array_elements(new.value) e
                  where jsonb_typeof(e) <> 'string'
                     or not exists (select 1 from public.roles r where r.code = e #>> '{}')) then
      raise exception 'Valeur attendue : une liste de codes de rôles.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.check_app_setting() from public, anon;
grant execute on function private.check_app_setting() to authenticated;
create trigger app_settings_check before insert or update on public.app_settings
  for each row execute function private.check_app_setting();

-- ===========================================================================
-- 5. Journal d'audit (SECURITY INVOKER : audit.read et habilitation par la RLS)
-- ===========================================================================
create or replace function public.search_audit(
  p_query text default null,
  p_resource text default null,
  p_actor uuid default null,
  p_from date default null,
  p_to date default null,
  p_limit integer default 50,
  p_offset integer default 0)
returns table (
  id bigint, occurred_at timestamptz, action text, resource_type text, resource_id text,
  actor_id uuid, actor_name text, actor_email text, before jsonb, after jsonb, context jsonb, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.occurred_at, a.action, a.resource_type, a.resource_id, a.actor_id,
         p.full_name, p.email::text, a.before, a.after, a.context, count(*) over ()
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where (p_resource is null or a.resource_type = p_resource)
    and (p_actor is null or a.actor_id = p_actor)
    and (p_from is null or a.occurred_at >= (p_from::timestamp at time zone 'Africa/Libreville'))
    and (p_to is null or a.occurred_at < ((p_to + 1)::timestamp at time zone 'Africa/Libreville'))
    and (p_query is null or a.action ilike '%' || replace(replace(p_query, '%', ''), '_', '\_') || '%'
         or a.resource_id = p_query
         or p.full_name ilike '%' || replace(replace(p_query, '%', ''), '_', '\_') || '%')
  order by a.occurred_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.search_audit(text, text, uuid, date, date, integer, integer) from public, anon;
grant execute on function public.search_audit(text, text, uuid, date, date, integer, integer) to authenticated;

create or replace function public.audit_resource_types()
returns table (resource_type text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.resource_type, count(*) from public.audit_logs a group by 1 order by 2 desc;
$$;
revoke all on function public.audit_resource_types() from public, anon;
grant execute on function public.audit_resource_types() to authenticated;

-- ===========================================================================
-- 6. Tableau de bord (SECURITY INVOKER : chacun ne compte que ce qu'il peut voir)
-- ===========================================================================
create or replace function public.dashboard_stats(p_from date, p_to date, p_department uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, (now() at time zone 'Africa/Libreville')::date - 29);
  v_to date := coalesce(p_to, (now() at time zone 'Africa/Libreville')::date);
  v_start timestamptz;
  v_end timestamptz;
  v_daily boolean;
  v_result jsonb;
begin
  if v_to < v_from then
    raise exception 'La fin de la période précède son début.' using errcode = 'invalid_parameter_value';
  end if;
  if v_to - v_from > 1100 then
    v_from := v_to - 1100;
  end if;
  v_start := v_from::timestamp at time zone 'Africa/Libreville';
  v_end := (v_to + 1)::timestamp at time zone 'Africa/Libreville';
  v_daily := v_to - v_from <= 31;

  with docs as (
    select d.id, d.type_id, d.department_id, d.registered_at
    from public.documents d
    where d.status not in ('draft', 'cancelled')
      and d.registered_at >= v_start and d.registered_at < v_end
      and (p_department is null or d.department_id = p_department)
  ), mail_in as (
    select mi.received_on from public.mail_incoming mi join public.documents d on d.id = mi.document_id
    where mi.received_on between v_from and v_to and d.status <> 'cancelled'
      and (p_department is null or d.department_id = p_department)
  ), mail_out as (
    select mo.sent_on from public.mail_outgoing mo join public.documents d on d.id = mo.document_id
    where mo.sent_on between v_from and v_to
      and (p_department is null or d.department_id = p_department)
  ), certs as (
    select oc.issued_on, oc.delivered_on, d.registered_at, d.department_id, d.id
    from public.origin_certificate_requests oc join public.documents d on d.id = oc.document_id
    where d.status not in ('draft', 'cancelled')
      and (p_department is null or d.department_id = p_department)
  ), open_tasks as (
    select t.id, t.due_at, i.department_id
    from public.workflow_tasks t join public.workflow_instances i on i.id = t.instance_id
    where t.status = 'open' and (p_department is null or i.department_id = p_department)
  ), closed_instances as (
    select i.department_id, i.status, i.started_at, i.completed_at
    from public.workflow_instances i
    where i.completed_at >= v_start and i.completed_at < v_end
      and (p_department is null or i.department_id = p_department)
  ), buckets as (
    select b::date as bucket
    from generate_series(case when v_daily then v_from else date_trunc('month', v_from)::date end,
                         v_to, case when v_daily then interval '1 day' else interval '1 month' end) b
  )
  select jsonb_build_object(
    'from', v_from, 'to', v_to, 'daily', v_daily,
    'documents', (select count(*) from docs),
    'mail_in', (select count(*) from mail_in),
    'mail_out', (select count(*) from mail_out),
    'cert_requested', (select count(*) from certs where registered_at >= v_start and registered_at < v_end),
    'cert_issued', (select count(*) from certs where issued_on between v_from and v_to),
    'cert_delivered', (select count(*) from certs where delivered_on between v_from and v_to),
    'cert_rejected', (select count(*) from certs c join public.workflow_instances i on i.document_id = c.id
                      where i.status = 'rejected' and i.completed_at >= v_start and i.completed_at < v_end),
    'cert_avg_days', (select round(avg(issued_on - (registered_at at time zone 'Africa/Libreville')::date)::numeric, 1)
                      from certs where issued_on between v_from and v_to),
    'tasks_open', (select count(*) from open_tasks),
    'tasks_overdue', (select count(*) from open_tasks where due_at < now()),
    'circuits_completed', (select count(*) from closed_instances where status = 'completed'),
    'circuits_avg_hours', (select round((avg(extract(epoch from completed_at - started_at)) / 3600)::numeric, 1)
                           from closed_instances where status = 'completed'),
    'by_department', coalesce((
      select jsonb_agg(x order by x.overdue desc, x.open desc, x.name)
      from (select dep.id, dep.name, dep.code,
                   (select count(*) from open_tasks o where o.department_id = dep.id) as open,
                   (select count(*) from open_tasks o where o.department_id = dep.id and o.due_at < now()) as overdue,
                   (select count(*) from closed_instances c where c.department_id = dep.id and c.status = 'completed') as completed,
                   (select count(*) from docs where docs.department_id = dep.id) as documents
            from public.departments dep
            where dep.is_active and (p_department is null or dep.id = p_department)) x
      where x.open + x.completed + x.documents > 0), '[]'::jsonb),
    'by_type', coalesce((
      select jsonb_agg(x order by x.total desc)
      from (select t.label, count(*) as total from docs join public.document_types t on t.id = docs.type_id
            group by t.label order by 2 desc limit 8) x), '[]'::jsonb),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object(
        'bucket', b.bucket,
        'documents', (select count(*) from docs
                      where case when v_daily then (docs.registered_at at time zone 'Africa/Libreville')::date = b.bucket
                                 else date_trunc('month', docs.registered_at at time zone 'Africa/Libreville')::date = b.bucket end),
        'mail_in', (select count(*) from mail_in
                    where case when v_daily then mail_in.received_on = b.bucket
                               else date_trunc('month', mail_in.received_on)::date = b.bucket end))
        order by b.bucket)
      from buckets b), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.dashboard_stats(date, date, uuid) from public, anon;
grant execute on function public.dashboard_stats(date, date, uuid) to authenticated;

-- ===========================================================================
-- 7. Dépôts jamais terminés (tâche planifiée, aucune suppression)
-- ===========================================================================
create or replace function private.close_abandoned_uploads()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_versions integer;
begin
  update public.document_versions
    set status = 'rejected', rejection_reason = 'Dépôt jamais terminé : envoi abandonné depuis plus de 24 h.'
    where status = 'pending' and created_at < now() - interval '24 hours';
  get diagnostics v_versions = row_count;

  -- Brouillons sans aucun fichier contrôlé, laissés plus de 24 h : abandonnés (jamais supprimés).
  update public.documents d
    set status = 'cancelled'
    where d.status = 'draft' and d.created_at < now() - interval '24 hours'
      and not exists (select 1 from public.document_versions v
                      where v.document_id = d.id and v.status in ('pending', 'verified'));
  return v_versions;
end;
$$;
revoke all on function private.close_abandoned_uploads() from public, anon, authenticated;

select cron.schedule('ccaimag-depots-abandonnes', '7 * * * *', 'select private.close_abandoned_uploads()');
