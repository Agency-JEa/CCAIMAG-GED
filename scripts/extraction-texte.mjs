// Service d'extraction du texte des fichiers déposés (local, à côté de l'application).
//
// Lit la file `document_texts` (statut « pending », et « needs_ocr » si Tesseract est installé),
// télécharge chaque fichier depuis le stockage, en extrait le texte et l'enregistre.
//   PDF avec texte   : pdftotext (Poppler)
//   PDF scanné, image : Tesseract (français + anglais), sinon « en attente d'OCR »
//   Word, Excel, PowerPoint, OpenDocument : texte lu dans le fichier (unzip)
//   TXT, CSV         : tel quel
//
// Lancer : npm run extraction            (tourne en continu, toutes les 30 secondes)
//          npm run extraction -- --once  (traite la file une fois puis s'arrête)
//
// Clé secrète lue dans .env.local : ce script tourne sur le serveur, jamais dans un navigateur.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";

const run = promisify(execFile);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY sont requis (.env.local).");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const ONCE = process.argv.includes("--once");
const BATCH = 10;
const MAX_TEXT = 2_000_000;
const MAX_OCR_PAGES = 30;
const TESSERACT = process.env.TESSERACT_PATH || "tesseract";
const IMAGES = new Set(["jpg", "jpeg", "png", "tif", "tiff", "webp"]);
const OFFICE = {
  docx: ["word/document.xml"],
  odt: ["content.xml"],
  ods: ["content.xml"],
  xlsx: ["xl/sharedStrings.xml"],
  pptx: ["ppt/slides/*.xml"],
};

async function hasTesseract() {
  try {
    await run(TESSERACT, ["--version"], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

const clean = (s) =>
  s
    .replaceAll("\u0000", "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);

const opts = { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 };

async function pdfPages(file) {
  try {
    const { stdout } = await run("pdfinfo", [file], opts);
    return Number(/Pages:\s+(\d+)/.exec(stdout)?.[1] ?? 0);
  } catch {
    return 0;
  }
}

async function ocrImage(file) {
  const { stdout } = await run(TESSERACT, [file, "stdout", "-l", "fra+eng"], opts);
  return stdout;
}

async function ocrPdf(file, dir, pages) {
  const last = Math.min(pages || MAX_OCR_PAGES, MAX_OCR_PAGES);
  await run("pdftoppm", ["-r", "200", "-png", "-f", "1", "-l", String(last), file, join(dir, "page")], opts);
  const images = (await readdir(dir)).filter((f) => f.startsWith("page") && f.endsWith(".png")).sort();
  const parts = [];
  for (const img of images) parts.push(await ocrImage(join(dir, img)));
  return parts.join("\n\f\n");
}

async function officeText(file, ext) {
  const parts = [];
  for (const pattern of OFFICE[ext]) {
    try {
      const { stdout } = await run("unzip", ["-p", file, pattern], opts);
      parts.push(stdout);
    } catch {
      // Partie absente : le fichier peut ne pas contenir de texte.
    }
  }
  return parts
    .join("\n")
    .replace(/<\/(w:p|text:p|text:h|a:p|si)>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// Renvoie { status, method, content, pages }.
async function extract(file, ext, dir, ocr) {
  if (ext === "pdf") {
    const pages = await pdfPages(file);
    const { stdout } = await run("pdftotext", ["-enc", "UTF-8", "-layout", file, "-"], opts);
    const text = clean(stdout);
    // Moins de 20 caractères par page : c'est un scan.
    if (text.replace(/\s/g, "").length >= 20 * Math.max(pages, 1)) return { status: "done", method: "pdftotext", content: text, pages };
    if (!ocr) return { status: "needs_ocr", method: null, content: text || null, pages };
    const scanned = clean(await ocrPdf(file, dir, pages));
    return { status: scanned ? "done" : "empty", method: "ocr", content: scanned || null, pages };
  }
  if (IMAGES.has(ext)) {
    if (!ocr) return { status: "needs_ocr", method: null, content: null, pages: 1 };
    const text = clean(await ocrImage(file));
    return { status: text ? "done" : "empty", method: "ocr", content: text || null, pages: 1 };
  }
  if (OFFICE[ext]) {
    const text = clean(await officeText(file, ext));
    return { status: text ? "done" : "empty", method: "office", content: text || null, pages: null };
  }
  if (ext === "txt" || ext === "csv") {
    const text = clean(await readFile(file, "utf8"));
    return { status: text ? "done" : "empty", method: "text", content: text || null, pages: null };
  }
  return { status: "unsupported", method: null, content: null, pages: null };
}

async function processRow(row, ocr) {
  const version = row.document_versions;
  const ext = version.storage_path.split(".").pop().toLowerCase();
  const dir = await mkdtemp(join(tmpdir(), "ccaimag-texte-"));
  try {
    const { data, error } = await supabase.storage.from("documents").download(version.storage_path);
    if (error) throw new Error(`téléchargement impossible : ${error.message}`);
    const file = join(dir, `fichier.${ext}`);
    await writeFile(file, Buffer.from(await data.arrayBuffer()));
    const result = await extract(file, ext, dir, ocr);
    const saved = await supabase
      .from("document_texts")
      .update({ ...result, error: null, attempts: row.attempts + 1, updated_at: new Date().toISOString() })
      .eq("version_id", row.version_id)
      .in("status", ["pending", "needs_ocr"]); // fichier éliminé pendant la lecture : rien n'est réécrit
    if (saved.error) throw new Error(`enregistrement impossible : ${saved.error.message}`);
    console.log(`${version.original_filename} : ${result.status}${result.method ? ` (${result.method})` : ""}`);
  } catch (e) {
    const attempts = row.attempts + 1;
    const saved = await supabase
      .from("document_texts")
      .update({ status: attempts >= 3 ? "failed" : row.status, attempts, error: String(e.message).slice(0, 500), updated_at: new Date().toISOString() })
      .eq("version_id", row.version_id)
      .in("status", ["pending", "needs_ocr"]);
    if (saved.error) throw new Error(`file d'attente inaccessible : ${saved.error.message}`);
    console.error(`${version.original_filename} : échec (${e.message})`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const seen = new Set();

async function tick(ocr) {
  const statuses = ocr ? ["pending", "needs_ocr"] : ["pending"];
  const { data, error } = await supabase
    .from("document_texts")
    .select("version_id, status, attempts, document_versions!inner(storage_path, original_filename, destroyed_at)")
    .in("status", statuses)
    .lt("attempts", 3)
    .is("document_versions.destroyed_at", null)
    .order("created_at")
    .limit(BATCH);
  if (error) throw new Error(error.message);
  // Un fichier n'est repris qu'au passage suivant, jamais en boucle dans le même.
  const fresh = data.filter((row) => !seen.has(row.version_id));
  for (const row of fresh) {
    seen.add(row.version_id);
    await processRow(row, ocr);
  }
  return fresh.length;
}

const ocr = await hasTesseract();
console.log(ocr ? "OCR disponible (Tesseract)." : "OCR non installé : les scans et images restent en attente d'OCR.");
do {
  let n;
  do n = await tick(ocr);
  while (n === BATCH);
  seen.clear();
  if (!ONCE) await new Promise((r) => setTimeout(r, 30_000));
} while (!ONCE);
