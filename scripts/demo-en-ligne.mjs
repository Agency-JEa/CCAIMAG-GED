// Prépare la base de démonstration en ligne : contrôles, migrations, données fictives.
//
//   npm run demo:en-ligne
//
// Lit .env.demo-en-ligne.local (modèle : .env.demo-en-ligne.example). Relançable sans danger :
// les migrations déjà passées sont ignorées, puis les données fictives sont rechargées.
// Refuse une base qui contient autre chose que la démonstration.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { loadDemo, refuseRealDatabase } from "../lib/demo/charger.js";
import { DEMO_LOGIN } from "../lib/demo.js";
import { checkEnv } from "../lib/env.js";

const ROOT = new URL("..", import.meta.url).pathname;
const env = process.env;

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (env.MODE_DEMO !== "oui") stop("Refusé : MODE_DEMO=oui manquant dans .env.demo-en-ligne.local.");
const problems = checkEnv(env);
if (problems.length) stop(`À corriger dans .env.demo-en-ligne.local :\n- ${problems.join("\n- ")}`);
if (/:56[35]\d\d\b/.test(env.DEMO_DB_URL)) stop("Refusé : DEMO_DB_URL désigne une base locale.");
if (/:6543\b/.test(env.DEMO_DB_URL)) stop("DEMO_DB_URL : prenez l'adresse « Session pooler » (port 5432), pas « Transaction pooler ».");
if (/@db\.[a-z0-9]+\.supabase\.co/.test(env.DEMO_DB_URL)) stop("DEMO_DB_URL : prenez l'adresse « Session pooler » (…pooler.supabase.com:5432). L'adresse directe ne répond pas depuis Vercel.");

const sql = postgres(env.DEMO_DB_URL, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 20, connection: { application_name: "ccaimag-demo" } });

// Base vide, ou déjà la nôtre. Toute autre base est refusée avant la moindre écriture.
async function checkTarget() {
  await refuseRealDatabase(sql);
  const [{ n, ours }] = await sql`
    select count(*)::int as n, coalesce(bool_or(tablename = 'membership_applications'), false)
        or to_regclass('supabase_migrations.schema_migrations') is not null as ours
    from pg_tables where schemaname = 'public'`;
  if (n && !ours) throw new Error(`Refusé : cette base contient déjà ${n} table(s) d'une autre application.`);
}

// Après les migrations : rien ne doit être ouvert au-delà de ce que le dépôt accorde.
async function checkGrants() {
  const [r] = await sql`
    select has_table_privilege('authenticated', 'public.profiles', 'update') as profil,
      (select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p')
        and has_table_privilege('anon', c.oid, 'select, insert, update, delete')) as anonyme,
      (select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) as sans_rls`;
  if (r.profil || r.anonyme || r.sans_rls) {
    throw new Error("Droits trop larges sur cette base. Créez un projet Supabase neuf et relancez : ne publiez pas celui-ci.");
  }
}

function migrate() {
  return new Promise((resolve, reject) => {
    const child = spawn(join(ROOT, "node_modules/.bin/supabase"), ["db", "push", "--db-url", env.DEMO_DB_URL, "--yes"], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("Les migrations n'ont pas abouti (voir ci-dessus)."))));
  });
}

// Réglages d'authentification qui ne passent pas par les migrations : à faire dans le tableau de bord.
async function authReminders() {
  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } });
  if (!res.ok) return ["Clé publique refusée par Supabase : vérifiez NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."];
  const s = await res.json();
  const todo = [];
  if (!s.disable_signup) todo.push("Authentication > Sign In / Providers : désactivez « Allow new users to sign up ».");
  if (s.mailer_autoconfirm) todo.push("Authentication > Sign In / Providers > Email : activez « Confirm email ».");
  if (s.external?.anonymous_users) todo.push("Authentication > Sign In / Providers : désactivez « Allow anonymous sign-ins ».");
  return todo;
}

try {
  console.log("1/4 Contrôle de la base visée");
  await checkTarget();
  console.log("2/4 Structure de la base");
  await sql.unsafe(await readFile(join(ROOT, "supabase/en-ligne/droits-par-defaut.sql"), "utf8"));
  await migrate();
  await checkGrants();
  console.log("3/4 Données fictives (depuis le Gabon, comptez une dizaine de minutes : ne fermez pas la fenêtre)");
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { seconds } = await loadDemo({ sql, admin, password: env.DEMO_MOT_DE_PASSE.trim(), randomPasswords: true, log: (m) => console.log(m) });
  console.log(`Données chargées (${seconds} s).`);
  console.log("4/4 Réglages de connexion");
  const todo = await authReminders();
  if (todo.length) {
    console.error(`Il reste à régler dans Supabase, puis relancez cette commande :\n- ${todo.join("\n- ")}`);
    process.exitCode = 2;
  } else {
    console.log("Inscriptions fermées, adresses confirmées. Vérifiez à la main : Authentication > Multi-Factor, « TOTP » désactivé.");
    console.log(`Base de démonstration en ligne prête. Connexion : ${DEMO_LOGIN}, mot de passe DEMO_MOT_DE_PASSE.`);
  }
} catch (e) {
  console.error(`Arrêt : ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
