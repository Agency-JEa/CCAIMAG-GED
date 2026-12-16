import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Contexte de l'agent connecté, calculé une seule fois par requête.
 * Les permissions viennent de la base (user_roles), jamais des métadonnées du compte.
 * Retourne null si personne n'est connecté.
 */
export const getSessionContext = cache(async () => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const [profileRes, permsRes, membershipsRes, rolesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, job_title, is_active, clearance_rank, last_sign_in_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase.rpc("my_permissions"),
    supabase
      .from("department_members")
      .select("is_primary, department:departments(id, code, name)")
      .eq("user_id", userId),
    supabase
      .from("user_roles")
      .select("role:roles(code, name), department:departments(code, name)")
      .eq("user_id", userId),
  ]);

  const profile = profileRes.data;
  // Profil absent ou désactivé : la RLS ne renvoie rien, l'agent n'a aucun droit.
  if (!profile || !profile.is_active) {
    return { userId, profile: null, inactive: true, permissions: new Map(), departments: [], roles: [] };
  }

  // code -> liste des portées { scope, departmentId }
  const permissions = new Map();
  for (const row of permsRes.data ?? []) {
    const list = permissions.get(row.code) ?? [];
    list.push({ scope: row.scope, departmentId: row.department_id });
    permissions.set(row.code, list);
  }

  return {
    userId,
    profile,
    inactive: false,
    permissions,
    departments: (membershipsRes.data ?? []).map((m) => ({ ...m.department, isPrimary: m.is_primary })),
    roles: (rolesRes.data ?? []).map((r) => ({ ...r.role, department: r.department })),
  };
});

/** Détient la permission, quelle que soit la portée (affichage des menus). */
export function can(context, code) {
  return Boolean(context?.permissions?.has(code));
}

/**
 * Même règle que private.has_permission_in (base) : la permission couvre-t-elle ce service ?
 * Sert à préparer l'affichage ; la base reste seule juge (RLS).
 */
export function canIn(context, code, departmentId) {
  if (!departmentId) return false;
  const memberOf = new Set((context?.departments ?? []).map((d) => d.id));
  return (context?.permissions?.get(code) ?? []).some(({ scope, departmentId: grantDept }) => {
    if (grantDept) return grantDept === departmentId && scope !== "own";
    if (scope === "all") return true;
    return scope === "department" && memberOf.has(departmentId);
  });
}

/** Pour les pages et actions : exige un agent connecté et actif. */
export async function requireUser() {
  const context = await getSessionContext();
  if (!context) redirect("/connexion");
  if (context.inactive) redirect("/auth/compte-desactive");
  return context;
}
