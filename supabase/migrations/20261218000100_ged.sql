-- Phase 4 : socle de la gestion documentaire (GED).
--   1. Plan de classement (catégories du mémoire) et types de documents
--   2. Documents, versions, relations
--   3. Règles d'accès : permission ET portée (service) ET habilitation de confidentialité
--   4. Stockage privé : un fichier n'est lisible que si le document l'est, connaître son chemin
--      ne suffit pas ; un fichier ne se dépose qu'à un chemin réservé au préalable
--   5. Contrôle des fichiers par le serveur, numéro d'enregistrement attribué à ce moment
--   6. Journal : plafond de confidentialité appliqué au journal d'audit, consultations tracées
--   7. Recherche multicritère
-- Les listes (types, champs obligatoires, formats, niveaux par défaut) sont des propositions
-- à valider par la Chambre ; elles se modifient sans toucher au code.

-- ---------------------------------------------------------------------------
-- 1. Plan de classement et types
-- ---------------------------------------------------------------------------

create table public.document_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[0-9A-Z]{1,10}$'),
  label text not null check (char_length(trim(label)) between 2 and 120),
  description text check (length(description) <= 1000),
  parent_id uuid references public.document_categories (id) on delete restrict,
  default_department_id uuid references public.departments (id) on delete set null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.document_categories is
  'Plan de classement : catégories principales (parent nul) et sous-catégories. Deux niveaux.';

create index document_categories_parent_idx on public.document_categories (parent_id);

create trigger document_categories_updated_at
  before update on public.document_categories
  for each row execute function private.set_updated_at();

-- Deux niveaux : une sous-catégorie a pour parent une catégorie principale.
create or replace function private.check_category_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    if new.parent_id = new.id then
      raise exception 'Une catégorie ne peut pas être sa propre parente.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.document_categories c where c.id = new.parent_id and c.parent_id is not null) then
      raise exception 'Le plan de classement a deux niveaux : choisissez une catégorie principale comme parente.'
        using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and exists (select 1 from public.document_categories c where c.parent_id = new.id) then
      raise exception 'Cette catégorie a des sous-catégories : elle reste une catégorie principale.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger document_categories_parent
  before insert or update of parent_id on public.document_categories
  for each row execute function private.check_category_parent();

create table public.document_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (char_length(trim(label)) between 2 and 120),
  description text check (length(description) <= 1000),
  -- Nul : utilisable dans toutes les catégories. Sinon : cette catégorie (ou ses sous-catégories).
  category_id uuid references public.document_categories (id) on delete restrict,
  default_confidentiality_rank smallint not null default 1
    references public.confidentiality_levels (rank) on update restrict,
  required_fields text[] not null default '{}' check (required_fields <@ array[
    'subject', 'description', 'document_date', 'sender_label', 'recipient_label', 'company_id', 'keywords']),
  allowed_extensions text[] check (allowed_extensions is null or allowed_extensions <@ array[
    'pdf', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'pptx',
    'odt', 'ods', 'txt', 'csv']),
  max_size_mb integer not null default 20 check (max_size_mb between 1 and 50),
  is_active boolean not null default true,
  is_provisional boolean not null default true,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.document_types is
  'Types de documents : métadonnées obligatoires, formats admis, taille maximale, niveau de confidentialité proposé.';

create index document_types_category_idx on public.document_types (category_id);

create trigger document_types_updated_at
  before update on public.document_types
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Documents, versions, relations
-- ---------------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  -- Attribué par la base quand le premier fichier est contrôlé (série DOC, ex. CCAIMAG-2026-000154).
  registration_number text unique,
  title text not null check (char_length(trim(title)) between 2 and 300),
  subject text check (length(subject) <= 500),
  description text check (length(description) <= 5000),
  type_id uuid not null references public.document_types (id) on delete restrict,
  category_id uuid not null references public.document_categories (id) on delete restrict,
  document_date date,
  registered_at timestamptz,
  sender_label text check (length(sender_label) <= 300),
  recipient_label text check (length(recipient_label) <= 300),
  department_id uuid not null references public.departments (id) on delete restrict,
  company_id uuid references public.companies (id) on delete restrict,
  confidentiality_rank smallint not null default 1
    references public.confidentiality_levels (rank) on update restrict,
  status text not null default 'draft' check (status in (
    'draft', 'registered', 'in_progress', 'pending_validation', 'validated', 'closed', 'archived', 'cancelled')),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 20),
  current_version_id uuid,
  version_count integer not null default 0,
  search_text text,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.documents is
  'Fiche documentaire. Brouillon jusqu''au contrôle du premier fichier, puis enregistrée avec un numéro unique.';

create index documents_search_idx on public.documents using gin (search_text extensions.gin_trgm_ops);
create index documents_keywords_idx on public.documents using gin (keywords);
create index documents_category_idx on public.documents (category_id);
create index documents_type_idx on public.documents (type_id);
create index documents_department_idx on public.documents (department_id);
create index documents_company_idx on public.documents (company_id);
create index documents_status_idx on public.documents (status);
create index documents_date_idx on public.documents (document_date desc);
create index documents_registered_idx on public.documents (registered_at desc);
create index documents_created_by_idx on public.documents (created_by);

create trigger documents_updated_at
  before update on public.documents
  for each row execute function private.set_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  -- Attribué au contrôle du fichier : un dépôt refusé ne consomme pas de numéro.
  version_number integer check (version_number > 0),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  -- {année}/{code de classement}/{document}/v-{aléa}.{ext} : ni nom d'origine ni accent dans le chemin.
  storage_path text not null unique
    check (storage_path ~ '^[0-9]{4}/[0-9A-Z]{1,10}/[0-9a-f-]{36}/v-[a-z0-9]{12}\.[a-z0-9]{2,5}$'),
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type text,
  size_bytes bigint check (size_bytes > 0),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  comment text check (length(comment) <= 500),
  rejection_reason text check (length(rejection_reason) <= 300),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  unique (document_id, version_number)
);

comment on table public.document_versions is
  'Versions d''un document : jamais d''écrasement, une nouvelle version est un nouveau fichier.';

create index document_versions_document_idx on public.document_versions (document_id, created_at desc);
create index document_versions_sha_idx on public.document_versions (sha256) where status = 'verified';

alter table public.documents
  add constraint documents_current_version_fkey
  foreign key (current_version_id) references public.document_versions (id) on delete restrict;

create table public.document_relations (
  id uuid primary key default gen_random_uuid(),
  from_document_id uuid not null references public.documents (id) on delete restrict,
  to_document_id uuid not null references public.documents (id) on delete restrict,
  relation text not null check (relation in ('reply_to', 'attachment_of', 'replaces', 'related')),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_document_id <> to_document_id),
  unique (from_document_id, to_document_id, relation)
);

create index document_relations_to_idx on public.document_relations (to_document_id);

-- ---------------------------------------------------------------------------
-- 3. Contrôles à l'écriture
-- ---------------------------------------------------------------------------

-- Préparation d'un document : auteur et état imposés, rattachements cohérents, métadonnées
-- obligatoires du type, mots-clés normalisés, texte de recherche.
-- « Contexte agent » = requête d'un agent connecté (auth.uid() renseigné). Les fonctions
-- internes (contrôle du fichier, appelé par le serveur) n'ont pas d'agent.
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
  elsif tg_op = 'UPDATE' and v_agent is not null then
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

revoke all on function private.prepare_document() from public, anon, authenticated;

create trigger documents_prepare
  before insert or update on public.documents
  for each row execute function private.prepare_document();

-- Version déposée par un agent : en attente de contrôle, rien d'autre que le chemin, le nom
-- d'origine et le commentaire ne vient du client. Le chemin doit désigner ce document.
create or replace function private.prepare_document_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
    new.status := 'pending';
    new.version_number := null;
    new.mime_type := null;
    new.size_bytes := null;
    new.sha256 := null;
    new.verified_at := null;
    new.rejection_reason := null;
  end if;
  if split_part(new.storage_path, '/', 3) <> new.document_id::text then
    raise exception 'Chemin de fichier sans rapport avec le document.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.document_versions v where v.document_id = new.document_id and v.status = 'pending') >= 5 then
    raise exception 'Trop de dépôts en attente pour ce document.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.prepare_document_version() from public, anon, authenticated;

create trigger document_versions_prepare
  before insert on public.document_versions
  for each row execute function private.prepare_document_version();

-- ---------------------------------------------------------------------------
-- 4. Fonctions d'accès
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER justifié comme en phase 2 : les politiques du stockage et des versions doivent
-- connaître le document sans dépendre de la RLS de la table (récursion, et le stockage n'a pas
-- d'accès direct aux tables métier). Toutes ne répondent que pour auth.uid(), search_path vide.

-- Lecture du fichier : habilitation ET (auteur OU documents.read sur le service responsable).
-- documents.read_metadata (référent documentaire) ne donne jamais accès aux fichiers.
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
      and (d.created_by = (select auth.uid()) or private.has_permission_in('documents.read', d.department_id))
  );
$$;

-- Modification des métadonnées et des liens d'un document enregistré.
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
      and d.status = 'registered'
      and private.cleared_for(d.confidentiality_rank)
      and private.can_on('documents.update_metadata', d.department_id, d.created_by)
  );
$$;

-- Ajout d'une version : premier fichier d'un brouillon par son auteur, ou nouvelle version
-- d'un document enregistré par qui peut le modifier.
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
        or (d.status = 'registered' and private.can_on('documents.update_metadata', d.department_id, d.created_by))
      )
  );
$$;

-- Objet du stockage : lisible seulement s'il correspond à une version contrôlée d'un document
-- dont l'agent peut lire le fichier.
create or replace function private.can_read_document_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.document_versions v
    where v.storage_path = p_name
      and v.status = 'verified'
      and private.can_read_document_file(v.document_id)
  );
$$;

-- Dépôt dans le stockage : seulement au chemin d'une version en attente réservée par l'agent.
create or replace function private.can_upload_document_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.document_versions v
    where v.storage_path = p_name
      and v.status = 'pending'
      and v.created_by = (select auth.uid())
      and private.can_add_version(v.document_id)
  );
$$;

revoke all on function private.can_read_document_file(uuid) from public, anon;
revoke all on function private.can_edit_document(uuid) from public, anon;
revoke all on function private.can_add_version(uuid) from public, anon;
revoke all on function private.can_read_document_object(text) from public, anon;
revoke all on function private.can_upload_document_object(text) from public, anon;
grant execute on function private.can_read_document_file(uuid) to authenticated;
grant execute on function private.can_edit_document(uuid) to authenticated;
grant execute on function private.can_add_version(uuid) to authenticated;
grant execute on function private.can_read_document_object(text) to authenticated;
grant execute on function private.can_upload_document_object(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Journal : plafond de confidentialité et traçabilité des documents
-- ---------------------------------------------------------------------------
-- Point resté ouvert depuis la relecture de la phase 2 : le journal ne doit pas révéler le titre
-- d'un document confidentiel à un lecteur du journal non habilité.

alter table public.audit_logs add column confidentiality_rank smallint;

drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (select private.has_permission('audit.read'))
    and (confidentiality_rank is null or private.cleared_for(confidentiality_rank))
  );

-- Déclencheur d'audit des tables documentaires : comme private.audit_row, avec le rang du
-- document concerné (le plus élevé avant / après) et sans la colonne de recherche.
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
  elsif tg_table_name = 'document_versions' then
    select d.confidentiality_rank into v_rank from public.documents d where d.id = (v_row ->> 'document_id')::uuid;
  else
    select max(d.confidentiality_rank) into v_rank from public.documents d
    where d.id in ((v_row ->> 'from_document_id')::uuid, (v_row ->> 'to_document_id')::uuid);
  end if;

  insert into public.audit_logs (actor_id, action, resource_type, resource_id, before, after, context, confidentiality_rank)
  values ((select auth.uid()), tg_table_name || '.' || lower(tg_op), tg_table_name, v_row ->> 'id',
          v_old, v_new, private.request_context(), v_rank);
  return null;
end;
$$;

revoke all on function private.audit_document_row() from public, anon, authenticated;

create trigger documents_audit after insert or update or delete on public.documents
  for each row execute function private.audit_document_row();
create trigger document_versions_audit after insert or update or delete on public.document_versions
  for each row execute function private.audit_document_row();
create trigger document_relations_audit after insert or update or delete on public.document_relations
  for each row execute function private.audit_document_row();
create trigger document_categories_audit after insert or update or delete on public.document_categories
  for each row execute function private.audit_row();
create trigger document_types_audit after insert or update or delete on public.document_types
  for each row execute function private.audit_row();

-- Accès à un fichier (aperçu ou téléchargement) : vérifie le droit, trace la consultation dans
-- la même transaction, et renvoie de quoi produire une URL signée de courte durée.
-- SECURITY DEFINER : personne n'écrit directement dans le journal. Un aperçu répété par le même
-- agent dans les 10 minutes n'est tracé qu'une fois.
create or replace function public.document_file_access(p_version_id uuid, p_kind text)
returns table (storage_path text, original_filename text, mime_type text)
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

  return query select v_version.storage_path, v_version.original_filename, v_version.mime_type;
end;
$$;

revoke all on function public.document_file_access(uuid, text) from public, anon;
grant execute on function public.document_file_access(uuid, text) to authenticated;

-- Historique d'un document : modifications, versions, liens et consultations.
-- SECURITY DEFINER : audit_logs n'est lisible qu'avec audit.read ; ici, qui voit la fiche voit
-- son historique, et seulement le sien.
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
        and (d.created_by = (select auth.uid())
             or (d.status not in ('draft', 'cancelled') and (
                   private.has_permission_in('documents.read', d.department_id)
                or private.has_permission_in('documents.read_metadata', d.department_id))))
    )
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

revoke all on function public.document_history(uuid, integer) from public, anon;
grant execute on function public.document_history(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Contrôle du fichier par le serveur
-- ---------------------------------------------------------------------------
-- Le serveur relit le fichier déposé, vérifie son vrai format (premiers octets), sa taille et
-- calcule son empreinte SHA-256. Ces deux fonctions ne sont exécutables qu'avec la clé secrète
-- du serveur : un agent ne peut pas déclarer lui-même qu'un fichier est conforme. Elles ne
-- décident d'aucun droit (la version a été réservée par l'agent sous RLS) : elles attestent le
-- contenu, attribuent le numéro de version et, au premier fichier, le numéro d'enregistrement.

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
    raise exception 'Ce document n''accepte plus de fichier.' using errcode = 'invalid_parameter_value';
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

  update public.documents
    set current_version_id = p_version_id,
        version_count = version_count + 1,
        status = case when status = 'draft' then 'registered' else status end,
        registration_number = coalesce(registration_number, private.next_reference_at('DOC', now())),
        registered_at = coalesce(registered_at, now())
    where id = v_document.id
    returning * into v_document;

  return jsonb_build_object('registration_number', v_document.registration_number, 'version_number', v_number);
end;
$$;

create or replace function public.reject_document_version(p_version_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.document_versions
    set status = 'rejected', rejection_reason = left(coalesce(p_reason, 'Fichier refusé.'), 300)
    where id = p_version_id and status = 'pending';
end;
$$;

revoke all on function public.verify_document_version(uuid, text, text) from public, anon, authenticated;
revoke all on function public.reject_document_version(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_document_version(uuid, text, text) to service_role;
grant execute on function public.reject_document_version(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Recherche multicritère
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER : la RLS des documents et des entreprises s'applique telle quelle.
-- Chaque mot de la recherche doit se retrouver dans les métadonnées du document ou dans le nom /
-- numéro consulaire de l'entreprise associée (si l'agent peut la voir).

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

revoke all on function public.search_documents(text, uuid, uuid, uuid, text, smallint, uuid, text, text, text, date, date, text, integer, integer) from public, anon;
grant execute on function public.search_documents(text, uuid, uuid, uuid, text, smallint, uuid, text, text, text, date, date, text, integer, integer) to authenticated;

-- Nombre de documents visibles par catégorie (arbre du plan de classement).
create or replace function public.document_category_counts()
returns table (category_id uuid, document_count bigint)
language sql
stable
set search_path = ''
as $$
  select d.category_id, count(*) from public.documents d
  where d.status not in ('draft', 'cancelled')
  group by d.category_id;
$$;

revoke all on function public.document_category_counts() from public, anon;
grant execute on function public.document_category_counts() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Stockage privé
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents', 'documents', false, 52428800,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/tiff', 'image/webp',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
    'text/plain', 'text/csv'
  ]
)
on conflict (id) do nothing;

-- Dépôt : uniquement au chemin réservé d'une version en attente de l'agent. Lecture : version
-- contrôlée d'un document dont le fichier est lisible. Ni modification ni suppression par les
-- agents (un fichier refusé au contrôle est retiré par le serveur).
create policy documents_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and private.can_upload_document_object(name));

create policy documents_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'documents'
         and (private.can_read_document_object(name) or private.can_upload_document_object(name)));

-- ---------------------------------------------------------------------------
-- 9. Permissions (proposition, à valider)
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description) values
  ('documents.read_metadata', 'documents', 'Consulter les métadonnées des documents, sans les fichiers');

insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, m.scope
from (values
  ('referent_documentaire', 'documents.read_metadata', 'all'),
  ('responsable_consulaire', 'documents.read', 'department'),
  ('responsable_consulaire', 'documents.create', 'department'),
  ('responsable_consulaire', 'documents.update_metadata', 'department'),
  ('agent_consulaire', 'documents.read', 'department'),
  ('agent_consulaire', 'documents.create', 'department')
) as m (role_code, perm_code, scope)
join public.roles r on r.code = m.role_code
join public.permissions p on p.code = m.perm_code;

-- ---------------------------------------------------------------------------
-- 10. Droits SQL et RLS
-- ---------------------------------------------------------------------------

alter table public.document_categories enable row level security;
alter table public.document_types enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_relations enable row level security;

revoke all on public.document_categories, public.document_types, public.documents,
  public.document_versions, public.document_relations from anon, authenticated;

grant select on public.document_categories, public.document_types, public.documents,
  public.document_versions, public.document_relations to authenticated;
-- Le code de classement reste stable une fois créé.
grant insert (code, label, description, parent_id, default_department_id, sort_order, is_active),
  update (label, description, parent_id, default_department_id, sort_order, is_active)
  on public.document_categories to authenticated;
grant insert (code, label, description, category_id, default_confidentiality_rank, required_fields,
              allowed_extensions, max_size_mb, is_active, is_provisional),
  update (label, description, category_id, default_confidentiality_rank, required_fields,
          allowed_extensions, max_size_mb, is_active, is_provisional)
  on public.document_types to authenticated;
grant insert (title, subject, description, type_id, category_id, document_date, sender_label,
              recipient_label, department_id, company_id, confidentiality_rank, keywords),
  update (title, subject, description, type_id, category_id, document_date, sender_label,
          recipient_label, department_id, company_id, confidentiality_rank, keywords, status)
  on public.documents to authenticated;
grant insert (document_id, storage_path, original_filename, comment) on public.document_versions to authenticated;
grant insert (from_document_id, to_document_id, relation), delete on public.document_relations to authenticated;

create policy document_categories_select on public.document_categories
  for select to authenticated using ((select private.is_active_user()));
create policy document_categories_insert on public.document_categories
  for insert to authenticated with check ((select private.has_permission('classification.manage')));
create policy document_categories_update on public.document_categories
  for update to authenticated
  using ((select private.has_permission('classification.manage')))
  with check ((select private.has_permission('classification.manage')));

create policy document_types_select on public.document_types
  for select to authenticated using ((select private.is_active_user()));
create policy document_types_insert on public.document_types
  for insert to authenticated with check ((select private.has_permission('classification.manage')));
create policy document_types_update on public.document_types
  for update to authenticated
  using ((select private.has_permission('classification.manage')))
  with check ((select private.has_permission('classification.manage')));

-- Lecture des fiches : habilitation ET (auteur OU lecture du service OU métadonnées seules).
-- Brouillons et dépôts abandonnés : visibles de leur seul auteur.
create policy documents_select on public.documents
  for select to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      created_by = (select auth.uid())
      or (status not in ('draft', 'cancelled') and (
            private.has_permission_in('documents.read', department_id)
         or private.has_permission_in('documents.read_metadata', department_id)))
    )
  );

-- Création : habilitation au niveau choisi, droit d'enregistrer pour ce service (ou portée
-- « own » : l'agent du courrier enregistre pour tous les services), lecture du référentiel pour
-- associer une entreprise.
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    private.cleared_for(confidentiality_rank)
    and private.can_on('documents.create', department_id, created_by)
    and (company_id is null or private.holds_permission('companies.read'))
  );

create policy documents_update on public.documents
  for update to authenticated
  using (
    private.cleared_for(confidentiality_rank)
    and (
      (status = 'draft' and created_by = (select auth.uid()))
      or (status = 'registered' and private.can_on('documents.update_metadata', department_id, created_by))
    )
  )
  with check (
    private.cleared_for(confidentiality_rank)
    and (company_id is null or private.holds_permission('companies.read'))
    and (
      (status in ('draft', 'cancelled') and created_by = (select auth.uid())
        and private.can_on('documents.create', department_id, created_by))
      or (status = 'registered' and private.can_on('documents.update_metadata', department_id, created_by))
    )
  );

create policy document_versions_select on public.document_versions
  for select to authenticated
  using (
    exists (select 1 from public.documents d where d.id = document_id)
    and (status = 'verified' or created_by = (select auth.uid()))
  );
create policy document_versions_insert on public.document_versions
  for insert to authenticated
  with check (private.can_add_version(document_id));

create policy document_relations_select on public.document_relations
  for select to authenticated
  using (
    exists (select 1 from public.documents d where d.id = from_document_id)
    and exists (select 1 from public.documents d where d.id = to_document_id)
  );
create policy document_relations_insert on public.document_relations
  for insert to authenticated
  with check (
    private.can_edit_document(from_document_id)
    and exists (select 1 from public.documents d where d.id = to_document_id and d.status not in ('draft', 'cancelled'))
  );
create policy document_relations_delete on public.document_relations
  for delete to authenticated
  using (private.can_edit_document(from_document_id));

-- ---------------------------------------------------------------------------
-- 11. Annulation d'un import consulaire : une fiche liée à un document est conservée
-- ---------------------------------------------------------------------------
-- La clé étrangère documents.company_id interdit la suppression ; l'annulation doit le savoir
-- pour conserver et signaler la fiche au lieu d'échouer.
create or replace function private.company_has_dependents(p_company_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.company_contacts where company_id = p_company_id)
      or exists (select 1 from public.company_activities where company_id = p_company_id)
      or exists (select 1 from public.company_memberships where company_id = p_company_id)
      or exists (select 1 from public.company_status_history where company_id = p_company_id and from_status is not null)
      or exists (select 1 from public.documents where company_id = p_company_id);
$$;

revoke all on function private.company_has_dependents(uuid) from public, anon, authenticated;

create or replace function public.rollback_company_import(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.company_import_batches%rowtype;
  r record;
  v_current public.companies%rowtype;
  v_removed integer := 0;
  v_restored integer := 0;
  v_kept integer := 0;
  v_col text;
  v_set text;
  v_reason text;
begin
  if not (private.holds_permission('companies.import') and private.holds_permission('companies.write')) then
    raise exception 'Droits d''import et de mise à jour du référentiel requis.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_batch from public.company_import_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Import introuvable.' using errcode = 'no_data_found';
  end if;
  if v_batch.status <> 'applied' then
    raise exception 'Seul un import appliqué peut être annulé.' using errcode = 'invalid_parameter_value';
  end if;

  for r in
    select * from public.company_import_rows
    where batch_id = p_batch_id and applied_outcome in ('created', 'updated')
    order by row_number desc
  loop
    select * into v_current from public.companies where id = r.company_id for update;

    if not found then
      update public.company_import_rows set applied_outcome = 'rolled_back' where id = r.id;
      continue;
    end if;

    v_reason := null;
    if private.company_hash(v_current) is distinct from r.applied_hash then
      v_reason := 'Conservée : modifiée par un agent après l''import.';
    elsif r.applied_outcome = 'created' and private.company_has_dependents(r.company_id) then
      v_reason := 'Conservée : contacts, activités, adhésions, décisions ou documents ajoutés depuis l''import.';
    end if;

    if v_reason is not null then
      update public.company_import_rows
        set applied_outcome = 'kept', messages = messages || v_reason
        where id = r.id;
      v_kept := v_kept + 1;
      continue;
    end if;

    if r.applied_outcome = 'created' then
      delete from public.companies where id = r.company_id and import_batch_id = p_batch_id;
      v_removed := v_removed + 1;
    else
      v_set := null;
      for v_col in
        select k from jsonb_object_keys(r.changes) as k
        where k = any (private.import_columns()) and k not in ('consular_number', 'status')
      loop
        v_set := concat_ws(', ', v_set, format('%I = x.%I', v_col, v_col));
      end loop;
      if v_set is not null then
        execute format(
          'update public.companies c set %s from jsonb_populate_record(null::public.companies, $1) as x where c.id = $2',
          v_set) using r.before, r.company_id;
      end if;
      v_restored := v_restored + 1;
    end if;

    update public.company_import_rows set applied_outcome = 'rolled_back' where id = r.id;
  end loop;

  update public.company_import_batches
    set status = 'rolled_back',
        rolled_back_at = clock_timestamp(),
        rolled_back_by = auth.uid(),
        stats = stats || jsonb_build_object('removed', v_removed, 'restored', v_restored, 'kept', v_kept)
    where id = p_batch_id;

  return jsonb_build_object('removed', v_removed, 'restored', v_restored, 'kept', v_kept);
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. Plan de classement du mémoire et types proposés
-- ---------------------------------------------------------------------------
-- Les catégories sont celles du cahier des charges. Le service responsable par défaut ne fait
-- que préremplir le formulaire de dépôt. Types, champs obligatoires et niveaux : propositions.

insert into public.document_categories (code, label, sort_order, default_department_id)
select m.code, m.label, m.sort, (select id from public.departments where code = m.dept)
from (values
  ('100', 'Gouvernance et direction', 100, 'DG'),
  ('200', 'Ressortissants', 200, 'RESS'),
  ('300', 'Formalités et services aux entreprises', 300, 'FORM'),
  ('400', 'Appui et promotion économique', 400, 'APPUI'),
  ('500', 'Information économique', 500, 'INFO'),
  ('600', 'Partenariats et coopération', 600, 'PART'),
  ('700', 'Ressources humaines', 700, 'RH'),
  ('800', 'Finances et comptabilité', 800, 'FIN'),
  ('900', 'Moyens généraux et système d''information', 900, 'MGSI')
) as m (code, label, sort, dept);

insert into public.document_categories (code, label, sort_order, parent_id, default_department_id)
select m.code, m.label, m.code::int, p.id, p.default_department_id
from (values
  ('110', 'Assemblée générale'), ('120', 'Bureau'), ('130', 'Direction générale'),
  ('140', 'Relations avec la tutelle'),
  ('210', 'Adhésions'), ('220', 'Mises à jour'), ('230', 'Radiations'), ('240', 'Élections consulaires'),
  ('310', 'Certificats d''origine'), ('320', 'Attestations'), ('330', 'Autres formalités'),
  ('410', 'Formations'), ('420', 'Manifestations'), ('430', 'Missions économiques'),
  ('510', 'Statistiques'), ('520', 'Études'), ('530', 'Publications'),
  ('610', 'Partenaires nationaux'), ('620', 'Coopération internationale'),
  ('710', 'Dossiers du personnel'), ('720', 'Paie'), ('730', 'Formation du personnel'),
  ('810', 'Budget'), ('820', 'Recettes'), ('830', 'Dépenses'), ('840', 'Marchés'),
  ('910', 'Patrimoine et logistique'), ('920', 'Informatique'), ('930', 'Archives')
) as m (code, label)
join public.document_categories p on p.code = left(m.code, 1) || '00';

insert into public.document_types (code, label, category_id, default_confidentiality_rank, required_fields)
select m.code, m.label, (select id from public.document_categories where code = m.category),
       m.rank, m.required::text[]
from (values
  ('courrier', 'Courrier', null, 1, '{sender_label,recipient_label,document_date}'),
  ('note', 'Note interne ou de service', null, 1, '{document_date}'),
  ('compte_rendu', 'Compte rendu ou procès-verbal', null, 1, '{document_date}'),
  ('rapport', 'Rapport', null, 1, '{}'),
  ('decision', 'Décision ou arrêté', null, 1, '{document_date}'),
  ('convention', 'Convention ou contrat', null, 2, '{document_date}'),
  ('demande', 'Demande', null, 1, '{sender_label,document_date}'),
  ('facture', 'Facture', null, 1, '{sender_label,document_date}'),
  ('piece_justificative', 'Pièce justificative', null, 1, '{}'),
  ('autre', 'Autre document', null, 1, '{}'),
  ('pv_assemblee', 'Procès-verbal d''assemblée générale', '110', 1, '{document_date}'),
  ('formulaire_adhesion', 'Formulaire d''adhésion', '210', 1, '{company_id}'),
  ('decision_radiation', 'Décision de radiation', '230', 2, '{company_id,document_date}'),
  ('certificat_origine', 'Certificat d''origine (copie)', '310', 1, '{company_id,document_date}'),
  ('attestation', 'Attestation', '320', 1, '{company_id}'),
  ('dossier_individuel', 'Pièce du dossier individuel', '710', 3, '{}'),
  ('etat_paie', 'Bulletin ou état de paie', '720', 3, '{document_date}'),
  ('budget', 'Budget ou décision budgétaire', '810', 2, '{document_date}'),
  ('piece_marche', 'Pièce de marché', '840', 2, '{}')
) as m (code, label, category, rank, required);
