"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { DEMO_REFUSAL, isDemoMode } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import { mfaCodeSchema } from "@/lib/validation/auth";

// Activation et retrait de la double authentification (application TOTP).
// L'activation et le retrait sont journalisés par la base (déclencheur sur auth.mfa_factors).

/** Démarre l'activation : renvoie le QR code et la clé à saisir à la main. */
export async function startTotpEnrollment() {
  if (isDemoMode()) return { message: DEMO_REFUSAL };
  await requireUser();
  const supabase = await createClient();

  // Une activation abandonnée laisse un facteur non vérifié : on le retire avant d'en créer un.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  if (factors?.totp?.some((f) => f.status === "verified")) {
    return { message: "La double authentification est déjà activée." };
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Application d'authentification",
    issuer: "CCAIMAG GED",
  });
  if (error) return { message: "L'activation n'a pas pu démarrer. Réessayez." };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmTotpEnrollment(_prev, formData) {
  await requireUser();
  const factorId = String(formData.get("factorId") ?? "");
  const parsed = mfaCodeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { errors: { code: parsed.error.issues[0].message } };

  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: parsed.data.code });
  if (error) return { message: "Code incorrect ou expiré. Saisissez le code affiché en ce moment." };

  redirect("/mon-compte?mfa=active");
}

/** Retrait : exige le code actuel, pour qu'une session laissée ouverte ne suffise pas. */
export async function disableTotp(_prev, formData) {
  await requireUser();
  const parsed = mfaCodeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { errors: { code: parsed.error.issues[0].message } };

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.find((f) => f.status === "verified");
  if (!factor) redirect("/mon-compte");

  const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: parsed.data.code });
  if (verifyError) return { message: "Code incorrect ou expiré." };

  const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
  if (error) return { message: "La double authentification n'a pas pu être désactivée. Réessayez." };

  redirect("/mon-compte?mfa=desactivee");
}
