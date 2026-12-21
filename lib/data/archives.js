import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ARCHIVE_PAGE_SIZE } from "@/lib/validation/archives";
import { UUID_RE } from "@/lib/validation/companies";

// Lectures des archives : toutes avec le client de l'agent, la RLS fait le tri.

const page = (v) => Math.max(1, Math.min(10_000, Number.parseInt(v, 10) || 1));
const text = (v, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const like = (v) => v.replace(/[\\%(),"]/g, " ").replaceAll("_", "\\_").trim();
const range = (p) => [(p - 1) * ARCHIVE_PAGE_SIZE, p * ARCHIVE_PAGE_SIZE - 1];

export function parseArchiveParams(params) {
  return {
    page: page(params?.page),
    q: text(params?.q),
    etat: text(params?.etat, 20),
    service: UUID_RE.test(params?.service ?? "") ? params.service : null,
  };
}

const DOC = "id, registration_number, title, status, confidentiality_rank, registered_at, document_date, department:departments(id, code, name)";

function search(query, q) {
  return q ? query.or(`title.ilike.%${like(q)}%,registration_number.ilike.%${like(q)}%`) : query;
}

export async function listDepartments() {
  const supabase = await createClient();
  const { data } = await supabase.from("departments").select("id, code, name").eq("is_active", true).order("name");
  return data ?? [];
}

// Documents prêts à verser : clos par défaut, ou tous les enregistrés sans circuit en cours.
export async function listToArchive({ q, page: p, etat }) {
  const supabase = await createClient();
  const statuses = etat === "tous" ? ["closed", "validated", "registered"] : ["closed"];
  const query = search(supabase.from("documents").select(DOC, { count: "exact" }).in("status", statuses), q)
    .order("registered_at", { ascending: true })
    .range(...range(p));
  const { data, count } = await query;
  return { rows: data ?? [], total: count ?? 0 };
}

export async function listArchived({ q, page: p }) {
  const supabase = await createClient();
  const query = search(
    supabase.from("documents").select(`${DOC}, archive:archive_records(archived_at, location, sae_reference)`, { count: "exact" }).eq("status", "archived"),
    q,
  )
    .order("registration_number", { ascending: false })
    .range(...range(p));
  const { data, count } = await query;
  return { rows: data ?? [], total: count ?? 0 };
}

export async function listSchedule({ etat, service, page: p }) {
  const supabase = await createClient();
  const view = ["due", "all"].includes(etat) ? etat : "soon";
  const { data } = await supabase.rpc("retention_schedule", {
    p_view: view,
    p_department_id: service,
    p_limit: ARCHIVE_PAGE_SIZE,
    p_offset: (p - 1) * ARCHIVE_PAGE_SIZE,
  });
  return { view, rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
}

const REVIEW = `id, status, first_approver, due_on, disposition, opened_at, first_approved_at, second_approved_at, decided_at, decision_reason,
  postponed_until, destroyed_at,
  document:documents(id, registration_number, title, status, department_id, confidentiality_rank, holds:legal_holds(id, released_at)),
  first:profiles!retention_reviews_first_approver_fkey(full_name),
  second:profiles!retention_reviews_second_approver_fkey(full_name),
  decider:profiles!retention_reviews_decided_by_fkey(full_name)`;

export async function listReviews({ etat, page: p }) {
  const supabase = await createClient();
  const statuses = etat === "decidees" ? ["kept", "postponed", "destroyed"] : ["open", "approved_once", "approved"];
  const { data, count } = await supabase
    .from("retention_reviews")
    .select(REVIEW, { count: "exact" })
    .in("status", statuses)
    .order(etat === "decidees" ? "decided_at" : "due_on", { ascending: etat !== "decidees", nullsFirst: false })
    .range(...range(p));
  return { rows: (data ?? []).filter((r) => r.document), total: count ?? 0 };
}

export async function listHolds({ page: p }) {
  const supabase = await createClient();
  const { data, count } = await supabase
    .from("legal_holds")
    .select("id, reason, set_at, document:documents(id, registration_number, title, department_id), setter:profiles!legal_holds_set_by_fkey(full_name)", {
      count: "exact",
    })
    .is("released_at", null)
    .order("set_at", { ascending: false })
    .range(...range(p));
  return { rows: (data ?? []).filter((r) => r.document), total: count ?? 0 };
}

export async function listEvents({ page: p, etat }) {
  const supabase = await createClient();
  let query = supabase
    .from("archive_events")
    .select("id, event, reason, details, created_at, document:documents(id, registration_number, title), actor:profiles(full_name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(...range(p));
  if (etat === "eliminations") query = query.eq("event", "destroyed");
  const { data, count } = await query;
  return { rows: (data ?? []).filter((r) => r.document), total: count ?? 0 };
}

// Compteurs des onglets : ce qui attend une décision.
export async function getArchiveCounts() {
  const supabase = await createClient();
  const [reviews, holds] = await Promise.all([
    supabase.from("retention_reviews").select("id", { count: "exact", head: true }).in("status", ["open", "approved_once", "approved"]),
    supabase.from("legal_holds").select("id", { count: "exact", head: true }).is("released_at", null),
  ]);
  return { revues: reviews.count ?? 0, gels: holds.count ?? 0 };
}

export async function listRules() {
  const supabase = await createClient();
  const [categories, types, rules] = await Promise.all([
    supabase.from("document_categories").select("id, code, label, parent_id, sort_order, is_active").order("code"),
    supabase.from("document_types").select("id, code, label, category_id, is_active").order("label"),
    supabase.from("retention_rules").select("*, editor:profiles!retention_rules_updated_by_fkey(full_name)").eq("is_active", true),
  ]);
  return { categories: categories.data ?? [], types: types.data ?? [], rules: rules.data ?? [] };
}

// Conservation d'un document (fiche) : règle, échéance, gel, versement, revue, texte extrait.
export async function getDocumentConservation(documentId) {
  const supabase = await createClient();
  const [retention, hold, record, review, texts] = await Promise.all([
    supabase.rpc("document_retention", { p_document_id: documentId }),
    supabase
      .from("legal_holds")
      .select("id, reason, set_at, setter:profiles!legal_holds_set_by_fkey(full_name)")
      .eq("document_id", documentId)
      .is("released_at", null)
      .maybeSingle(),
    supabase.from("archive_records").select("archived_at, location, sae_reference").eq("document_id", documentId).maybeSingle(),
    supabase.from("retention_reviews").select(REVIEW).eq("document_id", documentId).order("opened_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("document_texts").select("version_id, status, method, pages").eq("document_id", documentId),
  ]);
  return {
    rule: retention.data?.[0] ?? null,
    hold: hold.data ?? null,
    record: record.data ?? null,
    review: review.data ?? null,
    texts: texts.data ?? [],
  };
}
