-- Corrections de la relecture de sécurité de la phase 5.
--
-- H1 : une tâche de rédaction ou de traitement ne permet de corriger que les champs descriptifs :
--      ni le niveau de confidentialité ni le service (celui-ci ne change que par le circuit).
-- H2 : une fois le circuit démarré, l'auteur (droit « own », bureau du courrier) ne modifie plus
--      le courrier ; seuls le titulaire de l'étape de rédaction ou de traitement et les détenteurs
--      du droit de modifier pour le service le peuvent. Un fichier ne change que pendant l'étape
--      de rédaction ou de traitement (pas entre le visa et la signature).
-- M1 : l'accès par le circuit à un dossier déjà tenu cesse quand l'agent n'a plus de rôle de circuit.
-- M2 : une notification ne révèle jamais l'intitulé ni le motif à qui n'est pas habilité ; un
--      relèvement de niveau efface l'intitulé des notifications déjà envoyées aux non-habilités.
-- L1 : calcul des jours ouvrés borné et réservé aux fonctions du moteur.

-- ---------------------------------------------------------------- H2 : règles d'édition
create or replace function private.has_workflow_instance(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.workflow_instances i where i.document_id = p_document_id);
$$;
revoke all on function private.has_workflow_instance(uuid) from public, anon;
grant execute on function private.has_workflow_instance(uuid) to authenticated;

-- Droit de modifier hors circuit : comme en phase 4. Dans un circuit : titulaire de l'étape qui
-- modifie, ou droit donné pour le service (jamais la seule qualité d'auteur).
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
      and (
        private.has_edit_task(d.id)
        or private.has_permission_in('documents.update_metadata', d.department_id)
        or (not private.has_workflow_instance(d.id)
            and private.can_on('documents.update_metadata', d.department_id, d.created_by))
      )
  );
$$;

-- Fichiers : dans un circuit en cours, seulement à l'étape de rédaction ou de traitement.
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
            and case when exists (select 1 from public.workflow_instances i
                                  where i.document_id = d.id and i.status = 'running')
                     then private.has_edit_task(d.id)
                     else private.can_on('documents.update_metadata', d.department_id, d.created_by)
                 end)
      )
  );
$$;

drop policy documents_update on public.documents;
create policy documents_update on public.documents
  for update to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      (status = 'draft' and created_by = (select auth.uid()))
      or (status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
          and private.can_edit_document(id))
    )
  )
  with check (
    private.cleared_for(confidentiality_rank)
    and (company_id is null or private.holds_permission('companies.read'))
    and (
      (status in ('draft', 'cancelled') and created_by = (select auth.uid())
        and private.can_on('documents.create', department_id, created_by))
      or (status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
          and private.can_edit_document(id))
    )
  );

-- ---------------------------------------------------------------- H1 : champs réservés
-- SECURITY INVOKER : current_user doit rester celui de l'appelant (dans une fonction du moteur,
-- c'est le propriétaire, qui passe).
create or replace function private.guard_circuit_document()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_in_circuit boolean;
begin
  -- Les fonctions du moteur (propriétaire) déplacent le dossier ; un agent, jamais par ce chemin.
  if current_user <> 'authenticated' or old.status = 'draft' then
    return new;
  end if;
  v_in_circuit := private.has_workflow_instance(old.id);
  if v_in_circuit and new.department_id is distinct from old.department_id then
    raise exception 'Le service d''un courrier ne change que par son circuit (affectation).'
      using errcode = 'insufficient_privilege';
  end if;
  if new.confidentiality_rank is distinct from old.confidentiality_rank
     and not (private.has_permission_in('documents.update_metadata', old.department_id)
              or (not v_in_circuit and private.can_on('documents.update_metadata', old.department_id, old.created_by))) then
    raise exception 'Le niveau de confidentialité se change avec le droit de modifier les documents du service.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_circuit_document() from public, anon;
grant execute on function private.guard_circuit_document() to authenticated;
create trigger documents_y_guard_circuit before update on public.documents
  for each row execute function private.guard_circuit_document();

-- ---------------------------------------------------------------- M1 : accès par le circuit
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
      and (
        (t.status = 'open' and private.user_can_hold_task((select auth.uid()), t.id))
        -- Dossier déjà tenu : tant que l'agent garde un rôle de circuit.
        or ((t.assigned_user_id = (select auth.uid())
             or t.taken_by = (select auth.uid())
             or t.completed_by = (select auth.uid()))
            and (private.holds_permission('workflow.tasks') or private.holds_permission('workflow.instruct')))
      )
  );
$$;

-- ---------------------------------------------------------------- M2 : notifications
create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cleared boolean := true;
  v_ref text;
begin
  if p_document_id is not null then
    select p.clearance_rank >= d.confidentiality_rank,
           coalesce(mi.reference, mo.reference, d.registration_number, 'sans numéro')
      into v_cleared, v_ref
    from public.documents d
    join public.profiles p on p.id = p_user
    left join public.mail_incoming mi on mi.document_id = d.id
    left join public.mail_outgoing mo on mo.document_id = d.id
    where d.id = p_document_id;
  end if;
  if not coalesce(v_cleared, false) then
    p_title := 'Dossier ' || coalesce(v_ref, 'sans numéro') || ' : mise à jour';
    p_body := null;
  end if;
  insert into public.notifications (user_id, kind, title, body, document_id)
  values (p_user, p_kind, left(p_title, 300), left(p_body, 1000), p_document_id);
end;
$$;
revoke all on function private.notify(uuid, text, text, text, uuid) from public, anon, authenticated;

-- Relèvement du niveau : les notifications déjà envoyées aux non-habilités perdent intitulé et motif.
create or replace function private.scrub_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications n
    set title = 'Dossier ' || coalesce(new.registration_number, 'sans numéro') || ' : mise à jour', body = null
  from public.profiles p
  where n.document_id = new.id and p.id = n.user_id and p.clearance_rank < new.confidentiality_rank;
  return null;
end;
$$;
revoke all on function private.scrub_notifications() from public, anon, authenticated;
create trigger documents_scrub_notifications
  after update of confidentiality_rank on public.documents
  for each row when (new.confidentiality_rank > old.confidentiality_rank)
  execute function private.scrub_notifications();

-- ---------------------------------------------------------------- L1
create or replace function private.add_working_days(p_from timestamptz, p_days integer)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := (p_from at time zone 'Africa/Libreville')::date;
  v_left integer := least(greatest(coalesce(p_days, 0), 0), 60);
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
revoke all on function private.add_working_days(timestamptz, integer) from public, anon, authenticated;
