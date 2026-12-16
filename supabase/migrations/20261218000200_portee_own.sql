-- Phase 4 : correction de private.can_on (phase 2), relevée par les tests de la GED.
-- La branche « ressource de l'agent » acceptait n'importe quelle portée : un chef de service
-- (portée « département ») pouvait ainsi enregistrer ou modifier ses propres documents pour un
-- autre service. Elle ne vaut plus que pour la portée « own » ; les portées « department » et
-- « all » passent par has_permission_in, qui vérifie le service.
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
          and rp.scope = 'own'
          and (ur.expires_at is null or ur.expires_at > now())
      )
    );
$$;
