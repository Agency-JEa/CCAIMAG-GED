-- Pièces numérisées d'un dossier d'adhésion : chaque scan est un document de la GED (stockage
-- privé, format contrôlé, consultations journalisées), rattaché à sa ligne du formulaire.

create table public.membership_application_files (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.membership_applications (id) on delete restrict,
  document_id uuid not null unique references public.documents (id) on delete restrict,
  piece text not null check (piece in (
    'formulaire', 'fiche_circuit', 'cnss_cnamgs', 'identite_responsable', 'statuts', 'agrement_agricole')),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index membership_application_files_application_idx on public.membership_application_files (application_id, created_at);
create trigger membership_application_files_audit
  after insert or update or delete on public.membership_application_files
  for each row execute function private.audit_row();

-- Un scan joint vaut pièce remise : la case se coche avec lui.
-- SECURITY INVOKER : seul un agent qui traite les adhésions peut joindre, donc cocher.
create or replace function private.tick_scanned_piece()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.piece <> 'formulaire' then
    update public.membership_applications set pieces = array_append(pieces, new.piece)
      where id = new.application_id and not pieces @> array[new.piece];
  end if;
  return null;
end;
$$;
create trigger membership_application_files_tick after insert on public.membership_application_files
  for each row execute function private.tick_scanned_piece();

-- À l'enregistrement du dossier, les scans joints avant la création de la fiche la rejoignent.
-- SECURITY DEFINER : l'agent n'a pas à détenir le droit de modifier des documents pour cela.
-- Déclencheur non appelable, limité aux documents de ce dossier encore sans entreprise.
create or replace function private.link_scans_to_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documents d set company_id = new.company_id
    from public.membership_application_files f
    where f.application_id = new.id and d.id = f.document_id and d.company_id is null;
  return null;
end;
$$;
create trigger membership_applications_link_scans after update of status on public.membership_applications
  for each row when (new.status = 'registered' and old.status is distinct from new.status)
  execute function private.link_scans_to_company();
revoke all on function private.tick_scanned_piece(), private.link_scans_to_company() from public, anon, authenticated;

-- Un dossier ne change pas d'entreprise en emportant les scans d'une autre.
-- SECURITY DEFINER : le contrôle doit voir aussi les documents que l'agent ne voit pas. Lecture seule.
create or replace function private.guard_scans_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id and exists (
    select 1 from public.membership_application_files f join public.documents d on d.id = f.document_id
    where f.application_id = new.id and d.company_id is not null and d.company_id is distinct from new.company_id) then
    raise exception 'Des scans de l''entreprise précédente sont joints : retirez-les d''abord.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger membership_applications_scans_company before update of company_id on public.membership_applications
  for each row execute function private.guard_scans_company();
revoke all on function private.guard_scans_company() from public, anon, authenticated;

alter table public.membership_application_files enable row level security;
revoke all on public.membership_application_files from anon, authenticated;
grant select, delete on public.membership_application_files to authenticated;
grant insert (application_id, document_id, piece) on public.membership_application_files to authenticated;

-- Lecture : le dossier ET le document doivent être visibles (habilitation comprise).
create policy membership_application_files_select on public.membership_application_files for select to authenticated
  using (private.holds_permission('memberships.manage')
         and exists (select 1 from public.documents d where d.id = document_id));
-- Ajout : son propre dépôt, déjà contrôlé, qui n'appartient pas à une autre entreprise.
create policy membership_application_files_insert on public.membership_application_files for insert to authenticated
  with check (
    private.holds_permission('memberships.manage')
    and exists (
      select 1 from public.membership_applications a, public.documents d
      where a.id = application_id and a.status <> 'cancelled'
        and d.id = document_id and d.created_by = (select auth.uid()) and d.status = 'registered'
        and (d.company_id is null or d.company_id = a.company_id))
  );
-- Retrait : le lien seulement, le document reste dans la GED.
create policy membership_application_files_delete on public.membership_application_files for delete to authenticated
  using (private.holds_permission('memberships.manage')
         and exists (select 1 from public.membership_applications a where a.id = application_id and a.status <> 'cancelled'));
