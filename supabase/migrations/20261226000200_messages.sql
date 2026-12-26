-- Messages aux entreprises : envois groupés ciblés par e-mail, et messages individuels
-- (WhatsApp ou e-mail) préparés depuis la plateforme.

insert into public.permissions (code, module, description) values
  ('companies.message', 'companies', 'Écrire aux entreprises : envois groupés et messages individuels');
insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, 'all' from public.roles r, public.permissions p
where r.code in ('gestion_adhesions', 'responsable_consulaire') and p.code = 'companies.message';

-- ---------------------------------------------------------------------------
-- 1. Messages individuels : la plateforme prépare, l'agent envoie depuis WhatsApp ou sa messagerie
-- ---------------------------------------------------------------------------

create table public.company_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'email')),
  recipient text not null check (length(recipient) between 3 and 254),
  subject text check (length(subject) <= 200),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index company_messages_company_idx on public.company_messages (company_id, created_at desc);
create index company_messages_date_idx on public.company_messages (created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Envois groupés
-- ---------------------------------------------------------------------------

create table public.mailings (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(trim(subject)) between 3 and 200),
  body text not null check (length(trim(body)) between 10 and 20000),
  filters jsonb not null default '{}' check (jsonb_typeof(filters) = 'object'),
  -- Démonstration : aucun e-mail réel.
  is_simulated boolean not null default false,
  recipient_count integer not null default 0,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.mailing_recipients (
  id bigint generated always as identity primary key,
  mailing_id uuid not null references public.mailings (id) on delete cascade,
  company_id uuid references public.companies (id) on delete set null,
  legal_name text not null,
  representative text,
  email extensions.citext not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  error text check (length(error) <= 500),
  attempted_at timestamptz,
  processed_at timestamptz,
  unique (mailing_id, email)
);
create index mailing_recipients_pending_idx on public.mailing_recipients (mailing_id, status, id);
create index mailing_recipients_company_idx on public.mailing_recipients (company_id);

create trigger mailings_audit after insert or update or delete on public.mailings
  for each row execute function private.audit_row();

-- Entreprises visées. Jamais de fiche radiée ou suspendue. SECURITY INVOKER : la RLS s'applique.
create or replace function private.mailing_target(p_filters jsonb)
returns setof public.company_followup
language sql
stable
security invoker
set search_path = ''
as $$
  select f.id, f.consular_number, f.legal_name, f.sector_code, f.category_code, f.province_code, f.city, f.phone, f.whatsapp, f.email,
    f.legal_representative,
    -- Une adresse désinscrite l'est pour toutes les fiches qui la partagent.
    f.mailing_opt_out or coalesce(lower(f.email::text) in (select lower(o.email::text) from public.companies o where o.mailing_opt_out and o.email is not null), false),
    f.status, f.search_text, f.last_paid_year, f.missing
  from public.company_followup f
  where f.status = 'active'
    and (coalesce(p_filters ->> 'sector', '') = '' or f.sector_code = p_filters ->> 'sector')
    and (coalesce(p_filters ->> 'category', '') = '' or f.category_code = p_filters ->> 'category')
    and (coalesce(p_filters ->> 'province', '') = '' or f.province_code = p_filters ->> 'province')
    and case p_filters ->> 'dues'
      when 'late' then coalesce(f.last_paid_year, 0) < extract(year from now() at time zone 'Africa/Libreville')
      when 'paid' then f.last_paid_year >= extract(year from now() at time zone 'Africa/Libreville')
      else true end;
$$;
revoke all on function private.mailing_target(jsonb) from public, anon;
grant execute on function private.mailing_target(jsonb) to authenticated;

create or replace function public.mailing_audience(p_filters jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'targeted', count(*),
    'reachable', count(distinct t.email) filter (where not t.mailing_opt_out),
    'without_email', count(*) filter (where t.email is null and not t.mailing_opt_out),
    'opted_out', count(*) filter (where t.mailing_opt_out))
  from private.mailing_target(p_filters) t
  where private.holds_permission('companies.message');
$$;

-- Crée l'envoi et fige la liste des destinataires : une adresse ne reçoit le message qu'une fois.
create or replace function public.create_mailing(p_subject text, p_body text, p_filters jsonb, p_simulated boolean)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer;
begin
  if not private.holds_permission('companies.message') then
    raise exception 'Droit d''écrire aux entreprises requis.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.mailings (subject, body, filters, is_simulated)
  values (trim(p_subject), trim(p_body), p_filters, p_simulated) returning id into v_id;

  insert into public.mailing_recipients (mailing_id, company_id, legal_name, representative, email)
  select distinct on (t.email) v_id, t.id, t.legal_name, t.legal_representative, t.email
  from private.mailing_target(p_filters) t
  where t.email is not null and not t.mailing_opt_out
  order by t.email, t.legal_name;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Aucune entreprise joignable avec ces critères.' using errcode = 'invalid_parameter_value';
  end if;
  update public.mailings set recipient_count = v_count where id = v_id;
  return v_id;
end;
$$;
-- Même par l'API, un destinataire doit faire partie des entreprises visées et ne pas être désinscrit.
create or replace function private.check_mailing_recipients()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  m record;
begin
  for m in select x.id, x.filters from public.mailings x where x.id in (select n.mailing_id from new_rows n) loop
    if exists (
      select 1 from new_rows n
      left join private.mailing_target(m.filters) t
        on t.id = n.company_id and t.email = n.email and not t.mailing_opt_out
        and t.legal_name = n.legal_name and t.legal_representative is not distinct from n.representative
      where n.mailing_id = m.id and t.id is null) then
      raise exception 'Destinataire hors de la cible.' using errcode = 'insufficient_privilege';
    end if;
  end loop;
  return null;
end;
$$;
create trigger mailing_recipients_check after insert on public.mailing_recipients
  referencing new table as new_rows for each statement execute function private.check_mailing_recipients();

-- La liste se ferme avec son nombre exact, une fois ; un envoi se termine quand tout est traité.
create or replace function private.guard_mailing()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.recipient_count is distinct from old.recipient_count and (old.recipient_count <> 0
     or new.recipient_count <> (select count(*) from public.mailing_recipients r where r.mailing_id = new.id)) then
    raise exception 'La liste des destinataires est figée.' using errcode = 'insufficient_privilege';
  end if;
  if new.finished_at is not null and old.finished_at is null
     and exists (select 1 from public.mailing_recipients r where r.mailing_id = new.id and r.status = 'pending') then
    raise exception 'Des destinataires sont encore en attente.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger mailings_guard before update on public.mailings for each row execute function private.guard_mailing();

-- Trace d'un message individuel : le destinataire est bien celui de la fiche.
create or replace function private.check_company_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.companies c where c.id = new.company_id and case new.channel
      when 'email' then c.email = new.recipient
      -- Même lecture que l'application : numéro du Gabon, ou indicatif étranger écrit en toutes lettres.
      else exists (
        select 1 from regexp_split_to_table(coalesce(c.whatsapp, '') || '/' || coalesce(c.phone, ''), '[/;,]| ou ') part,
          lateral (select regexp_replace(regexp_replace(part, '[^0-9]', '', 'g'), '^00', '') as d) n
        where n.d <> '' and new.recipient = case
          when n.d like '241%' then '241' || regexp_replace(substr(n.d, 4), '^0', '')
          when trim(part) ~ '^(\+|00)' then n.d
          else '241' || regexp_replace(n.d, '^0', '') end)
    end) then
    raise exception 'Ce destinataire n''est pas celui de la fiche.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;create trigger company_messages_check before insert on public.company_messages for each row execute function private.check_company_message();
revoke all on function private.check_mailing_recipients(), private.guard_mailing(), private.check_company_message() from public, anon, authenticated;

-- Heure de tentative : posée une fois, elle protège d'un second envoi et ne s'efface pas.
create or replace function private.keep_attempt_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.attempted_at := coalesce(old.attempted_at, new.attempted_at);
  return new;
end;
$$;
create trigger mailing_recipients_keep_attempt before update on public.mailing_recipients
  for each row execute function private.keep_attempt_time();
revoke all on function private.keep_attempt_time() from public, anon, authenticated;

revoke all on function public.mailing_audience(jsonb) from public, anon;
revoke all on function public.create_mailing(text, text, jsonb, boolean) from public, anon;
grant execute on function public.mailing_audience(jsonb) to authenticated;
grant execute on function public.create_mailing(text, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Droits
-- ---------------------------------------------------------------------------

alter table public.company_messages enable row level security;
alter table public.mailings enable row level security;
alter table public.mailing_recipients enable row level security;
revoke all on public.company_messages, public.mailings, public.mailing_recipients from anon, authenticated;
grant select on public.company_messages, public.mailings, public.mailing_recipients to authenticated;
grant insert (company_id, channel, recipient, subject, body) on public.company_messages to authenticated;
grant insert (subject, body, filters, is_simulated) on public.mailings to authenticated;
grant update (recipient_count, finished_at) on public.mailings to authenticated;
grant insert (mailing_id, company_id, legal_name, representative, email) on public.mailing_recipients to authenticated;
grant update (status, error, attempted_at, processed_at) on public.mailing_recipients to authenticated;

create policy company_messages_read on public.company_messages for select to authenticated
  using (private.holds_permission('companies.message'));
create policy company_messages_insert on public.company_messages for insert to authenticated
  with check (private.holds_permission('companies.message') and created_by = (select auth.uid()));
create policy mailings_read on public.mailings for select to authenticated
  using (private.holds_permission('companies.message'));
create policy mailings_insert on public.mailings for insert to authenticated
  with check (private.holds_permission('companies.message') and created_by = (select auth.uid()));
-- Seul l'auteur fait avancer son envoi, tant qu'il n'est pas terminé.
create policy mailings_update on public.mailings for update to authenticated
  using (private.holds_permission('companies.message') and created_by = (select auth.uid()) and finished_at is null)
  with check (private.holds_permission('companies.message') and created_by = (select auth.uid()));
create policy mailing_recipients_read on public.mailing_recipients for select to authenticated
  using (private.holds_permission('companies.message'));
create policy mailing_recipients_insert on public.mailing_recipients for insert to authenticated
  with check (exists (select 1 from public.mailings m where m.id = mailing_id and m.created_by = (select auth.uid())
    and m.finished_at is null and m.recipient_count = 0));
create policy mailing_recipients_update on public.mailing_recipients for update to authenticated
  using (status = 'pending' and exists (select 1 from public.mailings m where m.id = mailing_id and m.created_by = (select auth.uid()) and m.finished_at is null))
  with check (exists (select 1 from public.mailings m where m.id = mailing_id and m.created_by = (select auth.uid())));
