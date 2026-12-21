"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { timingSafeEqual } from "node:crypto";
import { requireUser } from "@/lib/auth/session";
import { isDemoAccount, isDemoMode } from "@/lib/demo";
import { resetDemo } from "@/lib/demo-reset";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const ACCESS_COOKIE = "ccaimag_demo_acces";

function sameText(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// Code d'accès facultatif (DEMO_CODE_ACCES) : sans lui, les comptes en un clic restent cachés.
async function hasAccess() {
  const code = process.env.DEMO_CODE_ACCES;
  if (!code) return true;
  const given = (await cookies()).get(ACCESS_COOKIE)?.value;
  return Boolean(given) && sameText(given, code);
}

export async function demoAccessGranted() {
  return isDemoMode() && (await hasAccess());
}

export async function enterDemoCode(_prev, formData) {
  if (!isDemoMode() || !process.env.DEMO_CODE_ACCES) return {};
  const code = String(formData.get("code") ?? "").trim();
  if (!code || !sameText(code, process.env.DEMO_CODE_ACCES)) return { message: "Code incorrect." };
  (await cookies()).set(ACCESS_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  redirect("/connexion");
}

/** Connexion en un clic à un compte de démonstration, sans mot de passe ni e-mail :
 *  le serveur crée un lien de connexion à usage unique et l'utilise aussitôt. */
export async function signInAsDemo(email) {
  if (!isDemoMode() || !isDemoAccount(email) || !(await hasAccess())) return { message: "Connexion de démonstration indisponible." };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: String(email).toLowerCase() });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return { message: "Ce compte de démonstration n'est pas disponible. Réinitialisez la démonstration." };

  const supabase = await createClient();
  const { error: otpError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (otpError) return { message: "La connexion n'a pas abouti. Réessayez." };

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/connexion/verification");
  redirect("/tableau-de-bord");
}

/** Remet les fausses données d'origine (dates avancées à aujourd'hui). Tout compte connecté peut
 *  le faire en démonstration ; la base refuse deux remises à moins d'une minute d'écart. */
export async function resetDemoData() {
  if (!isDemoMode()) return { message: "Réservé à la démonstration." };
  await requireUser();
  const result = await resetDemo();
  if (result.message) return result;
  redirect("/tableau-de-bord?demo=reinitialisee");
}
