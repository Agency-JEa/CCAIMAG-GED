import "server-only";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { ADMIN_PAGE_SIZE, AUDIT_PAGE_SIZE } from "@/lib/validation/admin";

// Lectures de l'administration, toujours avec le client de l'agent : la RLS décide.

const pageOf = (v) => Math.max(1, Math.min(10_000, Number.parseInt(v, 10) || 1));
const text = (v, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;
const like = (v) => v.replace(/[\\%(),"]/g, " ").replaceAll("_", "\\_").trim();

export function parseAgentFilters(params) {
  return {
    q: text(params?.q),
    state: ["actifs", "desactives"].includes(params?.etat) ? params.etat : null,
    departmentId: UUID_RE.test(params?.service ?? "") ? params.service : null,
    page: pageOf(params?.page),
  };
}

export async function listAgents(filters) {
  const supabase = await createClient();
  let ids = null;
  if (filters.departmentId) {
    const { data } = await supabase.from("department_members").select("user_id").eq("department_id", filters.departmentId);
    ids = (data ?? []).map((r) => r.user_id);
    if (ids.length === 0) return { rows: [], total: 0 };
  }
  let query = supabase
    .from("profiles")
    .select(
      "id, full_name, email, job_title, is_active, clearance_rank, last_sign_in_at, " +
        "memberships:department_members(is_primary, department:departments(id, code, name)), " +
        "roles:user_roles!user_roles_user_id_fkey(id, role:roles(name), department:departments(code))",
      { count: "exact" },
    )
    .order("is_active", { ascending: false })
    .order("full_name")
    .range((filters.page - 1) * ADMIN_PAGE_SIZE, filters.page * ADMIN_PAGE_SIZE - 1);
  if (filters.q) query = query.or(`full_name.ilike.%${like(filters.q)}%,email.ilike.%${like(filters.q)}%,job_title.ilike.%${like(filters.q)}%`);
  if (filters.state) query = query.eq("is_active", filters.state === "actifs");
  if (ids) query = query.in("id", ids);
  const { data, count, error } = await query;
  if (error) throw new Error("Lecture des agents impossible.");
  return { rows: data ?? [], total: count ?? 0 };
}

export async function getAgent(id) {
  if (!UUID_RE.test(id ?? "")) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, email, job_title, phone, is_active, clearance_rank, last_sign_in_at, created_at, " +
        "memberships:department_members(is_primary, department:departments(id, code, name)), " +
        "roles:user_roles!user_roles_user_id_fkey(id, granted_at, role:roles(id, code, name), department:departments(id, code, name), granter:profiles!user_roles_granted_by_fkey(full_name))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Lecture du compte impossible.");
  return data;
}

export async function getReferenceLists() {
  const supabase = await createClient();
  const [departments, roles, levels] = await Promise.all([
    supabase.from("departments").select("id, code, name, is_active").order("name"),
    supabase.from("roles").select("id, code, name, is_system").order("name"),
    supabase.from("confidentiality_levels").select("rank, label").order("rank"),
  ]);
  return { departments: departments.data ?? [], roles: roles.data ?? [], levels: levels.data ?? [] };
}

/** Droits d'administration portés par chaque rôle (pour signaler ceux qu'on ne peut pas attribuer). */
export async function getRoleAdminRights() {
  const supabase = await createClient();
  const { data } = await supabase.from("role_permissions").select("role_id, permission:permissions(code)");
  const map = {};
  for (const r of data ?? []) {
    if (r.permission?.code?.startsWith("admin.")) (map[r.role_id] ??= []).push(r.permission.code);
  }
  return map;
}

export async function listDepartments() {
  const supabase = await createClient();
  const [deps, members] = await Promise.all([
    supabase
      .from("departments")
      .select("id, code, name, description, parent_id, head_user_id, is_active, head:profiles!departments_head_user_id_fkey(full_name)")
      .order("name"),
    supabase.from("department_members").select("department_id, profile:profiles!inner(is_active)").eq("profile.is_active", true),
  ]);
  if (deps.error) throw new Error("Lecture des services impossible.");
  const counts = {};
  for (const m of members.data ?? []) counts[m.department_id] = (counts[m.department_id] ?? 0) + 1;
  return (deps.data ?? []).map((d) => ({ ...d, members: counts[d.id] ?? 0 }));
}

export async function listActiveAgentsLite() {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name");
  return data ?? [];
}

export async function getRolesMatrix() {
  const supabase = await createClient();
  const [roles, perms, grants, holders] = await Promise.all([
    supabase.from("roles").select("id, code, name, description, is_system").order("is_system", { ascending: false }).order("name"),
    supabase.from("permissions").select("id, code, module, description").order("module").order("code"),
    supabase.from("role_permissions").select("role_id, permission_id, scope"),
    supabase.from("user_roles").select("role_id, user:profiles!user_roles_user_id_fkey!inner(is_active)").eq("user.is_active", true),
  ]);
  if (roles.error || perms.error) throw new Error("Lecture des rôles impossible.");
  const grantMap = {};
  for (const g of grants.data ?? []) (grantMap[g.role_id] ??= {})[g.permission_id] = g.scope;
  const holderCount = {};
  for (const h of holders.data ?? []) holderCount[h.role_id] = (holderCount[h.role_id] ?? 0) + 1;
  return { roles: roles.data ?? [], permissions: perms.data ?? [], grants: grantMap, holders: holderCount };
}

export async function listWorkflows() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workflows")
    .select("id, code, label, applies_to, is_active, is_provisional, steps:workflow_steps(id, code, label, position, assignee_kind, pool_permission, pool_department_code, sla_days)")
    .order("label");
  if (error) throw new Error("Lecture des circuits impossible.");
  return (data ?? []).map((w) => ({ ...w, steps: [...w.steps].sort((a, b) => a.position - b.position) }));
}

export async function getSettingsData() {
  const supabase = await createClient();
  const [settings, holidays, series, levels] = await Promise.all([
    supabase.from("app_settings").select("key, value, description, is_provisional, updated_at").order("key"),
    supabase.from("holidays").select("day, label, is_provisional").gte("day", `${new Date().getFullYear() - 1}-01-01`).order("day"),
    supabase.from("numbering_series").select("code, label, prefix, padding, yearly_reset, is_active, is_provisional").order("code"),
    supabase.from("confidentiality_levels").select("rank, label, description").order("rank"),
  ]);
  return { settings: settings.data ?? [], holidays: holidays.data ?? [], series: series.data ?? [], levels: levels.data ?? [] };
}

export function parseAuditFilters(params) {
  const date = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  return {
    q: text(params?.q, 200),
    resource: typeof params?.objet === "string" && /^[a-z_]{2,40}$/.test(params.objet) ? params.objet : null,
    actorId: UUID_RE.test(params?.agent ?? "") ? params.agent : null,
    from: date(params?.du),
    to: date(params?.au),
    page: pageOf(params?.page),
  };
}

export async function searchAudit(filters) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_audit", {
    p_query: filters.q,
    p_resource: filters.resource,
    p_actor: filters.actorId,
    p_from: filters.from,
    p_to: filters.to,
    p_limit: AUDIT_PAGE_SIZE,
    p_offset: (filters.page - 1) * AUDIT_PAGE_SIZE,
  });
  if (error) throw new Error("Lecture du journal impossible.");
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
}

export async function auditResourceTypes() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("audit_resource_types");
  return data ?? [];
}
