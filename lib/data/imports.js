import "server-only";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { IMPORT_FIELDS } from "@/lib/companies/importer";

export const ROWS_PAGE_SIZE = 50;
export const OUTCOMES = ["create", "update", "unchanged", "duplicate", "error"];

export async function listImportBatches(limit = 20) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_import_batches")
    .select("id, file_name, row_count, status, stats, created_at, applied_at, rolled_back_at, creator:profiles!company_import_batches_created_by_fkey(full_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Lecture des imports impossible.");
  return data;
}

export async function getImportBatch(id) {
  if (!UUID_RE.test(String(id))) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_import_batches")
    .select(
      `*, creator:profiles!company_import_batches_created_by_fkey(full_name),
       applier:profiles!company_import_batches_applied_by_fkey(full_name),
       roller:profiles!company_import_batches_rolled_back_by_fkey(full_name)`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Lecture de l'import impossible.");
  return data;
}

/** Lignes d'un lot, filtrées par résultat de simulation, paginées. */
export async function getImportRows(batchId, { outcome = "", page = 1 } = {}) {
  const supabase = await createClient();
  const from = (page - 1) * ROWS_PAGE_SIZE;
  let query = supabase
    .from("company_import_rows")
    .select("row_number, raw, data, outcome, messages, company_id, changes, applied_outcome", { count: "exact" })
    .eq("batch_id", batchId)
    .order("row_number")
    .range(from, from + ROWS_PAGE_SIZE - 1);
  if (outcome === "warning") query = query.in("outcome", ["create", "update", "unchanged"]).neq("messages", "{}");
  else if (OUTCOMES.includes(outcome)) query = query.eq("outcome", outcome);
  const { data, count, error } = await query;
  if (error) throw new Error("Lecture des lignes impossible.");
  return { rows: data, total: count ?? 0 };
}

/** Toutes les lignes brutes d'un lot (simulation), par paquets de 1000. */
export async function getAllImportRows(batchId, columns = "row_number, raw") {
  const supabase = await createClient();
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("company_import_rows")
      .select(columns)
      .eq("batch_id", batchId)
      .order("row_number")
      .range(from, from + 999);
    if (error) throw new Error("Lecture des lignes impossible.");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/** Fiches existantes, réduites aux colonnes que l'import compare. */
export async function getCompaniesForMatching() {
  const supabase = await createClient();
  const columns = ["id", ...IMPORT_FIELDS.map((f) => f.key)].join(", ");
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("companies").select(columns).order("id").range(from, from + 999);
    if (error) throw new Error("Lecture du référentiel impossible.");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
