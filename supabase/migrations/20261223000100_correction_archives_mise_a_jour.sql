-- Correction : archive_records n'a pas de colonne updated_by. Le déclencheur commun
-- private.set_updated_at y écrivait, donc toute mise à jour d'une fiche d'archive échouait
-- (« record "new" has no field "updated_by" »). Ce déclencheur ne touche plus que updated_at.

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_updated_at() from public, anon;
grant execute on function private.touch_updated_at() to authenticated, service_role;

drop trigger archive_records_updated_at on public.archive_records;
create trigger archive_records_updated_at before update on public.archive_records
  for each row execute function private.touch_updated_at();
