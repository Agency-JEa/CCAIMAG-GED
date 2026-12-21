-- Corrections de la relecture de sécurité de la phase 6 (certificats d'origine).
--
-- M1 : une pièce rattachée est enregistrée, pas plus confidentielle que la demande, du type
--      « pièce justificative », et se fige avec la demande ; ceux qui visent et signent la lisent.
-- M2 : le droit « métadonnées seules » ne donne plus le contenu de la demande ni la copie de
--      l'entreprise.
-- M3 : une demande ne se greffe que sur un document de type « Demande de certificat d'origine »,
--      jamais sur un courrier (et inversement).
-- L1 : la remise ne peut précéder la délivrance.
-- L2 : marchandises limitées aux champs prévus et à 64 Ko.
-- L3 : nature de pièce active exigée ; une demande ne sert pas de pièce.
-- L4 : private.company_snapshot passe en SECURITY INVOKER (la saisie exige déjà companies.read).

-- ===========================================================================
-- M1. Pièces figées avec la demande, lisibles par le circuit
-- ===========================================================================

-- Une demande se complète tant qu'elle est en brouillon ou à une étape qui modifie
-- (instruction). Indépendant de l'agent : sert à figer les pièces pour tous.
create or replace function private.certificate_open(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents r
    where r.id = p_request_id
      and (r.status = 'draft'
           or exists (select 1
                      from public.workflow_instances i
                      join public.workflow_tasks t on t.instance_id = i.id and t.status = 'open'
                      join public.workflow_steps s on s.id = t.step_id and s.allows_edit
                      where i.document_id = r.id and i.status = 'running'))
  );
$$;
revoke all on function private.certificate_open(uuid) from public, anon;
grant execute on function private.certificate_open(uuid) to authenticated;

create or replace function private.is_locked_piece(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.origin_certificate_attachments a
    where a.document_id = p_document_id and not private.certificate_open(a.request_document_id)
  );
$$;
revoke all on function private.is_locked_piece(uuid) from public, anon;
grant execute on function private.is_locked_piece(uuid) to authenticated;

-- Pièce lisible par qui tient ou a tenu le circuit de la demande (l'habilitation reste
-- appliquée par la politique de lecture des documents).
create or replace function private.piece_workflow_access(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.origin_certificate_attachments a
    where a.document_id = p_document_id and private.has_workflow_access(a.request_document_id)
  );
$$;
revoke all on function private.piece_workflow_access(uuid) from public, anon;
grant execute on function private.piece_workflow_access(uuid) to authenticated;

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
      and d.status in ('registered', 'in_progress', 'pending_validation', 'validated', 'closed')
      and private.cleared_for(d.confidentiality_rank)
      and not private.is_locked_piece(d.id)
      and (
        private.has_edit_task(d.id)
        or private.has_permission_in('documents.update_metadata', d.department_id)
        or (not private.has_workflow_instance(d.id)
            and private.can_on('documents.update_metadata', d.department_id, d.created_by))
      )
  );
$$;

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
      and not private.is_locked_piece(d.id)
      and (
        (d.status = 'draft' and d.created_by = (select auth.uid()) and d.version_count = 0)
        or (d.status in ('registered', 'in_progress', 'pending_validation')
            and case when exists (select 1 from public.workflow_instances i
                                  where i.document_id = d.id and i.status = 'running')
                     then private.has_edit_task(d.id)
                     else private.can_on('documents.update_metadata', d.department_id, d.created_by)
                 end)
      )
  );
$$;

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
    )
  );

-- Rattachement : pièce enregistrée, déposée par l'agent, de type pièce justificative, pas plus
-- confidentielle que la demande, nature active (L3).
drop policy origin_certificate_attachments_insert on public.origin_certificate_attachments;
create policy origin_certificate_attachments_insert on public.origin_certificate_attachments for insert to authenticated
  with check (
    private.can_complete_certificate(request_document_id)
    and exists (select 1 from public.certificate_piece_kinds k where k.code = kind and k.is_active)
    and exists (
      select 1 from public.documents d
      join public.documents r on r.id = request_document_id
      where d.id = document_id
        and d.created_by = (select auth.uid())
        and d.status = 'registered'
        and d.confidentiality_rank <= r.confidentiality_rank
        and d.type_id = (select t.id from public.document_types t where t.code = 'piece_justificative')
    )
  );

-- ===========================================================================
-- M2. Contenu de la demande : lecteurs du document, pas lecteurs de métadonnées
-- ===========================================================================
create or replace function private.can_read_certificate(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.documents d
    where d.id = p_request_id
      and private.cleared_for(d.confidentiality_rank)
      and d.status <> 'cancelled'
      and ((d.created_by = (select auth.uid()))
           or (d.status <> 'draft' and (
                 private.has_permission_in('documents.read', d.department_id)
              or private.has_permission_in('certificates.read', d.department_id)
              or private.has_workflow_access(d.id))))
  );
$$;
revoke all on function private.can_read_certificate(uuid) from public, anon;
grant execute on function private.can_read_certificate(uuid) to authenticated;

drop policy origin_certificate_requests_select on public.origin_certificate_requests;
create policy origin_certificate_requests_select on public.origin_certificate_requests for select to authenticated
  using (
    private.can_read_certificate(document_id)
    and exists (select 1 from public.documents d where d.id = document_id)
  );

drop policy origin_certificate_attachments_select on public.origin_certificate_attachments;
create policy origin_certificate_attachments_select on public.origin_certificate_attachments for select to authenticated
  using (
    private.can_read_certificate(request_document_id)
    and exists (select 1 from public.documents d where d.id = request_document_id)
    and exists (select 1 from public.documents d where d.id = document_id)
  );

-- ===========================================================================
-- M3. Une demande sur un document de son type seulement, jamais sur un courrier
-- ===========================================================================
drop policy origin_certificate_requests_insert on public.origin_certificate_requests;
create policy origin_certificate_requests_insert on public.origin_certificate_requests for insert to authenticated
  with check (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid())
              and d.type_id = (select t.id from public.document_types t where t.code = 'demande_certificat_origine')
              and private.has_permission_in('certificates.instruct', d.department_id))
    and not exists (select 1 from public.mail_incoming m where m.document_id = origin_certificate_requests.document_id)
    and not exists (select 1 from public.mail_outgoing m where m.document_id = origin_certificate_requests.document_id)
    and private.holds_permission('companies.read')
  );

drop policy mail_incoming_insert on public.mail_incoming;
create policy mail_incoming_insert on public.mail_incoming for insert to authenticated
  with check (
    private.holds_permission('mail.incoming.register')
    and exists (select 1 from public.documents d
                where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid())
                  and d.type_id is distinct from (select t.id from public.document_types t where t.code = 'demande_certificat_origine'))
    and (sender_company_id is null or private.holds_permission('companies.read'))
  );

drop policy mail_outgoing_insert on public.mail_outgoing;
create policy mail_outgoing_insert on public.mail_outgoing for insert to authenticated
  with check (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid())
              and private.has_permission_in('mail.outgoing.create', d.department_id)
              and d.type_id is distinct from (select t.id from public.document_types t where t.code = 'demande_certificat_origine'))
    and (in_reply_to is null or exists (select 1 from public.documents r
                                        where r.id = in_reply_to and r.status not in ('draft', 'cancelled')))
    and (recipient_company_id is null or private.holds_permission('companies.read'))
  );

-- ===========================================================================
-- L1. La remise ne précède pas la délivrance
-- ===========================================================================
create or replace function private.check_certificate_delivery()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.delivered_on is not null and new.issued_on is not null and new.delivered_on < new.issued_on then
    raise exception 'La remise ne peut pas précéder la délivrance du certificat (%).', to_char(new.issued_on, 'DD/MM/YYYY')
      using errcode = 'invalid_parameter_value';
  end if;
  return new;
end;
$$;
revoke all on function private.check_certificate_delivery() from public, anon;
grant execute on function private.check_certificate_delivery() to authenticated;
create trigger origin_certificate_requests_z_delivery before update on public.origin_certificate_requests
  for each row execute function private.check_certificate_delivery();

-- ===========================================================================
-- L2. Marchandises : champs prévus seulement, taille bornée
-- ===========================================================================
create or replace function private.check_certificate_goods(p_goods jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_item jsonb;
begin
  if jsonb_array_length(p_goods) < 1 or jsonb_array_length(p_goods) > 50 then
    raise exception 'Indiquez de 1 à 50 lignes de marchandises.' using errcode = 'check_violation';
  end if;
  for v_item in select * from jsonb_array_elements(p_goods) loop
    if jsonb_typeof(v_item) <> 'object'
       or char_length(trim(coalesce(v_item ->> 'description', ''))) not between 2 and 500 then
      raise exception 'Chaque ligne de marchandises doit être décrite.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from jsonb_each(v_item) e
               where e.key not in ('description', 'hs_code', 'quantity', 'unit', 'gross_weight', 'marks')
                  or jsonb_typeof(e.value) not in ('string', 'null')) then
      raise exception 'Ligne de marchandises : champ non prévu.' using errcode = 'check_violation';
    end if;
    if coalesce(v_item ->> 'hs_code', '') <> '' and (v_item ->> 'hs_code') !~ '^[0-9]{4}([. ]?[0-9]{2}){0,3}$' then
      raise exception 'Code SH invalide : 4 à 10 chiffres.' using errcode = 'check_violation';
    end if;
    if coalesce(v_item ->> 'quantity', '') <> '' and (v_item ->> 'quantity') !~ '^[0-9]{1,12}([.,][0-9]{1,3})?$' then
      raise exception 'Quantité invalide.' using errcode = 'check_violation';
    end if;
    if coalesce(v_item ->> 'gross_weight', '') <> '' and (v_item ->> 'gross_weight') !~ '^[0-9]{1,12}([.,][0-9]{1,3})?$' then
      raise exception 'Poids invalide.' using errcode = 'check_violation';
    end if;
    if char_length(coalesce(v_item ->> 'unit', '')) > 20 or char_length(coalesce(v_item ->> 'marks', '')) > 200 then
      raise exception 'Unité ou marques trop longues.' using errcode = 'check_violation';
    end if;
  end loop;
end;
$$;
alter table public.origin_certificate_requests
  add constraint origin_certificate_requests_goods_size check (pg_column_size(goods) < 65536);

-- ===========================================================================
-- L4. Copie de l'entreprise avec les droits de l'agent
-- ===========================================================================
alter function private.company_snapshot(uuid) security invoker;
