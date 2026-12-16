-- Phase 3 : corrections de la relecture de sécurité indépendante.
--
-- H1  L'annulation d'un import supprimait en cascade les contacts, activités, adhésions et
--     décisions de statut ajoutés depuis par les agents. Une fiche qui a reçu un tel ajout est
--     désormais conservée et signalée, comme une fiche retouchée.
-- M1  Les lignes d'une simulation pouvaient être écrites directement par l'API, puis appliquées
--     par une fonction SECURITY DEFINER sans les contrôles qu'un agent subit d'ordinaire.
--     L'application exige maintenant companies.write, companies.status pour un statut autre
--     qu'actif, et une mise à jour doit viser la fiche qui porte le numéro ou le NIF de la ligne.
--     L'état « simulé » ne s'atteint plus que par save_import_simulation ; les lignes ne sont
--     plus modifiables directement.
-- M2  Une valeur changée par un agent entre la simulation et l'import n'est plus écrasée :
--     seules les colonnes encore égales à la valeur lue lors de la simulation sont remplacées.
-- L2  Dépôt dans le bucket limité au dossier d'un lot de l'agent, encore sans fichier ; le chemin
--     du fichier d'origine ne change plus une fois renseigné.
-- L3  Plafonds en base : 20 000 lignes par lot, 64 Ko par ligne brute.
-- L4  Statistiques de simulation recalculées par la base, jamais reprises du client.

-- ---------------------------------------------------------------------------
-- L3. Plafonds
-- ---------------------------------------------------------------------------

alter table public.company_import_batches
  add constraint company_import_batches_row_count_max check (row_count <= 20000);
alter table public.company_import_rows
  add constraint company_import_rows_raw_size check (pg_column_size(raw) < 65536);

create or replace function private.check_import_rows_count()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from (select distinct batch_id from new_rows) n
    join public.company_import_batches b on b.id = n.batch_id
    where (select count(*) from public.company_import_rows r where r.batch_id = n.batch_id) > b.row_count
  ) then
    raise exception 'Plus de lignes que n''en annonce le lot.' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

revoke all on function private.check_import_rows_count() from public, anon, authenticated;

create trigger company_import_rows_count
  after insert on public.company_import_rows
  referencing new table as new_rows
  for each statement execute function private.check_import_rows_count();

-- ---------------------------------------------------------------------------
-- L2. Fichier d'origine : dépôt rattaché au lot, chemin figé
-- ---------------------------------------------------------------------------

drop policy imports_consulaires_insert on storage.objects;
create policy imports_consulaires_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'imports-consulaires'
    and private.holds_permission('companies.import')
    and exists (
      select 1 from public.company_import_batches b
      where b.id::text = (storage.foldername(name))[1]
        and b.created_by = (select auth.uid())
        and b.status = 'uploaded'
        and b.file_path is null
    )
  );

create or replace function private.freeze_import_file_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.file_path is not null and new.file_path is distinct from old.file_path then
    raise exception 'Le fichier d''origine d''un import ne change pas.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.freeze_import_file_path() from public, anon, authenticated;

create trigger company_import_batches_file_path
  before update on public.company_import_batches
  for each row execute function private.freeze_import_file_path();

-- ---------------------------------------------------------------------------
-- M1. Lignes et état « simulé » : uniquement par save_import_simulation
-- ---------------------------------------------------------------------------

revoke update on public.company_import_rows from authenticated;
drop policy company_import_rows_update on public.company_import_rows;

drop policy company_import_batches_update on public.company_import_batches;
create policy company_import_batches_update on public.company_import_batches
  for update to authenticated
  using (private.holds_permission('companies.import') and status in ('uploaded', 'simulated'))
  with check (status in ('uploaded', 'cancelled'));

revoke update (stats, simulated_at) on public.company_import_batches from authenticated;

-- SECURITY DEFINER : seul chemin vers l'état « simulé » ; les lignes ne sont plus modifiables
-- par l'API. Ses propres contrôles : droit d'import, lot encore modifiable, simulation complète.
-- Le contenu reste fourni par l'application : apply_company_import le revérifie.
drop function public.save_import_simulation(uuid, jsonb, jsonb);
create function public.save_import_simulation(p_batch_id uuid, p_rows jsonb, p_stats jsonb default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.company_import_batches%rowtype;
  v_updated integer;
  v_expected integer;
  v_stats jsonb;
begin
  if not private.holds_permission('companies.import') then
    raise exception 'Droit d''import requis.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Format de simulation invalide.' using errcode = 'invalid_parameter_value';
  end if;

  select * into v_batch from public.company_import_batches where id = p_batch_id for update;
  if not found or v_batch.status not in ('uploaded', 'simulated') then
    raise exception 'Cet import ne peut pas être simulé.' using errcode = 'invalid_parameter_value';
  end if;

  update public.company_import_rows r
    set data = x.data,
        outcome = x.outcome,
        messages = coalesce(x.messages, '{}'),
        company_id = x.company_id,
        changes = x.changes
    from jsonb_to_recordset(p_rows) as x(
      row_number integer, data jsonb, outcome text, messages text[], company_id uuid, changes jsonb)
    where r.batch_id = p_batch_id and r.row_number = x.row_number;
  get diagnostics v_updated = row_count;

  select count(*) into v_expected from public.company_import_rows where batch_id = p_batch_id;
  if v_expected = 0 or v_updated <> v_expected then
    raise exception 'Simulation incomplète : % ligne(s) enregistrée(s) sur %.', v_updated, v_expected
      using errcode = 'invalid_parameter_value';
  end if;

  -- Statistiques recalculées ici (L4).
  select jsonb_build_object(
    'total', count(*),
    'create', count(*) filter (where outcome = 'create'),
    'update', count(*) filter (where outcome = 'update'),
    'unchanged', count(*) filter (where outcome = 'unchanged'),
    'duplicate', count(*) filter (where outcome = 'duplicate'),
    'error', count(*) filter (where outcome = 'error'),
    'warnings', count(*) filter (where outcome in ('create', 'update', 'unchanged') and messages <> '{}'))
  into v_stats
  from public.company_import_rows where batch_id = p_batch_id;

  update public.company_import_batches
    set status = 'simulated', stats = v_stats, simulated_at = now()
    where id = p_batch_id;

  return v_updated;
end;
$$;

revoke all on function public.save_import_simulation(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_import_simulation(uuid, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- M1 + M2. Application d'un import : mêmes droits qu'une saisie, rien d'écrasé en douce
-- ---------------------------------------------------------------------------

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
          manager_name, manager_phone, manager_email, status, notes, import_batch_id
        )
        select x.consular_number, x.legal_name, x.trade_name, x.legal_form_code, x.sector_code,
               x.founded_on, x.registered_on, x.tax_id, x.address, x.city, x.province_code, x.phone,
               x.email, x.legal_representative, x.manager_name, x.manager_phone, x.manager_email,
               coalesce(x.status, 'active'), x.notes, p_batch_id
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
-- H1. Annulation : une fiche enrichie depuis l'import est conservée
-- ---------------------------------------------------------------------------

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
    elsif r.applied_outcome = 'created' and (
         exists (select 1 from public.company_contacts where company_id = r.company_id)
      or exists (select 1 from public.company_activities where company_id = r.company_id)
      or exists (select 1 from public.company_memberships where company_id = r.company_id)
      or exists (select 1 from public.company_status_history where company_id = r.company_id and from_status is not null)) then
      v_reason := 'Conservée : contacts, activités, adhésions ou décisions ajoutés depuis l''import.';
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
