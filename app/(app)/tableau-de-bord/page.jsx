import Link from "next/link";
import { Suspense } from "react";
import { BarList, ColumnChart } from "@/components/dashboard/Charts";
import { DashboardFilters } from "@/components/dashboard/DashboardFilters";
import { MembershipHome } from "@/components/memberships/MembershipHome";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { PERIODS, getDashboardStats, getMyOpenTasks, parseDashboardFilters } from "@/lib/data/dashboard";
import { getReferenceLists } from "@/lib/data/admin";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Tableau de bord" };

function Stat({ icon, label, value, hint, href, tone }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-[28px] font-semibold leading-none tabular-nums text-ink">{value}</p>
      {hint && <p className={`mt-2 text-xs ${tone === "danger" ? "font-medium text-danger" : "text-muted"}`}>{hint}</p>}
    </>
  );
  const cls = "block rounded-xl border border-line bg-panel p-5";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-brand-200`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function plural(n, one, many) {
  return `${n} ${n > 1 ? many : one}`;
}

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "dashboard.view")) return <AccessDenied />;
  const global = can(ctx, "dashboard.global");
  // Poste dédié aux adhésions (ni circuits, ni pilotage) : son propre accueil.
  if (can(ctx, "memberships.manage") && !global && !can(ctx, "workflow.tasks")) {
    return <MembershipHome firstName={ctx.profile.full_name.split(" ")[0]} canImport={can(ctx, "companies.import")} />;
  }
  const params = await searchParams;
  const filters = parseDashboardFilters(params, global);
  const tasksAllowed = can(ctx, "workflow.tasks");
  const [stats, tasks, refs] = await Promise.all([
    getDashboardStats(filters),
    tasksAllowed ? getMyOpenTasks() : Promise.resolve(null),
    global ? getReferenceLists() : Promise.resolve(null),
  ]);
  const firstName = ctx.profile.full_name.split(" ")[0];
  const period = PERIODS[filters.days];
  const certs = can(ctx, "certificates.read") || can(ctx, "certificates.instruct");
  const mail = can(ctx, "mail.incoming.read") || can(ctx, "mail.incoming.register") || can(ctx, "mail.outgoing.read");

  return (
    <>
      <PageHeader
        title={`Bonjour ${firstName}`}
        description={global ? "Activité de la Chambre, calculée sur ce que vous pouvez consulter." : "Votre activité et celle de vos services."}
        actions={<DashboardFilters periods={PERIODS} departments={refs?.departments.filter((d) => d.is_active) ?? null} />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tasks && (
          <Stat
            icon="workflow"
            label="Tâches à traiter"
            value={tasks.total}
            href="/taches"
            hint={tasks.overdue ? `dont ${plural(tasks.overdue, "en retard", "en retard")}` : "Aucune en retard"}
            tone={tasks.overdue ? "danger" : null}
          />
        )}
        <Stat icon="documents" label="Documents enregistrés" value={stats.documents} hint={period} />
        {mail && <Stat icon="inbox" label="Courriers reçus" value={stats.mail_in} hint={`${plural(stats.mail_out, "envoyé", "envoyés")} sur ${period}`} />}
        {certs && (
          <Stat
            icon="certificate"
            label="Certificats délivrés"
            value={stats.cert_issued}
            hint={stats.cert_avg_days != null ? `${String(stats.cert_avg_days).replace(".", ",")} j en moyenne entre demande et signature` : period}
          />
        )}
        {!tasks && !mail && !certs && <Stat icon="workflow" label="Circuits en cours" value={stats.tasks_open} hint={`dont ${stats.tasks_overdue} en retard`} />}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card title="Documents enregistrés">
          <ColumnChart title={stats.daily ? "Par jour" : "Par mois"} series={stats.series} field="documents" daily={stats.daily} unit="sur la période" />
        </Card>
        {mail ? (
          <Card title="Courriers reçus">
            <ColumnChart title={stats.daily ? "Par jour" : "Par mois"} series={stats.series} field="mail_in" daily={stats.daily} unit="sur la période" />
          </Card>
        ) : (
          <Card title="Types de documents" description={`Les plus enregistrés, ${period}.`}>
            <BarList rows={stats.by_type.map((t) => ({ label: t.label, value: t.total }))} />
          </Card>
        )}
      </div>

      <div className="mb-6 grid min-w-0 gap-6 xl:grid-cols-2">
        {tasks && (
          <Card
            title="Mes tâches"
            count={tasks.total}
            actions={
              tasks.total > tasks.rows.length ? (
                <Link href="/taches" className="text-sm text-brand-700 hover:underline">
                  Tout voir
                </Link>
              ) : null
            }
            flush
          >
            {tasks.rows.length === 0 ? (
              <p className="border-t border-line px-5 py-8 text-center text-sm text-muted">Rien à traiter pour le moment.</p>
            ) : (
              <ul className="divide-y divide-line border-t border-line">
                {tasks.rows.map((t) => {
                  const late = t.due_at && new Date(t.due_at) < new Date();
                  return (
                    <li key={t.task_id}>
                      <Link href={`/documents/${t.document_id}`} className="flex flex-col gap-1 px-5 py-3 hover:bg-surface/60 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">{t.title}</span>
                          <span className="block truncate text-xs text-muted">
                            {[t.reference ?? t.registration_number, t.step_label, t.correspondent].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        {t.due_at && (
                          <span className="shrink-0">
                            {late ? <Badge tone="danger">En retard</Badge> : <span className="text-xs tabular-nums text-muted">{formatShortDateTime(t.due_at)}</span>}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
        {certs ? (
          <Card title="Certificats d'origine" description={period}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              {[
                ["Demandés", stats.cert_requested],
                ["Délivrés", stats.cert_issued],
                ["Remis", stats.cert_delivered],
                ["Rejetés", stats.cert_rejected],
              ].map(([l, v]) => (
                <div key={l} className="min-w-0 rounded-lg bg-surface px-3 py-3 sm:px-4">
                  <dt className="truncate text-xs text-muted">{l}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <Link href="/certificats" className="mt-4 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
              Voir les demandes
              <Icon name="chevronRight" className="h-4 w-4" />
            </Link>
          </Card>
        ) : mail ? (
          <Card title="Types de documents" description={`Les plus enregistrés, ${period}.`}>
            <BarList rows={stats.by_type.map((t) => ({ label: t.label, value: t.total }))} />
          </Card>
        ) : null}
      </div>

      {(global || stats.by_department.length > 1) && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card title="Par service" description={`Circuits en cours aujourd'hui, circuits terminés et documents sur ${period}.`} flush>
            <div className="px-5 pb-5">
              <Table
                caption="Activité par service"
                rowKey={(d) => d.id}
                empty="Aucune activité."
                rows={stats.by_department}
                columns={[
                  { key: "name", header: "Service", render: (d) => <span className="text-sm">{d.name}</span> },
                  { key: "open", header: "En cours", className: "w-24 whitespace-nowrap text-right tabular-nums" },
                  {
                    key: "overdue",
                    header: "En retard",
                    className: "w-24 whitespace-nowrap text-right tabular-nums",
                    render: (d) => (d.overdue ? <span className="font-medium text-danger">{d.overdue}</span> : <span className="text-muted">0</span>),
                  },
                  { key: "completed", header: "Terminés", className: "w-24 whitespace-nowrap text-right tabular-nums" },
                  { key: "documents", header: "Documents", className: "w-28 whitespace-nowrap text-right tabular-nums" },
                ]}
              />
              {stats.circuits_avg_hours != null && (
                <p className="mt-3 text-xs text-muted">
                  Durée moyenne d&apos;un circuit terminé : {stats.circuits_avg_hours < 48 ? `${String(stats.circuits_avg_hours).replace(".", ",")} h` : `${String(Math.round(stats.circuits_avg_hours / 24))} j`}.
                </p>
              )}
            </div>
          </Card>
          {(mail || certs) && (
            <Card title="Types de documents" description={`Les plus enregistrés, ${period}.`}>
              <BarList rows={stats.by_type.map((t) => ({ label: t.label, value: t.total }))} />
            </Card>
          )}
        </div>
      )}
    </>
  );
}

export default function DashboardPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
