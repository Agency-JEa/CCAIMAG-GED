import "server-only";
import postgres from "postgres";
import { isDemoMode } from "@/lib/demo";
import { loadDemo } from "@/lib/demo/charger";
import { createAdminClient } from "@/lib/supabase/admin";

// Verrou de session Postgres : une seule remise à zéro à la fois, même avec plusieurs serveurs.
const LOCK = 2_026_241;

/** Remise à zéro de la démonstration (bouton, ou chaque nuit). Jamais hors mode démonstration. */
export async function resetDemo() {
  const url = process.env.DEMO_DB_URL;
  if (!isDemoMode() || !url) return { message: "Réinitialisation indisponible." };
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 15, connection: { application_name: "ccaimag-demo" } });
  try {
    const [{ ok }] = await sql`select pg_try_advisory_lock(${LOCK}) as ok`;
    if (!ok) return { message: "Une réinitialisation est déjà en cours. Patientez une minute." };
    try {
      // La première entreprise du jeu porte l'heure du dernier chargement.
      const [{ recent }] = await sql`select coalesce(min(created_at) > now() - interval '1 minute', false) as recent from public.companies`;
      if (recent) return { message: "La démonstration vient d'être réinitialisée. Patientez une minute." };
      const { seconds } = await loadDemo({ sql, admin: createAdminClient(), password: process.env.DEMO_MOT_DE_PASSE?.trim(), log: (m) => console.info("[démo]", m) });
      return { ok: true, seconds };
    } finally {
      await sql`select pg_advisory_unlock(${LOCK})`;
    }
  } catch (e) {
    console.error("[démo] réinitialisation", e.message);
    return { message: "La réinitialisation a échoué. Réessayez dans un instant." };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
