-- Phase 3 : enregistrement de la simulation d'un import consulaire en un seul appel.
--
-- La simulation est calculée par l'application (lecture du fichier, rapprochement des
-- référentiels, détection des doublons). Cette fonction enregistre son résultat ligne par ligne.
-- SECURITY INVOKER : elle s'exécute avec les droits de l'agent. La RLS et les droits par colonne
-- de company_import_rows et company_import_batches s'appliquent donc tels quels
-- (droit companies.import, lot encore modifiable).

create or replace function public.save_import_simulation(p_batch_id uuid, p_rows jsonb, p_stats jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_updated integer;
  v_expected integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_typeof(p_stats) <> 'object' then
    raise exception 'Format de simulation invalide.' using errcode = 'invalid_parameter_value';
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

  update public.company_import_batches
    set status = 'simulated', stats = p_stats, simulated_at = now()
    where id = p_batch_id and status in ('uploaded', 'simulated');
  if not found then
    raise exception 'Cet import ne peut plus être simulé.' using errcode = 'invalid_parameter_value';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.save_import_simulation(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_import_simulation(uuid, jsonb, jsonb) to authenticated;
