import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validation/auth";

const ALLOWED_TYPES = new Set(["invite", "recovery", "email", "email_change"]);

// Lien reçu par e-mail (invitation, réinitialisation) : vérifie le jeton côté serveur,
// ouvre la session, puis redirige vers une page interne.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = safeNextPath(searchParams.get("next"), "/nouveau-mot-de-passe");

  if (tokenHash && ALLOWED_TYPES.has(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/connexion?erreur=lien`);
}
