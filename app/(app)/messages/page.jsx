import Link from "next/link";
import { Suspense } from "react";
import { TabsScroller } from "@/components/companies/TabsScroller";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { listDirectMessages, listMailings, PAGE_SIZE } from "@/lib/data/messages";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Messages" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.message")) return <AccessDenied />;
  const params = await searchParams;
  const direct = params?.vue === "individuels";
  const page = Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1));
  const { rows, total } = direct ? await listDirectMessages(page) : await listMailings(page);
  const tab = (active) => `-mb-px flex h-10 items-center border-b-2 px-3 text-sm ${active ? "border-brand-500 font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`;

  return (
    <>
      <PageHeader
        title="Messages"
        actions={
          <Link href="/messages/nouveau" className={buttonClasses()}>
            <Icon name="plus" className="h-4 w-4" />
            Nouvel envoi groupé
          </Link>
        }
      />
      <TabsScroller label="Types de messages">
        <ul className="flex min-w-max gap-1">
          <li><Link href="/messages" aria-current={direct ? undefined : "page"} className={tab(!direct)}>Envois groupés</Link></li>
          <li><Link href="/messages?vue=individuels" aria-current={direct ? "page" : undefined} className={tab(direct)}>WhatsApp et messages individuels</Link></li>
        </ul>
      </TabsScroller>
      {rows.length === 0 ? (
        <EmptyState icon="mail" title={direct ? "Aucun message individuel" : "Aucun envoi groupé"}>
          {direct ? "Ouvrez une entreprise puis « Écrire » : WhatsApp s'ouvre avec le message déjà rédigé." : "Écrivez à toutes les entreprises d'une section, d'une catégorie ou d'une province en une fois."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
          {rows.map((m) =>
            direct ? (
              <li key={m.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-24 shrink-0"><Badge tone={m.channel === "whatsapp" ? "success" : "brand"}>{m.channel === "whatsapp" ? "WhatsApp" : "E-mail"}</Badge></span>
                <span className="min-w-0 flex-1">
                  <Link href={`/entreprises/${m.company.id}`} className="block truncate text-sm font-medium text-ink hover:text-brand-700">{m.company.legal_name}</Link>
                  <span className="block truncate text-xs text-muted">{m.body}</span>
                </span>
                <span className="shrink-0 text-xs text-muted">{[formatShortDateTime(m.created_at), m.author?.full_name].filter(Boolean).join(" · ")}</span>
              </li>
            ) : (
              <li key={m.id}>
                <Link href={`/messages/${m.id}`} className="flex flex-col gap-1 px-5 py-3 hover:bg-surface/60 sm:flex-row sm:items-center sm:gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{m.subject.replaceAll("{annee}", m.created_at.slice(0, 4))}</span>
                    <span className="block text-xs text-muted">{[`${m.recipient_count} destinataire${m.recipient_count > 1 ? "s" : ""}`, formatShortDateTime(m.created_at), m.author?.full_name].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex shrink-0 gap-1.5">
                    {m.is_simulated && <Badge>Simulation</Badge>}
                    {m.finished_at ? <Badge tone="success">Terminé</Badge> : <Badge tone="warning">Interrompu</Badge>}
                  </span>
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} pathname="/messages" params={direct ? { vue: "individuels" } : {}} />
    </>
  );
}

export default function MessagesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
