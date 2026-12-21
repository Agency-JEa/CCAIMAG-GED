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
      // Mots de passe : rendus aléatoires une fois pour toutes par npm run demo:charger.
      const { seconds } = await loadDemo({ sql, admin: createAdminClient(), log: (m) => console.info("[démo]", m) });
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
