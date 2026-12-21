import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { InviteButton } from "@/components/admin/AgentForms";
import { ListFilters } from "@/components/admin/ListFilters";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { getReferenceLists, getRoleAdminRights, listAgents, parseAgentFilters } from "@/lib/data/admin";
import { formatShortDateTime } from "@/lib/utils/format";
import { ADMIN_PAGE_SIZE } from "@/lib/validation/admin";

export const metadata = { title: "Agents" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "admin.users") && !can(ctx, "admin.clearances")) return <AccessDenied />;
  const params = await searchParams;
  const filters = parseAgentFilters(params);
  const [{ rows, total }, refs, adminRights] = await Promise.all([listAgents(filters), getReferenceLists(), getRoleAdminRights()]);
  const levels = Object.fromEntries(refs.levels.map((l) => [l.rank, l.label]));
  const blockedRoles = Object.entries(adminRights)
    .filter(([, codes]) => codes.some((c) => !can(ctx, c)))
    .map(([id]) => id);

  return (
    <>
      <PageHeader
        title="Administration"
        description="Comptes des agents : services, rôles, habilitation."
        actions={
          can(ctx, "admin.users") ? (
            <InviteButton departments={refs.departments} roles={refs.roles} blockedRoles={blockedRoles} defaultDepartmentId={filters.departmentId} />
          ) : null
        }
      />
      <AdminNav ctx={ctx} current="/administration/agents" />
      <ListFilters
        placeholder="Nom, adresse, fonction…"
        fields={[
          { name: "service", label: "Service", all: "Tous les services", options: refs.departments.map((d) => [d.id, d.name]), className: "md:w-64" },
          { name: "etat", label: "État du compte", all: "Tous les comptes", options: [["actifs", "Actifs"], ["desactives", "Désactivés"]] },
        ]}
      />
      <Card title="Agents" count={total} flush>
        <div className="px-5 pb-5">
          <Table
            caption="Agents"
            rowKey={(a) => a.id}
            empty="Aucun agent ne correspond."
            rows={rows}
            columns={[
              {
                key: "name",
                header: "Agent",
                render: (a) => (
                  <Link href={`/administration/agents/${a.id}`} className="block py-2 hover:text-brand-700">
                    <span className={`block font-medium ${a.is_active ? "text-ink" : "text-muted line-through"}`}>{a.full_name || a.email}</span>
                    <span className="block text-xs text-muted">{[a.job_title, a.email].filter(Boolean).join(" · ")}</span>
                  </Link>
                ),
              },
              {
                key: "dept",
                header: "Service principal",
                className: "w-56",
                render: (a) => {
                  const primary = a.memberships.find((m) => m.is_primary) ?? a.memberships[0];
                  return primary ? (
                    <span className="text-sm">
                      {primary.department.name}
                      {a.memberships.length > 1 && <span className="ml-1 text-xs text-muted">+{a.memberships.length - 1}</span>}
                    </span>
                  ) : (
                    <span className="text-sm text-muted">Aucun</span>
                  );
                },
              },
              {
                key: "roles",
                header: "Rôles",
                className: "w-64",
                render: (a) => <span className="text-sm text-muted">{[...new Set(a.roles.map((r) => r.role.name))].join(", ") || "Aucun"}</span>,
              },
              { key: "clearance", header: "Habilitation", className: "w-32", render: (a) => <span className="text-sm">{levels[a.clearance_rank] ?? a.clearance_rank}</span> },
              {
                key: "state",
                header: "Dernière connexion",
                className: "w-48 text-right",
                render: (a) =>
                  !a.is_active ? (
                    <Badge tone="danger">Désactivé</Badge>
                  ) : a.last_sign_in_at ? (
                    <span className="text-sm tabular-nums text-muted">{formatShortDateTime(a.last_sign_in_at)}</span>
                  ) : (
                    <Badge tone="warning">Invitation en attente</Badge>
                  ),
              },
            ]}
          />
          <Pagination page={filters.page} pageSize={ADMIN_PAGE_SIZE} total={total} pathname="/administration/agents" params={params} />
        </div>
      </Card>
    </>
  );
}

export default function AgentsPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
