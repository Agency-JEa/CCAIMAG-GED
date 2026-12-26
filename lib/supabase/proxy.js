import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

// Pages accessibles sans être connecté.
const PUBLIC_PATHS = ["/connexion", "/mot-de-passe-oublie", "/auth", "/sante", "/api/demo/reinitialiser"];

export async function updateSession(request) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          // En-têtes anti-cache transmis par la librairie : évitent qu'un cache partagé
          // ne serve la session d'un agent à un autre.
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Ne rien exécuter entre createServerClient et getClaims (recommandation Supabase).
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("suite", pathname);
    return redirectWithCookies(url, response);
  }

  // Double authentification activée mais code pas encore saisi : seule la page de vérification
  // est accessible. (Confort de navigation : la base refuse de toute façon tout accès en aal1.)
  const verifyPath = "/connexion/verification";
  if (user) {
    let needsCode = false;
    if (user.aal !== "aal2") {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      needsCode = aal?.nextLevel === "aal2";
    }
    if (needsCode && pathname !== verifyPath && !pathname.startsWith("/auth/")) {
      const url = request.nextUrl.clone();
      url.pathname = verifyPath;
      url.search = "";
      if (pathname !== "/" && pathname !== "/connexion") url.searchParams.set("suite", pathname);
      return redirectWithCookies(url, response);
    }
    if (!needsCode && pathname === verifyPath) {
      const url = request.nextUrl.clone();
      url.pathname = "/tableau-de-bord";
      url.search = "";
      return redirectWithCookies(url, response);
    }
  }

  if (user && pathname === "/connexion") {
    const url = request.nextUrl.clone();
    url.pathname = "/tableau-de-bord";
    url.search = "";
    return redirectWithCookies(url, response);
  }

  return response;
}

// Une redirection doit emporter les cookies de session rafraîchis.
function redirectWithCookies(url, from) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}
