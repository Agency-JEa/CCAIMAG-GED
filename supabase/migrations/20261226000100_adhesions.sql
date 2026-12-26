-- Adhésions : le poste « base de données et adhésions », calé sur les documents de la Chambre.
-- Sources : fichier Excel « BASE DE DONNEE CCAIMAG 2026 » (5 sections, 29 catégories, colonnes),
-- formulaire d'adhésion papier (3 pages), décision de barème 04/21/0062.

-- ---------------------------------------------------------------------------
-- 1. Sections et catégories réelles
-- ---------------------------------------------------------------------------
-- Les secteurs provisoires deviennent les sections de la Chambre. « Mines » rejoint « Industrie et Mines ».

update public.companies set sector_code = 'IND' where sector_code = 'MIN';
update public.ref_activities set sector_code = 'IND' where sector_code = 'MIN';
update public.ref_sectors set is_active = false where code = 'MIN';
update public.ref_sectors as s set label = v.label, sort_order = v.pos, is_provisional = false
from (values
  ('IND', 'Industrie et Mines', 1),
  ('ART', 'Artisanat et Métiers', 2),
  ('COM', 'Commerce', 3),
  ('AGR', 'Agriculture, Pêche, Élevage et Environnement', 4),
  ('SER', 'Services', 5)) as v (code, label, pos)
where s.code = v.code;

create table public.ref_categories (
  code text primary key check (code ~ '^[A-Z0-9_]{2,16}$'),
  sector_code text not null references public.ref_sectors (code) on update cascade,
  number smallint not null check (number > 0),
  label text not null check (length(trim(label)) between 1 and 200),
  is_active boolean not null default true,
  unique (sector_code, number)
);

insert into public.ref_categories (code, sector_code, number, label) values
  ('IND_1', 'IND', 1, 'Bâtiments et travaux publics, logistique'),
  ('IND_2', 'IND', 2, 'Énergie'),
  ('IND_3', 'IND', 3, 'Agro-industrie'),
  ('IND_4', 'IND', 4, 'Autres industries'),
  ('IND_5', 'IND', 5, 'Transformation de bois'),
  ('IND_6', 'IND', 6, 'Mines et hydrocarbures'),
  ('ART_1', 'ART', 1, 'Services'),
  ('ART_2', 'ART', 2, 'Alimentation et industrie alimentaire'),
  ('ART_3', 'ART', 3, 'Travaux publics et bâtiments'),
  ('ART_4', 'ART', 4, 'Industrie et production'),
  ('ART_5', 'ART', 5, 'Artisanat'),
  ('ART_6', 'ART', 6, 'Sport et œuvres de l''esprit'),
  ('COM_1', 'COM', 1, 'Grande distribution'),
  ('COM_2', 'COM', 2, 'Commerce de gros'),
  ('COM_3', 'COM', 3, 'Commerce de détail'),
  ('COM_4', 'COM', 4, 'Vente et réparation automobile'),
  ('COM_5', 'COM', 5, 'Autres commerces'),
  ('AGR_1', 'AGR', 1, 'Eaux et forêts, bois'),
  ('AGR_2', 'AGR', 2, 'Environnement'),
  ('AGR_3', 'AGR', 3, 'Agriculture'),
  ('AGR_4', 'AGR', 4, 'Pêche, pisciculture et sylviculture'),
  ('AGR_5', 'AGR', 5, 'Élevage'),
  ('SER_1', 'SER', 1, 'Transport et services connexes'),
  ('SER_2', 'SER', 2, 'Activités médicales et paramédicales'),
  ('SER_3', 'SER', 3, 'Services financiers (banques et assurances)'),
  ('SER_4', 'SER', 4, 'Postes et télécommunication'),
  ('SER_5', 'SER', 5, 'Informatique'),
  ('SER_6', 'SER', 6, 'Services de conseils et métiers de l''aménagement'),
  ('SER_7', 'SER', 7, 'Autres services');

insert into public.ref_legal_forms (code, label, sort_order) values
  ('TPE', 'Très petite entreprise ou industrie (TPE, TPI)', 20),
  ('SCI', 'Société civile immobilière (SCI)', 21),
  ('SCS', 'Société en commandite simple (SCS)', 22),
  ('ASSO', 'Association agricole ou artisanale', 23)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Colonnes de leur fichier absentes de la fiche
-- ---------------------------------------------------------------------------

alter table public.companies
  add column category_code text references public.ref_categories (code) on update cascade,
  add column activity_label text check (length(activity_label) <= 300),
  add column cnss_number text check (length(cnss_number) <= 60),
  add column cnss_date date,
  add column rccm_number text check (length(rccm_number) <= 60),
  add column rccm_date date,
  add column tax_id_date date,
  add column statistical_number text check (length(statistical_number) <= 60),
  add column representative_gender text check (representative_gender in ('F', 'M')),
  add column nationality text check (length(nationality) <= 80),
  add column website text check (length(website) <= 200),
  add column whatsapp text check (length(whatsapp) <= 40),
  -- L'entreprise a demandé à ne plus recevoir d'envois groupés.
  add column mailing_opt_out boolean not null default false,
  add column employees_men integer check (employees_men between 0 and 1000000),
  add column employees_women integer check (employees_women between 0 and 1000000),
  add column revenue_national bigint check (revenue_national >= 0),
  add column revenue_international bigint check (revenue_international >= 0),
  add column branch_international text check (length(branch_international) <= 200),
  add column branch_regional text check (length(branch_regional) <= 200);

create index companies_category_idx on public.companies (category_code);

grant insert (category_code, activity_label, cnss_number, cnss_date, rccm_number, rccm_date, tax_id_date, statistical_number, representative_gender, nationality, website, whatsapp, mailing_opt_out, employees_men, employees_women, revenue_national, revenue_international, branch_international, branch_regional) on public.companies to authenticated;
grant update (category_code, activity_label, cnss_number, cnss_date, rccm_number, rccm_date, tax_id_date, statistical_number, representative_gender, nationality, website, whatsapp, mailing_opt_out, employees_men, employees_women, revenue_national, revenue_international, branch_international, branch_regional) on public.companies to authenticated;

-- Une catégorie appartient toujours à la section de la fiche.
create or replace function private.check_company_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category_code is not null and not exists (
    select 1 from public.ref_categories c where c.code = new.category_code and c.sector_code = new.sector_code
  ) then
    raise exception 'Cette catégorie n''appartient pas à la section choisie.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.check_company_category() from public, anon, authenticated;
create trigger companies_category
  before insert or update of category_code, sector_code on public.companies
  for each row execute function private.check_company_category();

create or replace function private.import_columns()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['consular_number', 'legal_name', 'trade_name', 'legal_form_code', 'sector_code', 'founded_on', 'registered_on', 'tax_id', 'address', 'city', 'province_code', 'phone', 'email', 'legal_representative', 'manager_name', 'manager_phone', 'manager_email', 'status', 'notes', 'category_code', 'activity_label', 'cnss_number', 'rccm_number', 'statistical_number', 'representative_gender', 'nationality', 'employees_men', 'employees_women', 'revenue_national', 'revenue_international', 'branch_international', 'branch_regional'];
$$;

-- Version corrigée après la revue de la phase 3, seules les nouvelles colonnes sont ajoutées.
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
  v_can_status boolean := private.holds_permission('companies.status');
  v_created integer := 0;
  v_updated integer := 0;
  v_conflicts integer := 0;
  v_skipped integer := 0;
  v_col text;
  v_set text;
  v_stale text[];
  v_note text[];
begin
  if not (private.holds_permission('companies.import') and private.holds_permission('companies.write')) then
    raise exception 'Droits d''import et de mise à jour du référentiel requis.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_batch from public.company_import_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Import introuvable.' using errcode = 'no_data_found';
  end if;
  if v_batch.status <> 'simulated' then
    raise exception 'Cet import doit d''abord être simulé (état actuel : %).', v_batch.status
      using errcode = 'invalid_parameter_value';
  end if;

  perform set_config('ccaimag.status_reason', 'Repris du fichier consulaire (import ' || v_batch.file_name || ')', true);

  for r in
    select * from public.company_import_rows
    where batch_id = p_batch_id and outcome in ('create', 'update')
    order by row_number
  loop
    select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into v_data
    from jsonb_each(coalesce(r.data, '{}'::jsonb)) as e(k, v)
    where k = any (private.import_columns()) and v <> 'null'::jsonb and v <> '""'::jsonb;
    v_note := '{}';

    if r.outcome = 'create' then
      -- Un statut autre qu'actif demande le même droit qu'un changement de statut.
      if coalesce(v_data->>'status', 'active') <> 'active' and not v_can_status then
        v_data := v_data - 'status';
        v_note := array['Créée active : le statut du fichier demande le droit de changer le statut.'];
      end if;
      begin
        insert into public.companies (
          consular_number, legal_name, trade_name, legal_form_code, sector_code, founded_on,
          registered_on, tax_id, address, city, province_code, phone, email, legal_representative,
          manager_name, manager_phone, manager_email, status, notes, import_batch_id,
          category_code, activity_label, cnss_number, rccm_number, statistical_number, representative_gender, nationality, employees_men, employees_women, revenue_national, revenue_international, branch_international, branch_regional
        )
        select x.consular_number, x.legal_name, x.trade_name, x.legal_form_code, x.sector_code,
               x.founded_on, x.registered_on, x.tax_id, x.address, x.city, x.province_code, x.phone,
               x.email, x.legal_representative, x.manager_name, x.manager_phone, x.manager_email,
               coalesce(x.status, 'active'), x.notes, p_batch_id,
               x.category_code, x.activity_label, x.cnss_number, x.rccm_number, x.statistical_number, x.representative_gender, x.nationality, x.employees_men, x.employees_women, x.revenue_national, x.revenue_international, x.branch_international, x.branch_regional
        from jsonb_populate_record(null::public.companies, v_data) as x
        returning * into v_company;

        update public.company_import_rows
          set applied_outcome = 'created', company_id = v_company.id,
              applied_hash = private.company_hash(v_company), messages = messages || v_note
          where id = r.id;
        v_created := v_created + 1;
      exception when integrity_constraint_violation or data_exception then
        update public.company_import_rows
          set applied_outcome = 'conflict', messages = messages || ('Non importée : ' || sqlerrm)
          where id = r.id;
        v_conflicts := v_conflicts + 1;
      end;

    elsif r.outcome = 'update' and p_allow_updates and r.company_id is not null and r.changes is not null then
      select * into v_company from public.companies where id = r.company_id for update;
      -- La fiche visée doit porter le numéro ou le NIF de la ligne.
      if not found or not (
           upper(v_company.consular_number) = upper(v_data->>'consular_number')
        or (v_company.tax_id is not null and upper(v_company.tax_id) = upper(v_data->>'tax_id'))) then
        update public.company_import_rows set applied_outcome = 'conflict',
          messages = messages || 'Fiche introuvable ou ne correspondant pas à la ligne.'::text where id = r.id;
        v_conflicts := v_conflicts + 1;
        continue;
      end if;

      -- Uniquement les colonnes encore égales à la valeur lue lors de la simulation.
      v_set := null;
      v_stale := '{}';
      for v_col in
        select k from jsonb_object_keys(r.changes) as k
        where k = any (private.import_columns()) and k not in ('consular_number', 'status') and v_data ? k
      loop
        if (to_jsonb(v_company)->>v_col) is not distinct from (r.changes->v_col->>'from') then
          v_set := concat_ws(', ', v_set, format('%I = x.%I', v_col, v_col));
        else
          v_stale := v_stale || v_col;
        end if;
      end loop;
      if cardinality(v_stale) > 0 then
        v_note := array['Non remplacé, modifié depuis la simulation : ' || array_to_string(v_stale, ', ') || '.'];
      end if;

      if v_set is null then
        update public.company_import_rows set applied_outcome = 'skipped', messages = messages || v_note where id = r.id;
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
              applied_hash = private.company_hash(v_after),
              messages = messages || v_note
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

-- ---------------------------------------------------------------------------
-- 3. Barème annuel (décision du Bureau, en vigueur depuis le 2 janvier 2020)
-- ---------------------------------------------------------------------------

create table public.ref_membership_fees (
  code text primary key check (code ~ '^[A-Z0-9_]{2,16}$'),
  label text not null unique,
  legal_forms text[] not null default '{}',
  national_amount numeric(14, 0) not null check (national_amount >= 0),
  foreign_amount numeric(14, 0) not null check (foreign_amount >= 0),
  sort_order smallint not null default 0,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

insert into public.ref_membership_fees (code, label, legal_forms, national_amount, foreign_amount, sort_order) values
  ('TPE', 'TPE, TPI', '{TPE}', 15000, 25000, 1),
  ('EI', 'Entreprise individuelle', '{EI}', 30000, 50000, 2),
  ('EURL', 'EURL, SUARL', '{SARLU}', 25000, 40000, 3),
  ('SARL', 'SARL', '{SARL}', 50000, 70000, 4),
  ('SA', 'SA, GIE, SCI, SCS, SNC, SAS', '{SA,GIE,SCI,SCS,SNC,SAS}', 200000, 300000, 5),
  ('COOP', 'Société coopérative (Scoop)', '{COOP}', 30000, 40000, 6),
  ('ASSO', 'Association agricole ou artisanale', '{ASSO}', 30000, 40000, 7);

create trigger ref_membership_fees_updated_at
  before update on public.ref_membership_fees
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Dossiers d'adhésion
-- ---------------------------------------------------------------------------

insert into public.numbering_series (code, label, prefix, padding, yearly_reset, is_provisional)
values ('ADH', 'Dossiers d''adhésion', 'ADH', 6, true, true);

create table public.membership_applications (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default private.next_reference('ADH'),
  kind text not null check (kind in ('new', 'renewal')),
  entity_type text not null check (entity_type in ('company', 'cooperative')),
  year smallint not null check (year between 1950 and 2200),
  company_id uuid references public.companies (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'registered', 'cancelled')),
  -- Contenu du formulaire papier. Repris dans la fiche à l'enregistrement, colonne par colonne.
  form jsonb not null default '{}' check (jsonb_typeof(form) = 'object' and length(form::text) <= 40000),
  pieces text[] not null default '{}' check (pieces <@ array[
    'fiche_circuit', 'cnss_cnamgs', 'identite_responsable', 'statuts', 'agrement_agricole']),
  fee_code text references public.ref_membership_fees (code) on update cascade,
  fee_regime text check (fee_regime in ('national', 'foreign')),
  amount numeric(14, 0) check (amount >= 0),
  payment_method text check (payment_method in ('cheque', 'cash', 'airtel')),
  paid_on date,
  receipt_reference text check (length(receipt_reference) <= 80),
  signed_on date,
  registered_at timestamptz,
  registered_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  check (kind = 'new' or company_id is not null),
  check (status <> 'registered' or company_id is not null),
  check (paid_on is null or payment_method is not null)
);

-- Une seule adhésion en cours par entreprise et par année.
create unique index membership_applications_one_per_year
  on public.membership_applications (company_id, year) where company_id is not null and status <> 'cancelled';
create index membership_applications_status_idx on public.membership_applications (status, created_at desc);

create trigger membership_applications_updated_at
  before update on public.membership_applications
  for each row execute function private.set_updated_at();
create trigger membership_applications_audit
  after insert or update or delete on public.membership_applications
  for each row execute function private.audit_row();
create trigger ref_membership_fees_audit
  after insert or update or delete on public.ref_membership_fees
  for each row execute function private.audit_row();

-- Règles du dossier : montant toujours lu dans le barème, contenu figé après l'enregistrement,
-- changement d'état seulement par les fonctions prévues.
create or replace function private.guard_membership_application()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.paid_on > current_date or new.signed_on > current_date then
    raise exception 'Une date ne peut pas être dans le futur.' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Un dossier commence en préparation.' using errcode = 'check_violation';
    end if;
  else
    if new.status is distinct from old.status
       and coalesce(current_setting('ccaimag.application_step', true), '') <> new.status then
      raise exception 'Changement d''état non autorisé.' using errcode = 'insufficient_privilege';
    end if;
    if old.status = 'cancelled' then
      raise exception 'Ce dossier est annulé.' using errcode = 'check_violation';
    end if;
    if old.status = 'registered' then
      if (new.form, new.kind, new.entity_type, new.year, new.company_id, new.fee_code, new.fee_regime, new.signed_on)
         is distinct from
         (old.form, old.kind, old.entity_type, old.year, old.company_id, old.fee_code, old.fee_regime, old.signed_on) then
        raise exception 'Le contenu d''un dossier enregistré ne se modifie plus : corrigez la fiche.' using errcode = 'check_violation';
      end if;
      new.amount := old.amount;
      return new;
    end if;
    -- Trace de l'enregistrement : posée ici, jamais fournie par l'appelant.
    if new.status = 'registered' then
      new.registered_at := now();
      new.registered_by := auth.uid();
    end if;
  end if;
  select case new.fee_regime when 'national' then f.national_amount when 'foreign' then f.foreign_amount end
    into new.amount
    from public.ref_membership_fees f where f.code = new.fee_code;
  return new;
end;
$$;
revoke all on function private.guard_membership_application() from public, anon, authenticated;
create trigger membership_applications_guard
  before insert or update on public.membership_applications
  for each row execute function private.guard_membership_application();

-- Paiement saisi après l'enregistrement : la cotisation de la fiche suit.
create or replace function private.sync_membership_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'registered' and new.status = 'registered'
     and (new.paid_on, new.receipt_reference) is distinct from (old.paid_on, old.receipt_reference) then
    update public.company_memberships
      set status = case when new.paid_on is null then 'due' else 'paid' end,
          amount = new.amount, paid_on = new.paid_on, receipt_reference = new.receipt_reference
      where company_id = new.company_id and year = new.year;
  end if;
  return null;
end;
$$;
revoke all on function private.sync_membership_payment() from public, anon, authenticated;
create trigger membership_applications_payment
  after update on public.membership_applications
  for each row execute function private.sync_membership_payment();

-- Une cotisation née d'un dossier enregistré dit toujours la même chose que lui : elle ne se
-- corrige pas depuis la fiche, ni son montant, ni son paiement.
-- SECURITY DEFINER : qui modifie la fiche sans gérer les adhésions ne voit pas les dossiers, le
-- contrôle doit les voir. Lecture seule, déclencheur non appelable, aucune donnée renvoyée.
create or replace function private.guard_company_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
begin
  select m.amount, m.paid_on, m.receipt_reference, m.reference into a
    from public.membership_applications m
    where m.company_id = new.company_id and m.year = new.year and m.status = 'registered';
  if found and (new.status, new.amount, new.paid_on, new.receipt_reference)
     is distinct from (case when a.paid_on is null then 'due' else 'paid' end, a.amount, a.paid_on, a.receipt_reference) then
    raise exception 'Cette cotisation suit le dossier % : modifiez le paiement dans ce dossier.', a.reference using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_company_membership() from public, anon, authenticated;
create trigger company_memberships_guard
  before insert or update on public.company_memberships
  for each row execute function private.guard_company_membership();

-- Enregistrement : crée ou met à jour la fiche, ses contacts et la cotisation de l'année, d'un bloc.
-- SECURITY INVOKER : les droits de l'agent (RLS, colonnes) s'appliquent à chaque écriture.
create or replace function public.register_membership_application(p_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a public.membership_applications%rowtype;
  v_columns constant text[] := array['legal_name', 'trade_name', 'legal_form_code', 'sector_code', 'category_code',
    'activity_label', 'founded_on', 'tax_id', 'tax_id_date', 'cnss_number', 'cnss_date', 'rccm_number', 'rccm_date',
    'statistical_number', 'address', 'city', 'province_code', 'phone', 'email', 'website', 'whatsapp', 'legal_representative',
    'representative_gender', 'nationality', 'employees_men', 'employees_women', 'revenue_national',
    'revenue_international', 'branch_international', 'branch_regional'];
  v_values jsonb;
  v_list text;
  v_set text;
  v_company uuid;
  v_status text;
  c jsonb;
begin
  if not private.holds_permission('memberships.manage') then
    raise exception 'Droit de gestion des adhésions requis.' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.membership_applications where id = p_id for update;
  if not found then
    raise exception 'Dossier introuvable.' using errcode = 'no_data_found';
  end if;
  if a.status <> 'draft' then
    raise exception 'Ce dossier est déjà traité.' using errcode = 'invalid_parameter_value';
  end if;
  if coalesce(trim(a.form ->> 'legal_name'), '') = '' or coalesce(a.form ->> 'sector_code', '') = ''
     or coalesce(a.form ->> 'category_code', '') = '' then
    raise exception 'Raison sociale, section et catégorie sont nécessaires pour enregistrer.' using errcode = 'invalid_parameter_value';
  end if;
  if a.amount is null then
    raise exception 'Choisissez le tarif avant d''enregistrer.' using errcode = 'invalid_parameter_value';
  end if;

  select jsonb_object_agg(k, case when v = '""'::jsonb then 'null'::jsonb else v end),
         string_agg(format('%I', k), ', ' order by k),
         string_agg(format('%1$I = x.%1$I', k), ', ' order by k)
    into v_values, v_list, v_set
    from jsonb_each(a.form) as e (k, v) where k = any (v_columns);

  if a.company_id is null then
    v_values := v_values || jsonb_build_object(
      'consular_number', nullif(trim(coalesce(a.form ->> 'consular_number', '')), ''),
      'registered_on', coalesce(a.signed_on, current_date));
    execute format('insert into public.companies (consular_number, registered_on, %1$s)
      select consular_number, registered_on, %1$s from jsonb_populate_record(null::public.companies, $1) returning id', v_list)
      using v_values into v_company;
  else
    v_company := a.company_id;
    execute format('update public.companies t set %s from jsonb_populate_record(null::public.companies, $1) as x where t.id = $2', v_set)
      using v_values, v_company;
  end if;

  for c in select value from jsonb_array_elements(
    case when jsonb_typeof(a.form -> 'contacts') = 'array' then a.form -> 'contacts' else '[]'::jsonb end) loop
    continue when coalesce(trim(c ->> 'full_name'), '') = '';
    update public.company_contacts
      set full_name = trim(c ->> 'full_name'), phone = nullif(c ->> 'phone', ''), email = nullif(c ->> 'email', '')
      where company_id = v_company and role = c ->> 'role';
    if not found then
      insert into public.company_contacts (company_id, full_name, role, phone, email, is_primary)
      values (v_company, trim(c ->> 'full_name'), c ->> 'role', nullif(c ->> 'phone', ''), nullif(c ->> 'email', ''),
              not exists (select 1 from public.company_contacts where company_id = v_company and is_primary));
    end if;
  end loop;

  select status into v_status from public.company_memberships where company_id = v_company and year = a.year;
  if v_status in ('paid', 'exempt') then
    raise exception 'La cotisation % de cette entreprise est déjà réglée.', a.year using errcode = 'invalid_parameter_value';
  end if;
  -- L'état change d'abord : le montant est relu dans le barème du jour, la cotisation reprend le même.
  perform set_config('ccaimag.application_step', 'registered', true);
  update public.membership_applications set status = 'registered', company_id = v_company where id = p_id returning * into a;
  perform set_config('ccaimag.application_step', '', true);

  insert into public.company_memberships (company_id, year, status, amount, paid_on, receipt_reference)
  values (v_company, a.year, case when a.paid_on is null then 'due' else 'paid' end, a.amount, a.paid_on, a.receipt_reference)
  on conflict (company_id, year) do update
    set status = excluded.status, amount = excluded.amount, paid_on = excluded.paid_on, receipt_reference = excluded.receipt_reference;

  return v_company;
end;
$$;

-- Abandon d'un dossier en préparation : il reste consultable, rien n'est supprimé.
create or replace function public.cancel_membership_application(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform set_config('ccaimag.application_step', 'cancelled', true);
  update public.membership_applications set status = 'cancelled' where id = p_id and status = 'draft';
  if not found then
    raise exception 'Dossier introuvable ou déjà traité.' using errcode = 'no_data_found';
  end if;
  perform set_config('ccaimag.application_step', '', true);
end;
$$;

revoke all on function public.register_membership_application(uuid) from public, anon;
revoke all on function public.cancel_membership_application(uuid) from public, anon;
grant execute on function public.register_membership_application(uuid) to authenticated;
grant execute on function public.cancel_membership_application(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Suivi : dernière cotisation réglée et informations manquantes de chaque fiche
-- ---------------------------------------------------------------------------

create view public.company_followup with (security_invoker = true) as
select c.id, c.consular_number, c.legal_name, c.sector_code, c.category_code, c.province_code, c.city, c.phone, c.whatsapp, c.email,
  c.legal_representative, c.mailing_opt_out, c.status, c.search_text,
  (select max(m.year) from public.company_memberships m where m.company_id = c.id and m.status in ('paid', 'exempt'))::int as last_paid_year,
  array_remove(array[
    case when c.category_code is null then 'catégorie' end,
    case when coalesce(c.phone, '') = '' then 'téléphone' end,
    case when c.email is null then 'e-mail' end,
    case when coalesce(c.legal_representative, '') = '' then 'mandataire' end,
    case when coalesce(c.tax_id, '') = '' then 'NIF' end,
    case when coalesce(c.rccm_number, '') = '' then 'RCCM' end
  ], null) as missing
from public.companies c;

-- ---------------------------------------------------------------------------
-- 6. Droits
-- ---------------------------------------------------------------------------

insert into public.permissions (code, module, description) values
  ('memberships.manage', 'companies', 'Saisir et enregistrer les dossiers d''adhésion'),
  ('memberships.fees', 'companies', 'Modifier le barème des adhésions');

insert into public.roles (code, name, description, is_system) values
  ('gestion_adhesions', 'Base de données et adhésions', 'Tient la base des entreprises et traite les formulaires d''adhésion.', true);

insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, m.scope
from (values
  ('gestion_adhesions', 'dashboard.view', 'all'),
  ('gestion_adhesions', 'companies.read', 'all'),
  ('gestion_adhesions', 'companies.write', 'all'),
  ('gestion_adhesions', 'companies.import', 'all'),
  ('gestion_adhesions', 'companies.export', 'all'),
  ('gestion_adhesions', 'memberships.manage', 'all'),
  ('gestion_adhesions', 'documents.read', 'department'),
  ('gestion_adhesions', 'documents.create', 'department'),
  ('responsable_consulaire', 'memberships.manage', 'all'),
  ('direction_generale', 'memberships.fees', 'all')
) as m (role_code, perm_code, scope)
join public.roles r on r.code = m.role_code
join public.permissions p on p.code = m.perm_code;

alter table public.ref_categories enable row level security;
alter table public.ref_membership_fees enable row level security;
alter table public.membership_applications enable row level security;

revoke all on public.ref_categories, public.ref_membership_fees, public.membership_applications, public.company_followup from anon, authenticated;
grant select on public.ref_categories, public.ref_membership_fees, public.membership_applications, public.company_followup to authenticated;
grant update (national_amount, foreign_amount) on public.ref_membership_fees to authenticated;
grant insert (kind, entity_type, year, company_id, form, pieces, fee_code, fee_regime, payment_method, paid_on, receipt_reference, signed_on)
  on public.membership_applications to authenticated;
grant update (kind, entity_type, year, company_id, form, pieces, fee_code, fee_regime, payment_method, paid_on, receipt_reference,
  signed_on, status) on public.membership_applications to authenticated;

create policy ref_categories_read on public.ref_categories for select to authenticated using (private.is_active_user());
create policy ref_membership_fees_read on public.ref_membership_fees for select to authenticated using (private.is_active_user());
create policy ref_membership_fees_update on public.ref_membership_fees for update to authenticated
  using (private.holds_permission('memberships.fees')) with check (private.holds_permission('memberships.fees'));
create policy membership_applications_read on public.membership_applications for select to authenticated
  using (private.holds_permission('memberships.manage'));
create policy membership_applications_insert on public.membership_applications for insert to authenticated
  with check (private.holds_permission('memberships.manage') and created_by = (select auth.uid()));
create policy membership_applications_update on public.membership_applications for update to authenticated
  using (private.holds_permission('memberships.manage')) with check (private.holds_permission('memberships.manage'));

-- ---------------------------------------------------------------------------
-- 7. Doublons : noms proches, malgré les fautes de frappe (la même entreprise a été saisie
--    plusieurs fois avec des orthographes différentes dans les fichiers de la Chambre)
-- ---------------------------------------------------------------------------

create or replace function public.similar_companies(p_name text, p_exclude uuid default null)
returns table (id uuid, consular_number text, legal_name text, city text, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select trim(regexp_replace(private.normalize_search(p_name), '\m(sarl|sarlu|suarl|eurl|sas|sa|gie|ets|etablissements?|societe|entreprise)\M', ' ', 'g')) as n
  )
  select c.id, c.consular_number, c.legal_name, c.city, c.status
  from public.companies c, q,
    lateral (select greatest(
      extensions.similarity(q.n, trim(regexp_replace(private.normalize_search(c.legal_name),
        '\m(sarl|sarlu|suarl|eurl|sas|sa|gie|ets|etablissements?|societe|entreprise)\M', ' ', 'g'))),
      extensions.similarity(q.n, private.normalize_search(c.trade_name)),
      case when private.normalize_search(c.legal_name) like '%' || q.n || '%' then 0.6 end) as score) s
  where length(q.n) >= 3 and s.score >= 0.4 and c.id is distinct from p_exclude
  order by s.score desc, c.legal_name
  limit 5;
$$;
revoke all on function public.similar_companies(text, uuid) from public, anon;
grant execute on function public.similar_companies(text, uuid) to authenticated;
