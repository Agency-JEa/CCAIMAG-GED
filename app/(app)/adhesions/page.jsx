import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { TabsScroller } from "@/components/companies/TabsScroller";
import { ApplicationState } from "@/components/memberships/ApplicationBadges";
import { MembershipFilters } from "@/components/memberships/MembershipFilters";
import { WriteButton } from "@/components/messages/WriteButton";
import { Alert } from "@/components/ui/Alert";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { currentYear, getMembershipOverview, listApplications, listFollowup, PAGE_SIZE, parseMembershipFilters, VIEWS } from "@/lib/data/memberships";
import { KINDS } from "@/lib/memberships/form";
import { formatAmount } from "@/lib/utils/format";

export const metadata = { title: "Adhésions" };

const renewLink = (id) => `/adhesions/nouvelle?entreprise=${id}`;

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.manage")) {
    if (can(ctx, "memberships.fees")) redirect("/adhesions/bareme");
    return <AccessDenied />;
  }
  const params = await searchParams;
  const filters = parseMembershipFilters(params);
  const files = filters.view === "dossiers";
  const [{ rows, total }, overview] = await Promise.all([files ? listApplications(filters) : listFollowup(filters.view, filters), getMembershipOverview()]);
  const counts = { renouveler: overview.renewals, completer: overview.incomplete };
  const qs = new URLSearchParams();
  if (!files) qs.set("vue", filters.view);
  if (filters.q) qs.set("q", filters.q);
  if (files && filters.state) qs.set("etat", filters.state);

  const action = (c) =>
    filters.view === "renouveler" ? (
      <span className="inline-flex gap-2">
        {can(ctx, "companies.message") && <WriteButton company={c} year={currentYear()} size="sm" compact />}
        <Link href={renewLink(c.id)} className={buttonClasses({ variant: "secondary", size: "sm" })}>
          Réinscrire
        </Link>
      </span>
    ) : (
      <Link href={`/entreprises/${c.id}/modifier`} className={buttonClasses({ variant: "secondary", size: "sm" })}>
        Compléter
      </Link>
    );
  const detail = (c) =>
    filters.view === "renouveler" ? (c.last_paid_year ? `Dernière cotisation réglée : ${c.last_paid_year}` : "Aucune cotisation réglée") : `Manque : ${c.missing.join(", ")}`;

  return (
    <>
      {params?.enregistre === "abandon" && (
        <div className="mb-5">
          <Alert tone="success">Dossier abandonné.</Alert>
        </div>
      )}
      <PageHeader
        title="Adhésions"
        actions={
          <>
            {filters.view === "renouveler" && can(ctx, "companies.message") && total > 0 && (
              <Link href="/messages/nouveau?cotisation=late" className={buttonClasses({ variant: "secondary" })} title="Relancer par e-mail toutes les entreprises en attente">
                <Icon name="mail" className="h-4 w-4" />
                Relancer tout le monde
              </Link>
            )}
            <Link href="/adhesions/bareme" className={buttonClasses({ variant: "secondary" })}>
              Barème
            </Link>
            <Link href="/adhesions/nouvelle" className={buttonClasses()}>
              <Icon name="plus" className="h-4 w-4" />
              Nouvelle adhésion
            </Link>
          </>
        }
      />
      <TabsScroller label="Vues des adhésions">
        <ul className="flex min-w-max gap-1">
          {Object.entries(VIEWS).map(([key, label]) => (
            <li key={key}>
              <Link
                href={key === "dossiers" ? "/adhesions" : `/adhesions?vue=${key}`}
                aria-current={key === filters.view ? "page" : undefined}
                className={`-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm ${key === filters.view ? "border-brand-500 font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {key === "renouveler" ? `${label} en ${currentYear()}` : label}
                {counts[key] > 0 && <span className="text-xs tabular-nums text-muted">{counts[key]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </TabsScroller>
      <MembershipFilters key={filters.view} withState={files} />

      {total === 0 ? (
        filters.q || filters.state ? (
          <EmptyState icon="search" title="Aucun résultat">Essayez un autre nom ou retirez le filtre.</EmptyState>
        ) : files ? (
          <EmptyState icon="list" title="Aucun dossier d'adhésion">Saisissez le premier formulaire papier avec « Nouvelle adhésion ».</EmptyState>
        ) : (
          <EmptyState icon="check" title="Rien à faire ici">{filters.view === "renouveler" ? "Toutes les cotisations de l'année sont réglées." : "Toutes les fiches sont complètes."}</EmptyState>
        )
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((r) =>
              files ? (
                <li key={r.id}>
                  <Link href={`/adhesions/${r.id}`} className="block rounded-xl border border-line bg-panel p-4 hover:bg-surface">
                    <p className="font-medium text-ink">{r.name || "Sans nom"}</p>
                    <p className="mb-2 mt-1 text-sm text-muted">
                      {KINDS[r.kind]} {r.year} · <span className="tabular-nums">{r.reference}</span>
                    </p>
                    <ApplicationState application={r} />
                  </Link>
                </li>
              ) : (
                <li key={r.id} className="rounded-xl border border-line bg-panel p-4">
                  <Link href={`/entreprises/${r.id}`} className="font-medium text-ink">
                    {r.legal_name}
                  </Link>
                  <p className="mb-3 mt-1 text-sm text-muted">{detail(r)}</p>
                  {action(r)}
                </li>
              ),
            )}
          </ul>
          <div className="hidden md:block">
            {files ? (
              <Table
                caption="Dossiers d'adhésion"
                rowKey={(a) => a.id}
                rows={rows}
                columns={[
                  {
                    key: "name",
                    header: "Entreprise",
                    render: (a) => (
                      <Link href={`/adhesions/${a.id}`} className="block py-1 font-medium hover:text-brand-700">
                        {a.name || "Sans nom"}
                      </Link>
                    ),
                  },
                  { key: "reference", header: "Dossier", className: "whitespace-nowrap tabular-nums text-muted" },
                  { key: "kind", header: "Demande", className: "whitespace-nowrap", render: (a) => `${KINDS[a.kind]} ${a.year}` },
                  { key: "amount", header: "Montant", className: "whitespace-nowrap text-right tabular-nums", render: (a) => formatAmount(a.amount) },
                  { key: "state", header: "État", render: (a) => <ApplicationState application={a} /> },
                ]}
              />
            ) : (
              <Table
                caption={VIEWS[filters.view]}
                rowKey={(c) => c.id}
                rows={rows}
                columns={[
                  {
                    key: "legal_name",
                    header: "Entreprise",
                    render: (c) => (
                      <Link href={`/entreprises/${c.id}`} className="block py-1 font-medium hover:text-brand-700">
                        {c.legal_name}
                      </Link>
                    ),
                  },
                  { key: "consular_number", header: "N° consulaire", className: "whitespace-nowrap tabular-nums text-muted" },
                  { key: "phone", header: "Téléphone", className: "whitespace-nowrap", render: (c) => c.phone ?? <span className="text-muted">Non renseigné</span> },
                  { key: "detail", header: "Situation", className: "text-muted", render: detail },
                  { key: "action", header: <span className="sr-only">Action</span>, className: "w-44 whitespace-nowrap text-right", render: action },
                ]}
              />
            )}
          </div>
          <Pagination page={filters.page} pageSize={PAGE_SIZE} total={total} pathname="/adhesions" params={qs} />
        </>
      )}
    </>
  );
}

export default function MembershipsPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
