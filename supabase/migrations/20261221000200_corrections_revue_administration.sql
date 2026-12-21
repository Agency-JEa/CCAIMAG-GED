-- Phase 7, relecture de sécurité.
--
-- A1 (moyen) : un administrateur technique (admin.users) pouvait désactiver, renommer ou retirer
--     un rôle à un compte qui détient des droits d'administration qu'il n'a pas lui-même
--     (Direction générale : admin.clearances). On ne touche plus au compte ni aux rôles
--     d'administration d'un agent plus puissant que soi sur ce plan.

-- Droits d'administration détenus par l'agent cible et pas par l'agent connecté.
-- SECURITY DEFINER : lit user_roles d'un autre agent (illisible pour la Direction générale) ;
-- ne renvoie qu'une liste de codes de droits, jamais de données personnelles.
create or replace function private.user_admin_rights_beyond_me(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct p.code order by p.code), '{}')
  from public.user_roles ur
  join public.role_permissions rp on rp.role_id = ur.role_id
  join public.permissions p on p.id = rp.permission_id
  where ur.user_id = p_user
    and (ur.expires_at is null or ur.expires_at > now())
    and p.code like 'admin.%'
    and not private.has_permission(p.code);
$$;
revoke all on function private.user_admin_rights_beyond_me(uuid) from public, anon;
grant execute on function private.user_admin_rights_beyond_me(uuid) to authenticated;

create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_self boolean := new.id = (select auth.uid());
  v_identity boolean := (new.full_name, new.job_title, new.phone) is distinct from (old.full_name, old.job_title, old.phone);
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.is_active is distinct from old.is_active
     and (v_self or not private.has_permission('admin.users')) then
    raise exception 'Seule l''administration active ou désactive un compte, jamais le sien.' using errcode = 'insufficient_privilege';
  end if;
  if not v_self and (new.is_active is distinct from old.is_active or v_identity)
     and cardinality(private.user_admin_rights_beyond_me(new.id)) > 0 then
    raise exception 'Ce compte détient des droits d''administration que vous n''avez pas : vous ne pouvez pas le modifier.'
      using errcode = 'insufficient_privilege';
  end if;
  if new.clearance_rank is distinct from old.clearance_rank then
    if v_self or not private.has_permission('admin.clearances') then
      raise exception 'Vous ne pouvez pas changer cette habilitation.' using errcode = 'insufficient_privilege';
    end if;
    if new.clearance_rank > private.my_clearance() or old.clearance_rank > private.my_clearance() then
      raise exception 'Une habilitation ne se fixe pas au-dessus de la vôtre.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if not v_self and v_identity and not private.has_permission('admin.users') then
    raise exception 'Vous ne pouvez pas modifier ce compte.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

-- Retrait ou modification d'un rôle : même règle qu'à l'attribution.
create or replace function private.guard_role_revoke()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and cardinality(private.missing_admin_rights(old.role_id)) > 0 then
    raise exception 'Ce rôle porte des droits d''administration que vous ne détenez pas : vous ne pouvez pas le retirer.'
      using errcode = 'insufficient_privilege';
  end if;
  return old;
end;
$$;
revoke all on function private.guard_role_revoke() from public, anon;
grant execute on function private.guard_role_revoke() to authenticated;
create trigger user_roles_guard_revoke before delete or update on public.user_roles
  for each row execute function private.guard_role_revoke();
