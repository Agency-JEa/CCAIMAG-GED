-- Phase 6 : certificats d'origine.
--
-- Une demande de certificat est un document de la GED (type « Demande de certificat d'origine »,
-- classé en 310) enrichi d'une ligne origin_certificate_requests : droits, versions, historique et
-- circuit restent ceux de la GED et du moteur de la phase 5.
--
-- PROPOSITIONS À VALIDER (question 5 de la phase 0, aucune règle de délivrance inventée) :
--   - le circuit (instruction par le service des formalités, visa du chef de service, signature de
--     la Direction générale, remise au demandeur) ;
--   - la liste des pièces : de simples catégories pour ranger ce que le demandeur fournit, AUCUNE
--     n'est exigée par l'application tant que la Chambre ne l'a pas décidé ;
--   - les champs du certificat : ceux d'un certificat d'origine usuel, à ajuster au modèle officiel.
-- Le PDF du certificat attend le modèle officiel.

-- ===========================================================================
-- 1. Type de document et catégories de pièces
-- ===========================================================================
insert into public.document_types (code, label, category_id, default_confidentiality_rank, required_fields, description)
values ('demande_certificat_origine', 'Demande de certificat d''origine',
        (select id from public.document_categories where code = '310'), 1, '{company_id}',
        'Demande signée par l''entreprise exportatrice. Proposition à valider.');

create table public.certificate_piece_kinds (
  code text primary key check (code ~ '^[a-z_]{2,30}$'),
  label text not null check (char_length(trim(label)) between 2 and 120),
  position integer not null default 0,
  -- Aucune pièce n'est exigée tant que la Chambre ne l'a pas décidé.
  is_required boolean not null default false,
  is_active boolean not null default true,
  is_provisional boolean not null default true
);
insert into public.certificate_piece_kinds (code, label, position) values
  ('facture', 'Facture commerciale', 1),
  ('colisage', 'Liste de colisage', 2),
  ('transport', 'Document de transport', 3),
  ('origine', 'Justificatif d''origine des marchandises', 4),
  ('autre', 'Autre pièce', 9);
alter table public.certificate_piece_kinds enable row level security;
create policy certificate_piece_kinds_select on public.certificate_piece_kinds for select to authenticated
  using ((select private.is_active_user()));
create policy certificate_piece_kinds_write on public.certificate_piece_kinds for all to authenticated
  using ((select private.has_permission('admin.settings'))) with check ((select private.has_permission('admin.settings')));
grant select on public.certificate_piece_kinds to authenticated;
grant insert, update on public.certificate_piece_kinds to authenticated;

-- ===========================================================================
-- 2. Demandes
-- ===========================================================================
create table public.origin_certificate_requests (
  document_id uuid primary key references public.documents (id) on delete restrict,
  certificate_number text unique,
  company_id uuid not null references public.companies (id) on delete restrict,
  -- Entreprise telle qu'elle était au moment de la demande (fixé par la base).
  company_snapshot jsonb not null default '{}'::jsonb,
  exporter_name text not null check (char_length(trim(exporter_name)) between 2 and 300),
  exporter_address text check (char_length(exporter_address) <= 500),
  consignee_name text not null check (char_length(trim(consignee_name)) between 2 and 300),
  consignee_address text check (char_length(consignee_address) <= 500),
  origin_country text not null default 'Gabon' check (char_length(trim(origin_country)) between 2 and 100),
  destination_country text not null check (char_length(trim(destination_country)) between 2 and 100),
  transport_mode text check (transport_mode in ('sea', 'air', 'road', 'rail', 'multimodal', 'other')),
  transport_details text check (char_length(transport_details) <= 300),
  invoice_reference text check (char_length(invoice_reference) <= 100),
  invoice_date date check (invoice_date >= date '2000-01-01'),
  goods jsonb not null default '[]'::jsonb check (jsonb_typeof(goods) = 'array'),
  remarks text check (char_length(remarks) <= 2000),
  signed_by uuid references public.profiles (id),
  signed_at timestamptz,
  issued_on date,
  delivered_on date,
  delivered_to text check (char_length(delivered_to) <= 200),
  delivered_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index origin_certificate_requests_company_idx on public.origin_certificate_requests (company_id);

-- Instantané de l'entreprise (lecture du référentiel par la base, champs utiles au certificat).
create or replace function private.company_snapshot(p_company_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'consular_number', c.consular_number, 'legal_name', c.legal_name, 'trade_name', c.trade_name,
    'legal_form', lf.label, 'tax_id', c.tax_id, 'address', c.address, 'city', c.city,
    'legal_representative', c.legal_representative, 'status', c.status, 'taken_at', now()))
  from public.companies c
  left join public.ref_legal_forms lf on lf.code = c.legal_form_code
  where c.id = p_company_id;
$$;
revoke all on function private.company_snapshot(uuid) from public, anon, authenticated;

-- Marchandises : 1 à 50 lignes, chacune décrite ; code SH, quantités et poids contrôlés.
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
revoke all on function private.check_certificate_goods(jsonb) from public, anon;
grant execute on function private.check_certificate_goods(jsonb) to authenticated;

-- Colonnes système (numéro, instantané, signature, remise, auteur) : jamais fournies par un agent.
-- SECURITY INVOKER : current_user reste celui de l'appelant (le moteur, propriétaire, passe).
create or replace function private.prepare_certificate_request()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.check_certificate_goods(new.goods);
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.certificate_number := null;
      new.signed_by := null; new.signed_at := null; new.issued_on := null;
      new.delivered_on := null; new.delivered_to := null; new.delivered_by := null;
      new.created_by := (select auth.uid());
      new.created_at := now();
    else
      new.document_id := old.document_id;
      new.certificate_number := old.certificate_number;
      new.signed_by := old.signed_by; new.signed_at := old.signed_at; new.issued_on := old.issued_on;
      new.delivered_on := old.delivered_on; new.delivered_to := old.delivered_to; new.delivered_by := old.delivered_by;
      new.created_by := old.created_by;
      new.created_at := old.created_at;
      -- Un certificat délivré ne change plus.
      if old.certificate_number is not null and (to_jsonb(new) - 'company_snapshot') <> (to_jsonb(old) - 'company_snapshot') then
        raise exception 'Un certificat délivré ne se modifie plus.' using errcode = 'insufficient_privilege';
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' or new.company_id is distinct from old.company_id then
    new.company_snapshot := coalesce(private.company_snapshot(new.company_id), '{}'::jsonb);
  else
    new.company_snapshot := old.company_snapshot;
  end if;
  return new;
end;
$$;
revoke all on function private.prepare_certificate_request() from public, anon;
grant execute on function private.prepare_certificate_request() to authenticated;
grant execute on function private.company_snapshot(uuid) to authenticated;
create trigger origin_certificate_requests_prepare before insert or update on public.origin_certificate_requests
  for each row execute function private.prepare_certificate_request();

-- ===========================================================================
-- 3. Pièces : documents de la GED rattachés à une demande
-- ===========================================================================
create table public.origin_certificate_attachments (
  document_id uuid primary key references public.documents (id) on delete restrict,
  request_document_id uuid not null references public.origin_certificate_requests (document_id) on delete restrict,
  kind text not null references public.certificate_piece_kinds (code) on update cascade,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (document_id <> request_document_id)
);
create index origin_certificate_attachments_request_idx on public.origin_certificate_attachments (request_document_id);

-- Une demande se complète tant qu'elle est en brouillon chez son auteur, ou à l'étape qui modifie.
create or replace function private.can_complete_certificate(p_request_id uuid)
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
      and ((d.status = 'draft' and d.created_by = (select auth.uid()))
           or private.has_edit_task(d.id))
  );
$$;
revoke all on function private.can_complete_certificate(uuid) from public, anon;
grant execute on function private.can_complete_certificate(uuid) to authenticated;

-- ===========================================================================
-- 4. Journal et historique
-- ===========================================================================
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
  elsif tg_table_name in ('document_versions', 'mail_incoming', 'mail_outgoing', 'origin_certificate_requests') then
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
create trigger origin_certificate_requests_audit after insert or update or delete on public.origin_certificate_requests
  for each row execute function private.audit_document_row();
create trigger origin_certificate_attachments_audit after insert or update or delete on public.origin_certificate_attachments
  for each row execute function private.audit_document_row();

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
                or private.has_workflow_access(d.id))))
    )
    and (a.confidentiality_rank is null or private.cleared_for(a.confidentiality_rank))
    and (
      (a.resource_type in ('documents', 'mail_incoming', 'mail_outgoing', 'origin_certificate_requests')
       and a.resource_id = p_document_id::text)
      or (a.resource_type = 'document_versions'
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

-- ===========================================================================
-- 5. RLS
-- ===========================================================================
alter table public.origin_certificate_requests enable row level security;
alter table public.origin_certificate_attachments enable row level security;

-- Lecture : avec le document (la RLS des documents décide, habilitation comprise).
create policy origin_certificate_requests_select on public.origin_certificate_requests for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
-- Saisie : sur son propre brouillon, avec le droit d'instruire pour le service du document.
create policy origin_certificate_requests_insert on public.origin_certificate_requests for insert to authenticated
  with check (
    exists (select 1 from public.documents d
            where d.id = document_id and d.status = 'draft' and d.created_by = (select auth.uid())
              and private.has_permission_in('certificates.instruct', d.department_id))
    and private.holds_permission('companies.read')
  );
create policy origin_certificate_requests_update on public.origin_certificate_requests for update to authenticated
  using (private.can_complete_certificate(document_id))
  with check (private.holds_permission('companies.read'));

create policy origin_certificate_attachments_select on public.origin_certificate_attachments for select to authenticated
  using (exists (select 1 from public.documents d where d.id = request_document_id)
         and exists (select 1 from public.documents d where d.id = document_id));
create policy origin_certificate_attachments_insert on public.origin_certificate_attachments for insert to authenticated
  with check (
    private.can_complete_certificate(request_document_id)
    and exists (select 1 from public.documents d
                where d.id = document_id and d.created_by = (select auth.uid()) and d.status in ('draft', 'registered'))
  );
create policy origin_certificate_attachments_delete on public.origin_certificate_attachments for delete to authenticated
  using (private.can_complete_certificate(request_document_id));

grant select on public.origin_certificate_requests to authenticated;
grant insert (document_id, company_id, exporter_name, exporter_address, consignee_name, consignee_address,
              origin_country, destination_country, transport_mode, transport_details, invoice_reference,
              invoice_date, goods, remarks)
  on public.origin_certificate_requests to authenticated;
grant update (company_id, exporter_name, exporter_address, consignee_name, consignee_address,
              origin_country, destination_country, transport_mode, transport_details, invoice_reference,
              invoice_date, goods, remarks)
  on public.origin_certificate_requests to authenticated;
grant select, delete on public.origin_certificate_attachments to authenticated;
grant insert (document_id, request_document_id, kind) on public.origin_certificate_attachments to authenticated;

-- ===========================================================================
-- 6. Circuit (proposition à valider : question 5 de la phase 0)
-- ===========================================================================
alter table public.workflows drop constraint workflows_applies_to_check;
alter table public.workflows add constraint workflows_applies_to_check
  check (applies_to in ('mail_incoming', 'mail_outgoing', 'origin_certificate'));
alter table public.workflow_transitions drop constraint workflow_transitions_effect_check;
alter table public.workflow_transitions add constraint workflow_transitions_effect_check
  check (effect in ('sign', 'issue'));
alter table public.workflow_transitions drop constraint workflow_transitions_payload_kind_check;
alter table public.workflow_transitions add constraint workflow_transitions_payload_kind_check
  check (payload_kind in ('department', 'user', 'sending', 'delivery'));

do $$
declare
  w uuid; s_instr uuid; s_visa uuid; s_sign uuid; s_remise uuid;
begin
  insert into public.workflows (code, label, applies_to) values ('certificat_origine', 'Certificat d''origine', 'origin_certificate') returning id into w;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status, allows_edit, is_initial)
    values (w, 'instruction', 'Instruction de la demande', 1, 'pool', 'certificates.instruct', 1, 'in_progress', true, true) returning id into s_instr;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status)
    values (w, 'visa', 'Visa du chef de service', 2, 'pool', 'workflow.approve', 1, 'pending_validation') returning id into s_visa;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, pool_department_code, sla_days, document_status)
    values (w, 'signature', 'Signature de la Direction générale', 3, 'pool', 'workflow.approve', 'DG', 1, 'pending_validation') returning id into s_sign;
  insert into public.workflow_steps (workflow_id, code, label, position, assignee_kind, pool_permission, sla_days, document_status)
    values (w, 'remise', 'Remise au demandeur', 4, 'pool', 'certificates.instruct', 2, 'validated') returning id into s_remise;

  insert into public.workflow_transitions (workflow_id, from_step_id, action, label, to_step_id, outcome, required_permission, requires_comment, payload_kind, effect, tone, position) values
    (w, s_instr, 'submit', 'Soumettre au visa', s_visa, null, 'certificates.instruct', false, null, null, 'primary', 1),
    (w, s_instr, 'reject', 'Rejeter la demande', null, 'rejected', 'certificates.instruct', true, null, null, 'danger', 3),
    (w, s_visa, 'approve', 'Viser et transmettre pour signature', s_sign, null, 'workflow.approve', false, null, null, 'primary', 1),
    (w, s_visa, 'request_changes', 'Renvoyer à l''instruction', s_instr, null, null, true, null, null, 'secondary', 2),
    (w, s_visa, 'reject', 'Rejeter la demande', null, 'rejected', 'workflow.reject', true, null, null, 'danger', 3),
    (w, s_sign, 'approve', 'Signer et délivrer le certificat', s_remise, null, 'workflow.approve', false, null, 'issue', 'primary', 1),
    (w, s_sign, 'request_changes', 'Renvoyer à l''instruction', s_instr, null, null, true, null, null, 'secondary', 2),
    (w, s_sign, 'reject', 'Rejeter la demande', null, 'rejected', 'workflow.reject', true, null, null, 'danger', 3),
    (w, s_remise, 'record_delivery', 'Enregistrer la remise', null, 'completed', 'certificates.instruct', false, 'delivery', null, 'primary', 1);
end;
$$;

-- ===========================================================================
-- 7. Moteur : démarrage, libellés, notifications, boîte de tâches
-- ===========================================================================
create or replace function private.on_document_registered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reply uuid;
begin
  if exists (select 1 from public.mail_incoming where document_id = new.id) then
    update public.mail_incoming set reference = private.next_reference_at('CE', now()) where document_id = new.id;
    perform private.start_workflow(new.id, 'courrier_entrant');
  elsif exists (select 1 from public.mail_outgoing where document_id = new.id) then
    update public.mail_outgoing set reference = private.next_reference_at('CS', now())
      where document_id = new.id returning in_reply_to into v_reply;
    if v_reply is not null then
      insert into public.document_relations (from_document_id, to_document_id, relation, created_by)
      values (new.id, v_reply, 'reply_to', new.created_by)
      on conflict do nothing;
    end if;
    perform private.start_workflow(new.id, 'courrier_sortant');
  elsif exists (select 1 from public.origin_certificate_requests where document_id = new.id) then
    perform private.start_workflow(new.id, 'certificat_origine');
  end if;
  return null;
end;
$$;

create or replace function private.dossier_label(p_document_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(mi.reference, mo.reference, oc.certificate_number, d.registration_number, 'Dossier') || ' · ' || d.title
  from public.documents d
  left join public.mail_incoming mi on mi.document_id = d.id
  left join public.mail_outgoing mo on mo.document_id = d.id
  left join public.origin_certificate_requests oc on oc.document_id = d.id
  where d.id = p_document_id;
$$;

create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cleared boolean := true;
  v_ref text;
begin
  if p_document_id is not null then
    select p.clearance_rank >= d.confidentiality_rank,
           coalesce(mi.reference, mo.reference, oc.certificate_number, d.registration_number, 'sans numéro')
      into v_cleared, v_ref
    from public.documents d
    join public.profiles p on p.id = p_user
    left join public.mail_incoming mi on mi.document_id = d.id
    left join public.mail_outgoing mo on mo.document_id = d.id
    left join public.origin_certificate_requests oc on oc.document_id = d.id
    where d.id = p_document_id;
  end if;
  if not coalesce(v_cleared, false) then
    p_title := 'Dossier ' || coalesce(v_ref, 'sans numéro') || ' : mise à jour';
    p_body := null;
  end if;
  insert into public.notifications (user_id, kind, title, body, document_id)
  values (p_user, p_kind, left(p_title, 300), left(p_body, 1000), p_document_id);
end;
$$;

-- La boîte de tâches inclut les demandes de certificat (référence, entreprise).
create or replace function public.my_tasks()
returns table (
  task_id uuid, document_id uuid, reference text, registration_number text, title text, kind text,
  step_label text, priority text, confidentiality_rank smallint, due_at timestamptz, created_at timestamptz,
  assigned_to_me boolean, taken_by_name text, department_name text, correspondent text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, d.id, coalesce(mi.reference, mo.reference, oc.certificate_number), d.registration_number, d.title,
         w.applies_to, s.label, mi.priority, d.confidentiality_rank, t.due_at, t.created_at,
         (t.assigned_user_id = (select auth.uid()) or t.taken_by = (select auth.uid())),
         tp.full_name, dep.name, coalesce(mi.sender_name, mo.recipient_name, oc.company_snapshot ->> 'legal_name')
  from public.workflow_tasks t
  join public.workflow_instances i on i.id = t.instance_id
  join public.workflows w on w.id = i.workflow_id
  join public.workflow_steps s on s.id = t.step_id
  join public.documents d on d.id = i.document_id
  join public.departments dep on dep.id = i.department_id
  left join public.mail_incoming mi on mi.document_id = d.id
  left join public.mail_outgoing mo on mo.document_id = d.id
  left join public.origin_certificate_requests oc on oc.document_id = d.id
  left join public.profiles tp on tp.id = t.taken_by
  where t.status = 'open' and private.my_task(t.id)
  order by (mi.priority = 'urgent') desc nulls last, t.due_at nulls last;
$$;

-- Porte d'entrée unique (phase 5), avec la remise et la délivrance du certificat.
create or replace function public.workflow_perform(p_task_id uuid, p_action text, p_comment text default null, p_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_task public.workflow_tasks%rowtype;
  v_instance public.workflow_instances%rowtype;
  v_step public.workflow_steps%rowtype;
  v_transition public.workflow_transitions%rowtype;
  v_document public.documents%rowtype;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  v_department uuid;
  v_user uuid;
  v_sent_on date;
  v_channel text;
  v_delivered_on date;
  v_delivered_to text;
  v_logged jsonb := '{}'::jsonb;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'Session requise.' using errcode = 'insufficient_privilege';
  end if;
  if char_length(v_comment) > 4000 then
    raise exception 'Commentaire trop long (4 000 caractères au plus).' using errcode = 'check_violation';
  end if;

  select * into v_task from public.workflow_tasks where id = p_task_id for update;
  if not found or not private.my_task(p_task_id) then
    raise exception 'Cette tâche n''est pas à vous ou n''est plus ouverte.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_instance from public.workflow_instances where id = v_task.instance_id for update;
  select * into v_step from public.workflow_steps where id = v_task.step_id;
  select * into v_document from public.documents where id = v_instance.document_id;

  -- Gestes sans changement d'étape.
  if p_action = 'take' then
    if v_task.taken_by is not null then
      raise exception 'Tâche déjà prise en charge.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_tasks set taken_by = v_uid, taken_at = now() where id = p_task_id;
    perform private.log_workflow_action(v_instance.id, p_task_id, 'take', v_uid, null, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  elsif p_action = 'release' then
    if v_task.taken_by is distinct from v_uid or v_task.assigned_user_id is not null then
      raise exception 'Rien à libérer.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_tasks set taken_by = null, taken_at = null where id = p_task_id;
    perform private.log_workflow_action(v_instance.id, p_task_id, 'release', v_uid, null, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  elsif p_action in ('comment', 'instruct') then
    if v_comment is null then
      raise exception 'Écrivez le texte de l''annotation.' using errcode = 'not_null_violation';
    end if;
    if p_action = 'instruct' and not private.has_permission_in('workflow.instruct', v_instance.department_id) then
      raise exception 'Vous ne pouvez pas donner d''instruction.' using errcode = 'insufficient_privilege';
    end if;
    perform private.log_workflow_action(v_instance.id, p_task_id, p_action, v_uid, v_comment, v_step.id, v_step.id, '{}');
    return jsonb_build_object('status', 'running');
  end if;

  select * into v_transition from public.workflow_transitions where from_step_id = v_step.id and action = p_action;
  if not found then
    raise exception 'Action impossible à cette étape.' using errcode = 'invalid_parameter_value';
  end if;
  if v_transition.required_permission is not null
     and not private.has_permission_in(v_transition.required_permission, v_instance.department_id) then
    raise exception 'Vous n''avez pas le droit de faire cette action.' using errcode = 'insufficient_privilege';
  end if;
  if v_transition.requires_comment and v_comment is null then
    raise exception 'Un motif est obligatoire pour cette action.' using errcode = 'not_null_violation';
  end if;

  if v_transition.payload_kind = 'department' then
    begin
      v_department := (v_payload ->> 'department_id')::uuid;
    exception when others then
      v_department := null;
    end;
    if v_department is null or not exists (select 1 from public.departments where id = v_department and is_active) then
      raise exception 'Choisissez le service.' using errcode = 'invalid_parameter_value';
    end if;
    update public.workflow_instances set department_id = v_department where id = v_instance.id;
    update public.documents set department_id = v_department where id = v_document.id;
    v_instance.department_id := v_department;
    v_logged := jsonb_build_object('department', (select name from public.departments where id = v_department));
  elsif v_transition.payload_kind = 'user' then
    begin
      v_user := (v_payload ->> 'user_id')::uuid;
    exception when others then
      v_user := null;
    end;
    if v_user is null then
      raise exception 'Choisissez l''agent.' using errcode = 'invalid_parameter_value';
    end if;
    v_logged := jsonb_build_object('user', (select full_name from public.profiles where id = v_user));
  elsif v_transition.payload_kind = 'sending' then
    begin
      v_sent_on := (v_payload ->> 'sent_on')::date;
    exception when others then
      v_sent_on := null;
    end;
    v_channel := v_payload ->> 'channel';
    if v_sent_on is null or v_sent_on > (now() at time zone 'Africa/Libreville')::date + 1 or v_sent_on < date '2000-01-01' then
      raise exception 'Indiquez la date d''envoi.' using errcode = 'invalid_parameter_value';
    end if;
    if v_channel is null or v_channel not in ('post', 'hand', 'email', 'courier', 'other') then
      raise exception 'Indiquez le mode d''envoi.' using errcode = 'invalid_parameter_value';
    end if;
    update public.mail_outgoing set sent_on = v_sent_on, sent_channel = v_channel, sent_by = v_uid where document_id = v_document.id;
    v_logged := jsonb_build_object('sent_on', v_sent_on, 'channel', v_channel);
  elsif v_transition.payload_kind = 'delivery' then
    begin
      v_delivered_on := (v_payload ->> 'delivered_on')::date;
    exception when others then
      v_delivered_on := null;
    end;
    v_delivered_to := nullif(trim(coalesce(v_payload ->> 'delivered_to', '')), '');
    if v_delivered_on is null or v_delivered_on > (now() at time zone 'Africa/Libreville')::date + 1 or v_delivered_on < date '2000-01-01' then
      raise exception 'Indiquez la date de remise.' using errcode = 'invalid_parameter_value';
    end if;
    if v_delivered_to is null or char_length(v_delivered_to) > 200 then
      raise exception 'Indiquez à qui le certificat a été remis.' using errcode = 'invalid_parameter_value';
    end if;
    update public.origin_certificate_requests
      set delivered_on = v_delivered_on, delivered_to = v_delivered_to, delivered_by = v_uid
      where document_id = v_document.id;
    v_logged := jsonb_build_object('delivered_on', v_delivered_on, 'delivered_to', v_delivered_to);
  end if;
  if p_action = 'process_self' then
    v_user := v_uid;
  end if;

  if v_transition.effect = 'sign' then
    update public.mail_outgoing set signed_by = v_uid, signed_at = now() where document_id = v_document.id;
  elsif v_transition.effect = 'issue' then
    -- Signature du certificat : numéro CO attribué par la base, une seule fois.
    update public.origin_certificate_requests
      set certificate_number = coalesce(certificate_number, private.next_reference_at('CO', now())),
          signed_by = v_uid, signed_at = now(),
          issued_on = (now() at time zone 'Africa/Libreville')::date
      where document_id = v_document.id
      returning jsonb_build_object('certificate_number', certificate_number) into v_logged;
  end if;

  update public.workflow_tasks
    set status = 'done', completed_at = now(), completed_by = v_uid,
        taken_by = coalesce(taken_by, v_uid), taken_at = coalesce(taken_at, now())
    where id = p_task_id;
  perform private.log_workflow_action(v_instance.id, p_task_id, p_action, v_uid, v_comment, v_step.id, v_transition.to_step_id, v_logged);

  if v_transition.to_step_id is not null then
    v_next := private.create_task(v_instance.id, v_transition.to_step_id, v_user);
    -- Retour en arrière : la personne qui reprend le dossier voit le motif dans sa notification.
    if p_action in ('return', 'request_changes') then
      update public.notifications set kind = 'returned', body = left('Motif : ' || v_comment, 1000)
        where id in (select n.id from public.notifications n
                     where n.document_id = v_document.id and n.kind = 'task' and n.created_at = now());
    end if;
    return jsonb_build_object('status', 'running', 'task_id', v_next);
  end if;

  update public.workflow_instances
    set status = v_transition.outcome, completed_at = now(), current_step_id = null
    where id = v_instance.id;
  update public.documents set status = 'closed' where id = v_document.id;
  if v_instance.initiator_id <> v_uid then
    perform private.notify(v_instance.initiator_id,
      case v_transition.outcome when 'rejected' then 'rejected' else 'completed' end,
      case v_transition.outcome when 'rejected' then 'Refusé : ' else 'Terminé : ' end || private.dossier_label(v_document.id),
      v_comment, v_document.id);
  end if;
  return jsonb_build_object('status', v_transition.outcome);
end;
$$;
revoke all on function public.workflow_perform(uuid, text, text, jsonb) from public, anon;
grant execute on function public.workflow_perform(uuid, text, text, jsonb) to authenticated;

-- ===========================================================================
-- 8. Recherche des demandes (SECURITY INVOKER : la RLS des documents décide)
-- ===========================================================================
create or replace function public.search_certificates(
  p_query text default null,
  p_state text default null,
  p_company_id uuid default null,
  p_limit integer default 25,
  p_offset integer default 0)
returns table (
  document_id uuid, certificate_number text, registration_number text, title text, company_name text,
  consular_number text, destination_country text, request_date date, issued_on date, delivered_on date,
  document_status text, instance_status text, step_label text, holder text, due_at timestamptz,
  overdue boolean, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with base as (
    select d.id, oc.certificate_number, d.registration_number, d.title,
           oc.company_snapshot ->> 'legal_name' as company_name, oc.company_snapshot ->> 'consular_number' as consular_number,
           oc.destination_country, coalesce((d.registered_at at time zone 'Africa/Libreville')::date, (oc.created_at at time zone 'Africa/Libreville')::date) as request_date,
           oc.issued_on, oc.delivered_on, d.status as document_status, i.status as instance_status, s.label as step_label,
           coalesce(up.full_name, tp.full_name, dep.name) as holder, t.due_at,
           coalesce(t.due_at < now(), false) as overdue, oc.company_id, d.registered_at, d.search_text,
           coalesce(oc.consignee_name, '') as consignee_name
    from public.origin_certificate_requests oc
    join public.documents d on d.id = oc.document_id
    left join public.workflow_instances i on i.document_id = d.id and i.id = (
      select i2.id from public.workflow_instances i2 where i2.document_id = d.id order by i2.started_at desc limit 1)
    left join public.workflow_steps s on s.id = i.current_step_id
    left join public.workflow_tasks t on t.instance_id = i.id and t.status = 'open'
    left join public.profiles up on up.id = t.assigned_user_id
    left join public.profiles tp on tp.id = t.taken_by
    left join public.departments dep on dep.id = t.assigned_department_id
    where d.status <> 'cancelled'
  ), filtered as (
    select * from base b
    where (p_query is null or not exists (
             select 1 from regexp_split_to_table(private.normalize_search(p_query), '\s+') w
             where w <> '' and position(w in private.normalize_search(b.certificate_number, b.company_name, b.consular_number,
                                                                      b.destination_country, b.consignee_name)
                                       || ' ' || coalesce(b.search_text, '')) = 0))
      and (p_company_id is null or b.company_id = p_company_id)
      and (p_state is null
           or (p_state = 'running' and b.instance_status = 'running')
           or (p_state = 'overdue' and b.instance_status = 'running' and b.overdue)
           or (p_state = 'issued' and b.instance_status = 'completed')
           or (p_state = 'rejected' and b.instance_status = 'rejected')
           or (p_state = 'draft' and b.document_status = 'draft'))
  )
  select f.id, f.certificate_number, f.registration_number, f.title, f.company_name, f.consular_number,
         f.destination_country, f.request_date, f.issued_on, f.delivered_on, f.document_status, f.instance_status,
         f.step_label, f.holder, f.due_at, f.overdue, count(*) over ()
  from filtered f
  order by (f.instance_status = 'running' and f.overdue) desc, f.request_date desc nulls last, f.registered_at desc nulls last
  limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.search_certificates(text, text, uuid, integer, integer) from public, anon;
grant execute on function public.search_certificates(text, text, uuid, integer, integer) to authenticated;
