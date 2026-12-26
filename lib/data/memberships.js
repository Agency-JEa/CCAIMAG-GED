import "server-only";
import { cache } from "react";
import { PIECE_LABELS, PIECES } from "@/lib/memberships/form";
import { createClient } from "@/lib/supabase/server";
import { searchPattern, UUID_RE } from "@/lib/validation/companies";

export const PAGE_SIZE = 25;

export const VIEWS = {
  dossiers: "Dossiers",
  renouveler: "À renouveler",
  completer: "Fiches à compléter",
};

export function currentYear() {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville", year: "numeric" }).format(new Date()));
}

export const getFees = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ref_membership_fees")
    .select("code, label, legal_forms, national_amount, foreign_amount, updated_at")
    .order("sort_order");
  if (error) throw new Error("Lecture du barème impossible.");
  return data;
});

export function parseMembershipFilters(params) {
  const pick = (v, allowed, fallback = "") => (typeof v === "string" && allowed.includes(v) ? v : fallback);
  return {
    view: pick(params?.vue, Object.keys(VIEWS), "dossiers"),
    q: typeof params?.q === "string" ? params.q.slice(0, 100) : "",
    state: pick(params?.etat, ["draft", "unpaid", "pieces", "paid", "cancelled"]),
    page: Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1)),
  };
}

const LIST = `id, reference, kind, entity_type, year, status, amount, paid_on, pieces, created_at, company_id, name:form->>legal_name,
  company:companies(id, legal_name, consular_number)`;

// Dossiers enregistrés dont une pièce attendue manque.
const INCOMPLETE = `and(status.eq.registered,entity_type.eq.company,pieces.not.cs.{${PIECES.company.map(([c]) => c).join(",")}}),and(status.eq.registered,entity_type.eq.cooperative,pieces.not.cs.{${PIECES.cooperative.map(([c]) => c).join(",")}})`;

function applyState(query, state) {
  if (state === "draft") return query.eq("status", "draft");
  if (state === "unpaid") return query.eq("status", "registered").is("paid_on", null);
  if (state === "paid") return query.eq("status", "registered").not("paid_on", "is", null);
  if (state === "pieces") return query.or(INCOMPLETE);
  if (state === "cancelled") return query.eq("status", "cancelled");
  return query.neq("status", "cancelled");
}

export async function listApplications({ q = "", state = "", page = 1 } = {}, size = PAGE_SIZE) {
  const supabase = await createClient();
  const from = (page - 1) * size;
  let query = applyState(supabase.from("membership_applications").select(LIST, { count: "exact" }), state);
  const term = q.trim();
  // Un numéro de dossier se cherche par sa référence, le reste par le nom saisi.
  if (/^adh/i.test(term)) query = query.ilike("reference", `${term.replace(/[\\%_]/g, "\\$&")}%`);
  else if (term) query = query.ilike("form->>legal_name", `%${term.replace(/[\\%_]/g, "\\$&")}%`);
  const { data, count, error } = await query.order("created_at", { ascending: false }).order("id").range(from, from + size - 1);
  if (error) throw new Error("Lecture des dossiers impossible.");
  return { rows: data, total: count ?? 0 };
}

/** Entreprises actives dont la cotisation de l'année n'est pas réglée, ou fiches incomplètes. */
export async function listFollowup(view, { q = "", page = 1 } = {}, size = PAGE_SIZE) {
  const supabase = await createClient();
  const from = (page - 1) * size;
  let query = supabase
    .from("company_followup")
    .select("id, consular_number, legal_name, sector_code, category_code, city, phone, whatsapp, email, legal_representative, last_paid_year, missing", { count: "exact" })
    .eq("status", "active");
  query =
    view === "renouveler"
      ? query.or(`last_paid_year.is.null,last_paid_year.lt.${currentYear()}`).order("last_paid_year", { ascending: false, nullsFirst: false })
      : query.neq("missing", "{}");
  const pattern = searchPattern(q);
  if (pattern) query = query.ilike("search_text", pattern);
  const { data, count, error } = await query.order("legal_name").order("id").range(from, from + size - 1);
  if (error) throw new Error("Lecture du suivi impossible.");
  return { rows: data, total: count ?? 0 };
}

export async function getMembershipOverview() {
  const supabase = await createClient();
  const year = currentYear();
  const head = { count: "exact", head: true };
  const apps = () => supabase.from("membership_applications").select("id", head);
  const follow = () => supabase.from("company_followup").select("id", head).eq("status", "active");
  const results = await Promise.all([
    applyState(apps(), "draft"),
    applyState(apps(), "unpaid"),
    applyState(apps(), "pieces"),
    supabase.from("company_memberships").select("id", head).eq("year", year).eq("status", "paid"),
    follow().or(`last_paid_year.is.null,last_paid_year.lt.${year}`),
    follow().neq("missing", "{}"),
    follow(),
  ]);
  if (results.some((r) => r.error)) throw new Error("Lecture du suivi des adhésions impossible.");
  const [drafts, unpaid, pieces, paid, renewals, incomplete, companies] = results.map((r) => r.count ?? 0);
  return { year, drafts, unpaid, pieces, paid, renewals, incomplete, companies };
}

/** Nombre de fiches actives par section. */
export async function countBySection(sectors) {
  const supabase = await createClient();
  const results = await Promise.all(
    sectors.map((s) => supabase.from("companies").select("id", { count: "exact", head: true }).eq("status", "active").eq("sector_code", s.code)),
  );
  return sectors.map((s, i) => ({ label: s.label, value: results[i].count ?? 0 }));
}

export async function getApplication(id) {
  if (!UUID_RE.test(String(id))) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("membership_applications")
    .select(
      `*, company:companies(id, legal_name, consular_number, legal_representative, phone, whatsapp, email),
       creator:profiles!membership_applications_created_by_fkey(full_name),
       registrar:profiles!membership_applications_registered_by_fkey(full_name),
       files:membership_application_files(id, piece, created_at, document:documents(id, version:document_versions!documents_current_version_fkey(id, original_filename)))`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Lecture du dossier impossible.");
  if (!data) return null;
  const files = data.files
    .filter((f) => f.document?.version)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((f) => ({
      id: f.id,
      piece: f.piece,
      name: f.document.version.original_filename || PIECE_LABELS[f.piece],
      href: `/documents/${f.document.id}/fichier?version=${f.document.version.id}&mode=apercu`,
    }));
  return { ...data, files };
}

/** Contenu du dernier dossier enregistré d'une entreprise (préremplit la réinscription). */
export async function getLastForm(companyId) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("membership_applications")
    .select("form, entity_type, fee_code, fee_regime")
    .eq("company_id", companyId)
    .eq("status", "registered")
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

/** Dossier déjà ouvert pour cette entreprise et cette année, s'il existe. */
export async function findOpenApplication(companyId, year) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("membership_applications")
    .select("id, reference, status")
    .eq("company_id", companyId)
    .eq("year", year)
    .neq("status", "cancelled")
    .maybeSingle();
  return data;
}
