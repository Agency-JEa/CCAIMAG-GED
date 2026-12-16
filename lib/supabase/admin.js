import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Client avec la clé secrète : contourne la RLS.
// Réservé aux opérations d'administration (invitations, désactivation de comptes)
// et TOUJOURS appelé après une vérification de permission côté serveur.
// "server-only" fait échouer la compilation si ce fichier est importé côté navigateur.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY manquante.");
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
