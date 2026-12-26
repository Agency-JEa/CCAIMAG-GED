import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { CompanyFilters } from "@/components/companies/CompanyFilters";
import { StatusBadge } from "@/components/companies/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences, listCompanies, PAGE_SIZE, parseCompanyFilters } from "@/lib/data/companies";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Base des entreprises" };

function filterParams(filters) {
  const p = new URLSearchParams();
  if (filters.q) p.set("q", filters.q);
  if (filters.status) p.set("statut", filters.status);
  if (filters.sector) p.set("secteur", filters.sector);
  if (filters.province) p.set("province", filters.province);
  if (filters.category) p.set("categorie", filters.category);
  if (filters.activity) p.set("activite", filters.activity);
  return p;
}

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.read")) return <AccessDenied />;

  const [params, refs] = await Promise.all([searchParams, getCompanyReferences()]);
  const filters = parseCompanyFilters(params, refs);
  const { rows, total } = await listCompanies(filters);
  const filtered = Boolean(filters.q || filters.status || filters.sector || filters.province || filters.category || filters.activity);
  const qs = filterParams(filters);

  return (
    <>
      <PageHeader
        title="Base des entreprises"
        count={total}
        description="Une fiche par entreprise ressortissante, identifiée par son numéro consulaire."
        actions={
          <>
            {can(ctx, "companies.import") && (
              <Link href="/entreprises/import" className={buttonClasses({ variant: "secondary" })} title="Importer un fichier d'entreprises (Excel ou CSV)" aria-label="Importer">
                <Icon name="upload" className="h-4 w-4" />
                <span className="hidden sm:inline">Importer</span>
              </Link>
            )}
            {can(ctx, "companies.export") && total > 0 && (
              <>
                <a href={`/entreprises/export?${new URLSearchParams([...qs, ["format", "excel"]])}`} className={buttonClasses({ variant: "secondary" })} download title="Exporter la liste affichée dans le classeur de la Chambre (une feuille par section)" aria-label="Exporter en Excel">
                  <Icon name="download" className="h-4 w-4" />
                  <span className="hidden sm:inline">Excel</span>
                </a>
                <a href={`/entreprises/export${qs.size ? `?${qs}` : ""}`} className={buttonClasses({ variant: "ghost" })} download title="Exporter la liste affichée en CSV">
                  CSV
                </a>
              </>
            )}
            {can(ctx, "companies.message") && total > 0 && (
              <Link
                href={`/messages/nouveau?${new URLSearchParams(Object.entries({ secteur: filters.sector, categorie: filters.category, province: filters.province }).filter(([, v]) => v))}`}
                className={buttonClasses({ variant: "secondary" })}
                title="Écrire par e-mail aux entreprises de cette section, catégorie ou province"
                aria-label="Écrire à ces entreprises"
              >
                <Icon name="mail" className="h-4 w-4" />
                <span className="hidden xl:inline">Écrire</span>
              </Link>
            )}
            {can(ctx, "companies.write") && (
              <Link href="/entreprises/nouvelle" className={buttonClasses()}>
                <Icon name="plus" className="h-4 w-4" />
                Nouvelle entreprise
              </Link>
            )}
          </>
        }
      />

      <CompanyFilters sectors={refs.sectors} provinces={refs.provinces} categories={refs.categories} />

      {total === 0 ? (
        filtered ? (
          <EmptyState icon="search" title="Aucune entreprise ne correspond">
            Essayez un autre nom, le numéro consulaire ou retirez un filtre.
          </EmptyState>
        ) : (
          <EmptyState
            icon="building"
            title="Le référentiel est vide"
            action={
              can(ctx, "companies.import") ? (
                <Link href="/entreprises/import" className={buttonClasses()}>
                  Importer le fichier consulaire
                </Link>
              ) : null
            }
          >
            Les entreprises apparaîtront ici dès leur création ou l&apos;import du fichier consulaire.
          </EmptyState>
        )
      ) : (
        <>
          {/* Téléphone : une carte par entreprise */}
          <ul className="space-y-2 md:hidden">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/entreprises/${c.id}`} className="block rounded-xl border border-line bg-panel p-4 hover:bg-surface">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-ink">{c.legal_name}</p>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    <span className="tabular-nums">{c.consular_number}</span>
                    {c.city && ` · ${c.city}`}
                    {c.sector_code && ` · ${refs.labels.sectors[c.sector_code] ?? c.sector_code}`}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <Table
              caption="Base des entreprises"
              rowKey={(c) => c.id}
              rows={rows}
              columns={[
                {
                  key: "legal_name",
                  header: "Raison sociale",
                  render: (c) => (
                    <Link href={`/entreprises/${c.id}`} className="block py-1 hover:text-brand-700">
                      <span className="font-medium">{c.legal_name}</span>
                      {c.trade_name && <span className="block text-xs text-muted">{c.trade_name}</span>}
                    </Link>
                  ),
                },
                { key: "consular_number", header: "N° consulaire", className: "whitespace-nowrap tabular-nums text-muted" },
                {
                  key: "sector",
                  header: "Section et catégorie",
                  className: "hidden lg:table-cell",
                  render: (c) =>
                    c.sector_code ? (
                      <>
                        {refs.labels.sectors[c.sector_code]}
                        <span className="block text-xs text-muted">{refs.labels.categories[c.category_code] ?? "Catégorie à préciser"}</span>
                      </>
                    ) : (
                      <span className="text-muted">Non renseignée</span>
                    ),
                },
                {
                  key: "place",
                  header: "Localisation",
                  render: (c) =>
                    [c.city, refs.labels.provinces[c.province_code]].filter(Boolean).join(", ") || (
                      <span className="text-muted">Non renseignée</span>
                    ),
                },
                { key: "status", header: "Statut", className: "w-28", render: (c) => <StatusBadge status={c.status} /> },
                {
                  key: "updated_at",
                  header: "Mise à jour",
                  className: "hidden w-36 whitespace-nowrap text-muted xl:table-cell",
                  render: (c) => formatShortDateTime(c.updated_at),
                },
              ]}
            />
          </div>

          <Pagination page={filters.page} pageSize={PAGE_SIZE} total={total} pathname="/entreprises" params={qs} />
        </>
      )}
    </>
  );
}

export default function CompaniesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
