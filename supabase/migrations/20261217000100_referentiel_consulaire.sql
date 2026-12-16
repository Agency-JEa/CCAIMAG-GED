-- Phase 3 : référentiel consulaire des entreprises ressortissantes.
-- Champs de la fiche : liste du cahier des charges (5.1), à ajuster quand la Chambre fournira
-- son fichier consulaire réel (question 1). Statuts, formes juridiques, secteurs, activités :
-- valeurs provisoires, administrables, marquées comme telles.
-- Une entreprise n'est jamais supprimée à la main : elle est suspendue ou radiée (motif obligatoire).
-- Seule exception : l'annulation d'un import retire les fiches que cet import a créées,
-- si personne ne les a modifiées depuis.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Texte de recherche : minuscules, sans accents (« Société Équatoriale » = « societe equatoriale »).
-- Accepte plusieurs valeurs (champs de la fiche), assemblées avec une espace.
create or replace function private.normalize_search(variadic p_values text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, array_to_string(p_values, ' ')));
$$;

revoke all on function private.normalize_search(text[]) from public, anon;
grant execute on function private.normalize_search(text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Permission « détenue quelque part »
-- ---------------------------------------------------------------------------
-- Le référentiel est commun à toute la Chambre : il n'appartient à aucun service.
-- has_permission ne compte que les rôles attribués globalement ; ici, un rôle attribué pour un
-- service suffit aussi (la matrice décide qui détient companies.*). Les rôles d'administration
-- restent forcément globaux (phase 1). Mêmes garde-fous : uniquement auth.uid(), MFA, compte actif.
create or replace function private.holds_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mfa_satisfied() and exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pe on pe.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and pr.is_active
      and pe.code = p_code
      and (ur.expires_at is null or ur.expires_at > now())
  );
$$;

revoke all on function private.holds_permission(text) from public, anon;
grant execute on function private.holds_permission(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Référentiels administrables (valeurs provisoires)
-- ---------------------------------------------------------------------------

create table public.ref_provinces (
  code text primary key check (code ~ '^[A-Z0-9_]{2,12}$'),
  label text not null unique,
  sort_order smallint not null default 0,
  is_active boolean not null default true
);

create table public.ref_legal_forms (
  code text primary key check (code ~ '^[A-Z0-9_]{2,12}$'),
  label text not null unique,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  is_provisional boolean not null default true
);

create table public.ref_sectors (
  code text primary key check (code ~ '^[A-Z0-9_]{2,12}$'),
  label text not null unique,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  is_provisional boolean not null default true
);

create table public.ref_activities (
  code text primary key check (code ~ '^[A-Z0-9_]{2,16}$'),
  label text not null unique,
  sector_code text references public.ref_sectors (code) on update cascade,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  is_provisional boolean not null default true
);

-- Les neuf provinces du Gabon.
insert into public.ref_provinces (code, label, sort_order) values
  ('EST', 'Estuaire', 1),
  ('HOG', 'Haut-Ogooué', 2),
  ('MOG', 'Moyen-Ogooué', 3),
  ('NGO', 'Ngounié', 4),
  ('NYA', 'Nyanga', 5),
  ('OGI', 'Ogooué-Ivindo', 6),
  ('OGL', 'Ogooué-Lolo', 7),
  ('OGM', 'Ogooué-Maritime', 8),
  ('WNT', 'Woleu-Ntem', 9);

-- Formes de l'Acte uniforme OHADA et entreprise individuelle. Liste à confirmer par la Chambre.
insert into public.ref_legal_forms (code, label, sort_order) values
  ('EI', 'Entreprise individuelle', 1),
  ('SARL', 'Société à responsabilité limitée (SARL)', 2),
  ('SARLU', 'SARL unipersonnelle', 3),
  ('SA', 'Société anonyme (SA)', 4),
  ('SAS', 'Société par actions simplifiée (SAS)', 5),
  ('SNC', 'Société en nom collectif (SNC)', 6),
  ('SCS', 'Société en commandite simple (SCS)', 7),
  ('GIE', 'Groupement d''intérêt économique (GIE)', 8),
  ('COOP', 'Société coopérative', 9),
  ('SUCC', 'Succursale', 10);

-- Les cinq branches qui composent la Chambre, plus les services.
insert into public.ref_sectors (code, label, sort_order) values
  ('COM', 'Commerce', 1),
  ('AGR', 'Agriculture', 2),
  ('IND', 'Industrie', 3),
  ('MIN', 'Mines', 4),
  ('ART', 'Artisanat', 5),
  ('SER', 'Services', 6);

insert into public.ref_activities (code, label, sector_code, sort_order) values
  ('COM_GEN', 'Commerce général', 'COM', 1),
  ('COM_IMP', 'Import et export', 'COM', 2),
  ('AGR_VIV', 'Cultures vivrières', 'AGR', 3),
  ('AGR_PEC', 'Élevage et pêche', 'AGR', 4),
  ('IND_BOI', 'Transformation du bois', 'IND', 5),
  ('IND_AGRO', 'Agroalimentaire', 'IND', 6),
  ('MIN_EXT', 'Extraction minière', 'MIN', 7),
  ('ART_BTP', 'Bâtiment et travaux publics', 'ART', 8),
  ('ART_MET', 'Métiers de l''artisanat', 'ART', 9),
  ('SER_TRA', 'Transport et logistique', 'SER', 10),
  ('SER_NUM', 'Services numériques', 'SER', 11),
  ('SER_CON', 'Conseil et services aux entreprises', 'SER', 12);

-- Numéro consulaire des nouvelles entreprises : format provisoire (question 3).
-- Les numéros repris du fichier existant sont conservés tels quels.
insert into public.numbering_series (code, label, prefix, padding, yearly_reset, is_provisional)
values ('CONS', 'Numéro consulaire', 'CONS', 6, false, true);

-- ---------------------------------------------------------------------------
-- 3. Lots d'import (déclarés avant les entreprises, qui en gardent la trace)
-- ---------------------------------------------------------------------------

create table public.company_import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null check (length(file_name) between 1 and 255),
  file_path text,
  file_size integer check (file_size >= 0),
  sheet_name text,
  headers jsonb not null default '[]'::jsonb,
  mapping jsonb not null default '{}'::jsonb,
  row_count integer not null default 0 check (row_count >= 0),
  status text not null default 'uploaded'
    check (status in ('uploaded', 'simulated', 'applied', 'rolled_back', 'cancelled')),
  allow_updates boolean not null default false,
  stats jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  simulated_at timestamptz,
  applied_at timestamptz,
  applied_by uuid references public.profiles (id),
  rolled_back_at timestamptz,
  rolled_back_by uuid references public.profiles (id)
);

create table public.company_import_rows (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.company_import_batches (id) on delete cascade,
  row_number integer not null check (row_number > 0),
  raw jsonb not null,
  data jsonb,
  outcome text check (outcome in ('create', 'update', 'unchanged', 'duplicate', 'error')),
  messages text[] not null default '{}',
  company_id uuid,
  changes jsonb,
  -- Renseignés à l'application : état avant, résultat réel.
  before jsonb,
  applied_outcome text check (applied_outcome in ('created', 'updated', 'skipped', 'conflict', 'rolled_back', 'kept')),
  -- Empreinte du contenu de la fiche juste après l'import : sert à savoir si un agent l'a retouchée.
  applied_hash text,
  unique (batch_id, row_number)
);

create index company_import_rows_batch_idx on public.company_import_rows (batch_id, outcome);

-- ---------------------------------------------------------------------------
-- 4. Entreprises
-- ---------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  -- Identifiant permanent, référence de liaison avec la GED (jamais le nom).
  consular_number text not null unique
    check (consular_number ~ '^[A-Za-z0-9][A-Za-z0-9 /._-]{0,39}$'),
  legal_name text not null check (length(trim(legal_name)) between 1 and 300),
  trade_name text check (length(trade_name) <= 300),
  legal_form_code text references public.ref_legal_forms (code) on update cascade,
  sector_code text references public.ref_sectors (code) on update cascade,
  founded_on date check (founded_on > date '1850-01-01'),
  registered_on date check (registered_on > date '1850-01-01'),
  tax_id text check (length(tax_id) <= 40),
  address text check (length(address) <= 500),
  city text check (length(city) <= 120),
  province_code text references public.ref_provinces (code) on update cascade,
  phone text check (length(phone) <= 40),
  email extensions.citext check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  legal_representative text check (length(legal_representative) <= 200),
  manager_name text check (length(manager_name) <= 200),
  manager_phone text check (length(manager_phone) <= 40),
  manager_email extensions.citext check (manager_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(manager_email) <= 254),
  status text not null default 'active' check (status in ('active', 'suspended', 'struck_off')),
  status_changed_on date,
  notes text check (length(notes) <= 5000),
  search_text text generated always as (private.normalize_search(
    consular_number, legal_name, trade_name, tax_id, legal_representative, manager_name, city
  )) stored,
  import_batch_id uuid references public.company_import_batches (id) on delete set null,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

-- Un même NIF ne peut pas désigner deux entreprises.
create unique index companies_tax_id_key on public.companies (upper(tax_id)) where tax_id is not null;
create index companies_search_idx on public.companies using gin (search_text extensions.gin_trgm_ops);
create index companies_status_idx on public.companies (status);
create index companies_sector_idx on public.companies (sector_code);
create index companies_province_idx on public.companies (province_code);
create index companies_legal_name_idx on public.companies (legal_name);
create index companies_import_batch_idx on public.companies (import_batch_id);

create trigger companies_updated_at
  before update on public.companies
  for each row execute function private.set_updated_at();

-- Numéro attribué automatiquement si l'agent ou le fichier n'en fournit pas.
create or replace function private.assign_consular_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.consular_number := nullif(upper(trim(new.consular_number)), '');
  if new.consular_number is null then
    new.consular_number := private.next_reference('CONS');
  end if;
  return new;
end;
$$;

revoke all on function private.assign_consular_number() from public, anon, authenticated;

create trigger companies_consular_number
  before insert on public.companies
  for each row execute function private.assign_consular_number();

-- Le numéro consulaire est permanent : il ne change jamais après la création.
create or replace function private.freeze_consular_number()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.consular_number is distinct from old.consular_number then
    raise exception 'Le numéro consulaire est permanent et ne peut pas être modifié.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.freeze_consular_number() from public, anon, authenticated;

create trigger companies_freeze_number
  before update on public.companies
  for each row execute function private.freeze_consular_number();

-- ---------------------------------------------------------------------------
-- 5. Historique des statuts (suspension, radiation, réactivation)
-- ---------------------------------------------------------------------------

create table public.company_status_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text not null check (length(trim(reason)) between 3 and 2000),
  decided_on date not null default current_date,
  decided_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create index company_status_history_company_idx on public.company_status_history (company_id, created_at desc);

-- Tout changement de statut exige un motif, passé par public.change_company_status
-- (paramètre de transaction ccaimag.status_reason). Pas de changement silencieux.
create or replace function private.require_status_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if coalesce(trim(current_setting('ccaimag.status_reason', true)), '') = '' then
      raise exception 'Un changement de statut exige un motif.' using errcode = 'check_violation';
    end if;
    new.status_changed_on := coalesce(nullif(current_setting('ccaimag.status_decided_on', true), '')::date, current_date);
  elsif tg_op = 'INSERT' and new.status <> 'active' then
    new.status_changed_on := coalesce(new.status_changed_on, current_date);
  end if;
  return new;
end;
$$;

revoke all on function private.require_status_reason() from public, anon, authenticated;

create trigger companies_status_reason
  before insert or update of status on public.companies
  for each row execute function private.require_status_reason();

-- SECURITY DEFINER justifié : l'historique des statuts est écrit uniquement par ce déclencheur,
-- jamais directement par un agent (aucun droit INSERT), pour qu'il ne puisse pas être falsifié.
create or replace function private.record_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.company_status_history (company_id, from_status, to_status, reason, decided_on, decided_by)
    values (new.id, null, new.status,
            coalesce(nullif(trim(current_setting('ccaimag.status_reason', true)), ''), 'Création de la fiche'),
            coalesce(new.status_changed_on, current_date), auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.company_status_history (company_id, from_status, to_status, reason, decided_on, decided_by)
    values (new.id, old.status, new.status, trim(current_setting('ccaimag.status_reason', true)),
            new.status_changed_on, auth.uid());
  end if;
  return null;
end;
$$;

revoke all on function private.record_status_change() from public, anon, authenticated;

create trigger companies_status_history
  after insert or update of status on public.companies
  for each row execute function private.record_status_change();

-- Point d'entrée unique pour suspendre, radier ou réactiver (droits de l'agent, RLS appliquée).
create or replace function public.change_company_status(
  p_company_id uuid,
  p_status text,
  p_reason text,
  p_decided_on date default current_date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Indiquez le motif de la décision.' using errcode = 'check_violation';
  end if;
  if p_decided_on > current_date then
    raise exception 'La date de décision ne peut pas être dans le futur.' using errcode = 'check_violation';
  end if;
  perform set_config('ccaimag.status_reason', trim(p_reason), true);
  perform set_config('ccaimag.status_decided_on', p_decided_on::text, true);

  update public.companies set status = p_status where id = p_company_id and status <> p_status;
  if not found then
    raise exception 'Entreprise introuvable, non modifiable, ou déjà dans ce statut.' using errcode = 'no_data_found';
  end if;

  perform set_config('ccaimag.status_reason', '', true);
  perform set_config('ccaimag.status_decided_on', '', true);
end;
$$;

revoke all on function public.change_company_status(uuid, text, text, date) from public, anon;
grant execute on function public.change_company_status(uuid, text, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Contacts, activités, adhésions
-- ---------------------------------------------------------------------------

create table public.company_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 200),
  role text check (length(role) <= 120),
  phone text check (length(phone) <= 40),
  email extensions.citext check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  is_primary boolean not null default false,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create index company_contacts_company_idx on public.company_contacts (company_id);
create unique index company_contacts_one_primary on public.company_contacts (company_id) where is_primary;

create trigger company_contacts_updated_at
  before update on public.company_contacts
  for each row execute function private.set_updated_at();

create table public.company_activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  activity_code text not null references public.ref_activities (code) on update cascade,
  is_main boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, activity_code)
);

create unique index company_activities_one_main on public.company_activities (company_id) where is_main;
create index company_activities_activity_idx on public.company_activities (activity_code);

-- Adhésions annuelles. Aucun montant n'est fixé par l'application (barème à fournir par la Chambre).
create table public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  year smallint not null check (year between 1950 and 2200),
  status text not null default 'due' check (status in ('due', 'paid', 'exempt')),
  amount numeric(14, 0) check (amount >= 0),
  paid_on date,
  receipt_reference text check (length(receipt_reference) <= 80),
  notes text check (length(notes) <= 1000),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  unique (company_id, year),
  check (status <> 'paid' or paid_on is not null)
);

create index company_memberships_company_idx on public.company_memberships (company_id, year desc);

create trigger company_memberships_updated_at
  before update on public.company_memberships
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. Journal : toutes les tables du référentiel
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'companies', 'company_contacts', 'company_activities', 'company_memberships',
    'company_import_batches', 'ref_provinces', 'ref_legal_forms', 'ref_sectors', 'ref_activities'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function private.audit_row()',
      t || '_audit', t);
  end loop;
end;
$$;

-- Historique d'une fiche, lisible par qui consulte le référentiel (sans droit audit.read).
-- SECURITY DEFINER justifié : renvoie uniquement les entrées du journal qui concernent cette
-- entreprise et ses sous-tables, à un agent qui a le droit de la consulter. Le reste du journal
-- reste réservé à audit.read.
create or replace function public.company_history(p_company_id uuid, p_limit integer default 100)
returns table (
  occurred_at timestamptz,
  action text,
  resource_type text,
  actor_name text,
  before jsonb,
  after jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.occurred_at, a.action, a.resource_type, p.full_name, a.before, a.after
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where private.holds_permission('companies.read')
    and (
      (a.resource_type = 'companies' and a.resource_id = p_company_id::text)
      or (a.resource_type in ('company_contacts', 'company_activities', 'company_memberships')
          and coalesce(a.after ->> 'company_id', a.before ->> 'company_id') = p_company_id::text)
    )
  order by a.occurred_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

revoke all on function public.company_history(uuid, integer) from public, anon;
grant execute on function public.company_history(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Application et annulation d'un import
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER justifié : un import crée des centaines de fiches en une transaction et
-- renseigne la provenance (import_batch_id), colonne qu'aucun agent ne peut écrire lui-même.
-- Chaque fonction vérifie d'abord companies.import, ne lit que les colonnes métier de la ligne
-- préparée, et laisse s'appliquer toutes les contraintes de la table. Les déclencheurs d'audit
-- enregistrent l'agent réel (auth.uid()).

-- Empreinte du contenu métier d'une fiche (hors colonnes techniques).
create or replace function private.company_hash(p_company public.companies)
returns text
language sql
immutable
set search_path = ''
as $$
  select md5((to_jsonb(p_company) - array['updated_at', 'updated_by', 'search_text'])::text);
$$;

revoke all on function private.company_hash(public.companies) from public, anon, authenticated;

-- Colonnes qu'un import peut renseigner.
create or replace function private.import_columns()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['consular_number', 'legal_name', 'trade_name', 'legal_form_code', 'sector_code',
               'founded_on', 'registered_on', 'tax_id', 'address', 'city', 'province_code', 'phone',
               'email', 'legal_representative', 'manager_name', 'manager_phone', 'manager_email',
               'status', 'notes'];
$$;

create or replace function public.apply_company_import(p_batch_id uuid, p_allow_updates boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.company_import_batches%rowtype;
  r record;
  v_data jsonb;
  v_company public.companies%rowtype;
  v_after public.companies%rowtype;
  v_created integer := 0;
  v_updated integer := 0;
  v_conflicts integer := 0;
  v_skipped integer := 0;
  v_col text;
  v_set text;
begin
  if not private.holds_permission('companies.import') then
    raise exception 'Droit d''import requis.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_batch from public.company_import_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Import introuvable.' using errcode = 'no_data_found';
  end if;
  if v_batch.status <> 'simulated' then
    raise exception 'Cet import doit d''abord être simulé (état actuel : %).', v_batch.status
      using errcode = 'invalid_parameter_value';
  end if;

  -- Les fiches reprises du fichier gardent leur statut d'origine, avec ce motif.
  perform set_config('ccaimag.status_reason', 'Repris du fichier consulaire (import ' || v_batch.file_name || ')', true);

  for r in
    select * from public.company_import_rows
    where batch_id = p_batch_id and outcome in ('create', 'update')
    order by row_number
  loop
    -- Uniquement les colonnes autorisées, valeurs vides ignorées.
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_data
    from jsonb_each(coalesce(r.data, '{}'::jsonb)) as e(k, v)
    where k = any (private.import_columns()) and v <> 'null'::jsonb and v <> '""'::jsonb;

    if r.outcome = 'create' then
      begin
        insert into public.companies (
          consular_number, legal_name, trade_name, legal_form_code, sector_code, founded_on,
          registered_on, tax_id, address, city, province_code, phone, email, legal_representative,
          manager_name, manager_phone, manager_email, status, notes, import_batch_id
        )
        select x.consular_number, x.legal_name, x.trade_name, x.legal_form_code, x.sector_code,
               x.founded_on, x.registered_on, x.tax_id, x.address, x.city, x.province_code, x.phone,
               x.email, x.legal_representative, x.manager_name, x.manager_phone, x.manager_email,
               coalesce(x.status, 'active'), x.notes, p_batch_id
        from jsonb_populate_record(null::public.companies, v_data) as x
        returning * into v_company;

        update public.company_import_rows
          set applied_outcome = 'created', company_id = v_company.id, applied_hash = private.company_hash(v_company)
          where id = r.id;
        v_created := v_created + 1;
      exception when integrity_constraint_violation or data_exception then
        update public.company_import_rows
          set applied_outcome = 'conflict',
              messages = messages || ('Non importée : ' || sqlerrm)
          where id = r.id;
        v_conflicts := v_conflicts + 1;
      end;

    elsif r.outcome = 'update' and p_allow_updates and r.company_id is not null and r.changes is not null then
      select * into v_company from public.companies where id = r.company_id for update;
      if not found then
        update public.company_import_rows set applied_outcome = 'conflict',
          messages = messages || 'Fiche introuvable au moment de l''import.'::text where id = r.id;
        v_conflicts := v_conflicts + 1;
        continue;
      end if;

      -- Seules les colonnes réellement différentes (calculées à la simulation), jamais le numéro.
      v_set := null;
      for v_col in
        select k from jsonb_object_keys(r.changes) as k
        where k = any (private.import_columns()) and k not in ('consular_number', 'status') and v_data ? k
      loop
        v_set := concat_ws(', ', v_set, format('%I = x.%I', v_col, v_col));
      end loop;

      if v_set is null then
        update public.company_import_rows set applied_outcome = 'skipped' where id = r.id;
        v_skipped := v_skipped + 1;
        continue;
      end if;

      begin
        execute format(
          'update public.companies c set %s from jsonb_populate_record(null::public.companies, $1) as x
           where c.id = $2 returning c.*', v_set)
          using v_data, r.company_id
          into v_after;

        update public.company_import_rows
          set applied_outcome = 'updated',
              before = to_jsonb(v_company) - 'search_text',
              applied_hash = private.company_hash(v_after)
          where id = r.id;
        v_updated := v_updated + 1;
      exception when integrity_constraint_violation or data_exception then
        update public.company_import_rows
          set applied_outcome = 'conflict', messages = messages || ('Mise à jour refusée : ' || sqlerrm)
          where id = r.id;
        v_conflicts := v_conflicts + 1;
      end;
    else
      update public.company_import_rows set applied_outcome = 'skipped' where id = r.id;
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  perform set_config('ccaimag.status_reason', '', true);

  update public.company_import_batches
    set status = 'applied',
        allow_updates = p_allow_updates,
        applied_at = clock_timestamp(),
        applied_by = auth.uid(),
        stats = stats || jsonb_build_object(
          'created', v_created, 'updated', v_updated, 'conflicts', v_conflicts, 'skipped', v_skipped)
    where id = p_batch_id;

  return jsonb_build_object('created', v_created, 'updated', v_updated, 'conflicts', v_conflicts, 'skipped', v_skipped);
end;
$$;

-- Annulation : retire les fiches créées et restaure les fiches modifiées, sauf celles qu'un
-- agent a retouchées depuis l'import (elles sont conservées et signalées, jamais écrasées).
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
begin
  if not private.holds_permission('companies.import') then
    raise exception 'Droit d''import requis.' using errcode = 'insufficient_privilege';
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

    if private.company_hash(v_current) is distinct from r.applied_hash then
      update public.company_import_rows
        set applied_outcome = 'kept',
            messages = messages || 'Conservée : modifiée par un agent après l''import.'::text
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

revoke all on function private.import_columns() from public, anon;
grant execute on function private.import_columns() to authenticated;
revoke all on function public.apply_company_import(uuid, boolean) from public, anon;
revoke all on function public.rollback_company_import(uuid) from public, anon;
grant execute on function public.apply_company_import(uuid, boolean) to authenticated;
grant execute on function public.rollback_company_import(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Fichiers importés : bucket privé (conservés en lecture seule pendant la transition)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'imports-consulaires', 'imports-consulaires', false, 20971520,
  array[
    'text/csv', 'text/plain', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- Dépôt et lecture par les seuls détenteurs de companies.import. Ni modification ni suppression :
-- le fichier d'origine reste tel qu'il a été reçu.
create policy imports_consulaires_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'imports-consulaires' and private.holds_permission('companies.import'));

create policy imports_consulaires_select on storage.objects
  for select to authenticated
  using (bucket_id = 'imports-consulaires' and private.holds_permission('companies.import'));

-- ---------------------------------------------------------------------------
-- 10. Permissions et rôles du référentiel (proposition, à valider par la Chambre)
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description) values
  ('companies.export', 'companies', 'Exporter les données autorisées du référentiel'),
  ('companies.status', 'companies', 'Suspendre, radier ou réactiver une entreprise');

insert into public.roles (code, name, description, is_system) values
  ('agent_consulaire', 'Agent du fichier consulaire', 'Crée et met à jour les fiches des entreprises ressortissantes.', true),
  ('responsable_consulaire', 'Responsable du fichier consulaire', 'Gère le référentiel : statuts, imports, exports.', true);

insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, 'all'
from (values
  ('agent_consulaire', 'dashboard.view'),
  ('agent_consulaire', 'companies.read'),
  ('agent_consulaire', 'companies.write'),
  ('responsable_consulaire', 'dashboard.view'),
  ('responsable_consulaire', 'companies.read'),
  ('responsable_consulaire', 'companies.write'),
  ('responsable_consulaire', 'companies.status'),
  ('responsable_consulaire', 'companies.import'),
  ('responsable_consulaire', 'companies.export'),
  ('direction_generale', 'companies.export')
) as m (role_code, perm_code)
join public.roles r on r.code = m.role_code
join public.permissions p on p.code = m.perm_code;

-- ---------------------------------------------------------------------------
-- 11. Droits SQL et RLS
-- ---------------------------------------------------------------------------

alter table public.ref_provinces enable row level security;
alter table public.ref_legal_forms enable row level security;
alter table public.ref_sectors enable row level security;
alter table public.ref_activities enable row level security;
alter table public.companies enable row level security;
alter table public.company_status_history enable row level security;
alter table public.company_contacts enable row level security;
alter table public.company_activities enable row level security;
alter table public.company_memberships enable row level security;
alter table public.company_import_batches enable row level security;
alter table public.company_import_rows enable row level security;

grant select on public.ref_provinces, public.ref_legal_forms, public.ref_sectors, public.ref_activities,
  public.companies, public.company_status_history, public.company_contacts, public.company_activities,
  public.company_memberships, public.company_import_batches, public.company_import_rows to authenticated;

-- Référentiels : administrés avec admin.settings (pas de suppression : désactivation).
grant insert, update on public.ref_provinces, public.ref_legal_forms, public.ref_sectors,
  public.ref_activities to authenticated;

-- Entreprises : colonnes métier uniquement. Statut, provenance, auteurs : jamais par le client.
grant insert (consular_number, legal_name, trade_name, legal_form_code, sector_code, founded_on,
  registered_on, tax_id, address, city, province_code, phone, email, legal_representative,
  manager_name, manager_phone, manager_email, notes) on public.companies to authenticated;
grant update (legal_name, trade_name, legal_form_code, sector_code, founded_on, registered_on, tax_id,
  address, city, province_code, phone, email, legal_representative, manager_name, manager_phone,
  manager_email, notes, status) on public.companies to authenticated;

grant insert (company_id, full_name, role, phone, email, is_primary),
  update (full_name, role, phone, email, is_primary), delete on public.company_contacts to authenticated;
grant insert (company_id, activity_code, is_main), update (is_main), delete
  on public.company_activities to authenticated;
grant insert (company_id, year, status, amount, paid_on, receipt_reference, notes),
  update (status, amount, paid_on, receipt_reference, notes) on public.company_memberships to authenticated;

grant insert (file_name, file_path, file_size, sheet_name, headers, mapping, row_count),
  update (mapping, status, stats, simulated_at, file_path) on public.company_import_batches to authenticated;
grant insert (batch_id, row_number, raw),
  update (data, outcome, messages, company_id, changes) on public.company_import_rows to authenticated;

-- Lecture des référentiels : tout agent actif (listes déroulantes).
create policy ref_provinces_read on public.ref_provinces for select to authenticated using (private.is_active_user());
create policy ref_legal_forms_read on public.ref_legal_forms for select to authenticated using (private.is_active_user());
create policy ref_sectors_read on public.ref_sectors for select to authenticated using (private.is_active_user());
create policy ref_activities_read on public.ref_activities for select to authenticated using (private.is_active_user());

create policy ref_provinces_write on public.ref_provinces for insert to authenticated with check (private.has_permission('admin.settings'));
create policy ref_provinces_update on public.ref_provinces for update to authenticated using (private.has_permission('admin.settings'));
create policy ref_legal_forms_write on public.ref_legal_forms for insert to authenticated with check (private.has_permission('admin.settings'));
create policy ref_legal_forms_update on public.ref_legal_forms for update to authenticated using (private.has_permission('admin.settings'));
create policy ref_sectors_write on public.ref_sectors for insert to authenticated with check (private.has_permission('admin.settings'));
create policy ref_sectors_update on public.ref_sectors for update to authenticated using (private.has_permission('admin.settings'));
create policy ref_activities_write on public.ref_activities for insert to authenticated with check (private.has_permission('admin.settings'));
create policy ref_activities_update on public.ref_activities for update to authenticated using (private.has_permission('admin.settings'));

create policy companies_read on public.companies
  for select to authenticated using (private.holds_permission('companies.read'));
create policy companies_insert on public.companies
  for insert to authenticated with check (private.holds_permission('companies.write'));
-- La politique UPDATE ne distingue pas les colonnes : le statut est contrôlé par le déclencheur
-- ci-dessous (companies.status), les autres colonnes par companies.write.
create policy companies_update on public.companies
  for update to authenticated
  using (private.holds_permission('companies.write') or private.holds_permission('companies.status'))
  with check (private.holds_permission('companies.write') or private.holds_permission('companies.status'));

create or replace function private.check_company_update_rights()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Ne s'applique qu'aux appels de l'API (agents). Les fonctions d'import ont leur propre contrôle.
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.status is distinct from old.status and not private.holds_permission('companies.status') then
    raise exception 'Changer le statut d''une entreprise demande le droit dédié.' using errcode = 'insufficient_privilege';
  end if;
  if (to_jsonb(new) - array['status', 'status_changed_on', 'updated_at', 'updated_by', 'search_text'])
       is distinct from (to_jsonb(old) - array['status', 'status_changed_on', 'updated_at', 'updated_by', 'search_text'])
     and not private.holds_permission('companies.write') then
    raise exception 'Modifier une fiche demande le droit de mise à jour.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.check_company_update_rights() from public, anon, authenticated;

create trigger companies_update_rights
  before update on public.companies
  for each row execute function private.check_company_update_rights();

-- Suppression : uniquement l'annulation d'import (fonction dédiée). Aucun droit DELETE accordé.

create policy company_status_history_read on public.company_status_history
  for select to authenticated using (private.holds_permission('companies.read'));

create policy company_contacts_read on public.company_contacts
  for select to authenticated using (private.holds_permission('companies.read'));
create policy company_contacts_insert on public.company_contacts
  for insert to authenticated with check (private.holds_permission('companies.write'));
create policy company_contacts_update on public.company_contacts
  for update to authenticated using (private.holds_permission('companies.write'));
create policy company_contacts_delete on public.company_contacts
  for delete to authenticated using (private.holds_permission('companies.write'));

create policy company_activities_read on public.company_activities
  for select to authenticated using (private.holds_permission('companies.read'));
create policy company_activities_insert on public.company_activities
  for insert to authenticated with check (private.holds_permission('companies.write'));
create policy company_activities_update on public.company_activities
  for update to authenticated using (private.holds_permission('companies.write'));
create policy company_activities_delete on public.company_activities
  for delete to authenticated using (private.holds_permission('companies.write'));

create policy company_memberships_read on public.company_memberships
  for select to authenticated using (private.holds_permission('companies.read'));
create policy company_memberships_insert on public.company_memberships
  for insert to authenticated with check (private.holds_permission('companies.write'));
create policy company_memberships_update on public.company_memberships
  for update to authenticated using (private.holds_permission('companies.write'));

-- Imports : visibles et pilotables par les seuls détenteurs de companies.import.
-- Un import appliqué ou annulé est figé (seules les fonctions dédiées le font évoluer).
create policy company_import_batches_read on public.company_import_batches
  for select to authenticated using (private.holds_permission('companies.import'));
create policy company_import_batches_insert on public.company_import_batches
  for insert to authenticated
  with check (private.holds_permission('companies.import') and created_by = (select auth.uid()) and status = 'uploaded');
create policy company_import_batches_update on public.company_import_batches
  for update to authenticated
  using (private.holds_permission('companies.import') and status in ('uploaded', 'simulated'))
  with check (status in ('uploaded', 'simulated', 'cancelled'));

create policy company_import_rows_read on public.company_import_rows
  for select to authenticated using (private.holds_permission('companies.import'));
create policy company_import_rows_insert on public.company_import_rows
  for insert to authenticated
  with check (private.holds_permission('companies.import') and exists (
    select 1 from public.company_import_batches b where b.id = batch_id and b.status = 'uploaded'));
create policy company_import_rows_update on public.company_import_rows
  for update to authenticated
  using (private.holds_permission('companies.import') and exists (
    select 1 from public.company_import_batches b where b.id = batch_id and b.status in ('uploaded', 'simulated')));
