import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Journalise un événement que la base ne voit pas elle-même (échec de connexion, déconnexion,
 * code refusé). Passe par public.log_app_event : liste fermée d'actions, date imposée par la base.
 * Les modifications de données sont journalisées par les déclencheurs SQL, pas ici.
 * Ne fait jamais échouer l'action de l'agent : une erreur de journal est signalée en console.
 */
export async function logEvent({ action, actorId = null, details = null }) {
  try {
    const h = await headers();
    // Dernière valeur de X-Forwarded-For : celle du proxy (les premières sont fournies par le client).
    const forwarded = h.get("x-forwarded-for")?.split(",").map((v) => v.trim()).filter(Boolean);
    const ip = h.get("x-real-ip") || forwarded?.at(-1) || null;

    const { error } = await createAdminClient().rpc("log_app_event", {
      p_action: action,
      p_actor: actorId,
      p_details: details,
      p_ip: ip,
      p_user_agent: h.get("user-agent"),
    });
    if (error) console.error("[audit]", action, error.message);
  } catch (e) {
    console.error("[audit]", action, e.message);
  }
}
