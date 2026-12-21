import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { DepartmentButton } from "@/components/admin/ConfigForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { listActiveAgentsLite, listDepartments } from "@/lib/data/admin";

export const metadata = { title: "Services" };

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "admin.departments")) return <AccessDenied />;
  const [departments, agents] = await Promise.all([listDepartments(), listActiveAgentsLite()]);
  const byId = Object.fromEntries(departments.map((d) => [d.id, d]));
  return (
    <>
      <PageHeader
        title="Administration"
        description="Organigramme proposé, à valider par la Chambre."
        actions={<DepartmentButton departments={departments} agents={agents} />}
      />
      <AdminNav ctx={ctx} current="/administration/services" />
      <Card title="Services" count={departments.length} flush>
        <div className="px-5 pb-5">
          <Table
            caption="Services"
            rowKey={(d) => d.id}
            rows={departments}
            columns={[
              {
                key: "name",
                header: "Service",
                render: (d) => (
                  <span className={`block py-2 ${d.is_active ? "" : "opacity-60"}`}>
                    <span className="font-medium text-ink">{d.name}</span>
                    <span className="ml-2 text-xs text-muted">{d.code}</span>
                    {d.parent_id && <span className="block text-xs text-muted">Rattaché à {byId[d.parent_id]?.name}</span>}
                  </span>
                ),
              },
              { key: "head", header: "Chef de service", className: "w-56", render: (d) => <span className="text-sm">{d.head?.full_name ?? <span className="text-muted">Non renseigné</span>}</span> },
              {
                key: "members",
                header: "Agents actifs",
                className: "w-36",
                render: (d) => (
                  <Link href={`/administration/agents?service=${d.id}`} className="text-sm tabular-nums hover:text-brand-700" title={`Voir les agents du service ${d.name}`}>
                    {d.members}
                  </Link>
                ),
              },
              {
                key: "state",
                header: "",
                className: "w-32 text-right",
                render: (d) => (
                  <span className="inline-flex items-center gap-2">
                    {!d.is_active && <Badge>Désactivé</Badge>}
                    <DepartmentButton department={d} departments={departments} agents={agents} />
                  </span>
                ),
              },
            ]}
          />
        </div>
      </Card>
    </>
  );
}

export default function ServicesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
