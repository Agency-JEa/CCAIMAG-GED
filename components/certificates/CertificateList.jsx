import Link from "next/link";
import { CertificateFilters } from "@/components/certificates/CertificateFilters";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Table } from "@/components/ui/Table";
import { CERTIFICATE_PAGE_SIZE } from "@/lib/data/certificates";
import { formatDate, formatShortDateTime } from "@/lib/utils/format";

// Demandes de certificat d'origine : qui l'a, à quelle étape, pour quand.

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
  if (row.instance_status === "completed") {
    return <Badge tone="success">{row.delivered_on ? `Remis le ${formatDate(row.delivered_on)}` : "Délivré"}</Badge>;
  }
  if (row.instance_status === "rejected") return <Badge tone="danger">Rejeté</Badge>;
  if (row.document_status === "draft") return <Badge tone="neutral">Brouillon</Badge>;
  return <span className="text-sm text-muted">Sans circuit</span>;
}

export function CertificateList({ rows, total, filters, params, canCreate }) {
  const filtered = Boolean(filters.q || filters.state || filters.companyId);
  const keep = new URLSearchParams();
  for (const k of ["q", "etat", "entreprise"]) if (typeof params?.[k] === "string" && params[k]) keep.set(k, params[k]);
  const create = (
    <Link href="/certificats/nouvelle" className={buttonClasses()}>
      <Icon name="plus" className="h-4 w-4" />
      Nouvelle demande
    </Link>
  );

  const columns = [
    {
      key: "number",
      header: "Numéro",
      className: "w-44",
      render: (r) => (
        <Link href={`/documents/${r.document_id}`} className="block whitespace-nowrap hover:text-brand-700">
          <span className="font-medium tabular-nums text-ink">{r.certificate_number ?? r.registration_number ?? "Brouillon"}</span>
          {r.certificate_number && r.registration_number && <span className="block text-xs tabular-nums text-muted">{r.registration_number}</span>}
        </Link>
      ),
    },
    {
      key: "company",
      header: "Entreprise",
      render: (r) => (
        <Link href={`/documents/${r.document_id}`} className="block min-w-0 hover:text-brand-700">
          <span className="line-clamp-1">{r.company_name}</span>
          <span className="block truncate text-xs tabular-nums text-muted">{r.consular_number}</span>
        </Link>
      ),
    },
    { key: "destination", header: "Destination", className: "hidden w-40 lg:table-cell", render: (r) => <span className="line-clamp-1">{r.destination_country}</span> },
    { key: "date", header: "Demandé le", className: "hidden w-32 whitespace-nowrap md:table-cell", render: (r) => (r.request_date ? formatDate(r.request_date) : "") },
    { key: "state", header: "Où en est-elle", className: "w-72", render: (r) => <StateCell row={r} /> },
  ];

  return (
    <>
      <PageHeader
        title="Certificats d'origine"
        count={total}
        description="Demandes des entreprises exportatrices, de l'instruction à la signature et à la remise du certificat."
        actions={canCreate && create}
      />
      <CertificateFilters />
      {total === 0 ? (
        filtered ? (
          <EmptyState icon="search" title="Aucune demande ne correspond">
            Essayez un autre numéro, le nom de l&apos;entreprise, le pays de destination, ou retirez un critère.
          </EmptyState>
        ) : (
          <EmptyState icon="certificate" title="Aucune demande pour le moment" action={canCreate && create}>
            Les demandes que vous êtes autorisé à suivre apparaîtront ici.
          </EmptyState>
        )
      ) : (
        <>
          <div className="rounded-xl border border-line bg-panel p-1">
            <Table columns={columns} rows={rows} rowKey={(r) => r.document_id} caption="Demandes de certificat d'origine" />
          </div>
          <Pagination page={filters.page} pageSize={CERTIFICATE_PAGE_SIZE} total={total} pathname="/certificats" params={keep} />
        </>
      )}
    </>
  );
}
