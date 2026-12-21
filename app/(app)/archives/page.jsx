import Link from "next/link";
import { Suspense } from "react";
import { ListFilters } from "@/components/admin/ListFilters";
import {
  ArchivedTable,
  LocationButton,
  OpenReviewsButton,
  ReleaseHoldButton,
  ReviewActions,
  ToArchiveTable,
} from "@/components/archives/ArchiveForms";
import { DocumentStatusBadge } from "@/components/documents/DocumentBadges";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, canIn, requireUser } from "@/lib/auth/session";
import {
  getArchiveCounts,
  listArchived,
  listDepartments,
  listEvents,
  listHolds,
  listReviews,
  listSchedule,
  listToArchive,
  parseArchiveParams,
} from "@/lib/data/archives";
import { ARCHIVE_PAGE_SIZE, ARCHIVE_TABS, DISPOSITIONS, EVENT_LABELS, REVIEW_STATUSES, disposalLabel } from "@/lib/validation/archives";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Archives" };

// Prépare les lignes d'un tableau interactif : cellules rendues ici, côté serveur.
function withCells(rows, columns) {
  return rows.map((r) => ({ id: r.id, registration_number: r.registration_number, cells: Object.fromEntries(columns.map((c) => [c.key, c.render(r)])) }));
}
const headersOf = (columns) => columns.map(({ key, header, className }) => ({ key, header, className }));

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

function DocLink({ doc }) {
  return (
    <Link href={`/documents/${doc.id}`} className="block min-w-0 hover:underline">
      <span className="block text-xs tabular-nums text-muted">{doc.registration_number}</span>
      <span className="block truncate text-sm text-ink">{doc.title}</span>
    </Link>
  );
}

function Tabs({ tabs, active, counts }) {
  return (
    <nav aria-label="Rubriques des archives" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => {
        const on = t.key === active;
        const n = counts[t.key];
        return (
          <Link
            key={t.key}
            href={`/archives?vue=${t.key}`}
            aria-current={on ? "page" : undefined}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm ${on ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            <Icon name={t.icon} className="h-4 w-4" />
            {t.label}
            {n > 0 && <span className="rounded-full bg-warning-soft px-1.5 text-xs font-medium tabular-nums text-warning">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

const TO_ARCHIVE_COLUMNS = [
  { key: "doc", header: "Document", render: (r) => <DocLink doc={r} /> },
  { key: "service", header: "Service", className: "w-28", render: (r) => <span className="text-sm text-muted">{r.department?.code}</span> },
  { key: "status", header: "Statut", className: "w-32", render: (r) => <DocumentStatusBadge status={r.status} /> },
  { key: "registered", header: "Enregistré le", className: "w-36 whitespace-nowrap", render: (r) => formatDate(r.registered_at) },
];

async function ToArchive({ ctx, filters, params }) {
  const { rows, total } = await listToArchive(filters);
  return (
    <>
      <ListFilters
        placeholder="Numéro ou intitulé"
        fields={[{ name: "etat", label: "Documents proposés", all: "Dossiers clos", options: [["tous", "Tous les documents enregistrés"]], className: "md:w-64" }]}
      />
      <p className="mb-3 text-sm text-muted">
        Un document versé ne se modifie plus et ne reçoit plus de nouvelle version. Il reste consultable par les mêmes personnes, et par celles qui
        consultent les archives.
      </p>
      <ToArchiveTable
        rows={withCells(
          rows.filter((r) => canIn(ctx, "archives.manage", r.department?.id)),
          TO_ARCHIVE_COLUMNS,
        )}
        empty={filters.etat === "tous" ? "Aucun document à verser." : "Aucun dossier clos à verser. Affichez tous les documents enregistrés pour en choisir d'autres."}
        columns={headersOf(TO_ARCHIVE_COLUMNS)}
      />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

async function Archived({ ctx, filters, params }) {
  const { rows, total } = await listArchived(filters);
  const manage = can(ctx, "archives.manage");
  const columns = [
    { key: "doc", header: "Document", render: (r) => <DocLink doc={r} /> },
    { key: "service", header: "Service", className: "w-24", render: (r) => <span className="text-sm text-muted">{r.department?.code}</span> },
    { key: "archived", header: "Versé le", className: "w-32 whitespace-nowrap", render: (r) => formatDate(r.archive?.archived_at) },
    { key: "location", header: "Lieu", className: "w-56", render: (r) => <span className="text-sm text-muted">{r.archive?.location || "Non renseigné"}</span> },
    { key: "sae", header: "Réf. SAE", className: "w-32", render: (r) => <span className="text-sm text-muted">{r.archive?.sae_reference || "Aucune"}</span> },
    ...(manage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "w-14 text-right",
            render: (r) => <LocationButton documentId={r.id} location={r.archive?.location} saeReference={r.archive?.sae_reference} />,
          },
        ]
      : []),
  ];
  return (
    <>
      <ListFilters placeholder="Numéro ou intitulé" />
      <ArchivedTable canExport={manage} rows={withCells(rows, columns)} empty="Aucun document archivé." columns={headersOf(columns)} />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

async function Schedule({ filters, params }) {
  const [{ view, rows, total }, departments] = await Promise.all([listSchedule(filters), listDepartments()]);
  const byId = Object.fromEntries(departments.map((d) => [d.id, d]));
  const now = today();
  return (
    <>
      <ListFilters
        search={false}
        fields={[
          { name: "etat", label: "Échéances", all: "Dans les 12 mois", options: [["due", "Échues"], ["all", "Toutes"]], className: "md:w-48" },
          { name: "service", label: "Service", all: "Tous les services", options: departments.map((d) => [d.id, d.name]), className: "md:w-64" },
        ]}
      />
      <Table
        caption="Échéances de conservation"
        rowKey={(r) => r.id}
        empty={view === "due" ? "Aucun document échu." : "Aucune échéance sur cette période."}
        rows={rows}
        columns={[
          { key: "doc", header: "Document", render: (r) => <DocLink doc={r} /> },
          { key: "service", header: "Service", className: "w-24", render: (r) => <span className="text-sm text-muted">{byId[r.department_id]?.code}</span> },
          {
            key: "rule",
            header: "Règle",
            className: "w-96",
            render: (r) => (
              <span className="text-sm">
                {disposalLabel(r)}
                {r.is_provisional && <span className="ml-1.5 text-xs text-warning">proposition</span>}
              </span>
            ),
          },
          {
            key: "due",
            header: "Échéance",
            className: "w-32 whitespace-nowrap",
            render: (r) => (r.due_on ? <span className={r.due_on <= now ? "font-medium text-danger" : ""}>{formatDate(r.due_on)}</span> : "Aucune"),
          },
          {
            key: "state",
            header: "État",
            className: "w-44",
            render: (r) =>
              r.on_hold ? <Badge tone="warning">Gelé</Badge> : r.review_status ? <Badge tone={REVIEW_STATUSES[r.review_status]?.tone}>{REVIEW_STATUSES[r.review_status]?.label}</Badge> : <DocumentStatusBadge status={r.status} />,
          },
        ]}
      />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

async function Reviews({ ctx, filters, params }) {
  const { rows, total } = await listReviews(filters);
  const now = today();
  const decided = filters.etat === "decidees";
  return (
    <>
      <ListFilters search={false} fields={[{ name: "etat", label: "Revues", all: "À décider", options: [["decidees", "Décidées"]], className: "md:w-48" }]} />
      <p className="mb-3 text-sm text-muted">
        À l&apos;échéance, deux personnes distinctes valident l&apos;élimination, puis l&apos;une d&apos;elles efface les fichiers. Un document gelé pour litige ne
        peut pas être éliminé. La fiche reste toujours au registre.
      </p>
      <Table
        caption="Revues de conservation"
        rowKey={(r) => r.id}
        empty={decided ? "Aucune revue décidée." : "Aucune revue en attente."}
        rows={rows}
        columns={[
          { key: "doc", header: "Document", render: (r) => <DocLink doc={r.document} /> },
          { key: "due", header: "Échéance", className: "w-28 whitespace-nowrap", render: (r) => formatDate(r.due_on) },
          { key: "disposition", header: "Sort prévu", className: "w-36", render: (r) => <span className="text-sm">{DISPOSITIONS[r.disposition]?.label}</span> },
          {
            key: "state",
            header: "État",
            className: "w-64",
            render: (r) => {
              const held = r.document.holds?.some((h) => !h.released_at);
              return (
                <span className="flex flex-col gap-1">
                  <span className="flex flex-wrap gap-1">
                    <Badge tone={REVIEW_STATUSES[r.status]?.tone}>{REVIEW_STATUSES[r.status]?.label}</Badge>
                    {held && <Badge tone="warning">Gelé</Badge>}
                  </span>
                  <span className="text-xs text-muted">
                    {[
                      r.first?.full_name && `1re : ${r.first.full_name}`,
                      r.second?.full_name && `2e : ${r.second.full_name}`,
                      r.status === "postponed" && r.postponed_until && `jusqu'au ${formatDate(r.postponed_until)}`,
                      ["kept", "postponed"].includes(r.status) && r.decider?.full_name,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {r.decision_reason && <span className="line-clamp-2 text-xs text-muted">« {r.decision_reason} »</span>}
                </span>
              );
            },
          },
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "text-right",
            render: (r) =>
              canIn(ctx, "archives.destroy", r.document.department_id) ? (
                <ReviewActions review={r} documentId={r.document.id} userId={ctx.userId} today={now} onHold={r.document.holds?.some((h) => !h.released_at)} />
              ) : null,
          },
        ]}
      />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

async function Holds({ ctx, filters, params }) {
  const { rows, total } = await listHolds(filters);
  return (
    <>
      <p className="mb-3 text-sm text-muted">Pour geler un document, ouvrez sa fiche : le bouton se trouve dans la carte Conservation.</p>
      <Table
        caption="Documents gelés"
        rowKey={(r) => r.id}
        empty="Aucun document gelé."
        rows={rows}
        columns={[
          { key: "doc", header: "Document", render: (r) => <DocLink doc={r.document} /> },
          { key: "reason", header: "Motif", render: (r) => <span className="line-clamp-2 text-sm">{r.reason}</span> },
          {
            key: "by",
            header: "Gelé",
            className: "w-56",
            render: (r) => (
              <span className="text-sm text-muted">
                {formatDate(r.set_at)}
                {r.setter?.full_name ? `, ${r.setter.full_name}` : ""}
              </span>
            ),
          },
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            className: "w-36 text-right",
            render: (r) => (canIn(ctx, "archives.hold", r.document.department_id) ? <ReleaseHoldButton holdId={r.id} documentId={r.document.id} /> : null),
          },
        ]}
      />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

async function Register({ filters, params }) {
  const { rows, total } = await listEvents(filters);
  return (
    <>
      <ListFilters search={false} fields={[{ name: "etat", label: "Événements", all: "Tous les événements", options: [["eliminations", "Éliminations seulement"]], className: "md:w-56" }]} />
      <Table
        caption="Registre des archives"
        rowKey={(r) => r.id}
        empty="Aucun événement."
        rows={rows}
        columns={[
          { key: "date", header: "Date", className: "w-52 whitespace-nowrap", render: (r) => formatDateTime(r.created_at) },
          {
            key: "event",
            header: "Événement",
            className: "w-52",
            render: (r) => <Badge tone={r.event === "destroyed" ? "danger" : r.event.startsWith("hold") ? "warning" : "neutral"}>{EVENT_LABELS[r.event] ?? r.event}</Badge>,
          },
          { key: "doc", header: "Document", render: (r) => <DocLink doc={r.document} /> },
          { key: "actor", header: "Par", className: "w-48 whitespace-nowrap", render: (r) => <span className="text-sm text-muted">{r.actor?.full_name ?? "Système"}</span> },
          { key: "reason", header: "Motif", className: "w-64", render: (r) => <span className="line-clamp-2 text-sm text-muted">{r.reason ?? ""}</span> },
        ]}
      />
      <Pagination page={filters.page} pageSize={ARCHIVE_PAGE_SIZE} total={total} pathname="/archives" params={params} />
    </>
  );
}

const VIEWS = { "a-verser": ToArchive, archives: Archived, echeances: Schedule, revues: Reviews, gels: Holds, registre: Register };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  const tabs = ARCHIVE_TABS.filter((t) => t.anyOf.some((c) => can(ctx, c)));
  if (!tabs.length) return <AccessDenied />;
  const params = await searchParams;
  const counts = await getArchiveCounts();
  const keys = tabs.map((t) => t.key);
  // Ce qui attend une décision passe en premier.
  const active = keys.includes(params?.vue)
    ? params.vue
    : counts.revues > 0 && keys.includes("revues") && can(ctx, "archives.destroy")
      ? "revues"
      : keys[0];
  const filters = parseArchiveParams(params);
  const View = VIEWS[active];
  const listParams = { ...params, vue: active };
  return (
    <>
      <PageHeader
        title="Archives"
        description="Versement, conservation, gels pour litige et éliminations, avec leur registre."
        actions={
          <div className="flex flex-wrap gap-2">
            {can(ctx, "retention.manage") && ["echeances", "revues"].includes(active) && <OpenReviewsButton />}
            <Link href="/archives/regles" className={buttonClasses({ variant: "secondary" })}>
              <Icon name="clock" className="h-4 w-4" />
              Règles de conservation
            </Link>
          </div>
        }
      />
      <Tabs tabs={tabs} active={active} counts={counts} />
      <Card flush>
        <div className="p-5">
          <View ctx={ctx} filters={filters} params={listParams} />
        </div>
      </Card>
    </>
  );
}

export default function ArchivesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
