-- Phase 8 : corrections de la relecture de sécurité (conservation et archives).
--  1. Un gel posé pendant une élimination ne peut plus arriver trop tard : l'élimination est
--     réservée (destruction_targets) avant tout effacement, et un gel est alors refusé.
--     Un gel annule aussi les validations déjà données : après la levée, tout recommence.
--  2. Qui lève le gel posé par quelqu'un d'autre ne valide pas l'élimination du document :
--     la personne qui a gelé doit consentir à l'élimination.
--  3. Le texte d'un fichier éliminé ne peut plus être réécrit.
--  4. confirm_destruction : exécution réservée aux agents connectés.
--  5. Notification des revues : chacun ne compte que les documents qu'il peut décider.
--  6. Export SAE : il faut aussi pouvoir lire le fichier.
--  7. Registre : pas de TRUNCATE pour la clé de service.

-- ---------------------------------------------------------------------------
-- 1. Réservation de l'élimination
-- ---------------------------------------------------------------------------

alter table public.retention_reviews
  add column destruction_started_at timestamptz,
  add column destruction_started_by uuid references public.profiles (id);

comment on column public.retention_reviews.destruction_started_at is
  'Élimination engagée : les fichiers peuvent être en cours d''effacement, aucun gel n''est plus accepté.';

-- Réserve l'élimination puis renvoie les fichiers à effacer. Le verrou sur la revue sérialise
-- avec la pose d'un gel (guard_legal_hold verrouille la même ligne).
create or replace function public.destruction_targets(p_review_id uuid)
returns setof text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_review public.retention_reviews%rowtype;
begin
  select * into v_review from public.retention_reviews where id = p_review_id for update;
  if not found or v_review.status <> 'approved' or not private.can_destroy(v_review.document_id) then
    return;
  end if;
  update public.retention_reviews
  set destruction_started_at = coalesce(destruction_started_at, now()),
      destruction_started_by = coalesce(destruction_started_by, (select auth.uid()))
  where id = p_review_id;
  return query
    select v.storage_path from public.document_versions v
    where v.document_id = v_review.document_id and v.destroyed_at is null;
end;
$$;
revoke all on function public.destruction_targets(uuid) from public, anon;
grant execute on function public.destruction_targets(uuid) to authenticated;

create or replace function private.guard_legal_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reset integer;
begin
  if tg_op = 'INSERT' then
    if (select status from public.documents where id = new.document_id) = 'destroyed' then
      raise exception 'Ce document a été éliminé.' using errcode = 'check_violation';
    end if;
    perform 1 from public.retention_reviews
      where document_id = new.document_id and status in ('open', 'approved_once', 'approved') for update;
    if exists (select 1 from public.retention_reviews
               where document_id = new.document_id and status = 'approved' and destruction_started_at is not null) then
      raise exception 'L''élimination de ce document est déjà engagée : il ne peut plus être gelé.'
        using errcode = 'check_violation';
    end if;
    -- Validations annulées : après la levée du gel, deux nouvelles validations seront nécessaires.
    update public.retention_reviews
    set status = 'open', first_approver = null, first_approved_at = null,
        second_approver = null, second_approved_at = null, decided_by = null, decided_at = null
    where document_id = new.document_id and status in ('approved_once', 'approved');
    get diagnostics v_reset = row_count;
    new.set_by := (select auth.uid());
    new.set_at := now();
    new.release_reason := null;
    new.released_by := null;
    new.released_at := null;
    perform private.log_archive_event(new.document_id, 'hold_set', new.reason,
      case when v_reset > 0 then jsonb_build_object('validations_annulees', true) end);
    return new;
  end if;
  if old.released_at is not null then
    raise exception 'Ce gel est déjà levé.' using errcode = 'check_violation';
  end if;
  if nullif(trim(new.release_reason), '') is null then
    raise exception 'Indiquez pourquoi le gel est levé.' using errcode = 'check_violation';
  end if;
  new.document_id := old.document_id;
  new.reason := old.reason;
  new.set_by := old.set_by;
  new.set_at := old.set_at;
  new.released_by := (select auth.uid());
  new.released_at := now();
  perform private.log_archive_event(new.document_id, 'hold_released', new.release_reason);
  return new;
end;
$$;
revoke all on function private.guard_legal_hold() from public, anon;
grant execute on function private.guard_legal_hold() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Qui a levé le gel d'un autre ne valide pas l'élimination ; une élimination engagée ne se rouvre pas.
-- ---------------------------------------------------------------------------

create or replace function private.guard_retention_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approver uuid;
begin
  if old.destruction_started_at is not null and new.status not in ('approved', 'destroyed') then
    raise exception 'L''élimination de ce document est engagée.' using errcode = 'check_violation';
  end if;
  v_approver := case
    when new.status = 'approved_once' and old.status = 'open' then new.first_approver
    when new.status = 'approved' and old.status = 'approved_once' then new.second_approver
  end;
  if v_approver is not null and exists (
    select 1 from public.legal_holds h
    where h.document_id = new.document_id and h.released_by = v_approver and h.set_by is distinct from v_approver
  ) then
    raise exception 'Vous avez levé un gel posé par une autre personne : la validation de son élimination revient à d''autres personnes.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_retention_review() from public, anon;
grant execute on function private.guard_retention_review() to authenticated;
create trigger retention_reviews_guard before update on public.retention_reviews
  for each row execute function private.guard_retention_review();

-- ---------------------------------------------------------------------------
-- 3. Texte effacé : définitif
-- ---------------------------------------------------------------------------

create or replace function private.guard_document_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'destroyed' then
    raise exception 'Le texte de ce fichier a été effacé avec lui.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_document_text() from public, anon;
grant execute on function private.guard_document_text() to authenticated, service_role;
create trigger document_texts_guard before update on public.document_texts
  for each row execute function private.guard_document_text();

-- ---------------------------------------------------------------------------
-- 4. confirm_destruction
-- ---------------------------------------------------------------------------

revoke all on function public.confirm_destruction(uuid) from public, anon;
grant execute on function public.confirm_destruction(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Notifications des revues, par destinataire
-- ---------------------------------------------------------------------------

-- Un agent donné peut-il agir sur un document (droit, portée, habilitation) ? Pour la tâche planifiée.
create or replace function private.user_can_archive(p_user uuid, p_code text, p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    join public.profiles pr on pr.id = p_user and pr.is_active and pr.clearance_rank >= d.confidentiality_rank
    join public.user_roles ur on ur.user_id = p_user and (ur.expires_at is null or ur.expires_at > now())
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pe on pe.id = rp.permission_id and pe.code = p_code
    where d.id = p_document_id
      and (
        (ur.department_id is null and rp.scope = 'all')
        or (ur.department_id = d.department_id and rp.scope in ('all', 'department'))
        or (ur.department_id is null and rp.scope = 'department' and exists (
              select 1 from public.department_members dm
              where dm.user_id = p_user and dm.department_id = d.department_id))
      )
  );
$$;
revoke all on function private.user_can_archive(uuid, text, uuid) from public, anon, authenticated;

create or replace function private.open_due_reviews()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Libreville')::date;
  v_ids uuid[];
  v_count integer;
  v_mine integer;
  v_user record;
begin
  with due as (
    select d.id, r.rule_id, r.due_on, r.disposition
    from public.documents d
    cross join lateral private.document_retention(d.id) r
    where d.status in ('registered', 'validated', 'closed', 'archived')
      and r.disposition in ('destroy', 'review')
      and r.due_on <= v_today
      and not private.on_hold(d.id)
      and not exists (select 1 from public.workflow_instances i where i.document_id = d.id and i.status = 'running')
      and not exists (select 1 from public.retention_reviews v where v.document_id = d.id
                      and (v.status in ('open', 'approved_once', 'approved', 'kept')
                           or (v.status = 'postponed' and v.postponed_until > v_today)))
  ), ins as (
    insert into public.retention_reviews (document_id, rule_id, due_on, disposition, opened_by)
    select id, rule_id, due_on, disposition, (select auth.uid()) from due
    returning document_id
  ), ev as (
    insert into public.archive_events (document_id, event, actor_id)
    select document_id, 'review_opened', (select auth.uid()) from ins
    returning document_id
  )
  select coalesce(array_agg(document_id), '{}') into v_ids from ev;
  v_count := cardinality(v_ids);

  if v_count > 0 then
    for v_user in
      select distinct ur.user_id
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions p on p.id = rp.permission_id
      join public.profiles pr on pr.id = ur.user_id
      where p.code = 'archives.destroy' and pr.is_active
        and (ur.expires_at is null or ur.expires_at > now())
    loop
      select count(*) into v_mine from unnest(v_ids) as d(id)
      where private.user_can_archive(v_user.user_id, 'archives.destroy', d.id);
      if v_mine > 0 then
        insert into public.notifications (user_id, kind, title, body)
        values (v_user.user_id, 'retention',
                case when v_mine = 1 then '1 document arrive à échéance de conservation'
                     else v_mine || ' documents arrivent à échéance de conservation' end,
                'À examiner dans Archives, onglet Revues : conserver, reporter ou valider l''élimination.');
      end if;
    end loop;
  end if;
  return v_count;
end;
$$;
revoke all on function private.open_due_reviews() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Export SAE : gestion des archives et lecture du fichier
-- ---------------------------------------------------------------------------

create or replace function public.record_sae_export(p_document_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if cardinality(p_document_ids) > 100 then
    raise exception 'Exportez 100 documents au plus à la fois.' using errcode = 'check_violation';
  end if;
  foreach v_id in array coalesce(p_document_ids, '{}') loop
    if not private.can_archive_action('archives.manage', v_id)
       or not private.can_read_document_file(v_id)
       or not exists (select 1 from public.documents d where d.id = v_id and d.status = 'archived') then
      raise exception 'Seuls des documents archivés que vous gérez et pouvez lire s''exportent.' using errcode = 'insufficient_privilege';
    end if;
    perform private.log_archive_event(v_id, 'exported', null);
  end loop;
  return coalesce(cardinality(p_document_ids), 0);
end;
$$;
revoke all on function public.record_sae_export(uuid[]) from public, anon;
grant execute on function public.record_sae_export(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Registre et conservation : pas de TRUNCATE (il contournerait RLS et déclencheurs)
-- ---------------------------------------------------------------------------

revoke truncate on public.archive_events, public.retention_reviews, public.legal_holds,
  public.archive_records, public.document_texts from service_role, authenticated, anon;
