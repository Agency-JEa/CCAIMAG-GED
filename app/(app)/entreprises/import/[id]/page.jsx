import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { AbandonButton, ApplyForm, MappingForm, RollbackButton } from "@/components/companies/ImportForms";
import { APPLIED_LABELS, ImportStatusBadge, OUTCOME_LABELS } from "@/components/companies/ImportStatus";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { FIELD_LABELS } from "@/lib/companies/fields";
import { IMPORT_FIELDS } from "@/lib/companies/importer";
import { getCompanyReferences } from "@/lib/data/companies";
import { getImportBatch, getImportRows, OUTCOMES, ROWS_PAGE_SIZE } from "@/lib/data/imports";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Import du fichier consulaire" };

const STEPS = ["Fichier", "Colonnes", "Simulation", "Import"];

function Stepper({ status }) {
  const current = { uploaded: 1, simulated: 2, applied: 4, rolled_back: 4, cancelled: -1 }[status] ?? 0;
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-2 text-sm">
      {STEPS.map((label, i) => {
        const done = i < current || current === 4;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-line" aria-hidden />}
            <span
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${
                active ? "bg-brand-50 font-medium text-brand-700" : done ? "text-ink" : "text-muted"
              }`}
              aria-current={active ? "step" : undefined}
            >
              {done ? <Icon name="check" className="h-3.5 w-3.5 text-brand-600" /> : <span className="tabular-nums">{i + 1}.</span>}
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StatTile({ label, value, tone, href, active }) {
  const tones = {
    success: "text-success",
    brand: "text-brand-700",
    warning: "text-warning",
    danger: "text-danger",
    neutral: "text-ink",
  };
  const body = (
    <>
      <span className={`block text-2xl font-semibold tabular-nums ${tones[tone] ?? "text-ink"}`}>{value ?? 0}</span>
      <span className="text-xs text-muted">{label}</span>
    </>
  );
  const cls = `block rounded-xl border px-4 py-3 ${active ? "border-brand-500 bg-brand-50" : "border-line bg-panel"}`;
  return href ? (
    <Link href={href} scroll={false} className={`${cls} hover:bg-surface`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function valueLabel(key, value, refs) {
  if (value == null || value === "") return "vide";
  if (key === "province_code") return refs.labels.provinces[value] ?? value;
  if (key === "category_code") return refs.labels.categories[value] ?? value;
  if (key === "sector_code") return refs.labels.sectors[value] ?? value;
  if (key === "legal_form_code") return refs.labels.legalForms[value] ?? value;
  if (key === "founded_on" || key === "registered_on") return formatDate(value);
  return String(value);
}

function RowsTable({ rows, headers, mapping, applied, refs }) {
  const nameIndex = mapping?.legal_name;
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table className="w-full text-sm">
        <caption className="sr-only">Lignes du fichier</caption>
        <thead className="bg-surface text-left text-xs text-muted">
          <tr>
            <th className="w-16 px-4 py-2.5 font-medium">Ligne</th>
            <th className="px-4 py-2.5 font-medium">Entreprise</th>
            <th className="w-36 px-4 py-2.5 font-medium">{applied ? "Résultat" : "Verdict"}</th>
            <th className="px-4 py-2.5 font-medium">Détails</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const verdict = applied && r.applied_outcome ? APPLIED_LABELS[r.applied_outcome] : OUTCOME_LABELS[r.outcome];
            const name = r.data?.legal_name ?? (nameIndex != null ? r.raw?.[nameIndex] : null);
            return (
              <tr key={r.row_number} className="align-top">
                <td className="px-4 py-2.5 tabular-nums text-muted">{r.row_number}</td>
                <td className="px-4 py-2.5">
                  {r.company_id && applied ? (
                    <Link href={`/entreprises/${r.company_id}`} className="font-medium text-ink hover:text-brand-700">
                      {name}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{name || <span className="text-muted">Sans raison sociale</span>}</span>
                  )}
                  {r.data?.consular_number && <span className="block text-xs text-muted tabular-nums">{r.data.consular_number}</span>}
                </td>
                <td className="px-4 py-2.5">{verdict && <Badge tone={verdict.tone}>{verdict.label}</Badge>}</td>
                <td className="px-4 py-2.5 text-muted">
                  {r.changes && (
                    <ul className="space-y-0.5">
                      {Object.entries(r.changes).map(([k, c]) => (
                        <li key={k}>
                          <span className="text-ink">{FIELD_LABELS[k] ?? k}</span> : {valueLabel(k, c.from, refs)} → <span className="text-ink">{valueLabel(k, c.to, refs)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {r.messages?.length > 0 && (
                    <ul className="space-y-0.5">
                      {r.messages.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  )}
                  {!r.changes && !r.messages?.length && "Aucune remarque."}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">Aucune ligne dans cette catégorie.</p>}
    </div>
  );
}

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.import")) return <AccessDenied />;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const batch = await getImportBatch(id);
  if (!batch) notFound();

  const refs = await getCompanyReferences();
  const filter = OUTCOMES.includes(sp?.verdict) || sp?.verdict === "warning" ? sp.verdict : "";
  const page = Math.max(1, Number.parseInt(sp?.page, 10) || 1);
  const showRows = batch.status !== "uploaded" && batch.status !== "cancelled";
  const [{ rows, total }, preview] = await Promise.all([
    showRows ? getImportRows(batch.id, { outcome: filter, page }) : { rows: [], total: 0 },
    batch.status === "uploaded" || batch.status === "simulated" ? getImportRows(batch.id, { page: 1 }) : { rows: [] },
  ]);
  const samples = preview.rows.slice(0, 5).map((r) => r.raw);
  const s = batch.stats ?? {};
  const base = `/entreprises/import/${batch.id}`;
  const qs = new URLSearchParams();
  if (filter) qs.set("verdict", filter);
  const tile = (key) => (filter === key ? base : `${base}?verdict=${key}`);
  const applied = ["applied", "rolled_back"].includes(batch.status);

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/entreprises/import" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Imports
      </Link>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-tight text-ink">{batch.file_name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <ImportStatusBadge status={batch.status} />
            <span className="tabular-nums">{batch.row_count} ligne{batch.row_count > 1 ? "s" : ""}</span>
            <span>
              déposé le {formatDateTime(batch.created_at)}
              {batch.creator?.full_name ? ` par ${batch.creator.full_name}` : ""}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {showRows && (
            <a href={`${base}/rapport`} className={buttonClasses({ variant: "secondary" })} download>
              <Icon name="download" className="h-4 w-4" />
              Rapport
            </a>
          )}
          {batch.status === "applied" && <RollbackButton batchId={batch.id} created={s.created ?? 0} updated={s.updated ?? 0} />}
          {(batch.status === "uploaded" || batch.status === "simulated") && <AbandonButton batchId={batch.id} />}
        </div>
      </div>

      <Stepper status={batch.status} />

      {sp?.applique && batch.status === "applied" && (
        <div className="mb-5">
          <Alert tone="success">
            Import terminé : {s.created ?? 0} fiche{(s.created ?? 0) > 1 ? "s" : ""} créée{(s.created ?? 0) > 1 ? "s" : ""}, {s.updated ?? 0} mise
            {(s.updated ?? 0) > 1 ? "s" : ""} à jour. Il reste annulable depuis cette page.
          </Alert>
        </div>
      )}
      {sp?.annule && batch.status === "rolled_back" && (
        <div className="mb-5">
          <Alert tone="success">
            Import annulé : {s.removed ?? 0} fiche{(s.removed ?? 0) > 1 ? "s" : ""} retirée{(s.removed ?? 0) > 1 ? "s" : ""}, {s.restored ?? 0} restaurée
            {(s.restored ?? 0) > 1 ? "s" : ""}
            {s.kept ? `, ${s.kept} conservée${s.kept > 1 ? "s" : ""} car retouchée${s.kept > 1 ? "s" : ""} depuis` : ""}.
          </Alert>
        </div>
      )}
      {batch.status === "cancelled" && (
        <div className="mb-5">
          <Alert tone="info">Import abandonné. Rien n&apos;a été écrit dans le référentiel ; le fichier d&apos;origine reste archivé.</Alert>
        </div>
      )}

      {batch.status === "uploaded" && (
        <Card title="Correspondance des colonnes" description="Proposée d'après les en-têtes du fichier. Corrigez-la si besoin.">
          <MappingForm
            batchId={batch.id}
            headers={batch.headers}
            mapping={batch.mapping}
            fields={IMPORT_FIELDS.map(({ key, label, required }) => ({ key, label, required: Boolean(required) }))}
            samples={samples}
            submitLabel="Lancer la simulation"
          />
        </Card>
      )}

      {batch.status === "simulated" && (
        <div className="mb-6 grid gap-6 lg:grid-cols-3">
          <Card title="Résultat de la simulation" description={`Calculée le ${formatDateTime(batch.simulated_at)}. Rien n'est encore importé.`} className="lg:col-span-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <StatTile label="À créer" value={s.create} tone="success" href={tile("create")} active={filter === "create"} />
              <StatTile label="À mettre à jour" value={s.update} tone="brand" href={tile("update")} active={filter === "update"} />
              <StatTile label="Inchangées" value={s.unchanged} href={tile("unchanged")} active={filter === "unchanged"} />
              <StatTile label="Doublons" value={s.duplicate} tone="warning" href={tile("duplicate")} active={filter === "duplicate"} />
              <StatTile label="Erreurs" value={s.error} tone="danger" href={tile("error")} active={filter === "error"} />
              <StatTile label="Avec remarques" value={s.warnings} tone="warning" href={tile("warning")} active={filter === "warning"} />
            </div>
          </Card>
          <Card title="Importer" className="h-fit">
            <p className="mb-4 text-sm text-muted">
              Doublons et erreurs ne sont jamais importés : corrigez-les dans le fichier puis déposez-le de nouveau, ou complétez les fiches ensuite.
            </p>
            <ApplyForm batchId={batch.id} toCreate={s.create ?? 0} toUpdate={s.update ?? 0} />
          </Card>
        </div>
      )}

      {applied && (
        <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Créées" value={s.created} tone="success" />
          <StatTile label="Mises à jour" value={s.updated} tone="brand" />
          <StatTile label="Refusées à l'import" value={s.conflicts} tone="danger" />
          {batch.status === "rolled_back" ? (
            <StatTile label="Conservées (retouchées)" value={s.kept} tone="warning" />
          ) : (
            <StatTile label="Non importées" value={s.skipped} />
          )}
        </div>
      )}

      {showRows && (
        <>
          <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink">
            {filter ? (OUTCOME_LABELS[filter]?.label ?? "Avec remarques") : "Toutes les lignes"}
            <span className="font-normal text-muted">{total}</span>
            {filter && (
              <Link href={base} scroll={false} className="text-sm font-normal text-brand-700 hover:underline">
                Tout afficher
              </Link>
            )}
          </h2>
          <RowsTable rows={rows} headers={batch.headers} mapping={batch.mapping} applied={applied} refs={refs} />
          <Pagination page={page} pageSize={ROWS_PAGE_SIZE} total={total} pathname={base} params={qs} />
        </>
      )}

      {batch.status === "simulated" && (
        <details className="mt-8 rounded-xl border border-line bg-panel">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-ink">Modifier la correspondance des colonnes et simuler à nouveau</summary>
          <div className="px-5 pb-5">
            <MappingForm
              batchId={batch.id}
              headers={batch.headers}
              mapping={batch.mapping}
              fields={IMPORT_FIELDS.map(({ key, label, required }) => ({ key, label, required: Boolean(required) }))}
              samples={samples}
              submitLabel="Simuler à nouveau"
            />
          </div>
        </details>
      )}

      {batch.applied_at && (
        <p className="mt-6 text-xs text-muted">
          Importé le {formatDateTime(batch.applied_at)}
          {batch.applier?.full_name ? ` par ${batch.applier.full_name}` : ""}
          {batch.rolled_back_at ? `. Annulé le ${formatDateTime(batch.rolled_back_at)}${batch.roller?.full_name ? ` par ${batch.roller.full_name}` : ""}` : ""}.
        </p>
      )}
    </div>
  );
}

export default function ImportBatchPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
