import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { ConfidentialityBadge, DocumentStatusBadge } from "@/components/documents/DocumentBadges";
import { DocumentFilters } from "@/components/documents/DocumentFilters";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import {
  getCategoryCounts,
  getDocumentReferences,
  isFiltered,
  PAGE_SIZE,
  parseDocumentFilters,
  searchDocuments,
} from "@/lib/data/documents";
import { formatDate } from "@/lib/utils/format";

export const metadata = { title: "Gestion documentaire" };

const PARAM_KEYS = ["q", "categorie", "type", "service", "statut", "niveau", "entreprise", "motcle", "emetteur", "destinataire", "du", "au", "tri"];

function keepParams(params, changes = {}) {
  const p = new URLSearchParams();
  for (const k of PARAM_KEYS) if (typeof params?.[k] === "string" && params[k]) p.set(k, params[k]);
  for (const [k, v] of Object.entries(changes)) {
    if (v) p.set(k, v);
    else p.delete(k);
  }
  return p;
}

function CategoryTree({ refs, counts, total, current, params }) {
  const href = (code) => {
    const p = keepParams(params, { categorie: code });
    return `/documents${p.size ? `?${p}` : ""}`;
  };
  const currentRoot = current ? (current.parent_id ?? current.id) : null;
  const item = (active, depth) =>
    `flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm ${depth ? "pl-7" : ""} ${
      active ? "bg-brand-50 font-medium text-brand-800" : "text-ink hover:bg-surface"
    }`;
  return (
    <nav aria-label="Plan de classement" className="space-y-0.5">
      <Link href={href("")} className={item(!current, 0)} aria-current={!current ? "page" : undefined}>
        <span>Tous les documents</span>
        <span className="tabular-nums text-xs text-muted">{total}</span>
      </Link>
      {refs.tree.map((root) => (
        <div key={root.id}>
          <Link href={href(root.code)} className={item(current?.id === root.id, 0)} aria-current={current?.id === root.id ? "page" : undefined}>
            <span className="truncate">
              <span className="mr-1.5 tabular-nums text-muted">{root.code}</span>
              {root.label}
            </span>
            {counts[root.id] > 0 && <span className="tabular-nums text-xs text-muted">{counts[root.id]}</span>}
          </Link>
          {currentRoot === root.id &&
            root.children.map((c) => (
              <Link key={c.id} href={href(c.code)} className={item(current?.id === c.id, 1)} aria-current={current?.id === c.id ? "page" : undefined}>
                <span className="truncate">
                  <span className="mr-1.5 tabular-nums text-muted">{c.code}</span>
                  {c.label}
                </span>
                {counts[c.id] > 0 && <span className="tabular-nums text-xs text-muted">{counts[c.id]}</span>}
              </Link>
            ))}
        </div>
      ))}
    </nav>
  );
}

async function Content({ searchParams }) {
  const ctx = await requireUser();
  const canRead = can(ctx, "documents.read") || can(ctx, "documents.read_metadata") || can(ctx, "documents.create");
  if (!canRead) return <AccessDenied />;

  const [params, refs] = await Promise.all([searchParams, getDocumentReferences()]);
  const filters = parseDocumentFilters(params, refs);
  const [{ rows, total }, { counts, total: grandTotal }] = await Promise.all([searchDocuments(filters), getCategoryCounts(refs)]);
  const filtered = isFiltered(filters);
  const canCreate = can(ctx, "documents.create");
  const newHref = `/documents/nouveau${filters.category ? `?categorie=${filters.category.code}` : ""}`;
  const pageParams = keepParams(params);

  return (
    <>
      <PageHeader
        title={filters.category ? `${filters.category.code} · ${filters.category.label}` : "Gestion documentaire"}
        count={total}
        description={filters.category?.description ?? "Documents enregistrés que vous êtes autorisé à consulter, classés selon le plan de classement."}
        actions={
          <>
            {can(ctx, "classification.manage") || can(ctx, "documents.read") ? (
              <Link href="/documents/classement" title="Plan de classement" aria-label="Plan de classement" className={buttonClasses({ variant: "secondary" })}>
                <Icon name="list" className="h-4 w-4" />
                <span className="hidden sm:inline">Plan de classement</span>
              </Link>
            ) : null}
            {canCreate && (
              <Link href={newHref} className={buttonClasses()}>
                <Icon name="plus" className="h-4 w-4" />
                Enregistrer
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-1">
            <CategoryTree refs={refs} counts={counts} total={grandTotal} current={filters.category} params={params} />
          </div>
        </aside>

        <div className="min-w-0">
          {/* Téléphone et tablette : le plan de classement devient une liste déroulante de liens. */}
          <details className="mb-3 rounded-xl border border-line bg-panel lg:hidden">
            <summary className="flex cursor-pointer items-center justify-between px-4 py-2.5 text-sm text-ink">
              <span>{filters.category ? `${filters.category.code} · ${filters.category.label}` : "Plan de classement"}</span>
              <Icon name="chevron" className="h-4 w-4 text-muted" />
            </summary>
            <div className="border-t border-line p-2">
              <CategoryTree refs={refs} counts={counts} total={grandTotal} current={filters.category} params={params} />
            </div>
          </details>

          <DocumentFilters
            types={filters.category ? refs.types.filter((t) => !t.category_id || t.category_id === filters.category.id || t.category_id === filters.category.parent_id) : refs.types}
            departments={refs.departments}
            levels={refs.levels.filter((l) => l.rank <= ctx.profile.clearance_rank)}
          />

          {total === 0 ? (
            filtered ? (
              <EmptyState icon="search" title="Aucun document ne correspond">
                Essayez un autre numéro, un mot de l&apos;intitulé ou retirez un critère.
              </EmptyState>
            ) : (
              <EmptyState
                icon="documents"
                title="Aucun document pour le moment"
                action={
                  canCreate ? (
                    <Link href={newHref} className={buttonClasses()}>
                      Enregistrer un document
                    </Link>
                  ) : null
                }
              >
                Les documents apparaissent ici dès leur enregistrement, selon votre service et votre habilitation.
              </EmptyState>
            )
          ) : (
            <>
              <ul className="space-y-2 md:hidden">
                {rows.map((d) => (
                  <li key={d.id}>
                    <Link href={`/documents/${d.id}`} className="block rounded-xl border border-line bg-panel p-4 hover:bg-surface">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium text-ink">{d.title}</p>
                        <DocumentStatusBadge status={d.status} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        <span className="tabular-nums">{d.registration_number}</span>
                        {d.document_date && ` · ${formatDate(d.document_date)}`}
                        {d.company_name && ` · ${d.company_name}`}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="hidden md:block">
                <Table
                  caption="Documents"
                  rowKey={(d) => d.id}
                  rows={rows}
                  columns={[
                    {
                      key: "title",
                      header: "Document",
                      render: (d) => (
                        <Link href={`/documents/${d.id}`} className="block py-1.5 hover:text-brand-700">
                          <span className="font-medium">{d.title}</span>
                          <span className="block text-xs text-muted">
                            <span className="tabular-nums">{d.registration_number}</span>
                            {" · "}
                            {refs.byId.types[d.type_id]?.label}
                            {d.company_name && ` · ${d.company_name}`}
                          </span>
                        </Link>
                      ),
                    },
                    {
                      key: "date",
                      header: "Date",
                      className: "w-28 whitespace-nowrap text-muted",
                      render: (d) => (d.document_date ? formatDate(d.document_date) : "Non datée"),
                    },
                    {
                      key: "dept",
                      header: "Service",
                      className: "hidden xl:table-cell text-muted",
                      render: (d) => refs.byId.departments[d.department_id]?.code ?? "",
                    },
                    {
                      key: "rank",
                      header: "Accès",
                      className: "hidden w-32 lg:table-cell",
                      render: (d) => <ConfidentialityBadge rank={d.confidentiality_rank} label={refs.byId.levels[d.confidentiality_rank]?.label} />,
                    },
                    { key: "status", header: "Statut", className: "w-32", render: (d) => <DocumentStatusBadge status={d.status} /> },
                  ]}
                />
              </div>
              <Pagination page={filters.page} pageSize={PAGE_SIZE} total={total} pathname="/documents" params={pageParams.toString()} />
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default function DocumentsPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
