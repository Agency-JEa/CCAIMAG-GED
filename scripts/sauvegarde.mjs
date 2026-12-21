// Sauvegarde complète de la GED : base de données et fichiers.
//
//   npm run sauvegarde                       # Supabase local
//   SAUVEGARDE_DB_URL=postgresql://... npm run sauvegarde   # projet en ligne (chaîne de connexion directe)
//
// Produit un dossier sauvegardes/<date>/ :
//   roles.sql, schema.sql, data.sql   (outil officiel `supabase db dump`)
//   migrations.txt                    (versions de schéma appliquées : la restauration repart de ces migrations)
//   fichiers/<bucket>/<chemin>        (tous les fichiers du stockage, téléchargés)
//   fichiers.json                     (inventaire : taille, type, empreinte SHA-256)
//   resume.json                       (date, source, nombres de lignes par table)
//   SHA256SUMS                        (empreinte de chaque fichier de la sauvegarde, vérifiable avec sha256sum -c)
//
// Côté serveur uniquement : utilise la clé secrète. Le dossier produit contient des données
// confidentielles : il se chiffre avant de quitter la machine (voir docs/exploitation.md).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { backupFolderName, copyRowCounts, copyTableRows, safeStoragePath, sha256sumsLine } from "../lib/exploitation.js";

// Les fichiers de la sauvegarde ne sont lisibles que par le compte qui la lance.
process.umask(0o077);
const execAsync = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;
const SUPABASE = join(ROOT, "node_modules/.bin/supabase");
const BUCKETS = ["documents", "imports-consulaires"];

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY sont requis.");
  process.exit(1);
}
const dbUrl = process.env.SAUVEGARDE_DB_URL;
// La chaîne de connexion contient le mot de passe : jamais dans un message d'erreur ni un journal.
async function run(cmd, args, options) {
  try {
    return await execAsync(cmd, args, options);
  } catch (e) {
    const hide = (t) => (dbUrl ? String(t ?? "").replaceAll(dbUrl, "<SAUVEGARDE_DB_URL>") : String(t ?? ""));
    throw new Error(`${hide(e.message)}\n${hide(e.stderr)}`.trim());
  }
}
const target = dbUrl ? ["--db-url", dbUrl] : ["--local"];
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const started = new Date();
const dir = join(process.env.SAUVEGARDE_DOSSIER || join(ROOT, "sauvegardes"), backupFolderName(started));
await mkdir(join(dir, "fichiers"), { recursive: true });
console.log(`Sauvegarde dans ${dir}`);

// 1. Base de données (rôles, schéma, données), avec l'outil officiel.
const dumpOpts = { cwd: ROOT, timeout: 30 * 60_000, maxBuffer: 64 * 1024 * 1024 };
await run(SUPABASE, ["db", "dump", ...target, "--role-only", "-f", join(dir, "roles.sql")], dumpOpts);
await run(SUPABASE, ["db", "dump", ...target, "-f", join(dir, "schema.sql")], dumpOpts);
await run(SUPABASE, ["db", "dump", ...target, "--data-only", "--use-copy", "-f", join(dir, "data.sql")], dumpOpts);
const data = await readFile(join(dir, "data.sql"), "utf8");
const rows = Object.fromEntries(copyRowCounts(data));
console.log(`Base : ${Object.keys(rows).length} tables, ${Object.values(rows).reduce((a, b) => a + b, 0)} lignes.`);

// 2. Versions de schéma appliquées (la restauration rejoue ces migrations).
// Hors terminal, la CLI répond en JSON : `remote` = version appliquée sur la base sauvegardée.
// Sinon (tableau), on garde la colonne de la base sauvegardée.
const { stdout: migrationsOut } = await run(SUPABASE, ["migration", "list", ...target], dumpOpts);
let versions;
try {
  versions = JSON.parse(migrationsOut).migrations.map((m) => m.remote).filter(Boolean);
} catch {
  versions = [...migrationsOut.matchAll(/\|\s*`?(\d{14})`?\s*\|/g)].map((m) => m[1]);
}
versions = [...new Set(versions)].sort();
if (!versions.length) throw new Error("Impossible de lire les versions de schéma appliquées.");
await writeFile(join(dir, "migrations.txt"), versions.join("\n") + "\n");

// 3. Fichiers du stockage.
async function listAll(bucket, prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: items, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`Liste ${bucket}/${prefix} : ${error.message}`);
    for (const item of items) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...(await listAll(bucket, path)));
      else out.push({ path, mimetype: item.metadata?.mimetype ?? null });
    }
    if (items.length < 1000) return out;
  }
}

const inventory = [];
for (const bucket of BUCKETS) {
  for (const { path, mimetype } of await listAll(bucket)) {
    const { data: blob, error } = await supabase.storage.from(bucket).download(path);
    if (error) throw new Error(`Téléchargement ${bucket}/${path} : ${error.message}`);
    const bytes = Buffer.from(await blob.arrayBuffer());
    const rel = safeStoragePath(bucket, path);
    await mkdir(dirname(join(dir, "fichiers", rel)), { recursive: true });
    await writeFile(join(dir, "fichiers", rel), bytes);
    inventory.push({ bucket, path, taille: bytes.length, type: mimetype || blob.type || null, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
}
await writeFile(join(dir, "fichiers.json"), JSON.stringify(inventory, null, 2) + "\n");
console.log(`Fichiers : ${inventory.length} (${inventory.reduce((a, f) => a + f.taille, 0)} octets).`);

// 4. Contrôle : chaque version de document encore présente doit correspondre à son empreinte enregistrée.
const byPath = new Map(inventory.filter((f) => f.bucket === "documents").map((f) => [f.path, f]));
const problems = [];
// Les empreintes sont lues dans la sauvegarde de la base elle-même (la clé secrète n'a pas accès à cette table).
for (const v of copyTableRows(data, '"public"."document_versions"')) {
  if (v.destroyed_at || !v.sha256) continue;
  const f = byPath.get(v.storage_path);
  if (!f) problems.push(`Fichier absent du stockage : ${v.storage_path}`);
  else if (f.sha256 !== v.sha256) problems.push(`Empreinte différente : ${v.storage_path}`);
}

// 5. Résumé et empreintes de toute la sauvegarde.
await writeFile(
  join(dir, "resume.json"),
  JSON.stringify(
    {
      date: started.toISOString(),
      duree_secondes: Math.round((Date.now() - started.getTime()) / 1000),
      source: dbUrl ? "projet en ligne" : "Supabase local",
      migrations: versions.length,
      lignes_par_table: rows,
      fichiers: inventory.length,
      anomalies: problems,
    },
    null,
    2,
  ) + "\n",
);

async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.name !== "SHA256SUMS") out.push(p);
  }
  return out;
}
const lines = [];
for (const file of (await walk(dir)).sort()) {
  const hash = createHash("sha256").update(await readFile(file)).digest("hex");
  lines.push(sha256sumsLine(hash, relative(dir, file)));
}
await writeFile(join(dir, "SHA256SUMS"), lines.join("\n") + "\n");
const total = (await Promise.all((await walk(dir)).map((f) => stat(f)))).reduce((a, s) => a + s.size, 0);

if (problems.length) {
  console.error(`Sauvegarde terminée AVEC ANOMALIES (${problems.length}) :\n- ${problems.join("\n- ")}`);
  process.exit(2);
}
console.log(`Sauvegarde terminée et vérifiée : ${lines.length} fichiers, ${(total / 1024 / 1024).toFixed(1)} Mo.`);
