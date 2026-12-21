import Link from "next/link";
import { CertificatePieces } from "@/components/certificates/CertificatePieces";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { TRANSPORT_MODES } from "@/lib/validation/certificates";

// Fiche de la demande de certificat d'origine, sur la page du document.

function Meta({ label, children }) {
  if (children == null || children === "") return null;
  return (
    <div className="py-2 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink sm:mt-0">{children}</dd>
    </div>
  );
}

const fmtNumber = (v) => (v ? new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(Number(v)) : "");

export function CertificateCard({ certificate: c, documentId, canComplete }) {
  const company = c.company_snapshot ?? {};
  const goods = Array.isArray(c.goods) ? c.goods : [];
  return (
    <Card
      title="Certificat d'origine"
      actions={c.delivered_on ? <Badge tone="success">Remis</Badge> : c.certificate_number ? <Badge tone="success">Signé</Badge> : null}
    >
      <dl className="divide-y divide-line">
        <Meta label="Numéro">
          <span className="font-medium tabular-nums">{c.certificate_number ?? "Attribué à la signature"}</span>
        </Meta>
        <Meta label="Entreprise">
          <Link href={`/entreprises/${c.company_id}`} className="hover:text-brand-700">
            {company.legal_name ?? c.company?.legal_name}
          </Link>
          {company.consular_number && <span className="ml-2 tabular-nums text-muted">{company.consular_number}</span>}
          {c.company?.status && c.company.status !== "active" && (
            <span className="ml-2">
              <Badge tone="warning">Non active au répertoire</Badge>
            </span>
          )}
        </Meta>
        <Meta label="Exportateur">
          {c.exporter_name}
          {c.exporter_address && <span className="block text-muted">{c.exporter_address}</span>}
        </Meta>
        <Meta label="Destinataire">
          {c.consignee_name}
          {c.consignee_address && <span className="block text-muted">{c.consignee_address}</span>}
        </Meta>
        <Meta label="Origine et destination">
          {c.origin_country} vers {c.destination_country}
        </Meta>
        <Meta label="Transport">{[TRANSPORT_MODES[c.transport_mode], c.transport_details].filter(Boolean).join(", ")}</Meta>
        <Meta label="Facture">{[c.invoice_reference, c.invoice_date && `du ${formatDate(c.invoice_date)}`].filter(Boolean).join(" ")}</Meta>
        <Meta label="Observations">
          <span className="whitespace-pre-line">{c.remarks}</span>
        </Meta>
        {c.signed_at && (
          <Meta label="Signature">
            {c.signer?.full_name ?? "Direction générale"}, le {formatDateTime(c.signed_at)}
          </Meta>
        )}
        {c.delivered_on && (
          <Meta label="Remise">
            À {c.delivered_to}, le {formatDate(c.delivered_on)}
          </Meta>
        )}
      </dl>

      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-2 text-sm font-medium text-ink">Marchandises ({goods.length})</p>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <caption className="sr-only">Marchandises de la demande</caption>
            <thead className="bg-surface text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Désignation
                </th>
                <th scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                  Code SH
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Quantité
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium whitespace-nowrap">
                  Poids brut
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {goods.map((g, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 text-ink">
                    {g.description}
                    {g.marks && <span className="block text-xs text-muted">{g.marks}</span>}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-ink whitespace-nowrap">{g.hs_code}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink whitespace-nowrap">
                    {fmtNumber(g.quantity)} {g.unit}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink whitespace-nowrap">{g.gross_weight ? `${fmtNumber(g.gross_weight)} kg` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CertificatePieces requestId={documentId} pieces={c.attachments} kinds={c.kinds} canComplete={canComplete} />
    </Card>
  );
}
