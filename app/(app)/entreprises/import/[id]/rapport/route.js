import { can, getSessionContext } from "@/lib/auth/session";
import { APPLIED_LABELS, OUTCOME_LABELS } from "@/components/companies/ImportStatus";
import { toCsv } from "@/lib/companies/csv";
import { FIELD_LABELS } from "@/lib/companies/fields";
import { getAllImportRows, getImportBatch } from "@/lib/data/imports";

// Rapport d'un import : une ligne par ligne du fichier, avec le verdict et ses raisons.
export async function GET(_request, { params }) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.inactive || !can(ctx, "companies.import")) return new Response("Accès refusé.", { status: 403 });

  const { id } = await params;
  const batch = await getImportBatch(id);
  if (!batch) return new Response("Import introuvable.", { status: 404 });

  const rows = await getAllImportRows(batch.id, "row_number, raw, data, outcome, messages, changes, applied_outcome");
  const nameIndex = batch.mapping?.legal_name;
  const csv = toCsv(
    ["Ligne du fichier", "Raison sociale", "Numéro consulaire", "Simulation", "Résultat de l'import", "Modifications", "Remarques"],
    rows.map((r) => [
      r.row_number,
      r.data?.legal_name ?? (nameIndex != null ? r.raw?.[nameIndex] : ""),
      r.data?.consular_number ?? "",
      OUTCOME_LABELS[r.outcome]?.label ?? "",
      APPLIED_LABELS[r.applied_outcome]?.label ?? "",
      Object.entries(r.changes ?? {})
        .map(([k, c]) => `${FIELD_LABELS[k] ?? k} : ${c.from ?? "vide"} > ${c.to}`)
        .join(" | "),
      (r.messages ?? []).join(" | "),
    ]),
  );
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rapport-import-${day}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
