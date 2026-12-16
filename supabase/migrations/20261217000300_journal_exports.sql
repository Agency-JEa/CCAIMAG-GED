-- Phase 3 : les exports du référentiel sont tracés dans le journal d'audit.
-- Même fonction que la phase 2, liste fermée élargie à « companies.exported ».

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
                      'auth.password_reset_requested', 'companies.exported') then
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
