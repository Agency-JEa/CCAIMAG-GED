-- Phase 2 : modèle de sécurité.
--   1. Niveaux de confidentialité (référentiel des habilitations)
--   2. Paramètres généraux
--   3. Journal d'audit inaltérable (append-only) et déclencheurs génériques
--   4. Journalisation des connexions et changements de mot de passe
--   5. Droits appliqués par service (portées own / department / all) et habilitation
--   6. Numérotation administrative sans collision
--   7. Double authentification exigée par la base pour les agents qui l'ont activée
-- Les valeurs marquées « provisoire » attendent une décision de la Chambre (docs/00, section 12).

-- ---------------------------------------------------------------------------
-- 1. Niveaux de confidentialité
-- ---------------------------------------------------------------------------

create table public.confidentiality_levels (
  rank smallint primary key check (rank between 1 and 9),
  code text not null unique check (code ~ '^[a-z_]{2,32}$'),
  label text not null check (char_length(label) between 2 and 60),
  description text,
  is_provisional boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

comment on table public.confidentiality_levels is
  'Niveaux de confidentialité. Un agent voit un contenu seulement si son habilitation (profiles.clearance_rank) est au moins égale au rang du contenu.';

create trigger confidentiality_levels_updated_at
  before update on public.confidentiality_levels
  for each row execute function private.set_updated_at();

-- Proposition non validée (question 6 de la phase 0).
insert into public.confidentiality_levels (rank, code, label, description) values
  (1, 'interne', 'Interne', 'Tout agent de la Chambre.'),
  (2, 'restreint', 'Restreint', 'Agents habilités du service concerné.'),
  (3, 'confidentiel', 'Confidentiel', 'Responsables habilités.'),
  (4, 'secret', 'Secret', 'Direction générale uniquement.');

-- L'habilitation d'un agent doit correspondre à un niveau existant.
alter table public.profiles
  add constraint profiles_clearance_rank_fkey
  foreign key (clearance_rank) references public.confidentiality_levels (rank) on update restrict;

-- ---------------------------------------------------------------------------
-- 2. Paramètres généraux
-- ---------------------------------------------------------------------------

create table public.app_settings (
  key text primary key check (key ~ '^[a-z_]+(\.[a-z_]+)*$'),
  value jsonb not null,
  description text,
  is_provisional boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create trigger app_settings_updated_at
  before update on public.app_settings
  for each row execute function private.set_updated_at();

insert into public.app_settings (key, value, description, is_provisional) values
  ('organisation.nom', '"Chambre de Commerce, d''Agriculture, d''Industrie, des Mines et de l''Artisanat du Gabon"', 'Nom officiel', false),
  ('organisation.sigle', '"CCAIMAG"', 'Sigle', false),
  ('organisation.fuseau_horaire', '"Africa/Libreville"', 'Fuseau horaire des dates affichées et des numéros', false),
  ('securite.mfa_obligatoire_roles', '[]', 'Rôles pour lesquels la double authentification sera exigée (décision attendue)', true);

-- ---------------------------------------------------------------------------
-- 3. Journal d'audit
-- ---------------------------------------------------------------------------

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null check (char_length(action) between 3 and 80),
  resource_type text,
  resource_id text,
  before jsonb,
  after jsonb,
  context jsonb not null default '{}'::jsonb
);

comment on table public.audit_logs is
  'Journal d''audit. Lignes ajoutées uniquement par les fonctions du schéma private ou le serveur ; jamais modifiées ni supprimées.';

create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);
create index audit_logs_resource_idx on public.audit_logs (resource_type, resource_id);

-- Inaltérable, même pour le propriétaire de la table : toute modification est refusée.
create or replace function private.forbid_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Le journal d''audit ne peut être ni modifié ni supprimé.'
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function private.forbid_audit_change();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.forbid_audit_change();

-- Adresse IP et navigateur de la requête API en cours, si elle existe.
create or replace function private.request_context()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    -- Dernière valeur : celle ajoutée par le proxy local (les premières viennent du client).
    'ip', left(nullif(trim(reverse(split_part(reverse(coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', '')), ',', 1))), ''), 64),
    'user_agent', left(nullif(current_setting('request.headers', true), '')::jsonb ->> 'user-agent', 300)
  ));
$$;

-- Écriture d'une entrée. SECURITY DEFINER : personne n'a le droit INSERT sur audit_logs ;
-- seules les fonctions internes écrivent. L'acteur est toujours auth.uid() (ou celui fourni par
-- un déclencheur du service Auth), jamais une valeur libre venant du client.
create or replace function private.write_audit(
  p_action text,
  p_resource_type text,
  p_resource_id text,
  p_before jsonb,
  p_after jsonb,
  p_actor uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, before, after, context)
  values (
    coalesce(p_actor, (select auth.uid())),
    p_action, p_resource_type, p_resource_id, p_before, p_after,
    private.request_context()
  );
end;
$$;

revoke all on function private.write_audit(text, text, text, jsonb, jsonb, uuid) from public, anon, authenticated;

-- Déclencheur générique : enregistre l'avant / après de chaque modification.
-- Ignore les mises à jour qui ne touchent que des colonnes techniques.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_noise text[] := array['updated_at', 'updated_by', 'last_sign_in_at'];
  v_id text;
begin
  if tg_op = 'UPDATE' and (v_old - v_noise) = (v_new - v_noise) then
    return null;
  end if;

  v_id := coalesce(v_new, v_old) ->> 'id';
  if v_id is null then
    -- Clés composées (rattachements, matrice des rôles)
    v_id := concat_ws(':',
      coalesce(v_new, v_old) ->> 'user_id',
      coalesce(v_new, v_old) ->> 'role_id',
      coalesce(v_new, v_old) ->> 'department_id',
      coalesce(v_new, v_old) ->> 'permission_id',
      coalesce(v_new, v_old) ->> 'key',
      coalesce(v_new, v_old) ->> 'code',
      coalesce(v_new, v_old) ->> 'rank');
  end if;

  perform private.write_audit(
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    v_id,
    v_old,
    v_new
  );
  return null;
end;
$$;

revoke all on function private.audit_row() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'departments', 'department_members', 'roles', 'role_permissions',
    'user_roles', 'confidentiality_levels', 'app_settings'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function private.audit_row()',
      t || '_audit', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Connexions et mots de passe (déclencheurs sur auth.users, côté serveur Auth)
-- ---------------------------------------------------------------------------

create or replace function private.sync_last_sign_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.profiles set last_sign_in_at = new.last_sign_in_at where id = new.id;
    perform private.write_audit('auth.sign_in', 'user', new.id::text, null, null, new.id);
  end if;
  return new;
end;
$$;

revoke all on function private.sync_last_sign_in() from public, anon, authenticated;

create or replace function private.audit_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    -- Jamais le mot de passe ni son empreinte : seulement le fait.
    perform private.write_audit('auth.password_changed', 'user', new.id::text, null, null, new.id);
  end if;
  return new;
end;
$$;

revoke all on function private.audit_password_change() from public, anon, authenticated;

create trigger on_auth_user_password_changed
  after update of encrypted_password on auth.users
  for each row execute function private.audit_password_change();

-- Défini ici car les fonctions de droits ci-dessous l'utilisent (détails en section 7).
create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    );
$$;

revoke all on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Droits par service et habilitation
-- ---------------------------------------------------------------------------
-- Règle (docs/permissions.md) : permission ET portée ET habilitation.
--   portée all        sur une attribution globale       -> tous les services
--   portée department sur une attribution globale       -> les services dont l'agent est membre
--   attribution limitée à un service (all ou department) -> ce service seulement
--   portée own                                          -> seulement ce dont l'agent est le responsable
-- Mêmes garde-fous que les fonctions de la phase 1 : schéma non exposé, search_path vide,
-- uniquement pour auth.uid().

create or replace function private.has_permission_in(p_code text, p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_department_id is not null and private.mfa_satisfied() and exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions pe on pe.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and pr.is_active
      and pe.code = p_code
      and (ur.expires_at is null or ur.expires_at > now())
      and (
        (ur.department_id is null and rp.scope = 'all')
        or (ur.department_id = p_department_id and rp.scope in ('all', 'department'))
        or (ur.department_id is null and rp.scope = 'department' and exists (
              select 1 from public.department_members dm
              where dm.user_id = ur.user_id and dm.department_id = p_department_id))
      )
  );
$$;

-- Pour une ressource précise : son service et son responsable (créateur, agent affecté…).
create or replace function private.can_on(p_code text, p_department_id uuid, p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission_in(p_code, p_department_id)
    or (
      p_owner_id is not null
      and p_owner_id = (select auth.uid())
      and private.mfa_satisfied()
      and exists (
        select 1
        from public.user_roles ur
        join public.role_permissions rp on rp.role_id = ur.role_id
        join public.permissions pe on pe.id = rp.permission_id
        join public.profiles pr on pr.id = ur.user_id
        where ur.user_id = (select auth.uid())
          and pr.is_active
          and pe.code = p_code
          and (ur.expires_at is null or ur.expires_at > now())
      )
    );
$$;

-- Habilitation de l'agent connecté (0 si inactif ou inconnu).
create or replace function private.my_clearance()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.clearance_rank from public.profiles p
     where p.id = (select auth.uid()) and p.is_active and private.mfa_satisfied()),
    0
  )::smallint;
$$;

-- Plafond de confidentialité : s'applique en plus de toute permission, jamais à sa place.
create or replace function private.cleared_for(p_rank smallint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_rank is not null and private.my_clearance() >= p_rank;
$$;

revoke all on function private.has_permission_in(text, uuid) from public, anon;
revoke all on function private.can_on(text, uuid, uuid) from public, anon;
revoke all on function private.my_clearance() from public, anon;
revoke all on function private.cleared_for(smallint) from public, anon;
grant execute on function private.has_permission_in(text, uuid) to authenticated;
grant execute on function private.can_on(text, uuid, uuid) to authenticated;
grant execute on function private.my_clearance() to authenticated;
grant execute on function private.cleared_for(smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Numérotation administrative
-- ---------------------------------------------------------------------------
-- Format : PRÉFIXE-ANNÉE-NNNNNN (ex. CE-2027-000154). Séries et remise à zéro annuelle
-- provisoires (question 2 de la phase 0), modifiables dans numbering_series.
-- Un numéro n'est attribué qu'à l'enregistrement définitif, dans la même transaction :
-- si la transaction échoue, le compteur revient en arrière (pas de trou).

create table public.numbering_series (
  code text primary key check (code ~ '^[A-Z]{2,6}$'),
  label text not null check (char_length(label) between 2 and 80),
  prefix text not null check (prefix ~ '^[A-Z0-9]{1,12}$'),
  padding smallint not null default 6 check (padding between 3 and 10),
  yearly_reset boolean not null default true,
  is_active boolean not null default true,
  is_provisional boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create trigger numbering_series_updated_at
  before update on public.numbering_series
  for each row execute function private.set_updated_at();

create trigger numbering_series_audit
  after insert or update or delete on public.numbering_series
  for each row execute function private.audit_row();

insert into public.numbering_series (code, label, prefix) values
  ('CE', 'Courrier entrant', 'CE'),
  ('CS', 'Courrier sortant', 'CS'),
  ('CO', 'Certificat d''origine', 'CO'),
  ('DOC', 'Document', 'CCAIMAG');

-- Compteurs : schéma interne, aucun accès direct.
create table private.numbering_counters (
  series_code text not null references public.numbering_series (code) on update cascade,
  year smallint not null,
  last_value bigint not null default 0 check (last_value >= 0),
  primary key (series_code, year)
);

revoke all on private.numbering_counters from public, anon, authenticated;

-- SECURITY DEFINER : les compteurs ne sont accessibles à personne directement.
-- Appelée par les fonctions métier des phases suivantes, jamais exposée par l'API
-- (schéma private absent de api.schemas). Réservée aux agents actifs.
-- Cœur de la numérotation, date fournie : réservé aux fonctions internes et aux tests.
create or replace function private.next_reference_at(p_series text, p_at timestamptz)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_series public.numbering_series%rowtype;
  v_year smallint;
  v_value bigint;
begin
  select * into v_series from public.numbering_series where code = p_series and is_active;
  if not found then
    raise exception 'Série de numérotation inconnue ou inactive : %', p_series using errcode = 'invalid_parameter_value';
  end if;

  v_year := extract(year from (p_at at time zone 'Africa/Libreville'))::smallint;

  -- L'INSERT ... ON CONFLICT verrouille la ligne : deux agents ne peuvent pas obtenir le même numéro.
  insert into private.numbering_counters as c (series_code, year, last_value)
  values (v_series.code, case when v_series.yearly_reset then v_year else 0 end, 1)
  on conflict (series_code, year) do update set last_value = c.last_value + 1
  returning c.last_value into v_value;

  -- Jamais de troncature : un numéro trop long donnerait un doublon.
  if length(v_value::text) > v_series.padding then
    raise exception 'Capacité de la série % dépassée.', p_series using errcode = 'numeric_value_out_of_range';
  end if;

  return v_series.prefix || '-' || v_year || '-' || lpad(v_value::text, v_series.padding, '0');
end;
$$;

revoke all on function private.next_reference_at(text, timestamptz) from public, anon, authenticated;

-- Point d'entrée des fonctions métier : date du jour uniquement (pas de numéro antidaté).
-- La permission métier est vérifiée par la fonction appelante (phases suivantes).
create or replace function private.next_reference(p_series text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() then
    raise exception 'Agent non autorisé.' using errcode = 'insufficient_privilege';
  end if;
  return private.next_reference_at(p_series, now());
end;
$$;

revoke all on function private.next_reference(text) from public, anon;
grant execute on function private.next_reference(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Double authentification (TOTP)
-- ---------------------------------------------------------------------------
-- Un agent qui a activé la double authentification n'a AUCUN droit tant que sa session
-- n'est pas au niveau aal2 (code saisi). C'est la base qui l'exige, pas seulement l'interface :
-- un mot de passe volé ne suffit pas, même en appelant l'API directement.


create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  ) and private.mfa_satisfied();
$$;

create or replace function private.has_permission(p_code text)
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
      and ur.department_id is null
      and (ur.expires_at is null or ur.expires_at > now())
  );
$$;

-- Activation et retrait journalisés côté base.
create or replace function private.audit_mfa_factor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status = 'verified' and old.status is distinct from 'verified' then
    perform private.write_audit('auth.mfa_enabled', 'user', new.user_id::text, null,
      jsonb_build_object('factor_type', new.factor_type), new.user_id);
  elsif tg_op = 'DELETE' and old.status = 'verified' then
    perform private.write_audit('auth.mfa_disabled', 'user', old.user_id::text,
      jsonb_build_object('factor_type', old.factor_type), null, old.user_id);
  end if;
  return null;
end;
$$;

revoke all on function private.audit_mfa_factor() from public, anon, authenticated;

create trigger on_mfa_factor_changed
  after update or delete on auth.mfa_factors
  for each row execute function private.audit_mfa_factor();

-- ---------------------------------------------------------------------------
-- Événements connus du seul serveur Next.js (échecs de connexion, déconnexions…)
-- ---------------------------------------------------------------------------
-- Appelée avec la clé secrète uniquement. Date forcée à now(), liste fermée d'actions,
-- source marquée « app » : même une clé volée ne peut pas inventer un historique de données.
create or replace function public.log_app_event(
  p_action text,
  p_actor uuid default null,
  p_details jsonb default null,
  p_ip text default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_action not in ('auth.sign_in_failed', 'auth.sign_in_throttled', 'auth.sign_in_refused',
                      'auth.sign_out', 'auth.mfa_failed', 'auth.mfa_verified',
                      'auth.password_reset_requested') then
    raise exception 'Action de journal refusée : %', p_action using errcode = 'invalid_parameter_value';
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, after, context)
  values (
    p_actor, p_action, 'user', p_actor::text, p_details,
    jsonb_strip_nulls(jsonb_build_object('source', 'app', 'ip', left(p_ip, 64), 'user_agent', left(p_user_agent, 300)))
  );
end;
$$;

revoke all on function public.log_app_event(text, uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.log_app_event(text, uuid, jsonb, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Droits SQL et RLS des nouvelles tables
-- ---------------------------------------------------------------------------

grant select on public.confidentiality_levels, public.app_settings, public.numbering_series,
  public.audit_logs to authenticated;
grant insert, update, delete on public.app_settings to authenticated;
-- Les rangs font partie du modèle de sécurité : livrés par migration uniquement. Seuls les libellés
-- se modifient (renuméroter un rang changerait l'habilitation effective des agents).
grant update (label, description, is_provisional) on public.confidentiality_levels to authenticated;
-- Préfixe, longueur et remise à zéro ne changent pas une fois la série en service (sinon doublons).
grant update (label, is_active, is_provisional) on public.numbering_series to authenticated;
-- La clé secrète n'écrit pas directement dans le journal : seulement via public.log_app_event,
-- qui impose la date, la liste des actions et la marque « app ».
revoke insert, update, delete, truncate, trigger, references on public.audit_logs from service_role;
revoke truncate, references, trigger, maintain on public.confidentiality_levels, public.app_settings,
  public.numbering_series, public.audit_logs from anon, authenticated;

alter table public.confidentiality_levels enable row level security;
alter table public.app_settings enable row level security;
alter table public.numbering_series enable row level security;
alter table public.audit_logs enable row level security;

create policy confidentiality_levels_select on public.confidentiality_levels
  for select to authenticated using ((select private.is_active_user()));
create policy confidentiality_levels_update on public.confidentiality_levels
  for update to authenticated
  using ((select private.has_permission('admin.settings')))
  with check ((select private.has_permission('admin.settings')));

create policy app_settings_select on public.app_settings
  for select to authenticated using ((select private.is_active_user()));
create policy app_settings_write on public.app_settings
  for all to authenticated
  using ((select private.has_permission('admin.settings')))
  with check ((select private.has_permission('admin.settings')));

create policy numbering_series_select on public.numbering_series
  for select to authenticated using ((select private.is_active_user()));
create policy numbering_series_update on public.numbering_series
  for update to authenticated
  using ((select private.has_permission('admin.settings')))
  with check ((select private.has_permission('admin.settings')));

-- Lecture réservée à audit.read ; aucune politique d'écriture : aucun agent n'écrit directement.
create policy audit_logs_select on public.audit_logs
  for select to authenticated using ((select private.has_permission('audit.read')));
