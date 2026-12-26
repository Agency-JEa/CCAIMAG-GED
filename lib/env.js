// Contrôle des variables d'environnement au démarrage du serveur (fonction pure, testée).
// Objectif : refuser de démarrer plutôt que tourner avec une configuration dangereuse,
// en particulier une clé secrète exposée au navigateur (variable NEXT_PUBLIC_).

import { demoPasswordProblem } from "./demo.js";

const REQUIRED = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SITE_URL"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "host.docker.internal"]);

// Une clé est secrète si elle a le format des clés secrètes Supabase,
// ou si c'est un ancien jeton JWT du rôle service_role.
export function isSecretKey(value) {
  if (typeof value !== "string" || !value) return false;
  if (value.startsWith("sb_secret_")) return true;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return payload?.role === "service_role";
  } catch {
    return false;
  }
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

// Renvoie la liste des problèmes (vide si tout va bien).
export function checkEnv(env) {
  const problems = [];
  for (const name of REQUIRED) {
    if (!env[name]?.trim()) problems.push(`${name} est manquante.`);
  }

  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith("NEXT_PUBLIC_") && isSecretKey(value)) {
      problems.push(`${name} contient une clé secrète : elle serait envoyée au navigateur.`);
    }
  }

  const secret = env.SUPABASE_SECRET_KEY?.trim();
  if (secret && !isSecretKey(secret)) problems.push("SUPABASE_SECRET_KEY n'a pas le format d'une clé secrète Supabase.");
  if (secret && secret === env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) {
    problems.push("SUPABASE_SECRET_KEY et la clé publique sont identiques.");
  }

  // Démonstration : la base effacée chaque nuit doit être celle du projet affiché.
  if (env.MODE_DEMO === "oui") {
    const host = parseUrl(env.NEXT_PUBLIC_SUPABASE_URL)?.hostname ?? "";
    const ref = host.endsWith(".supabase.co") ? host.split(".")[0] : null;
    if (!env.DEMO_DB_URL?.trim()) problems.push("DEMO_DB_URL est manquante (mode démonstration).");
    else if (ref && !env.DEMO_DB_URL.includes(ref)) problems.push("DEMO_DB_URL ne désigne pas le même projet que NEXT_PUBLIC_SUPABASE_URL.");
    const weak = demoPasswordProblem(env.DEMO_MOT_DE_PASSE);
    if (weak) problems.push(weak);
    const site = parseUrl(env.NEXT_PUBLIC_SITE_URL);
    if (site && !LOCAL_HOSTS.has(site.hostname) && (env.CRON_SECRET?.trim().length ?? 0) < 16) {
      problems.push("CRON_SECRET doit compter 16 caractères au moins (démonstration en ligne).");
    }
  }

  // Hors poste local, tout passe en HTTPS.
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SITE_URL"]) {
    if (!env[name]?.trim()) continue;
    const url = parseUrl(env[name]);
    if (!url) problems.push(`${name} n'est pas une adresse valide.`);
    else if (url.protocol !== "https:" && !LOCAL_HOSTS.has(url.hostname)) {
      problems.push(`${name} doit être en https:// hors du poste local.`);
    }
  }
  return problems;
}
