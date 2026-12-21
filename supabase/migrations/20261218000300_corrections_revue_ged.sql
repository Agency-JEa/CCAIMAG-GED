-- Phase 4 : corrections de la relecture de sécurité de la GED.
-- H1  plus aucune lecture directe du stockage par les agents (sauf leur propre dépôt en attente) :
--     chaque fichier passe par document_file_access (droit + journal) puis par le serveur.
-- H2  le refus d'une version dit s'il a vraiment eu lieu : le serveur ne retire le fichier que dans ce cas.
-- H3  une version réservée avant l'enregistrement du document ne peut plus être contrôlée ensuite ;
--     à l'enregistrement, les autres réservations du brouillon sont refusées ; contrôle du droit
--     d'ajout revérifié avec la session de l'agent (public.can_add_document_version).
-- M1  l'historique d'un document respecte le plafond de confidentialité de chaque ligne du journal.
-- M2  plafonds : 20 brouillons ouverts et 20 dépôts en attente par agent ; un brouillon abandonné
--     refuse ses dépôts en attente.
-- M4  l'auteur d'un document enregistré ne garde l'accès que s'il a encore un droit documentaire.
-- L4  index pour le regroupement des aperçus dans le journal.

-- ---------------------------------------------------------------- H1
drop policy if exists documents_objects_select on storage.objects;
create policy documents_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and private.can_upload_document_object(name));

-- ---------------------------------------------------------------- M4
-- Droit documentaire encore détenu (quel que soit le service) : condition de l'accès « auteur »
-- à un document enregistré.
create or replace function private.holds_document_right()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.holds_permission('documents.create') or private.holds_permission('documents.read');
$$;
revoke all on function private.holds_document_right() from public, anon;
grant execute on function private.holds_document_right() to authenticated;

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
           or private.has_permission_in('documents.read', d.department_id))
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
         or private.has_permission_in('documents.read_metadata', department_id)))
    )
  );

-- ---------------------------------------------------------------- M1 (+ M4)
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
                or private.has_permission_in('documents.read_metadata', d.department_id))))
    )
    and (a.confidentiality_rank is null or private.cleared_for(a.confidentiality_rank))
    and (
      (a.resource_type = 'documents' and a.resource_id = p_document_id::text)
      or (a.resource_type = 'document_versions'
          and coalesce(a.after ->> 'document_id', a.before ->> 'document_id') = p_document_id::text)
      or (a.resource_type = 'document_relations'
          and p_document_id::text in (coalesce(a.after, a.before) ->> 'from_document_id',
                                      coalesce(a.after, a.before) ->> 'to_document_id'))
    )
  order by a.occurred_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- ---------------------------------------------------------------- H3
-- Revérification du droit d'ajout avec la session de l'agent, avant tout travail du serveur.
create or replace function public.can_add_document_version(p_document_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.can_add_version(p_document_id);
$$;
revoke all on function public.can_add_document_version(uuid) from public, anon;
grant execute on function public.can_add_document_version(uuid) to authenticated;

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
  if v_document.status not in ('draft', 'registered') then
    raise exception 'Ce document n''accepte plus de fichier.' using errcode = 'check_violation';
  end if;
  if v_document.status = 'registered' and v_version.created_at < v_document.registered_at then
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

-- ---------------------------------------------------------------- H2
drop function public.reject_document_version(uuid, text);
create function public.reject_document_version(p_version_id uuid, p_reason text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with u as (
    update public.document_versions
      set status = 'rejected', rejection_reason = left(coalesce(p_reason, 'Fichier refusé.'), 300)
      where id = p_version_id and status = 'pending'
      returning 1
  )
  select exists (select 1 from u);
$$;
revoke all on function public.reject_document_version(uuid, text) from public, anon, authenticated;
grant execute on function public.reject_document_version(uuid, text) to service_role;

-- ---------------------------------------------------------------- M2
create or replace function private.limit_open_drafts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('documents-drafts'), hashtext(new.created_by::text));
  if (select count(*) from public.documents d where d.created_by = new.created_by and d.status = 'draft') >= 20 then
    raise exception 'Trop de dépôts inachevés : terminez ou abandonnez les précédents.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_open_drafts() from public, anon, authenticated;
-- Le nom fait passer ce déclencheur après documents_prepare (qui fixe created_by).
create trigger documents_z_limit_drafts
  before insert on public.documents
  for each row execute function private.limit_open_drafts();

create or replace function private.limit_pending_versions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('document-versions-pending'), hashtext(new.created_by::text));
  if (select count(*) from public.document_versions v where v.created_by = new.created_by and v.status = 'pending') >= 20 then
    raise exception 'Trop de dépôts en attente : terminez les envois en cours.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_pending_versions() from public, anon, authenticated;
create trigger document_versions_z_limit_pending
  before insert on public.document_versions
  for each row execute function private.limit_pending_versions();

-- Brouillon abandonné : ses dépôts en attente sont refusés (le serveur retire ensuite les fichiers).
create or replace function private.reject_pending_of_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.document_versions
    set status = 'rejected', rejection_reason = 'Dépôt abandonné.'
    where document_id = new.id and status = 'pending';
  return null;
end;
$$;
revoke all on function private.reject_pending_of_cancelled() from public, anon, authenticated;
create trigger documents_cancelled_versions
  after update of status on public.documents
  for each row when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function private.reject_pending_of_cancelled();

-- ---------------------------------------------------------------- L4
create index if not exists audit_logs_document_access_idx
  on public.audit_logs (actor_id, action, resource_id, occurred_at desc)
  where resource_type = 'documents';

-- ---------------------------------------------------------------- L3
-- document_file_access renvoie aussi le document de la version : la route vérifie qu'il
-- correspond à l'adresse demandée.
drop function public.document_file_access(uuid, text);
create function public.document_file_access(p_version_id uuid, p_kind text)
returns table (document_id uuid, storage_path text, original_filename text, mime_type text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.document_versions%rowtype;
  v_document public.documents%rowtype;
  v_action text;
begin
  if p_kind not in ('preview', 'download') then
    raise exception 'Accès inconnu.' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_version from public.document_versions where id = p_version_id and status = 'verified';
  if not found or not private.can_read_document_file(v_version.document_id) then
    raise exception 'Fichier introuvable ou non autorisé.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_document from public.documents where id = v_version.document_id;

  v_action := case p_kind when 'preview' then 'documents.previewed' else 'documents.downloaded' end;
  if p_kind = 'download' or not exists (
    select 1 from public.audit_logs a
    where a.action = v_action and a.actor_id = (select auth.uid()) and a.resource_type = 'documents'
      and a.resource_id = v_document.id::text and a.after ->> 'version_id' = p_version_id::text
      and a.occurred_at > now() - interval '10 minutes'
  ) then
    insert into public.audit_logs (actor_id, action, resource_type, resource_id, after, context, confidentiality_rank)
    values ((select auth.uid()), v_action, 'documents', v_document.id::text,
            jsonb_build_object('version_id', p_version_id, 'version_number', v_version.version_number,
                               'registration_number', v_document.registration_number),
            private.request_context(), v_document.confidentiality_rank);
  end if;

  return query select v_version.document_id, v_version.storage_path, v_version.original_filename, v_version.mime_type;
end;
$$;

revoke all on function public.document_file_access(uuid, text) from public, anon;
grant execute on function public.document_file_access(uuid, text) to authenticated;
