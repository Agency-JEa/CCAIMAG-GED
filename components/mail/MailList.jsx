import Link from "next/link";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Table } from "@/components/ui/Table";
import { MailFilters } from "@/components/mail/MailFilters";
import { MAIL_PAGE_SIZE } from "@/lib/data/mail";
import { formatDate, formatShortDateTime } from "@/lib/utils/format";
import { INSTANCE_STATUSES } from "@/lib/validation/mail";

// Liste du courrier entrant ou sortant : qui l'a, à quelle étape, pour quand.

const TEXT = {
  incoming: {
    title: "Courriers entrants",
    description: "Courrier reçu par la Chambre, du bureau du courrier jusqu'au visa du traitement.",
    correspondent: "Expéditeur",
    date: "Reçu le",
    create: "Enregistrer un courrier",
    href: "/courriers/entrants",
    empty: "Aucun courrier entrant pour le moment",
  },
  outgoing: {
    title: "Courriers sortants",
    description: "Courrier préparé par les services, du visa à la signature et à l'envoi.",
    correspondent: "Destinataire",
    date: "Date",
    create: "Préparer un courrier",
    href: "/courriers/sortants",
    empty: "Aucun courrier sortant pour le moment",
  },
};

function StateCell({ row }) {
  if (row.instance_status === "running") {
    return (
      <div className="min-w-0">
        <p className="truncate text-sm text-ink">{row.step_label}</p>
        <p className={`truncate text-xs ${row.overdue ? "text-danger" : "text-muted"}`}>
          {row.holder}
          {row.due_at ? ` · ${row.overdue ? "en retard depuis le" : "avant le"} ${formatShortDateTime(row.due_at)}` : ""}
        </p>
      </div>
    );
  }
  const s = INSTANCE_STATUSES[row.instance_status];
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : <span className="text-sm text-muted">Sans circuit</span>;
}

export function MailList({ kind, rows, total, filters, params, canCreate }) {
  const t = TEXT[kind];
  const filtered = Boolean(filters.q || filters.state || filters.priority);
  const keep = new URLSearchParams();
  for (const k of ["q", "etat", "priorite"]) if (typeof params?.[k] === "string" && params[k]) keep.set(k, params[k]);

  const columns = [
    {
      key: "reference",
      header: "Numéro",
      className: "w-48",
      render: (r) => (
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <Link href={`/documents/${r.document_id}`} className="font-medium tabular-nums text-ink hover:text-brand-700">
            {r.reference ?? r.registration_number}
          </Link>
          {r.priority === "urgent" && r.instance_status === "running" && <Badge tone="danger">Urgent</Badge>}
        </span>
      ),
    },
    {
      key: "title",
      header: "Objet",
      render: (r) => (
        <Link href={`/documents/${r.document_id}`} className="block min-w-0 hover:text-brand-700">
          <span className="line-clamp-1">{r.title}</span>
          <span className="block truncate text-xs text-muted">{r.correspondent}</span>
        </Link>
      ),
    },
    { key: "mail_date", header: t.date, className: "hidden w-36 whitespace-nowrap md:table-cell", render: (r) => (r.mail_date ? formatDate(r.mail_date) : "") },
    { key: "state", header: "Où en est-il", className: "w-72", render: (r) => <StateCell row={r} /> },
  ];

  return (
    <>
      <PageHeader
        title={t.title}
        count={total}
        description={t.description}
        actions={
          canCreate && (
            <Link href={`${t.href}/nouveau`} className={buttonClasses()}>
              <Icon name="plus" className="h-4 w-4" />
              {t.create}
            </Link>
          )
        }
      />
      <MailFilters kind={kind} />
      {total === 0 ? (
        filtered ? (
          <EmptyState icon="search" title="Aucun courrier ne correspond">
            Essayez un autre numéro, un mot de l&apos;objet ou retirez un critère.
          </EmptyState>
        ) : (
          <EmptyState
            icon={kind === "incoming" ? "inbox" : "send"}
            title={t.empty}
            action={
              canCreate && (
                <Link href={`${t.href}/nouveau`} className={buttonClasses()}>
                  {t.create}
                </Link>
              )
            }
          >
            Les courriers que vous êtes autorisé à suivre apparaîtront ici.
          </EmptyState>
        )
      ) : (
        <>
          <div className="rounded-xl border border-line bg-panel p-1">
            <Table columns={columns} rows={rows} rowKey={(r) => r.document_id} caption={t.title} />
          </div>
          <Pagination page={filters.page} pageSize={MAIL_PAGE_SIZE} total={total} pathname={t.href} params={keep} />
        </>
      )}
    </>
  );
}
