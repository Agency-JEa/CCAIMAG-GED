import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Client lié à l'utilisateur connecté (ses cookies) : toutes les requêtes passent par la RLS.
// À créer à chaque requête, jamais dans une variable globale.
export async function createClient() {
  // Signale à Next (Cache Components) que la suite fait des entrées-sorties à chaque
  // requête : le client Supabase lit l'heure (expiration des jetons) dès sa création.
  await io();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Appelé depuis un Server Component : impossible d'écrire un cookie ici.
            // Sans gravité, proxy.js rafraîchit la session à chaque requête.
          }
        },
      },
    },
  );
}
