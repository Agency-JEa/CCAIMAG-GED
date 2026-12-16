import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { searchPattern, UUID_RE } from "@/lib/validation/companies";

export const PAGE_SIZE = 25;

/** Référentiels des listes déroulantes (lus une fois par requête). */
export const getCompanyReferences = cache(async () => {
  const supabase = await createClient();
  const [provinces, legalForms, sectors, activities] = await Promise.all([
    supabase.from("ref_provinces").select("code, label").eq("is_active", true).order("sort_order"),
    supabase.from("ref_legal_forms").select("code, label").eq("is_active", true).order("sort_order"),
    supabase.from("ref_sectors").select("code, label").eq("is_active", true).order("sort_order"),
    supabase.from("ref_activities").select("code, label, sector_code").eq("is_active", true).order("sort_order"),
  ]);
  for (const r of [provinces, legalForms, sectors, activities]) {
    if (r.error) throw new Error("Lecture des référentiels impossible.");
  }
  const byCode = (rows) => Object.fromEntries(rows.map((r) => [r.code, r.label]));
  return {
    provinces: provinces.data,
    legalForms: legalForms.data,
    sectors: sectors.data,
    activities: activities.data,
    labels: {
      provinces: byCode(provinces.data),
      legalForms: byCode(legalForms.data),
      sectors: byCode(sectors.data),
      activities: byCode(activities.data),
    },
  };
});

/** Filtres de la liste, nettoyés : seules des valeurs connues passent à la requête. */
export function parseCompanyFilters(params, refs) {
  const pick = (value, allowed) => (typeof value === "string" && allowed.includes(value) ? value : "");
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1));
  return {
    q: typeof params?.q === "string" ? params.q.slice(0, 100) : "",
    status: pick(params?.statut, ["active", "suspended", "struck_off"]),
    sector: pick(params?.secteur, refs.sectors.map((s) => s.code)),
    province: pick(params?.province, refs.provinces.map((p) => p.code)),
    activity: pick(params?.activite, refs.activities.map((a) => a.code)),
    page,
  };
}

function applyFilters(query, filters) {
  const pattern = searchPattern(filters.q);
  if (pattern) query = query.ilike("search_text", pattern);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.sector) query = query.eq("sector_code", filters.sector);
  if (filters.province) query = query.eq("province_code", filters.province);
  if (filters.activity) query = query.eq("company_activities.activity_code", filters.activity);
  return query;
}

const LIST_COLUMNS = "id, consular_number, legal_name, trade_name, sector_code, city, province_code, status, updated_at";

export async function listCompanies(filters) {
  const supabase = await createClient();
  const select = filters.activity ? `${LIST_COLUMNS}, company_activities!inner(activity_code)` : LIST_COLUMNS;
  const from = (filters.page - 1) * PAGE_SIZE;
  const { data, count, error } = await applyFilters(supabase.from("companies").select(select, { count: "exact" }), filters)
    .order("legal_name")
    .range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error("Lecture du référentiel impossible.");
  return { rows: data, total: count ?? 0 };
}

/** Toutes les fiches correspondant aux filtres, par lots (export). Plafond de sécurité. */
export async function listCompaniesForExport(filters, columns, max = 50_000) {
  const supabase = await createClient();
  const select = filters.activity ? `${columns}, company_activities!inner(activity_code)` : columns;
  const rows = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await applyFilters(supabase.from("companies").select(select), filters)
      .order("legal_name")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error("Lecture du référentiel impossible.");
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

export async function getCompanyCounts() {
  const supabase = await createClient();
  const statuses = ["active", "suspended", "struck_off"];
  const results = await Promise.all(
    statuses.map((s) => supabase.from("companies").select("id", { count: "exact", head: true }).eq("status", s)),
  );
  return Object.fromEntries(statuses.map((s, i) => [s, results[i].count ?? 0]));
}

/** Fiche complète, ou null si introuvable ou non autorisée (la RLS décide). */
export async function getCompany(id) {
  if (!UUID_RE.test(String(id))) return null;
  const supabase = await createClient();
  const { data: company, error } = await supabase
    .from("companies")
    .select(
      `*, creator:profiles!companies_created_by_fkey(full_name), editor:profiles!companies_updated_by_fkey(full_name),
       contacts:company_contacts(id, full_name, role, phone, email, is_primary),
       activities:company_activities(id, activity_code, is_main),
       memberships:company_memberships(id, year, status, amount, paid_on, receipt_reference, notes),
       statuses:company_status_history(id, from_status, to_status, reason, decided_on, created_at, decider:profiles!company_status_history_decided_by_fkey(full_name))`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Lecture de la fiche impossible.");
  if (!company) return null;
  company.contacts.sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.full_name.localeCompare(b.full_name));
  company.activities.sort((a, b) => Number(b.is_main) - Number(a.is_main));
  company.memberships.sort((a, b) => b.year - a.year);
  company.statuses.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return company;
}

export async function getCompanyHistory(id) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("company_history", { p_company_id: id, p_limit: 200 });
  if (error) throw new Error("Lecture de l'historique impossible.");
  return data;
}

/** Fiches dont le nom ressemble (avertissement de doublon à la création). */
export async function findSimilarCompanies(name, excludeId = null) {
  const words = String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !["sarl", "sas", "societe", "ets", "etablissements", "entreprise", "demo"].includes(w));
  if (words.length === 0) return [];
  const supabase = await createClient();
  let query = supabase.from("companies").select("id, consular_number, legal_name, city, status").limit(5);
  for (const w of words.slice(0, 4)) query = query.ilike("search_text", `%${w}%`);
  if (excludeId) query = query.neq("id", excludeId);
  const { data } = await query;
  return data ?? [];
}
