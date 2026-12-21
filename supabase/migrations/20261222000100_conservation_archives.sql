-- Phase 8 : conservation et archives.
--
-- 1. Règles de conservation (durée, point de départ, sort final), par type ou par catégorie.
--    Toutes chargées comme PROPOSITIONS NON VALIDÉES : la Direction les valide ou les corrige.
-- 2. Versement aux archives (statut « archivé », lieu de conservation, référence SAE).
-- 3. Gel pour litige : un document gelé ne peut être ni proposé à l'élimination ni éliminé.
-- 4. Revue à l'échéance : ouverte chaque jour par la base (rien n'est éliminé automatiquement),
--    décidée par deux personnes distinctes ; l'élimination du fichier est un geste explicite,
--    après les deux validations. La fiche reste (registre des éliminations).
-- 5. Texte extrait des fichiers (file d'attente traitée par un service local, OCR ensuite),
--    recherche dans ce texte réservée à qui peut lire le fichier.
-- 6. Registre des événements d'archives (versements, gels, revues, éliminations, exports).

-- ---------------------------------------------------------------------------
-- 0. Droits (proposition, à valider par la Chambre)
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description) values
  ('archives.manage', 'archives', 'Verser aux archives, localiser, exporter vers un système d''archivage'),
  ('archives.hold', 'archives', 'Geler et dégeler un document pour litige'),
  ('archives.destroy', 'archives', 'Décider à l''échéance de conservation (double validation) et éliminer');

insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, x.scope
from (values
  ('referent_documentaire', 'archives.manage', 'all'),
  ('referent_documentaire', 'archives.hold', 'all'),
  ('referent_documentaire', 'archives.destroy', 'all'),
  ('direction_generale', 'archives.hold', 'all'),
  ('direction_generale', 'archives.destroy', 'all')
) as x(role_code, perm_code, scope)
join public.roles r on r.code = x.role_code
join public.permissions p on p.code = x.perm_code;

alter table public.documents drop constraint documents_status_check;
alter table public.documents add constraint documents_status_check check (status in (
  'draft', 'registered', 'in_progress', 'pending_validation', 'validated', 'closed', 'archived', 'cancelled', 'destroyed'));

alter table public.document_versions add column destroyed_at timestamptz;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'task', 'returned', 'rejected', 'completed', 'due_soon', 'overdue', 'instruction', 'retention'));

-- ---------------------------------------------------------------------------
-- 1. Règles de conservation
-- ---------------------------------------------------------------------------

create table public.retention_rules (
  id uuid primary key default gen_random_uuid(),
  -- Une cible : une catégorie (elle et ses sous-catégories) ou un type de document.
  category_id uuid references public.document_categories (id) on delete restrict,
  type_id uuid references public.document_types (id) on delete restrict,
  duration_years smallint not null check (duration_years between 0 and 100),
  start_event text not null default 'closure' check (start_event in ('registration', 'document_date', 'closure')),
  -- destroy : élimination proposée ; keep : conservation définitive ; review : tri à l'échéance.
  disposition text not null default 'review' check (disposition in ('destroy', 'keep', 'review')),
  legal_basis text check (length(legal_basis) <= 500),
  notes text check (length(notes) <= 1000),
  is_provisional boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(category_id, type_id) = 1)
);

comment on table public.retention_rules is
  'Règles de conservation. Une règle de type l''emporte sur celle de la sous-catégorie, puis de la catégorie.';

create unique index retention_rules_category_key on public.retention_rules (category_id) where is_active and category_id is not null;
create unique index retention_rules_type_key on public.retention_rules (type_id) where is_active and type_id is not null;

create trigger retention_rules_updated_at before update on public.retention_rules
  for each row execute function private.set_updated_at();
create trigger retention_rules_audit after insert or update or delete on public.retention_rules
  for each row execute function private.audit_row();

create or replace function private.stamp_retention_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := (select auth.uid());
  if tg_op = 'UPDATE' and current_user = 'authenticated'
     and (new.category_id, new.type_id) is distinct from (old.category_id, old.type_id) then
    raise exception 'La cible d''une règle ne change pas : désactivez-la et créez-en une autre.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger retention_rules_stamp before insert or update on public.retention_rules
  for each row execute function private.stamp_retention_rule();

alter table public.retention_rules enable row level security;
grant select on public.retention_rules to authenticated;
grant insert (category_id, type_id, duration_years, start_event, disposition, legal_basis, notes, is_provisional, is_active)
  on public.retention_rules to authenticated;
grant update (duration_years, start_event, disposition, legal_basis, notes, is_provisional, is_active)
  on public.retention_rules to authenticated;
create policy retention_rules_select on public.retention_rules for select to authenticated
  using ((select private.is_active_user()));
create policy retention_rules_insert on public.retention_rules for insert to authenticated
  with check ((select private.has_permission('retention.manage')));
create policy retention_rules_update on public.retention_rules for update to authenticated
  using ((select private.has_permission('retention.manage')))
  with check ((select private.has_permission('retention.manage')));

-- Propositions non validées : durées et sorts finaux à confirmer par la Direction.
-- Le « tri » (review) ne détruit rien : à l'échéance, deux personnes décident.
insert into public.retention_rules (category_id, duration_years, start_event, disposition, notes)
select c.id, x.years, x.start_event, x.disposition, 'Proposition non validée, à confirmer par la Direction.'
from (values
  ('100', 10, 'closure', 'keep'),
  ('200', 10, 'closure', 'review'),
  ('300', 10, 'registration', 'review'),
  ('400', 5, 'closure', 'review'),
  ('500', 5, 'registration', 'review'),
  ('530', 5, 'registration', 'keep'),
  ('600', 10, 'closure', 'review'),
  ('700', 10, 'closure', 'review'),
  ('800', 10, 'closure', 'review'),
  ('900', 5, 'closure', 'review')
) as x(code, years, start_event, disposition)
join public.document_categories c on c.code = x.code;

-- Règle applicable : type, puis sous-catégorie, puis catégorie principale.
create or replace function private.retention_rule_for(p_type_id uuid, p_category_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.retention_rules r
  left join public.document_categories c on c.id = p_category_id
  where r.is_active
    and (r.type_id = p_type_id or r.category_id = p_category_id or r.category_id = c.parent_id)
  order by case when r.type_id is not null then 0 when r.category_id = p_category_id then 1 else 2 end
  limit 1;
$$;
revoke all on function private.retention_rule_for(uuid, uuid) from public, anon;
grant execute on function private.retention_rule_for(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Archives, gels, revues, registre
-- ---------------------------------------------------------------------------

create table public.archive_records (
  document_id uuid primary key references public.documents (id) on delete restrict,
  archived_at timestamptz not null default now(),
  archived_by uuid references public.profiles (id),
  -- Lieu du dossier papier s'il existe (salle, rayon, boîte).
  location text check (length(location) <= 200),
  -- Référence attribuée par le système d'archivage électronique (SAE) après transfert.
  sae_reference text check (length(sae_reference) <= 120),
  updated_at timestamptz not null default now()
);

create trigger archive_records_updated_at before update on public.archive_records
  for each row execute function private.set_updated_at();

create table public.legal_holds (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  reason text not null check (char_length(trim(reason)) between 5 and 500),
  set_by uuid references public.profiles (id),
  set_at timestamptz not null default now(),
  release_reason text check (char_length(trim(release_reason)) between 5 and 500),
  released_by uuid references public.profiles (id),
  released_at timestamptz
);

create unique index legal_holds_active_key on public.legal_holds (document_id) where released_at is null;

create table public.retention_reviews (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  rule_id uuid references public.retention_rules (id) on delete restrict,
  due_on date not null,
  disposition text not null check (disposition in ('destroy', 'review')),
  -- open → approved_once → approved → destroyed ; ou kept (conservation définitive) ; ou postponed.
  status text not null default 'open'
    check (status in ('open', 'approved_once', 'approved', 'kept', 'postponed', 'destroyed')),
  opened_at timestamptz not null default now(),
  opened_by uuid references public.profiles (id),
  first_approver uuid references public.profiles (id),
  first_approved_at timestamptz,
  second_approver uuid references public.profiles (id),
  second_approved_at timestamptz,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_reason text check (length(decision_reason) <= 500),
  postponed_until date,
  destroyed_by uuid references public.profiles (id),
  destroyed_at timestamptz,
  check (second_approver is null or second_approver <> first_approver)
);

create unique index retention_reviews_active_key on public.retention_reviews (document_id)
  where status in ('open', 'approved_once', 'approved');
create index retention_reviews_status_idx on public.retention_reviews (status, due_on);

create table public.archive_events (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete restrict,
  event text not null check (event in ('archived', 'hold_set', 'hold_released', 'review_opened',
    'review_approved', 'review_kept', 'review_postponed', 'destroyed', 'exported', 'location_changed')),
  actor_id uuid references public.profiles (id),
  reason text,
  details jsonb,
  created_at timestamptz not null default now()
);

create index archive_events_document_idx on public.archive_events (document_id, created_at desc);
create index archive_events_created_idx on public.archive_events (created_at desc);

comment on table public.archive_events is
  'Registre des archives : versements, gels, revues, éliminations, exports. Écrit par la base seulement.';

create or replace function private.log_archive_event(p_document_id uuid, p_event text, p_reason text, p_details jsonb default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.archive_events (document_id, event, actor_id, reason, details)
  values (p_document_id, p_event, (select auth.uid()), left(p_reason, 500), p_details);
$$;
revoke all on function private.log_archive_event(uuid, text, text, jsonb) from public, anon, authenticated;

-- Durée, échéance et état de conservation d'un document (lecture : la fonction publique filtre).
create or replace function private.document_retention(p_document_id uuid)
returns table (rule_id uuid, duration_years smallint, start_event text, disposition text,
               is_provisional boolean, start_on date, due_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.duration_years, r.start_event, r.disposition, r.is_provisional, s.start_on,
         case when r.disposition = 'keep' and r.duration_years = 0 then null
              else (s.start_on + make_interval(years => r.duration_years))::date end
  from public.documents d
  join public.retention_rules r on r.id = private.retention_rule_for(d.type_id, d.category_id)
  cross join lateral (
    select case r.start_event
      when 'registration' then (d.registered_at at time zone 'Africa/Libreville')::date
      when 'document_date' then coalesce(d.document_date, (d.registered_at at time zone 'Africa/Libreville')::date)
      else coalesce(
        (select (max(i.completed_at) at time zone 'Africa/Libreville')::date
         from public.workflow_instances i where i.document_id = d.id and i.status = 'completed'),
        (select (a.archived_at at time zone 'Africa/Libreville')::date from public.archive_records a where a.document_id = d.id),
        (d.registered_at at time zone 'Africa/Libreville')::date)
    end as start_on
  ) s
  where d.id = p_document_id and d.registered_at is not null;
$$;
revoke all on function private.document_retention(uuid) from public, anon;
grant execute on function private.document_retention(uuid) to authenticated;

create or replace function private.on_hold(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.legal_holds h where h.document_id = p_document_id and h.released_at is null);
$$;
revoke all on function private.on_hold(uuid) from public, anon;
grant execute on function private.on_hold(uuid) to authenticated;

-- Un droit d'archives sur le service du document, et l'habilitation pour son niveau.
create or replace function private.can_archive_action(p_code text, p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_document_id
      and d.status not in ('draft', 'cancelled')
      and private.cleared_for(d.confidentiality_rank)
      and private.has_permission_in(p_code, d.department_id)
  );
$$;
revoke all on function private.can_archive_action(text, uuid) from public, anon;
grant execute on function private.can_archive_action(text, uuid) to authenticated;

-- Archives lisibles par les détenteurs de archives.read (toujours plafonné par l'habilitation).
drop policy documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      (created_by = (select auth.uid()) and (status in ('draft', 'cancelled') or private.holds_document_right()))
      or (status not in ('draft', 'cancelled') and (
            private.has_permission_in('documents.read', department_id)
         or private.has_permission_in('documents.read_metadata', department_id)
         or private.has_workflow_access(id)
         or private.piece_workflow_access(id)))
      or (status in ('archived', 'destroyed') and private.has_permission_in('archives.read', department_id))
    )
  );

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
      and d.status not in ('cancelled', 'destroyed')
      and private.cleared_for(d.confidentiality_rank)
      and ((d.created_by = (select auth.uid()) and (d.status = 'draft' or private.holds_document_right()))
           or private.has_permission_in('documents.read', d.department_id)
           or (d.status <> 'draft' and private.has_workflow_access(d.id))
           or (d.status = 'archived' and private.has_permission_in('archives.read', d.department_id)))
  );
$$;

-- Lecture des tables d'archives : qui voit le document voit son état de conservation.
alter table public.archive_records enable row level security;
alter table public.legal_holds enable row level security;
alter table public.retention_reviews enable row level security;
alter table public.archive_events enable row level security;

grant select on public.archive_records, public.legal_holds, public.retention_reviews, public.archive_events to authenticated;
grant update (location, sae_reference) on public.archive_records to authenticated;
grant insert (document_id, reason) on public.legal_holds to authenticated;
grant update (release_reason) on public.legal_holds to authenticated;

create policy archive_records_select on public.archive_records for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy archive_records_update on public.archive_records for update to authenticated
  using (private.can_archive_action('archives.manage', document_id))
  with check (private.can_archive_action('archives.manage', document_id));

create policy legal_holds_select on public.legal_holds for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy legal_holds_insert on public.legal_holds for insert to authenticated
  with check (private.can_archive_action('archives.hold', document_id));
create policy legal_holds_update on public.legal_holds for update to authenticated
  using (released_at is null and private.can_archive_action('archives.hold', document_id))
  with check (private.can_archive_action('archives.hold', document_id));

create policy retention_reviews_select on public.retention_reviews for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

create policy archive_events_select on public.archive_events for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

-- Gel : auteur et date imposés ; levée motivée, une seule fois ; jamais sur un document éliminé.
create or replace function private.guard_legal_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select status from public.documents where id = new.document_id) = 'destroyed' then
      raise exception 'Ce document a été éliminé.' using errcode = 'check_violation';
    end if;
    new.set_by := (select auth.uid());
    new.set_at := now();
    new.release_reason := null;
    new.released_by := null;
    new.released_at := null;
    perform private.log_archive_event(new.document_id, 'hold_set', new.reason);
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
create trigger legal_holds_guard before insert or update on public.legal_holds
  for each row execute function private.guard_legal_hold();

-- Lieu ou référence SAE modifiés : inscrits au registre.
create or replace function private.log_archive_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.location, new.sae_reference) is distinct from (old.location, old.sae_reference) then
    perform private.log_archive_event(new.document_id, 'location_changed', null,
      jsonb_build_object('location', new.location, 'sae_reference', new.sae_reference));
  end if;
  return new;
end;
$$;
revoke all on function private.log_archive_record_change() from public, anon;
grant execute on function private.log_archive_record_change() to authenticated;
create trigger archive_records_log after update on public.archive_records
  for each row execute function private.log_archive_record_change();

-- Journal d'audit : niveau du document reporté sur ces lignes.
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
  elsif tg_table_name in ('document_versions', 'mail_incoming', 'mail_outgoing', 'origin_certificate_requests',
                          'archive_records', 'legal_holds', 'retention_reviews') then
    select d.confidentiality_rank into v_rank from public.documents d where d.id = (v_row ->> 'document_id')::uuid;
  elsif tg_table_name = 'origin_certificate_attachments' then
    select max(d.confidentiality_rank) into v_rank from public.documents d
    where d.id in ((v_row ->> 'document_id')::uuid, (v_row ->> 'request_document_id')::uuid);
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

create trigger archive_records_audit after insert or update or delete on public.archive_records
  for each row execute function private.audit_document_row();
create trigger legal_holds_audit after insert or update or delete on public.legal_holds
  for each row execute function private.audit_document_row();
create trigger retention_reviews_audit after insert or update or delete on public.retention_reviews
  for each row execute function private.audit_document_row();

-- ---------------------------------------------------------------------------
-- 3. Versement aux archives
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER : le statut d'un document ne change que par la base (déclencheur
-- prepare_document) ; chaque document est revérifié (droit sur son service, habilitation,
-- statut, aucun circuit en cours).
create or replace function public.archive_documents(p_document_ids uuid[], p_location text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_location text := nullif(trim(p_location), '');
begin
  if cardinality(p_document_ids) > 200 then
    raise exception 'Versez 200 documents au plus à la fois.' using errcode = 'check_violation';
  end if;
  if length(v_location) > 200 then
    raise exception 'Lieu trop long (200 caractères au plus).' using errcode = 'check_violation';
  end if;
  foreach v_id in array coalesce(p_document_ids, '{}') loop
    if not private.can_archive_action('archives.manage', v_id) then
      raise exception 'Vous ne pouvez pas verser ce document aux archives.' using errcode = 'insufficient_privilege';
    end if;
    if not exists (select 1 from public.documents d where d.id = v_id and d.status in ('registered', 'validated', 'closed')) then
      raise exception 'Seul un document enregistré, validé ou clos se verse aux archives.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.workflow_instances i where i.document_id = v_id and i.status = 'running') then
      raise exception 'Un document dont le circuit est en cours ne se verse pas aux archives.' using errcode = 'check_violation';
    end if;
    update public.documents set status = 'archived' where id = v_id;
    insert into public.archive_records (document_id, archived_by, location)
    values (v_id, (select auth.uid()), v_location)
    on conflict (document_id) do update set archived_at = now(), archived_by = excluded.archived_by,
      location = coalesce(excluded.location, public.archive_records.location);
    perform private.log_archive_event(v_id, 'archived', null, jsonb_build_object('location', v_location));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.archive_documents(uuid[], text) from public, anon;
grant execute on function public.archive_documents(uuid[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Revues à l'échéance et élimination
-- ---------------------------------------------------------------------------

-- Ouvre une revue pour chaque document arrivé à échéance (sort « élimination » ou « tri »),
-- sans gel, sans revue en cours, jamais réexaminé après une conservation définitive, et après
-- la date de report éventuelle. Ne supprime rien.
create or replace function private.open_due_reviews()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Libreville')::date;
  v_count integer;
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
    returning 1
  )
  select count(*) into v_count from ev;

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
      insert into public.notifications (user_id, kind, title, body)
      values (v_user.user_id, 'retention',
              case when v_count = 1 then '1 document arrive à échéance de conservation'
                   else v_count || ' documents arrivent à échéance de conservation' end,
              'À examiner dans Archives, onglet Revues : conserver, reporter ou valider l''élimination.');
    end loop;
  end if;
  return v_count;
end;
$$;
revoke all on function private.open_due_reviews() from public, anon, authenticated;

-- Ouverture à la demande, par qui gère les règles.
create or replace function public.open_due_reviews()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('retention.manage') then
    raise exception 'Réservé à la gestion de la conservation.' using errcode = 'insufficient_privilege';
  end if;
  return private.open_due_reviews();
end;
$$;
revoke all on function public.open_due_reviews() from public, anon;
grant execute on function public.open_due_reviews() to authenticated;

-- Décision sur une revue : approve (élimination, deux personnes distinctes), keep (conservation
-- définitive, motivée), postpone (report motivé à une date future).
create or replace function public.decide_retention_review(
  p_review_id uuid, p_decision text, p_reason text default null, p_until date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review public.retention_reviews%rowtype;
  v_me uuid := (select auth.uid());
  v_reason text := nullif(trim(p_reason), '');
  v_today date := (now() at time zone 'Africa/Libreville')::date;
begin
  select * into v_review from public.retention_reviews where id = p_review_id for update;
  if not found or not private.can_archive_action('archives.destroy', v_review.document_id) then
    raise exception 'Vous ne pouvez pas décider de cette revue.' using errcode = 'insufficient_privilege';
  end if;
  if v_review.status not in ('open', 'approved_once') then
    raise exception 'Cette revue est déjà décidée.' using errcode = 'check_violation';
  end if;
  if length(v_reason) > 500 then
    raise exception 'Motif trop long (500 caractères au plus).' using errcode = 'check_violation';
  end if;

  if p_decision = 'approve' then
    if private.on_hold(v_review.document_id) then
      raise exception 'Document gelé pour litige : aucune élimination tant que le gel n''est pas levé.'
        using errcode = 'check_violation';
    end if;
    if v_review.status = 'open' then
      update public.retention_reviews
      set status = 'approved_once', first_approver = v_me, first_approved_at = now(), decision_reason = v_reason
      where id = p_review_id;
      perform private.log_archive_event(v_review.document_id, 'review_approved', v_reason, jsonb_build_object('validation', 1));
      return 'approved_once';
    end if;
    if v_review.first_approver = v_me then
      raise exception 'La seconde validation revient à une autre personne.' using errcode = 'check_violation';
    end if;
    update public.retention_reviews
    set status = 'approved', second_approver = v_me, second_approved_at = now(),
        decided_by = v_me, decided_at = now(),
        decision_reason = coalesce(v_reason, decision_reason)
    where id = p_review_id;
    perform private.log_archive_event(v_review.document_id, 'review_approved', v_reason, jsonb_build_object('validation', 2));
    return 'approved';
  elsif p_decision = 'keep' then
    if v_reason is null or length(v_reason) < 5 then
      raise exception 'Indiquez pourquoi le document est conservé.' using errcode = 'check_violation';
    end if;
    update public.retention_reviews
    set status = 'kept', decided_by = v_me, decided_at = now(), decision_reason = v_reason
    where id = p_review_id;
    perform private.log_archive_event(v_review.document_id, 'review_kept', v_reason);
    return 'kept';
  elsif p_decision = 'postpone' then
    if v_reason is null or length(v_reason) < 5 then
      raise exception 'Indiquez pourquoi l''échéance est reportée.' using errcode = 'check_violation';
    end if;
    if p_until is null or p_until <= v_today or p_until > v_today + 3650 then
      raise exception 'Choisissez une date de report dans les dix ans à venir.' using errcode = 'check_violation';
    end if;
    update public.retention_reviews
    set status = 'postponed', decided_by = v_me, decided_at = now(), decision_reason = v_reason, postponed_until = p_until
    where id = p_review_id;
    perform private.log_archive_event(v_review.document_id, 'review_postponed', v_reason,
      jsonb_build_object('until', p_until));
    return 'postponed';
  end if;
  raise exception 'Décision inconnue.' using errcode = 'invalid_parameter_value';
end;
$$;
revoke all on function public.decide_retention_review(uuid, text, text, date) from public, anon;
grant execute on function public.decide_retention_review(uuid, text, text, date) to authenticated;

-- Élimination possible : revue validée deux fois, droit et habilitation, aucun gel.
create or replace function private.can_destroy(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_archive_action('archives.destroy', p_document_id)
     and not private.on_hold(p_document_id)
     and exists (select 1 from public.retention_reviews v
                 where v.document_id = p_document_id and v.status = 'approved')
     and exists (select 1 from public.documents d where d.id = p_document_id
                 and d.status in ('registered', 'validated', 'closed', 'archived'));
$$;
revoke all on function private.can_destroy(uuid) from public, anon;
grant execute on function private.can_destroy(uuid) to authenticated;

-- Les agents n'ont aucun accès direct au stockage : après ces contrôles (destruction_targets),
-- le serveur de l'application efface les fichiers, puis confirm_destruction constate leur absence.

-- Fichiers à effacer pour une revue validée.
create or replace function public.destruction_targets(p_review_id uuid)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select v.storage_path
  from public.retention_reviews r
  join public.document_versions v on v.document_id = r.document_id
  where r.id = p_review_id
    and r.status = 'approved'
    and private.can_destroy(r.document_id)
    and v.destroyed_at is null;
$$;
revoke all on function public.destruction_targets(uuid) from public, anon;
grant execute on function public.destruction_targets(uuid) to authenticated;

-- Constat d'élimination : les fichiers doivent avoir disparu du stockage. La fiche reste,
-- marquée « éliminé » (registre), le texte extrait est effacé.
create or replace function public.confirm_destruction(p_review_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review public.retention_reviews%rowtype;
  v_files integer;
begin
  select * into v_review from public.retention_reviews where id = p_review_id for update;
  if not found or v_review.status <> 'approved' or not private.can_destroy(v_review.document_id) then
    raise exception 'Élimination non autorisée pour cette revue.' using errcode = 'insufficient_privilege';
  end if;
  if exists (
    select 1 from storage.objects o
    join public.document_versions v on v.storage_path = o.name
    where o.bucket_id = 'documents' and v.document_id = v_review.document_id
  ) then
    raise exception 'Des fichiers sont encore présents : l''élimination n''est pas terminée.' using errcode = 'check_violation';
  end if;
  select count(*) into v_files from public.document_versions where document_id = v_review.document_id and destroyed_at is null;
  update public.document_versions set destroyed_at = now()
  where document_id = v_review.document_id and destroyed_at is null;
  update public.document_texts set content = null, status = 'destroyed', updated_at = now()
  where document_id = v_review.document_id;
  update public.documents set status = 'destroyed' where id = v_review.document_id;
  update public.retention_reviews set status = 'destroyed', destroyed_by = (select auth.uid()), destroyed_at = now()
  where id = p_review_id;
  perform private.log_archive_event(v_review.document_id, 'destroyed', v_review.decision_reason,
    jsonb_build_object('files', v_files, 'first_approver', v_review.first_approver,
                       'second_approver', v_review.second_approver));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Texte extrait des fichiers
-- ---------------------------------------------------------------------------

create table public.document_texts (
  version_id uuid primary key references public.document_versions (id) on delete restrict,
  document_id uuid not null references public.documents (id) on delete restrict,
  -- pending : à traiter ; done : texte trouvé ; empty : rien à lire ; needs_ocr : image ou scan,
  -- en attente du moteur OCR ; unsupported : format non lu ; failed : erreur (3 essais) ; destroyed.
  status text not null default 'pending'
    check (status in ('pending', 'done', 'empty', 'needs_ocr', 'unsupported', 'failed', 'destroyed')),
  method text check (method in ('text', 'pdftotext', 'office', 'ocr')),
  content text check (length(content) <= 2000000),
  pages integer check (pages >= 0),
  error text check (length(error) <= 500),
  attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fts tsvector generated always as (to_tsvector('french'::regconfig, private.normalize_search(coalesce(content, '')))) stored
);

create index document_texts_document_idx on public.document_texts (document_id);
create index document_texts_queue_idx on public.document_texts (created_at) where status in ('pending', 'needs_ocr');
create index document_texts_fts_idx on public.document_texts using gin (fts);

comment on table public.document_texts is
  'Texte extrait de chaque version (PDF texte, bureautique, OCR). Écrit par le service d''extraction seulement.';

alter table public.document_texts enable row level security;
grant select (version_id, document_id, status, method, content, pages, error, updated_at, fts) on public.document_texts to authenticated;
create policy document_texts_select on public.document_texts for select to authenticated
  using (private.can_read_document_file(document_id));

create or replace function private.queue_text_extraction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    insert into public.document_texts (version_id, document_id) values (new.id, new.document_id)
    on conflict (version_id) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function private.queue_text_extraction() from public, anon;
grant execute on function private.queue_text_extraction() to authenticated;
create trigger document_versions_queue_text after update of status on public.document_versions
  for each row execute function private.queue_text_extraction();

insert into public.document_texts (version_id, document_id)
select v.id, v.document_id from public.document_versions v where v.status = 'verified'
on conflict do nothing;

-- Recherche : chaque mot est trouvé dans la fiche, l'entreprise ou le texte du fichier
-- (ce dernier seulement si l'agent peut lire le fichier : RLS de document_texts).
create or replace function public.search_documents(
  p_query text default null,
  p_category_id uuid default null,
  p_type_id uuid default null,
  p_department_id uuid default null,
  p_status text default null,
  p_confidentiality_rank smallint default null,
  p_company_id uuid default null,
  p_keyword text default null,
  p_sender text default null,
  p_recipient text default null,
  p_date_from date default null,
  p_date_to date default null,
  p_sort text default 'registered_desc',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  registration_number text,
  title text,
  subject text,
  document_date date,
  registered_at timestamptz,
  status text,
  confidentiality_rank smallint,
  category_id uuid,
  type_id uuid,
  department_id uuid,
  company_id uuid,
  company_name text,
  consular_number text,
  sender_label text,
  recipient_label text,
  keywords text[],
  version_count integer,
  total_count bigint
)
language sql
stable
set search_path = ''
as $$
  with words as (
    select w from regexp_split_to_table(private.normalize_search(coalesce(p_query, '')), '\s+') w
    where w <> ''
  )
  select d.id, d.registration_number, d.title, d.subject, d.document_date, d.registered_at, d.status,
         d.confidentiality_rank, d.category_id, d.type_id, d.department_id, d.company_id,
         c.legal_name, c.consular_number, d.sender_label, d.recipient_label, d.keywords, d.version_count,
         count(*) over ()
  from public.documents d
  left join public.companies c on c.id = d.company_id
  where d.status not in ('draft', 'cancelled')
    and (p_category_id is null or d.category_id = p_category_id
         or d.category_id in (select dc.id from public.document_categories dc where dc.parent_id = p_category_id))
    and (p_type_id is null or d.type_id = p_type_id)
    and (p_department_id is null or d.department_id = p_department_id)
    and (p_status is null or d.status = p_status)
    and (p_confidentiality_rank is null or d.confidentiality_rank = p_confidentiality_rank)
    and (p_company_id is null or d.company_id = p_company_id)
    and (p_keyword is null or d.keywords @> array[lower(trim(p_keyword))])
    and (p_sender is null or private.normalize_search(d.sender_label) like '%' || private.normalize_search(p_sender) || '%')
    and (p_recipient is null or private.normalize_search(d.recipient_label) like '%' || private.normalize_search(p_recipient) || '%')
    and (p_date_from is null or d.document_date >= p_date_from)
    and (p_date_to is null or d.document_date <= p_date_to)
    and not exists (
      select 1 from words
      where d.search_text not like '%' || words.w || '%'
        and coalesce(c.search_text, '') not like '%' || words.w || '%'
        and not exists (
          select 1 from public.document_texts t
          where t.document_id = d.id and t.status = 'done'
            and t.fts @@ plainto_tsquery('french'::regconfig, words.w))
    )
  order by
    case when p_sort = 'date_desc' then d.document_date end desc nulls last,
    case when p_sort = 'date_asc' then d.document_date end asc nulls last,
    case when p_sort = 'title_asc' then lower(d.title) end asc,
    case when p_sort = 'number_asc' then d.registration_number end asc,
    case when p_sort = 'registered_asc' then d.registered_at end asc,
    d.registered_at desc nulls last, d.id
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- 6. Lectures pour les écrans
-- ---------------------------------------------------------------------------

-- Échéancier : documents visibles par l'agent (RLS), avec leur règle et leur échéance.
-- p_view : due (échus), soon (dans les 12 mois), all.
create or replace function public.retention_schedule(
  p_view text default 'soon', p_department_id uuid default null, p_limit integer default 25, p_offset integer default 0)
returns table (
  id uuid, registration_number text, title text, status text, department_id uuid, confidentiality_rank smallint,
  disposition text, duration_years smallint, start_event text, is_provisional boolean, due_on date,
  on_hold boolean, review_status text, total_count bigint)
language sql
stable
set search_path = ''
as $$
  select d.id, d.registration_number, d.title, d.status, d.department_id, d.confidentiality_rank,
         r.disposition, r.duration_years, r.start_event, r.is_provisional, r.due_on,
         private.on_hold(d.id),
         (select v.status from public.retention_reviews v where v.document_id = d.id order by v.opened_at desc limit 1),
         count(*) over ()
  from public.documents d
  cross join lateral private.document_retention(d.id) r
  where d.status in ('registered', 'validated', 'closed', 'archived')
    and (private.has_permission_in('archives.read', d.department_id)
         or private.has_permission_in('archives.destroy', d.department_id)
         or private.holds_permission('retention.manage'))
    and (p_department_id is null or d.department_id = p_department_id)
    and (coalesce(p_view, 'soon') = 'all'
         or (p_view = 'due' and r.due_on <= (now() at time zone 'Africa/Libreville')::date)
         or (p_view = 'soon' and r.due_on <= (now() at time zone 'Africa/Libreville')::date + 365))
  order by r.due_on nulls last, d.registration_number
  limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.retention_schedule(text, uuid, integer, integer) from public, anon;
grant execute on function public.retention_schedule(text, uuid, integer, integer) to authenticated;

-- État de conservation d'un document visible (fiche).
create or replace function public.document_retention(p_document_id uuid)
returns table (rule_id uuid, duration_years smallint, start_event text, disposition text,
               is_provisional boolean, start_on date, due_on date)
language sql
stable
set search_path = ''
as $$
  select r.* from public.documents d
  cross join lateral private.document_retention(d.id) r
  where d.id = p_document_id;
$$;
revoke all on function public.document_retention(uuid) from public, anon;
grant execute on function public.document_retention(uuid) to authenticated;

-- Export vers un SAE : inscrit au registre (le paquet est construit par le serveur de l'application
-- avec les droits de l'agent).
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
       or not exists (select 1 from public.documents d where d.id = v_id and d.status = 'archived') then
      raise exception 'Seuls des documents archivés que vous gérez s''exportent.' using errcode = 'insufficient_privilege';
    end if;
    perform private.log_archive_event(v_id, 'exported', null);
  end loop;
  return coalesce(cardinality(p_document_ids), 0);
end;
$$;
revoke all on function public.record_sae_export(uuid[]) from public, anon;
grant execute on function public.record_sae_export(uuid[]) to authenticated;

-- Historique d'un document : gels, revues, versement.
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
                or private.has_workflow_access(d.id)))
             or (d.status in ('archived', 'destroyed') and private.has_permission_in('archives.read', d.department_id)))
    )
    and (a.confidentiality_rank is null or private.cleared_for(a.confidentiality_rank))
    and (
      (a.resource_type in ('documents', 'mail_incoming', 'mail_outgoing', 'origin_certificate_requests', 'archive_records')
       and a.resource_id = p_document_id::text)
      or (a.resource_type in ('document_versions', 'legal_holds', 'retention_reviews')
          and coalesce(a.after ->> 'document_id', a.before ->> 'document_id') = p_document_id::text)
      or (a.resource_type = 'origin_certificate_attachments'
          and p_document_id::text in (coalesce(a.after, a.before) ->> 'request_document_id',
                                      coalesce(a.after, a.before) ->> 'document_id'))
      or (a.resource_type = 'document_relations'
          and p_document_id::text in (coalesce(a.after, a.before) ->> 'from_document_id',
                                      coalesce(a.after, a.before) ->> 'to_document_id'))
    )
  order by a.occurred_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- Revue quotidienne des échéances (5 h 30 UTC, 6 h 30 à Libreville).
select cron.schedule('ccaimag-revues-conservation', '30 5 * * *', 'select private.open_due_reviews()');

-- Qui décide d'une revue lit le fichier qu'il examine (et peut donc l'effacer s'il est validé).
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
      and d.status not in ('cancelled', 'destroyed')
      and private.cleared_for(d.confidentiality_rank)
      and ((d.created_by = (select auth.uid()) and (d.status = 'draft' or private.holds_document_right()))
           or private.has_permission_in('documents.read', d.department_id)
           or (d.status <> 'draft' and private.has_workflow_access(d.id))
           or (d.status = 'archived' and private.has_permission_in('archives.read', d.department_id))
           or (d.status <> 'draft' and private.has_permission_in('archives.destroy', d.department_id)
               and exists (select 1 from public.retention_reviews v
                           where v.document_id = d.id and v.status in ('open', 'approved_once', 'approved'))))
  );
$$;

-- Service d'extraction (serveur, clé secrète) : lit la file et y écrit le texte, rien d'autre.
grant select, update (status, method, content, pages, error, attempts, updated_at) on public.document_texts to service_role;
grant select (id, storage_path, original_filename, destroyed_at) on public.document_versions to service_role;
-- L'index de recherche (colonne calculée) appelle cette fonction de mise en forme.
grant usage on schema private to service_role;
grant execute on function private.normalize_search(text[]) to service_role;
