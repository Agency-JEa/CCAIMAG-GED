"use server";

import { redirect } from "next/navigation";
import { can, requireUser } from "@/lib/auth/session";
import { decodeText, looksBinary, looksLikeSpreadsheet, parseCsv } from "@/lib/companies/csv";
import { autoMapping, sanitizeMapping, simulateImport } from "@/lib/companies/importer";
import { parseXlsx } from "@/lib/companies/xlsx";
import { getCompanyReferences } from "@/lib/data/companies";
import { getAllImportRows, getCompaniesForMatching, getImportBatch } from "@/lib/data/imports";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

// Import du fichier consulaire, en étapes :
// 1. dépôt du fichier (conservé tel quel, en lecture seule, dans un bucket privé) ;
// 2. correspondance des colonnes, proposée automatiquement ;
// 3. simulation : rien n'est écrit dans le référentiel, chaque ligne reçoit un verdict ;
// 4. application, après relecture ; 5. annulation possible du lot entier.
// Toutes les écritures passent par le client de l'agent : RLS et droits par colonne s'appliquent.

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_ROWS = 20_000;

async function guard() {
  const ctx = await requireUser();
  if (!can(ctx, "companies.import")) return { error: "Vous n'avez pas le droit d'importer le fichier consulaire." };
  return { ctx };
}

function safeFileName(name) {
  const base = String(name ?? "fichier")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base || "fichier.csv";
}

export async function uploadImport(_prev, formData) {
  const { error: denied } = await guard();
  if (denied) return { message: denied };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { message: "Choisissez le fichier à importer." };
  if (file.size > MAX_BYTES) return { message: "Fichier trop volumineux : 20 Mo au maximum." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let parsed;
  let contentType = "text/csv";
  if (/\.(xls|ods)$/i.test(file.name) || (looksLikeSpreadsheet(bytes) && !isZip)) {
    return { message: "Format non lu : enregistrez le fichier en « Classeur Excel (.xlsx) » ou en « CSV UTF-8 », puis déposez-le." };
  }
  if (isZip || /\.(xlsx|xlsm)$/i.test(file.name)) {
    try {
      parsed = await parseXlsx(bytes, { maxRows: MAX_ROWS + 1 });
    } catch (e) {
      return { message: e.message };
    }
    contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  } else {
    if (!/\.(csv|txt)$/i.test(file.name)) return { message: "Formats acceptés : Excel (.xlsx) ou CSV (.csv)." };
    const text = decodeText(bytes);
    if (looksBinary(text)) return { message: "Ce fichier n'est pas un fichier texte CSV." };
    try {
      parsed = parseCsv(text, { maxRows: MAX_ROWS + 1 });
    } catch (e) {
      return { message: e.message };
    }
  }
  const [head, ...body] = parsed.rows;
  if (head?.cells[0] === "Origine" && body.length === 0) {
    return { message: "Le classeur de la Chambre est reconnu, mais aucune entreprise n'y est saisie." };
  }
  if (!head || body.length === 0) return { message: "Le fichier ne contient aucune ligne de données sous les en-têtes." };

  const headers = head.cells.map((h, i) => h.replace(/\s+/g, " ").trim().slice(0, 120) || `Colonne ${i + 1}`);
  const mapping = autoMapping(headers);
  const supabase = await createClient();

  const { data: batch, error: batchError } = await supabase
    .from("company_import_batches")
    .insert({ file_name: file.name.slice(0, 255), file_size: file.size, headers, mapping, row_count: body.length })
    .select("id")
    .single();
  if (batchError) return { message: "Enregistrement de l'import impossible." };

  const fail = async (message) => {
    await supabase.from("company_import_batches").update({ status: "cancelled" }).eq("id", batch.id);
    return { message };
  };

  // Le fichier d'origine est conservé tel quel (ni modification ni suppression possibles).
  const path = `${batch.id}/${safeFileName(file.name)}`;
  const { error: storageError } = await supabase.storage
    .from("imports-consulaires")
    .upload(path, bytes, { contentType, upsert: false });
  if (storageError) return fail("Le fichier n'a pas pu être conservé. Réessayez.");
  await supabase.from("company_import_batches").update({ file_path: path }).eq("id", batch.id);

  for (let i = 0; i < body.length; i += 1000) {
    const chunk = body.slice(i, i + 1000).map((r) => ({ batch_id: batch.id, row_number: r.line, raw: r.cells }));
    const { error } = await supabase.from("company_import_rows").insert(chunk);
    if (error) return fail("Lecture des lignes interrompue. Réessayez.");
  }

  redirect(`/entreprises/import/${batch.id}`);
}

/** Enregistre la correspondance des colonnes puis simule aussitôt : une étape de moins. */
export async function simulateBatch(batchId, _prev, formData) {
  const { error: denied } = await guard();
  if (denied) return { message: denied };
  if (!UUID_RE.test(batchId)) return { message: "Import introuvable." };

  const batch = await getImportBatch(batchId);
  if (!batch) return { message: "Import introuvable." };
  if (!["uploaded", "simulated"].includes(batch.status)) return { message: "Cet import ne peut plus être modifié." };

  const input = Object.fromEntries([...formData.entries()].filter(([k]) => k.startsWith("map_")).map(([k, v]) => [k.slice(4), v]));
  const mapping = sanitizeMapping(input, batch.headers.length);
  if (mapping.legal_name == null) return { message: "Indiquez la colonne qui contient la raison sociale." };

  const supabase = await createClient();
  const { error: mapError } = await supabase.from("company_import_batches").update({ mapping, status: "uploaded" }).eq("id", batchId);
  if (mapError) return { message: "Enregistrement de la correspondance impossible." };

  const [rows, refs, existing] = await Promise.all([getAllImportRows(batchId), getCompanyReferences(), getCompaniesForMatching()]);
  const { results, stats } = simulateImport(
    rows.map((r) => ({ row_number: r.row_number, cells: Array.isArray(r.raw) ? r.raw : [] })),
    mapping,
    refs,
    existing,
  );

  const { error } = await supabase.rpc("save_import_simulation", { p_batch_id: batchId, p_rows: results, p_stats: stats });
  if (error) return { message: "La simulation n'a pas pu être enregistrée. Réessayez." };
  redirect(`/entreprises/import/${batchId}`);
}

export async function applyBatch(batchId, _prev, formData) {
  const { error: denied } = await guard();
  if (denied) return { message: denied };
  if (!UUID_RE.test(batchId)) return { message: "Import introuvable." };
  const allowUpdates = formData.get("allow_updates") === "on";

  const supabase = await createClient();
  const { error } = await supabase.rpc("apply_company_import", { p_batch_id: batchId, p_allow_updates: allowUpdates });
  if (error) return { message: error.code === "22023" ? error.message : "L'import n'a pas pu être appliqué." };
  redirect(`/entreprises/import/${batchId}?applique=1`);
}

export async function rollbackBatch(batchId) {
  const { error: denied } = await guard();
  if (denied) return { message: denied };
  if (!UUID_RE.test(batchId)) return { message: "Import introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rollback_company_import", { p_batch_id: batchId });
  if (error) return { message: error.code === "22023" ? error.message : "L'annulation a échoué." };
  redirect(`/entreprises/import/${batchId}?annule=1`);
}

export async function cancelBatch(batchId) {
  const { error: denied } = await guard();
  if (denied) return { message: denied };
  if (!UUID_RE.test(batchId)) return { message: "Import introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_import_batches")
    .update({ status: "cancelled" })
    .eq("id", batchId)
    .in("status", ["uploaded", "simulated"])
    .select("id");
  if (error || !data?.length) return { message: "Cet import ne peut plus être abandonné." };
  redirect("/entreprises/import?abandonne=1");
}
