import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { MailingProgress } from "@/components/messages/MailingProgress";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences } from "@/lib/data/companies";
import { getMailing, PAGE_SIZE } from "@/lib/data/messages";
import { DUES } from "@/lib/messages/model";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Envoi groupé" };

const STATUS = { pending: ["En attente", "neutral"], sent: ["Envoyé", "success"], failed: ["Échec", "danger"] };

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.message")) return <AccessDenied />;
  const [{ id }, sp, refs] = await Promise.all([params, searchParams, getCompanyReferences()]);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp?.page, 10) || 1));
  const m = await getMailing(id, page);
  if (!m) notFound();
  const L = refs.labels;
  const target = [L.sectors[m.filters.sector], L.categories[m.filters.category], L.provinces[m.filters.province], m.filters.dues && DUES[m.filters.dues]].filter(Boolean).join(", ") || "Toutes les entreprises actives";
  return (
    <>
      <Link href="/messages" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Messages
      </Link>
      <PageHeader title={m.subject.replaceAll("{annee}", m.created_at.slice(0, 4))} description={[target, formatDateTime(m.created_at), m.author?.full_name].filter(Boolean).join(" · ")} />
      <div className="mb-6">
        {m.finished_at ? (
          <Alert tone={m.counts.failed ? "warning" : "success"}>
            {m.is_simulated
              ? `Simulation terminée pour ${m.counts.sent} entreprise${m.counts.sent > 1 ? "s" : ""}, aucun e-mail n'est parti`
              : `Envoi terminé : ${m.counts.sent} message${m.counts.sent > 1 ? "s" : ""} remis au service d'envoi`}
            {m.counts.failed > 0 && `, ${m.counts.failed} en échec`}.
          </Alert>
        ) : m.created_by === ctx.userId ? (
          <MailingProgress id={m.id} total={m.recipient_count} pending={m.counts.pending} />
        ) : (
          <Alert tone="warning">Envoi non terminé. Seul son auteur peut le reprendre.</Alert>
        )}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Message">
          <p className="whitespace-pre-line break-words text-sm text-ink">{m.body}</p>
        </Card>
        <Card title="Destinataires" count={m.total} flush>
          <ul className="divide-y divide-line border-t border-line">
            {m.recipients.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{r.legal_name}</span>
                  <span className="block truncate text-xs text-muted">{r.error ?? r.email}</span>
                </span>
                <Badge tone={STATUS[r.status][1]}>{m.is_simulated && r.status === "sent" ? "Simulé" : STATUS[r.status][0]}</Badge>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-4">
            <Pagination page={page} pageSize={PAGE_SIZE} total={m.total} pathname={`/messages/${m.id}`} params={{}} />
          </div>
        </Card>
      </div>
    </>
  );
}

export default function MailingPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
