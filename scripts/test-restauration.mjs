// Test de restauration : prouve qu'une sauvegarde se restaure vraiment, sans toucher à la base de travail.
//
//   npm run restauration:test                      # dernière sauvegarde de sauvegardes/
//   npm run restauration:test -- sauvegardes/<date> # une sauvegarde précise
//   npm run restauration:test -- --garder           # laisse le projet de restauration démarré pour l'inspecter
//
// Étapes (les mêmes qu'une vraie restauration, voir docs/exploitation.md) :
//  1. vérifie les empreintes de la sauvegarde (SHA256SUMS) ;
//  2. démarre un projet Supabase local jetable (ports 564xx) et y rejoue les migrations du dépôt ;
//     le schéma vient des migrations, pas de schema.sql : le dump de schéma omet les règles du stockage
//     et les déclencheurs posés sur les comptes (auth), qui disparaîtraient ;
//  3. vide les tables remplies par les migrations puis charge data.sql (déclencheurs suspendus) ;
//  4. renvoie chaque fichier dans le stockage, à son chemin d'origine ;
//  5. contrôle : lignes par table, empreinte de chaque fichier relu, schéma identique à schema.sql,
//     tâches planifiées, droits (un visiteur anonyme ne voit aucun document) ;
//  6. écrit rapport-restauration.md dans le dossier de la sauvegarde, puis supprime le projet jetable.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { copyRowCounts, parseSha256sums, restorationConfig, safeStoragePath } from "../lib/exploitation.js";

const run = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;
const SUPABASE = join(ROOT, "node_modules/.bin/supabase");
const PROJECT = "ccaimag-restauration";
const DB_CONTAINER = `supabase_db_${PROJECT}`;
const KEEP = process.argv.includes("--garder");
const opts = { timeout: 20 * 60_000, maxBuffer: 256 * 1024 * 1024 };

const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
const backupsRoot = join(ROOT, "sauvegardes");
const backup = arg ? resolve(arg) : join(backupsRoot, (await readdir(backupsRoot)).filter((d) => !d.startsWith(".")).sort().at(-1) ?? "");
const started = new Date();
const report = [];
const failures = [];
const step = (msg) => {
  console.log(msg);
  report.push(`- ${msg}`);
};
const fail = (msg) => {
  console.error(`ÉCHEC : ${msg}`);
  failures.push(msg);
};
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

// psql dans le conteneur jetable, en super-utilisateur (indispensable pour suspendre les déclencheurs).
function psql(sql, { file } = {}) {
  return new Promise((ok, ko) => {
    const child = spawn("docker", ["exec", "-i", DB_CONTAINER, "psql", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-X", "-q", "-At"]);
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? ok(out) : ko(new Error(err.trim() || `psql code ${code}`))));
    child.stdin.end(file ? file : sql);
  });
}

console.log(`Sauvegarde testée : ${backup}`);

// 1. Intégrité de la sauvegarde.
const sums = parseSha256sums(await readFile(join(backup, "SHA256SUMS"), "utf8"));
let altered = 0;
for (const { hash, path } of sums) {
  if (path.split("/").some((p) => p === ".." || p === "") || path.startsWith("/")) {
    console.error(`ÉCHEC : chemin refusé dans SHA256SUMS : ${path}`);
    process.exit(1);
  }
  if (sha(await readFile(join(backup, path))) !== hash) altered++;
}
// Une sauvegarde altérée n'est jamais chargée : data.sql s'exécute en super-utilisateur.
if (altered) {
  console.error(`ÉCHEC : ${altered} fichier(s) de la sauvegarde ne correspondent plus à SHA256SUMS. Restauration abandonnée.`);
  process.exit(1);
}
step(`Intégrité : ${sums.length} fichiers conformes à SHA256SUMS.`);

const data = await readFile(join(backup, "data.sql"), "utf8");
const expectedRows = copyRowCounts(data);
const inventory = JSON.parse(await readFile(join(backup, "fichiers.json"), "utf8"));
for (const f of inventory) f.rel = safeStoragePath(f.bucket, f.path); // refuse toute sortie du dossier de la sauvegarde

// Le projet jetable publie ses ports sur toutes les interfaces, avec les mots de passe locaux par défaut.
// Une sauvegarde de la production ne s'y restaure que sur un poste isolé du réseau, confirmé explicitement.
const summary = JSON.parse(await readFile(join(backup, "resume.json"), "utf8"));
if (summary.source !== "Supabase local") {
  if (process.env.RESTAURATION_POSTE_ISOLE !== "oui") {
    console.error("Sauvegarde d'un projet en ligne : lancer ce test seulement sur un poste isolé du réseau (pare-feu actif, aucun accès entrant), avec RESTAURATION_POSTE_ISOLE=oui.");
    process.exit(1);
  }
  if (KEEP) {
    console.error("--garder est refusé pour une sauvegarde d'un projet en ligne : les vraies données resteraient exposées.");
    process.exit(1);
  }
}
const backupVersions = (await readFile(join(backup, "migrations.txt"), "utf8")).split("\n").filter(Boolean);
const repoVersions = (await readdir(join(ROOT, "supabase/migrations"))).map((f) => f.slice(0, 14)).filter((v) => /^\d{14}$/.test(v)).sort();
if (backupVersions.join() !== repoVersions.join()) {
  fail(`les migrations du dépôt (${repoVersions.length}) ne sont pas celles de la sauvegarde (${backupVersions.length}) : restaurer depuis la version du dépôt de la date de sauvegarde`);
} else step(`Migrations : les ${repoVersions.length} versions du dépôt sont celles de la sauvegarde.`);

// 2. Projet jetable.
const work = await mkdtemp(join(tmpdir(), "ccaimag-restauration-"));
await mkdir(join(work, "supabase"), { recursive: true });
await writeFile(join(work, "supabase/config.jsonc"), restorationConfig(await readFile(join(ROOT, "supabase/config.jsonc"), "utf8"), PROJECT));
await cp(join(ROOT, "supabase/migrations"), join(work, "supabase/migrations"), { recursive: true });
await cp(join(ROOT, "supabase/templates"), join(work, "supabase/templates"), { recursive: true });

const stopStack = () => run(SUPABASE, ["stop", "--no-backup", "--workdir", work], opts).catch(() => {});
try {
  await stopStack();
  await run(SUPABASE, ["start", "--workdir", work, "-x", "studio,postgres-meta,edge-runtime,logflare,vector,imgproxy,mailpit"], opts);
  const { stdout: envOut } = await run(SUPABASE, ["status", "-o", "env", "--workdir", work], opts);
  const env = Object.fromEntries([...envOut.matchAll(/^([A-Z_]+)="?([^"\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
  const apiUrl = env.API_URL;
  const secret = env.SECRET_KEY || env.SERVICE_ROLE_KEY;
  const publishable = env.PUBLISHABLE_KEY || env.ANON_KEY;
  if (!apiUrl || !secret || !publishable) throw new Error("Clés du projet de restauration introuvables.");
  step(`Projet jetable démarré (${apiUrl}), ${repoVersions.length} migrations rejouées.`);

  // 3. Données : on vide ce que les migrations ont rempli, puis on charge la sauvegarde.
  const tables = [...expectedRows.keys()];
  await psql(
    `begin;
set session_replication_role = replica;
truncate ${tables.join(", ")} cascade;
commit;`,
  );
  await psql(null, { file: `set session_replication_role = replica;\nbegin;\n${data}\ncommit;\n` });
  step(`Données chargées : ${tables.length} tables.`);

  // 4. Fichiers.
  const admin = createClient(apiUrl, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const f of inventory) {
    const bytes = await readFile(join(backup, "fichiers", f.rel));
    const { error } = await admin.storage.from(f.bucket).upload(f.path, bytes, { upsert: true, contentType: f.type || "application/octet-stream" });
    if (error) fail(`renvoi de ${f.bucket}/${f.path} : ${error.message}`);
  }
  step(`Fichiers renvoyés dans le stockage : ${inventory.length}.`);

  // 5. Contrôles.
  const countSql = tables.map((t) => `select '${t.replace(/'/g, "''")}', count(*) from ${t}`).join("\nunion all\n");
  const restored = new Map((await psql(`${countSql};`)).trim().split("\n").filter(Boolean).map((l) => {
    const i = l.lastIndexOf("|");
    return [l.slice(0, i), Number(l.slice(i + 1))];
  }));
  const diffs = tables.filter((t) => restored.get(t) !== expectedRows.get(t));
  if (diffs.length) for (const t of diffs) fail(`${t} : ${restored.get(t)} lignes restaurées, ${expectedRows.get(t)} sauvegardées`);
  else step(`Lignes : ${[...expectedRows.values()].reduce((a, b) => a + b, 0)} lignes, identiques table par table.`);

  let badFiles = 0;
  for (const f of inventory) {
    const { data: blob, error } = await admin.storage.from(f.bucket).download(f.path);
    if (error || sha(Buffer.from(await blob.arrayBuffer())) !== f.sha256) badFiles++;
  }
  if (badFiles) fail(`${badFiles} fichier(s) relus avec une empreinte différente`);
  else step(`Fichiers relus : ${inventory.length} empreintes SHA-256 identiques.`);

  const { stdout: schemaNow } = await run(SUPABASE, ["db", "dump", "--local", "--workdir", work], opts);
  const normalize = (s) => s.split("\n").filter((l) => l.trim() && !l.startsWith("--") && !/^\\(un)?restrict /.test(l)).join("\n");
  if (normalize(schemaNow) !== normalize(await readFile(join(backup, "schema.sql"), "utf8"))) {
    fail("le schéma restauré diffère de schema.sql (dérive entre la base sauvegardée et les migrations du dépôt)");
  } else step("Schéma : identique à schema.sql de la sauvegarde.");

  const jobs = (await psql("select jobname from cron.job order by 1;")).trim().split("\n").filter(Boolean);
  step(`Tâches planifiées présentes : ${jobs.join(", ") || "aucune"}.`);
  if (jobs.length < 3) fail("tâches planifiées manquantes");

  const storagePolicies = Number((await psql("select count(*) from pg_policies where schemaname = 'storage';")).trim());
  const authTriggers = Number((await psql("select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'auth' and not t.tgisinternal;")).trim());
  if (!storagePolicies || !authTriggers) fail(`protections manquantes (règles du stockage : ${storagePolicies}, déclencheurs sur les comptes : ${authTriggers})`);
  else step(`Protections : ${storagePolicies} règles d'accès au stockage, ${authTriggers} déclencheurs sur les comptes.`);

  const anon = createClient(apiUrl, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: seen } = await anon.from("documents").select("id").limit(1);
  if (seen?.length) fail("un visiteur anonyme voit des documents après restauration");
  else step("Droits : un visiteur anonyme ne voit aucun document.");
} catch (e) {
  fail(e.message);
} finally {
  if (KEEP) step(`Projet de restauration laissé démarré (${work}). Arrêt : npx supabase stop --no-backup --workdir ${work}`);
  else {
    await stopStack();
    await rm(work, { recursive: true, force: true });
  }
}

const seconds = Math.round((Date.now() - started.getTime()) / 1000);
const verdict = failures.length ? `ÉCHEC (${failures.length} problème(s))` : "RÉUSSI";
await writeFile(
  join(backup, "rapport-restauration.md"),
  `# Test de restauration : ${verdict}\n\n- Date du test : ${started.toISOString()}\n- Durée : ${seconds} s\n- Sauvegarde : ${backup}\n\n## Étapes\n\n${report.join("\n")}\n${failures.length ? `\n## Problèmes\n\n${failures.map((f) => `- ${f}`).join("\n")}\n` : ""}`,
);
console.log(`Test de restauration ${verdict} en ${seconds} s. Rapport : ${join(backup, "rapport-restauration.md")}`);
process.exit(failures.length ? 1 : 0);
