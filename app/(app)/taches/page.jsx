import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { listMyTasks } from "@/lib/data/mail";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Circuits de validation" };

const PAGE_SIZE = 25;

// Boîte de tâches : ce qui attend l'agent, le plus urgent d'abord. Une ligne = un clic vers le
// dossier, où se trouvent les actions.

function Row({ t, now }) {
  const overdue = t.due_at && new Date(t.due_at) < now;
  const soon = !overdue && t.due_at && new Date(t.due_at) - now < 24 * 3600 * 1000;
  return (
    <li>
      <Link href={`/documents/${t.document_id}`} className="flex items-start gap-4 px-4 py-3.5 hover:bg-surface/70 sm:px-5">
        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${overdue ? "bg-danger-soft text-danger" : "bg-surface text-brand-600"}`}>
          <Icon name={t.kind === "mail_incoming" ? "inbox" : "send"} className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium tabular-nums text-ink">{t.reference ?? t.registration_number}</span>
            {t.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
            <span className="text-xs text-muted">{t.step_label}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm text-ink">{t.title}</span>
          <span className="block truncate text-xs text-muted">
            {t.correspondent}
            {t.assigned_to_me ? "" : ` · file du service ${t.department_name}`}
            {t.taken_by_name && !t.assigned_to_me ? ` · pris par ${t.taken_by_name}` : ""}
          </span>
        </span>
        {t.due_at && (
          <span className={`shrink-0 text-right text-xs ${overdue ? "font-medium text-danger" : soon ? "text-warning" : "text-muted"}`}>
            {overdue ? "En retard" : "Avant le"}
            <span className="block tabular-nums">{formatShortDateTime(t.due_at)}</span>
          </span>
        )}
      </Link>
    </li>
  );
}

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "workflow.tasks")) return <AccessDenied />;
  const [params, tasks] = await Promise.all([searchParams, listMyTasks()]);
  const page = Math.max(1, Number.parseInt(params?.page, 10) || 1);
  const rows = tasks.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const now = new Date();
  const overdue = tasks.filter((t) => t.due_at && new Date(t.due_at) < now).length;

  return (
    <>
      <PageHeader
        title="Circuits de validation"
        count={tasks.length}
        description={
          overdue > 0
            ? `${overdue} dossier${overdue > 1 ? "s" : ""} en retard. Les urgents et les plus proches de l'échéance sont en haut.`
            : "Les dossiers qui attendent une action de votre part, le plus urgent en haut."
        }
      />
      {tasks.length === 0 ? (
        <EmptyState icon="check" title="Rien ne vous attend">
          Les courriers qui vous sont confiés ou qui arrivent dans la file de votre service apparaîtront ici.
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {rows.map((t) => (
              <Row key={t.task_id} t={t} now={now} />
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={tasks.length} pathname="/taches" params={new URLSearchParams()} />
        </>
      )}
    </>
  );
}

export default function TasksPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
