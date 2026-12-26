// Charge (ou recharge) les données fictives de la démonstration.
//
//   npm run demo:local     démarre une base de démonstration locale séparée (ports 565xx),
//                          écrit .env.demo.local puis charge les données
//   npm run demo:charger   recharge la base désignée par .env.demo.local (ou les variables
//                          d'environnement : base de démonstration en ligne)
//
// Refuse toute base qui n'est pas déclarée de démonstration (MODE_DEMO=oui) et la base locale
// de développement (ports 563xx) : son contenu n'est jamais effacé par ce script.

import { execFile } from "node:child_process";
import { randomInt } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { demoPasswordProblem } from "../lib/demo.js";
import { loadDemo } from "../lib/demo/charger.js";

const run = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;
const SUPABASE = join(ROOT, "node_modules/.bin/supabase");
const LOCAL = process.argv.includes("--local");

// Mot de passe local : celui déjà choisi, sinon un nouveau, gardé dans .env.demo.local.
async function localPassword() {
  const old = await readFile(join(ROOT, ".env.demo.local"), "utf8").catch(() => "");
  return old.match(/^DEMO_MOT_DE_PASSE=(.+)$/m)?.[1] ?? `Chambre-${randomInt(100000, 999999)}`;
}

async function startLocalStack() {
  const work = join(ROOT, ".demo-local");
  await mkdir(join(work, "supabase"), { recursive: true });
  let config = await readFile(join(ROOT, "supabase/config.jsonc"), "utf8");
  config = config.replace(/"project_id"\s*:\s*"[^"]*"/, '"project_id": "ccaimag-demo"').replace(/\b563(\d{2})\b/g, "565$1");
  config = config.replace(/("seed"\s*:\s*\{[^}]*?"enabled"\s*:\s*)true/, "$1false").replace(/:3010\b/g, ":3012");
  // Comptes partagés : ni changement d'adresse sans confirmation, ni double authentification,
  // même en appelant directement le service d'authentification. À régler aussi sur le projet en ligne.
  config = config.replace(/("enable_confirmations"\s*:\s*)false/, "$1true").replace(/("totp"\s*:\s*\{\s*"enroll_enabled"\s*:\s*)true/, "$1false");
  await writeFile(join(work, "supabase/config.jsonc"), config);
  await cp(join(ROOT, "supabase/migrations"), join(work, "supabase/migrations"), { recursive: true });
  await cp(join(ROOT, "supabase/templates"), join(work, "supabase/templates"), { recursive: true });
  const opts = { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 };
  await run(SUPABASE, ["start", "--workdir", work, "-x", "studio,postgres-meta,edge-runtime,logflare,vector,imgproxy"], opts);
  const { stdout } = await run(SUPABASE, ["status", "-o", "env", "--workdir", work], opts);
  const env = Object.fromEntries([...stdout.matchAll(/^([A-Z_]+)="?([^"\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
  const lines = {
    MODE_DEMO: "oui",
    NEXT_PUBLIC_SUPABASE_URL: env.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY || env.ANON_KEY,
    SUPABASE_SECRET_KEY: env.SECRET_KEY || env.SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SITE_URL: "http://localhost:3012",
    DEMO_DB_URL: env.DB_URL,
    DEMO_MOT_DE_PASSE: await localPassword(),
  };
  await writeFile(join(ROOT, ".env.demo.local"), Object.entries(lines).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
  console.log(`Base de démonstration locale : ${env.API_URL}`);
  return lines;
}

const env = LOCAL ? { ...process.env, ...(await startLocalStack()) } : process.env;
if (env.MODE_DEMO !== "oui") {
  console.error("Refusé : MODE_DEMO=oui manquant. Ce script efface le contenu de la base visée.");
  process.exit(1);
}
const dbUrl = env.DEMO_DB_URL;
if (!dbUrl || /:563\d\d\b/.test(dbUrl) || /:563\d\d\b/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
  console.error("Refusé : DEMO_DB_URL absente ou base locale de développement (563xx).");
  process.exit(1);
}

const password = env.DEMO_MOT_DE_PASSE?.trim();
if (demoPasswordProblem(password)) {
  console.error(`Refusé : ${demoPasswordProblem(password)}`);
  process.exit(1);
}

const local = /\/\/[^@]*@?(localhost|127\.0\.0\.1)[:/]/.test(dbUrl);
const sql = postgres(dbUrl, { max: 1, prepare: false, onnotice: () => {}, connection: { application_name: "ccaimag-demo" } });
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
try {
  const { seconds } = await loadDemo({ sql, admin, password, randomPasswords: !local, log: (m) => console.log(m) });
  console.log(`Démonstration prête (${seconds} s).`);
} catch (e) {
  console.error(`Échec du chargement : ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
