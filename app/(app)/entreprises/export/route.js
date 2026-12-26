import { can, getSessionContext } from "@/lib/auth/session";
import { COMPANY_STATUSES } from "@/lib/companies/fields";
import { buildClasseur, CLASSEUR_COLUMNS } from "@/lib/companies/classeur";
import { toCsv } from "@/lib/companies/csv";
import { getCompanyReferences, listCompaniesForExport, parseCompanyFilters } from "@/lib/data/companies";
import { logEvent } from "@/lib/services/audit";

// Export du référentiel, avec les filtres de la liste : CSV, ou classeur Excel au format de la
// Chambre (?format=excel : une feuille par section, un tableau par catégorie).
// Champs exportés : identification et coordonnées professionnelles. Les observations internes
// et les données techniques (identifiants, auteurs) ne sortent pas. Liste à valider par la Chambre.
const COLUMNS = [
  ["consular_number", "Numéro consulaire"],
  ["legal_name", "Raison sociale"],
  ["trade_name", "Nom commercial"],
  ["legal_form_code", "Forme juridique", "legalForms"],
  ["sector_code", "Section", "sectors"],
  ["category_code", "Catégorie", "categories"],
  ["activity_label", "Activité"],
  ["tax_id", "NIF"],
  ["founded_on", "Date de création"],
  ["registered_on", "Date d'inscription"],
  ["address", "Adresse"],
  ["city", "Ville"],
  ["province_code", "Province", "provinces"],
  ["phone", "Téléphone"],
  ["email", "E-mail"],
  ["legal_representative", "Représentant légal"],
  ["manager_name", "Responsable"],
  ["manager_phone", "Téléphone du responsable"],
  ["manager_email", "E-mail du responsable"],
  ["status", "Statut"],
  ["status_changed_on", "Statut depuis le"],
];

const frDate = (v) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "");

export async function GET(request) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.inactive || !can(ctx, "companies.export")) return new Response("Accès refusé.", { status: 403 });

  const refs = await getCompanyReferences();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = parseCompanyFilters(params, refs);
  const excel = params.format === "excel";
  const columns = excel ? [...CLASSEUR_COLUMNS, "sector_code", "category_code", "province_code"] : COLUMNS.map(([k]) => k);
  const rows = await listCompaniesForExport(filters, columns.join(", "));
  const details = { count: rows.length, format: excel ? "excel" : "csv", filters: Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && k !== "page")) };
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

  if (excel) {
    const workbook = buildClasseur(rows, refs, { province: refs.labels.provinces[filters.province] ?? "" });
    await logEvent({ action: "companies.exported", actorId: ctx.userId, details });
    return new Response(workbook, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="base-de-donnees-ccaimag-${day}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const csv = toCsv(
    COLUMNS.map(([, label]) => label),
    rows.map((c) =>
      COLUMNS.map(([key, , ref]) => {
        const v = c[key];
        if (ref) return refs.labels[ref][v] ?? v ?? "";
        if (key === "status") return COMPANY_STATUSES[v]?.label ?? v;
        if (key.endsWith("_on")) return frDate(v);
        return v ?? "";
      }),
    ),
  );

  await logEvent({
    action: "companies.exported",
    actorId: ctx.userId,
    details,
  });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="entreprises-ressortissantes-${day}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
