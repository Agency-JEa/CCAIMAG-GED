import { updateSession } from "@/lib/supabase/proxy";

// Next.js 16 : "proxy" remplace "middleware". Rafraîchit la session à chaque requête
// et renvoie vers /connexion si l'utilisateur n'est pas authentifié.
// Ce n'est pas la seule barrière : chaque page et action revérifie, et la RLS protège les données.
export async function proxy(request) {
  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
