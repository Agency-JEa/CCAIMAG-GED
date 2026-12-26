"use server";

import { redirect } from "next/navigation";
import { logEvent } from "@/lib/services/audit";
import { DEMO_REFUSAL, isDemoMode } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  mfaCodeSchema,
  newPasswordSchema,
  safeNextPath,
  signInSchema,
} from "@/lib/validation/auth";

function fieldErrors(result) {
  // Premier message par champ : on corrige les règles dans l'ordre où elles sont listées.
  const errors = {};
  for (const issue of result.error.issues) errors[issue.path[0]] ??= issue.message;
  return errors;
}

/** Refuse un compte désactivé (à appeler une fois la session complète, code compris). */
async function refuseIfInactive(supabase, userId, email) {
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", userId).maybeSingle();
  if (profile?.is_active) return null;
  await logEvent({ action: "auth.sign_in_refused", actorId: userId, details: { reason: "inactive" } });
  await supabase.auth.signOut();
  return { message: "Ce compte est désactivé. Contactez l'administrateur de la plateforme.", email };
}

export async function signIn(_prev, formData) {
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "");
  const next = safeNextPath(formData.get("suite"));
  if (!parsed.success) return { errors: fieldErrors(parsed), email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const tooMany = error.status === 429;
    await logEvent({
      action: tooMany ? "auth.sign_in_throttled" : "auth.sign_in_failed",
      details: { email: parsed.data.email.toLowerCase().slice(0, 254) },
    });
    // Message volontairement identique que l'adresse existe ou non.
    return {
      message: tooMany
        ? "Trop de tentatives. Patientez quelques minutes avant de réessayer."
        : "Adresse e-mail ou mot de passe incorrect.",
      email,
    };
  }

  // Double authentification activée : le code est demandé avant tout accès.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    redirect(`/connexion/verification?suite=${encodeURIComponent(next)}`);
  }

  const refused = await refuseIfInactive(supabase, data.user.id, email);
  if (refused) return refused;

  redirect(next);
}

export async function verifyMfa(_prev, formData) {
  const parsed = mfaCodeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { errors: fieldErrors(parsed) };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/connexion");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.find((f) => f.status === "verified");
  if (!factor) redirect(safeNextPath(formData.get("suite")));

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsed.data.code });
  if (error) {
    await logEvent({ action: "auth.mfa_failed", actorId: userId });
    return {
      message:
        error.status === 429
          ? "Trop de tentatives. Patientez quelques minutes avant de réessayer."
          : "Code incorrect ou expiré. Saisissez le code affiché en ce moment dans votre application.",
    };
  }

  const refused = await refuseIfInactive(supabase, userId, claims.claims.email);
  if (refused) return refused;
  await logEvent({ action: "auth.mfa_verified", actorId: userId });

  redirect(safeNextPath(formData.get("suite")));
}

export async function requestPasswordReset(_prev, formData) {
  if (isDemoMode()) return { message: DEMO_REFUSAL };
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { errors: fieldErrors(parsed) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);

  if (error?.status === 429) {
    return { message: "Trop de demandes. Réessayez dans quelques minutes." };
  }
  await logEvent({ action: "auth.password_reset_requested", details: { email: parsed.data.email.toLowerCase().slice(0, 254) } });
  // Même réponse que le compte existe ou non (pas d'énumération des comptes).
  return { sent: true };
}

export async function updatePassword(_prev, formData) {
  if (isDemoMode()) return { message: DEMO_REFUSAL };
  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed) };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { message: "Votre lien a expiré. Demandez un nouveau lien." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error?.code === "reauthentication_needed") {
    return { message: "Par sécurité, reconnectez-vous avant de changer votre mot de passe, puis réessayez." };
  }
  if (error?.code === "insufficient_aal") {
    return { message: "Saisissez d'abord votre code de double authentification." };
  }
  if (error) {
    const weak = error.code === "weak_password" || error.code === "same_password";
    return {
      message: weak
        ? "Ce mot de passe n'est pas accepté. Choisissez-en un différent de l'ancien, plus long ou plus varié."
        : "Le mot de passe n'a pas pu être enregistré. Réessayez.",
    };
  }

  // Le changement est journalisé par la base (déclencheur sur auth.users).
  redirect("/tableau-de-bord");
}

export async function signOut() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  await supabase.auth.signOut();
  if (userId) await logEvent({ action: "auth.sign_out", actorId: userId });
  redirect("/connexion");
}
