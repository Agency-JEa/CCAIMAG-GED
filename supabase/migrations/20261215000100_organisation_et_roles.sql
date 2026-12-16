-- Phase 1 : organisation (services, profils) et première configuration des rôles.
-- Le modèle complet (habilitations, portées appliquées aux données, audit) arrive en phase 2.
-- Règle : aucune autorisation ne se lit dans user_metadata ; tout vient des tables ci-dessous.

create extension if not exists citext with schema extensions;

-- Schéma interne, non exposé par l'API (absent de api.schemas dans config.jsonc).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Utilitaires
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profils (1 ligne par compte Auth)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email extensions.citext not null unique,
  job_title text check (char_length(job_title) <= 120),
  phone text check (char_length(phone) <= 40),
  -- Habilitation de confidentialité (1 = la plus basse). Table de référence en phase 2.
  clearance_rank smallint not null default 1 check (clearance_rank between 1 and 9),
  is_active boolean not null default true,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

comment on table public.profiles is 'Agents de la Chambre. Créés automatiquement à la création du compte Auth.';

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Crée le profil quand un compte Auth est créé (invitation ou administration).
-- SECURITY DEFINER nécessaire : le déclencheur s'exécute dans le contexte du service Auth,
-- qui n'a pas de droit d'écriture sur public.profiles. Ne lit que la ligne insérée.
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    -- Affichage uniquement, jamais utilisé pour une autorisation.
    coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Garde la date de dernière connexion à jour dans le profil.
create or replace function private.sync_last_sign_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.profiles set last_sign_in_at = new.last_sign_in_at where id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.sync_last_sign_in() from public, anon, authenticated;

create trigger on_auth_user_signed_in
  after update of last_sign_in_at on auth.users
  for each row execute function private.sync_last_sign_in();

-- ---------------------------------------------------------------------------
-- Services
-- ---------------------------------------------------------------------------

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{2,16}$'),
  name text not null check (char_length(name) between 2 and 160),
  description text,
  parent_id uuid references public.departments (id) on delete restrict,
  head_user_id uuid references public.profiles (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create index departments_parent_idx on public.departments (parent_id);
create index departments_head_idx on public.departments (head_user_id);

create trigger departments_updated_at
  before update on public.departments
  for each row execute function private.set_updated_at();

create table public.department_members (
  user_id uuid not null references public.profiles (id) on delete cascade,
  department_id uuid not null references public.departments (id) on delete restrict,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, department_id)
);

create index department_members_department_idx on public.department_members (department_id);
-- Un seul service principal par agent.
create unique index department_members_one_primary
  on public.department_members (user_id) where is_primary;

-- ---------------------------------------------------------------------------
-- Rôles et permissions
-- ---------------------------------------------------------------------------

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]{2,40}$'),
  name text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  module text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  scope text not null default 'department' check (scope in ('own', 'department', 'all')),
  primary key (role_id, permission_id)
);

create index role_permissions_permission_idx on public.role_permissions (permission_id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  -- null = le rôle vaut pour tous les services
  department_id uuid references public.departments (id) on delete restrict,
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  constraint user_roles_unique unique nulls not distinct (user_id, role_id, department_id)
);

create index user_roles_user_idx on public.user_roles (user_id);

-- Un rôle portant une permission d'administration ne peut être attribué que globalement.
create or replace function private.check_admin_role_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.department_id is not null and exists (
    select 1 from public.role_permissions rp
    join public.permissions p on p.id = rp.permission_id
    where rp.role_id = new.role_id and p.code like 'admin.%'
  ) then
    raise exception 'Un rôle d''administration ne peut pas être limité à un service.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create index user_roles_role_idx on public.user_roles (role_id);
create index user_roles_department_idx on public.user_roles (department_id);

create trigger user_roles_admin_scope
  before insert or update on public.user_roles
  for each row execute function private.check_admin_role_scope();

-- ---------------------------------------------------------------------------
-- Fonctions d'autorisation
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER justifié (voir docs/permissions.md) : appelées depuis les politiques RLS,
-- elles lisent user_roles / role_permissions sans redéclencher leur RLS (évite récursion et
-- lenteur). Elles ne travaillent que pour auth.uid() et ne prennent aucun identifiant
-- d'utilisateur en paramètre : impossible de s'en servir pour interroger les droits d'autrui.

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
  );
$$;

-- Ne compte que les attributions globales (department_id null). Un rôle limité à un service
-- ne donne jamais un droit global : la variante qui tient compte du service arrive en phase 2.
create or replace function private.has_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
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

create or replace function private.holds_role(p_role_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role_id = p_role_id
  );
$$;

revoke all on function private.holds_role(uuid) from public, anon;
grant execute on function private.holds_role(uuid) to authenticated;

revoke all on function private.is_active_user() from public, anon;
revoke all on function private.has_permission(text) from public, anon;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.has_permission(text) to authenticated;

-- Permissions effectives de l'utilisateur connecté (navigation, contrôles serveur).
-- SECURITY INVOKER : passe par la RLS, qui ne laisse lire que ses propres rôles.
create or replace function public.my_permissions()
returns table (code text, scope text, department_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select pe.code, rp.scope, ur.department_id
  from public.user_roles ur
  join public.role_permissions rp on rp.role_id = ur.role_id
  join public.permissions pe on pe.id = rp.permission_id
  where ur.user_id = (select auth.uid())
    and (ur.expires_at is null or ur.expires_at > now())
    and (select private.is_active_user());
$$;

revoke all on function public.my_permissions() from public, anon;
grant execute on function public.my_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- Droits SQL (auto_expose_new_tables = false : rien n'est accessible sans GRANT explicite)
-- ---------------------------------------------------------------------------

grant select on public.profiles, public.departments, public.department_members,
  public.roles, public.permissions, public.role_permissions, public.user_roles
  to authenticated;

-- Privilèges par défaut trop larges : TRUNCATE ignore la RLS. Retirés partout.
revoke truncate, references, trigger, maintain on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

-- Un agent ne peut modifier que ces colonnes de son propre profil.
grant update (full_name, phone, job_title) on public.profiles to authenticated;

grant insert, update, delete on public.departments, public.department_members,
  public.user_roles to authenticated;
grant insert, update, delete on public.roles, public.role_permissions to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.departments enable row level security;
alter table public.department_members enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;

-- Profils : annuaire interne visible des agents actifs.
create policy profiles_select on public.profiles
  for select to authenticated
  using ((select private.is_active_user()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active_user()))
  with check (id = (select auth.uid()));

-- Services
create policy departments_select on public.departments
  for select to authenticated
  using ((select private.is_active_user()));

create policy departments_insert on public.departments
  for insert to authenticated
  with check ((select private.has_permission('admin.departments')));

create policy departments_update on public.departments
  for update to authenticated
  using ((select private.has_permission('admin.departments')))
  with check ((select private.has_permission('admin.departments')));

create policy departments_delete on public.departments
  for delete to authenticated
  using ((select private.has_permission('admin.departments')));

-- Rattachements aux services
create policy department_members_select on public.department_members
  for select to authenticated
  using ((select private.is_active_user()));

create policy department_members_write on public.department_members
  for all to authenticated
  using ((select private.has_permission('admin.users')))
  with check ((select private.has_permission('admin.users')));

-- Référentiel des rôles et permissions : lisible, modifiable par l'administration des rôles.
create policy roles_select on public.roles
  for select to authenticated
  using ((select private.is_active_user()));

create policy roles_write on public.roles
  for all to authenticated
  using ((select private.has_permission('admin.roles')) and not is_system)
  with check ((select private.has_permission('admin.roles')) and not is_system);

create policy permissions_select on public.permissions
  for select to authenticated
  using ((select private.is_active_user()));
-- Pas de politique d'écriture : les permissions sont livrées par migration (elles
-- correspondent à du code).

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using ((select private.is_active_user()));

-- On ne peut pas modifier les permissions d'un rôle système ni d'un rôle que l'on détient
-- (sinon un administrateur des rôles pourrait élargir ses propres droits).
create policy role_permissions_write on public.role_permissions
  for all to authenticated
  using (
    (select private.has_permission('admin.roles'))
    and not (select private.holds_role(role_id))
    and not exists (select 1 from public.roles r where r.id = role_id and r.is_system)
  )
  with check (
    (select private.has_permission('admin.roles'))
    and not (select private.holds_role(role_id))
    and not exists (select 1 from public.roles r where r.id = role_id and r.is_system)
  );

-- Attribution des rôles : chacun voit les siens ; l'administration voit tout.
-- Personne ne peut modifier ses propres rôles, même administrateur.
create policy user_roles_select on public.user_roles
  for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select private.is_active_user()))
    or (select private.has_permission('admin.users'))
  );

create policy user_roles_insert on public.user_roles
  for insert to authenticated
  with check (
    (select private.has_permission('admin.users'))
    and user_id <> (select auth.uid())
    and granted_by = (select auth.uid())
  );

create policy user_roles_update on public.user_roles
  for update to authenticated
  using ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()))
  with check ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()));

create policy user_roles_delete on public.user_roles
  for delete to authenticated
  using ((select private.has_permission('admin.users')) and user_id <> (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Données de référence livrées avec le code
-- ---------------------------------------------------------------------------

insert into public.roles (code, name, description, is_system) values
  ('admin_technique', 'Administrateur technique', 'Gère les comptes, rôles et paramètres. Ne lit pas les contenus par défaut.', true),
  ('direction_generale', 'Direction générale', 'Instruit, affecte et valide. Vue globale plafonnée par l''habilitation.', true),
  ('chef_service', 'Chef de service', 'Valide et vise pour son service.', true),
  ('agent_courrier', 'Agent du courrier', 'Enregistre et oriente le courrier.', true),
  ('agent_service', 'Agent de service', 'Traite les dossiers de son service.', true),
  ('referent_documentaire', 'Référent documentaire', 'Gère le plan de classement et la conservation.', true);

insert into public.permissions (code, module, description) values
  ('dashboard.view', 'dashboard', 'Voir son tableau de bord'),
  ('dashboard.global', 'dashboard', 'Voir les indicateurs de toute la Chambre'),
  ('documents.read', 'documents', 'Consulter les documents'),
  ('documents.create', 'documents', 'Enregistrer des documents'),
  ('documents.update_metadata', 'documents', 'Modifier les métadonnées'),
  ('mail.incoming.read', 'mail', 'Consulter le courrier entrant'),
  ('mail.incoming.register', 'mail', 'Enregistrer le courrier entrant'),
  ('mail.outgoing.read', 'mail', 'Consulter le courrier sortant'),
  ('mail.outgoing.create', 'mail', 'Créer un courrier sortant'),
  ('workflow.tasks', 'workflow', 'Avoir une boîte de tâches'),
  ('workflow.assign', 'workflow', 'Affecter un dossier'),
  ('workflow.approve', 'workflow', 'Valider ou viser'),
  ('workflow.reject', 'workflow', 'Refuser avec motif'),
  ('workflow.instruct', 'workflow', 'Annoter et donner des instructions'),
  ('companies.read', 'companies', 'Consulter le référentiel consulaire'),
  ('companies.write', 'companies', 'Créer et modifier les entreprises'),
  ('companies.import', 'companies', 'Importer le fichier consulaire'),
  ('certificates.read', 'certificates', 'Consulter les certificats d''origine'),
  ('certificates.instruct', 'certificates', 'Instruire les demandes de certificat'),
  ('archives.read', 'archives', 'Consulter les archives'),
  ('classification.manage', 'admin', 'Gérer le plan de classement et les types'),
  ('retention.manage', 'admin', 'Gérer les règles de conservation'),
  ('admin.access', 'admin', 'Accéder à l''administration'),
  ('admin.users', 'admin', 'Gérer les comptes et attribuer les rôles'),
  ('admin.departments', 'admin', 'Gérer les services'),
  ('admin.roles', 'admin', 'Gérer les rôles et permissions'),
  ('admin.settings', 'admin', 'Gérer les paramètres généraux'),
  ('audit.read', 'admin', 'Consulter le journal d''audit');

-- Matrice initiale (docs/permissions.md). Proposition du mémoire, à ajuster avec la Chambre.
insert into public.role_permissions (role_id, permission_id, scope)
select r.id, p.id, m.scope
from (values
  ('admin_technique', 'dashboard.view', 'own'),
  ('admin_technique', 'admin.access', 'all'),
  ('admin_technique', 'admin.users', 'all'),
  ('admin_technique', 'admin.departments', 'all'),
  ('admin_technique', 'admin.roles', 'all'),
  ('admin_technique', 'admin.settings', 'all'),
  ('admin_technique', 'audit.read', 'all'),

  ('direction_generale', 'dashboard.view', 'all'),
  ('direction_generale', 'dashboard.global', 'all'),
  ('direction_generale', 'documents.read', 'all'),
  ('direction_generale', 'documents.create', 'all'),
  ('direction_generale', 'mail.incoming.read', 'all'),
  ('direction_generale', 'mail.outgoing.read', 'all'),
  ('direction_generale', 'mail.outgoing.create', 'all'),
  ('direction_generale', 'workflow.tasks', 'all'),
  ('direction_generale', 'workflow.assign', 'all'),
  ('direction_generale', 'workflow.approve', 'all'),
  ('direction_generale', 'workflow.reject', 'all'),
  ('direction_generale', 'workflow.instruct', 'all'),
  ('direction_generale', 'companies.read', 'all'),
  ('direction_generale', 'certificates.read', 'all'),
  ('direction_generale', 'archives.read', 'all'),

  ('chef_service', 'dashboard.view', 'department'),
  ('chef_service', 'documents.read', 'department'),
  ('chef_service', 'documents.create', 'department'),
  ('chef_service', 'documents.update_metadata', 'department'),
  ('chef_service', 'mail.incoming.read', 'department'),
  ('chef_service', 'mail.outgoing.read', 'department'),
  ('chef_service', 'mail.outgoing.create', 'department'),
  ('chef_service', 'workflow.tasks', 'department'),
  ('chef_service', 'workflow.assign', 'department'),
  ('chef_service', 'workflow.approve', 'department'),
  ('chef_service', 'workflow.reject', 'department'),
  ('chef_service', 'companies.read', 'all'),
  ('chef_service', 'certificates.read', 'department'),
  ('chef_service', 'certificates.instruct', 'department'),
  ('chef_service', 'archives.read', 'department'),

  ('agent_courrier', 'dashboard.view', 'own'),
  ('agent_courrier', 'documents.create', 'own'),
  ('agent_courrier', 'documents.update_metadata', 'own'),
  ('agent_courrier', 'mail.incoming.read', 'own'),
  ('agent_courrier', 'mail.incoming.register', 'all'),
  ('agent_courrier', 'mail.outgoing.read', 'own'),
  ('agent_courrier', 'workflow.tasks', 'own'),
  ('agent_courrier', 'companies.read', 'all'),

  ('agent_service', 'dashboard.view', 'own'),
  ('agent_service', 'documents.read', 'department'),
  ('agent_service', 'documents.create', 'department'),
  ('agent_service', 'mail.incoming.read', 'department'),
  ('agent_service', 'mail.outgoing.read', 'department'),
  ('agent_service', 'mail.outgoing.create', 'department'),
  ('agent_service', 'workflow.tasks', 'own'),
  ('agent_service', 'companies.read', 'all'),
  ('agent_service', 'certificates.read', 'department'),
  ('agent_service', 'certificates.instruct', 'department'),

  ('referent_documentaire', 'dashboard.view', 'own'),
  ('referent_documentaire', 'admin.access', 'all'),
  ('referent_documentaire', 'classification.manage', 'all'),
  ('referent_documentaire', 'retention.manage', 'all'),
  ('referent_documentaire', 'archives.read', 'all')
) as m (role_code, perm_code, scope)
join public.roles r on r.code = m.role_code
join public.permissions p on p.code = m.perm_code;
