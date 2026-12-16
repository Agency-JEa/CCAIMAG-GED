import { Suspense } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { can, requireUser } from "@/lib/auth/session";
import { getOrganisationCounts } from "@/lib/data/organisation";

export const metadata = { title: "Tableau de bord" };

function Stat({ icon, label, value, hint }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-[28px] font-semibold leading-none tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
}

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "dashboard.view")) return <AccessDenied />;

  const global = can(ctx, "dashboard.global");
  const counts = global ? await getOrganisationCounts() : null;
  const firstName = ctx.profile.full_name.split(" ")[0];

  return (
    <>
      <PageHeader
        title={`Bonjour ${firstName}`}
        description="Les indicateurs documentaires s'ajouteront ici au fur et à mesure de la mise en service des modules."
      />

      {global && (
        <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon="user" label="Agents actifs" value={counts.activeAgents} hint="Comptes autorisés à se connecter" />
          <Stat icon="building" label="Services" value={counts.activeDepartments} hint="Organigramme provisoire" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Mon rattachement" count={ctx.departments.length} flush>
          <div className="px-5 pb-5">
            <Table
              caption="Services de rattachement"
              rowKey={(d) => d.id}
              empty="Vous n'êtes rattaché à aucun service. Contactez l'administrateur."
              rows={ctx.departments}
              columns={[
                { key: "name", header: "Service" },
                { key: "code", header: "Code", className: "w-24 text-muted" },
                {
                  key: "primary",
                  header: "",
                  className: "w-28 text-right",
                  render: (d) => (d.isPrimary ? <Badge tone="brand">Principal</Badge> : null),
                },
              ]}
            />
          </div>
        </Card>
        <Card title="Mes rôles" count={ctx.roles.length} flush>
          <div className="px-5 pb-5">
            <Table
              caption="Rôles attribués"
              rowKey={(r) => `${r.code}-${r.department?.code ?? "all"}`}
              empty="Aucun rôle attribué."
              rows={ctx.roles}
              columns={[
                { key: "name", header: "Rôle" },
                {
                  key: "scope",
                  header: "Périmètre",
                  className: "w-36 text-right",
                  render: (r) => <Badge>{r.department ? r.department.code : "Tous services"}</Badge>,
                },
              ]}
            />
          </div>
        </Card>
      </div>
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
