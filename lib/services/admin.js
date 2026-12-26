"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireUser } from "@/lib/auth/session";
import { DEMO_REFUSAL, isDemoMode } from "@/lib/demo";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import {
  EDITABLE_SETTINGS,
  departmentSchema,
  errorsOf,
  holidaySchema,
  inviteSchema,
  profileSchema,
  roleSchema,
  stepSchema,
} from "@/lib/validation/admin";

// Actions de l'administration. Chaque action revérifie le droit côté serveur, puis écrit avec
// le client de l'agent : la RLS et les déclencheurs (anti-élévation) restent seuls juges.
// La clé secrète ne sert qu'à deux choses que la base ne sait pas faire : créer le compte
// d'authentification d'une invitation et bloquer ou rouvrir la session d'un compte.

const DENIED = { message: "Vous n'avez pas le droit de faire cette modification." };

function dbMessage(error, fallback = "L'enregistrement a échoué. Réessayez.") {
  if (!error) return null;
  // Messages rédigés en français par nos propres déclencheurs : on les montre tels quels.
  if (["42501", "23514", "22023", "P0001"].includes(error.code) && /[éèàç]|Vous|Ce |Une |Le |La |L'/.test(error.message ?? "")) {
    return { message: error.message };
  }
  if (error.code === "42501") return DENIED;
  if (error.code === "23505") return { message: "Cet élément existe déjà." };
  if (error.code === "23503") return { message: "Cet élément est encore utilisé ailleurs." };
  if (error.code === "23514") return { message: "Une valeur ne respecte pas le format attendu." };
  return { message: fallback };
}

async function guard(code) {
  const ctx = await requireUser();
  return can(ctx, code) ? ctx : null;
}

const okId = (v) => UUID_RE.test(String(v ?? ""));
const touchAgents = (id) => {
  revalidatePath("/administration/agents");
  if (id) revalidatePath(`/administration/agents/${id}`);
};

// ------------------------------------------------------------------ comptes

export async function inviteAgent(_prev, formData) {
  const ctx = await guard("admin.users");
  if (!ctx) return DENIED;
  const parsed = inviteSchema.safeParse({
    full_name: String(formData.get("full_name") ?? ""),
    email: String(formData.get("email") ?? ""),
    job_title: String(formData.get("job_title") ?? ""),
    department_id: String(formData.get("department_id") ?? ""),
    role_id: String(formData.get("role_id") ?? ""),
  });
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const v = parsed.data;
  const supabase = await createClient();

  // Contrôle préalable : le rôle ne doit pas porter un droit d'administration que l'on n'a pas
  // (la base le refuserait de toute façon, mais après la création du compte).
  const { data: rights } = await supabase.from("role_permissions").select("permission:permissions(code)").eq("role_id", v.role_id);
  const missing = (rights ?? []).map((r) => r.permission?.code).filter((c) => c?.startsWith("admin.") && !can(ctx, c));
  if (missing.length) return { errors: { role_id: "Ce rôle porte des droits d'administration que vous ne détenez pas." } };

  // Démonstration : aucun e-mail réel, et la base ne doit contenir que des comptes fictifs.
  if (isDemoMode()) return { message: DEMO_REFUSAL };
  const admin = createAdminClient();
  const { data: created, error: inviteError } = await admin.auth.admin.inviteUserByEmail(v.email, {
    data: { full_name: v.full_name },
  });
  if (inviteError) {
    if (/already|registered|exists/i.test(inviteError.message)) return { errors: { email: "Un compte existe déjà avec cette adresse." } };
    return { message: "L'invitation n'a pas pu être envoyée. Réessayez." };
  }
  const id = created.user.id;

  const steps = [
    supabase.from("profiles").update({ full_name: v.full_name, job_title: v.job_title }).eq("id", id),
    supabase.from("department_members").insert({ user_id: id, department_id: v.department_id, is_primary: true }),
    supabase.from("user_roles").insert({ user_id: id, role_id: v.role_id, granted_by: ctx.userId }),
  ];
  const results = await Promise.all(steps);
  const failed = results.find((r) => r.error);
  touchAgents(id);
  redirect(`/administration/agents/${id}?${failed ? "invitation=incomplete" : "invitation=envoyee"}`);
}

export async function updateAgentProfile(id, _prev, formData) {
  if (!okId(id) || !(await guard("admin.users"))) return DENIED;
  const parsed = profileSchema.safeParse({
    full_name: String(formData.get("full_name") ?? ""),
    job_title: String(formData.get("job_title") ?? ""),
    phone: String(formData.get("phone") ?? ""),
  });
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update(parsed.data).eq("id", id).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touchAgents(id);
  return { ok: true, message: "Fiche enregistrée." };
}

export async function setAgentActive(id, active) {
  const ctx = await guard("admin.users");
  if (!ctx || !okId(id) || id === ctx.userId) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ is_active: Boolean(active) }).eq("id", id).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  // Démonstration : la remise à zéro réactive le compte, la connexion ne doit pas rester bloquée.
  if (isDemoMode()) {
    touchAgents(id);
    return { ok: true };
  }
  // La base refuse déjà tout à un compte désactivé ; on coupe aussi le renouvellement de sa session.
  const { error: banError } = await createAdminClient().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  touchAgents(id);
  if (banError) return { ok: true, message: "Compte mis à jour, mais la session ouverte n'a pas pu être coupée : elle expirera d'elle-même." };
  return { ok: true };
}

export async function setAgentClearance(id, rank) {
  const ctx = await guard("admin.clearances");
  const value = Number(rank);
  if (!ctx || !okId(id) || id === ctx.userId || !Number.isInteger(value) || value < 1 || value > 9) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ clearance_rank: value }).eq("id", id).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touchAgents(id);
  return { ok: true };
}

export async function addMembership(userId, departmentId) {
  const ctx = await guard("admin.users");
  if (!ctx || !okId(userId) || !okId(departmentId)) return DENIED;
  const supabase = await createClient();
  const { count } = await supabase.from("department_members").select("user_id", { count: "exact", head: true }).eq("user_id", userId);
  const { error } = await supabase.from("department_members").insert({ user_id: userId, department_id: departmentId, is_primary: (count ?? 0) === 0 });
  if (error) return dbMessage(error);
  touchAgents(userId);
  return { ok: true };
}

export async function removeMembership(userId, departmentId) {
  if (!okId(userId) || !okId(departmentId) || !(await guard("admin.users"))) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.from("department_members").delete().eq("user_id", userId).eq("department_id", departmentId).select("is_primary");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  if (data[0].is_primary) {
    // Le service principal part : le plus ancien rattachement restant prend le relais.
    const { data: rest } = await supabase.from("department_members").select("department_id").eq("user_id", userId).order("created_at").limit(1);
    if (rest?.length) await supabase.from("department_members").update({ is_primary: true }).eq("user_id", userId).eq("department_id", rest[0].department_id);
  }
  touchAgents(userId);
  return { ok: true };
}

export async function setPrimaryMembership(userId, departmentId) {
  if (!okId(userId) || !okId(departmentId) || !(await guard("admin.users"))) return DENIED;
  const supabase = await createClient();
  const off = await supabase.from("department_members").update({ is_primary: false }).eq("user_id", userId).eq("is_primary", true);
  if (off.error) return dbMessage(off.error);
  const { data, error } = await supabase.from("department_members").update({ is_primary: true }).eq("user_id", userId).eq("department_id", departmentId).select("user_id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touchAgents(userId);
  return { ok: true };
}

export async function grantRole(userId, roleId, departmentId) {
  const ctx = await guard("admin.users");
  if (!ctx || !okId(userId) || !okId(roleId) || (departmentId && !okId(departmentId))) return DENIED;
  const supabase = await createClient();
  const { error } = await supabase.from("user_roles").insert({ user_id: userId, role_id: roleId, department_id: departmentId || null, granted_by: ctx.userId });
  if (error) {
    if (error.code === "23505") return { message: "Cet agent a déjà ce rôle sur ce périmètre." };
    if (error.code === "23514" || /service/i.test(error.message ?? "")) return dbMessage(error, "Un rôle d'administration ne se limite pas à un service.");
    return dbMessage(error);
  }
  touchAgents(userId);
  return { ok: true };
}

export async function revokeRole(userId, userRoleId) {
  if (!okId(userId) || !okId(userRoleId) || !(await guard("admin.users"))) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_roles").delete().eq("id", userRoleId).eq("user_id", userId).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touchAgents(userId);
  return { ok: true };
}

// ------------------------------------------------------------------ services

export async function saveDepartment(id, _prev, formData) {
  if ((id && !okId(id)) || !(await guard("admin.departments"))) return DENIED;
  const input = {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    parent_id: String(formData.get("parent_id") ?? ""),
    head_user_id: String(formData.get("head_user_id") ?? ""),
    is_active: formData.get("is_active") === "on",
  };
  // Le code ne change plus après création : il n'est pas relu en modification.
  const parsed = (id ? departmentSchema.omit({ code: true }) : departmentSchema).safeParse(input);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const { code, ...rest } = parsed.data;
  if (id && rest.parent_id === id) return { errors: { parent_id: "Un service ne peut pas dépendre de lui-même." } };
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("departments").update(rest).eq("id", id)
    : await supabase.from("departments").insert({ code, ...rest });
  if (error) return error.code === "23505" ? { errors: { code: "Ce code existe déjà." } } : dbMessage(error);
  revalidatePath("/administration/services");
  return { ok: true };
}

// ------------------------------------------------------------------ rôles

export async function createRole(_prev, formData) {
  if (!(await guard("admin.roles"))) return DENIED;
  const parsed = roleSchema.safeParse({
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
  });
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();
  const { error } = await supabase.from("roles").insert({ ...parsed.data, description: parsed.data.description ?? "", is_system: false });
  if (error) return error.code === "23505" ? { errors: { code: "Ce code existe déjà." } } : dbMessage(error);
  revalidatePath("/administration/roles");
  return { ok: true };
}

export async function setRolePermission(roleId, permissionId, scope) {
  if (!okId(roleId) || !okId(permissionId) || !(await guard("admin.roles"))) return DENIED;
  if (scope && !["own", "department", "all"].includes(scope)) return DENIED;
  const supabase = await createClient();
  const { error } = scope
    ? await supabase.from("role_permissions").upsert({ role_id: roleId, permission_id: permissionId, scope }, { onConflict: "role_id,permission_id" })
    : await supabase.from("role_permissions").delete().eq("role_id", roleId).eq("permission_id", permissionId);
  if (error) return dbMessage(error);
  revalidatePath("/administration/roles");
  return { ok: true };
}

// ------------------------------------------------------------------ circuits et paramètres

export async function saveStep(stepId, _prev, formData) {
  if (!okId(stepId) || !(await guard("admin.settings"))) return DENIED;
  const parsed = stepSchema.safeParse({ label: String(formData.get("label") ?? ""), sla_days: String(formData.get("sla_days") ?? "") });
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("workflow_steps").update(parsed.data).eq("id", stepId).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  revalidatePath("/administration/circuits");
  return { ok: true };
}

export async function saveSetting(key, _prev, formData) {
  const def = EDITABLE_SETTINGS[key];
  if (!def || !(await guard("admin.settings"))) return DENIED;
  const raw = String(formData.get("value") ?? "").trim();
  let value;
  if (def.kind === "int") {
    value = Number(raw);
    if (!/^\d{1,3}$/.test(raw) || value < def.min || value > def.max) return { errors: { value: `Entre ${def.min} et ${def.max}.` } };
  } else {
    if (raw.length < 2 || raw.length > 200) return { errors: { value: "De 2 à 200 caractères." } };
    value = raw;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").update({ value }).eq("key", key).select("key");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  revalidatePath("/administration/parametres");
  return { ok: true };
}

export async function addHoliday(_prev, formData) {
  if (!(await guard("admin.settings"))) return DENIED;
  const parsed = holidaySchema.safeParse({ day: String(formData.get("day") ?? ""), label: String(formData.get("label") ?? "") });
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();
  const { error } = await supabase.from("holidays").insert({ ...parsed.data, is_provisional: false });
  if (error) return error.code === "23505" ? { errors: { day: "Ce jour est déjà férié." } } : dbMessage(error);
  revalidatePath("/administration/parametres");
  return { ok: true };
}

export async function removeHoliday(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day)) || !(await guard("admin.settings"))) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.from("holidays").delete().eq("day", day).select("day");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  revalidatePath("/administration/parametres");
  return { ok: true };
}
