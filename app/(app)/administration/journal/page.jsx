import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { AuditTable } from "@/components/admin/AuditTable";
import { ListFilters } from "@/components/admin/ListFilters";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { auditResourceTypes, listActiveAgentsLite, parseAuditFilters, searchAudit } from "@/lib/data/admin";
import { AUDIT_PAGE_SIZE, resourceLabel } from "@/lib/validation/admin";

export const metadata = { title: "Journal" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "audit.read")) return <AccessDenied />;
  const params = await searchParams;
  const filters = parseAuditFilters(params);
  const [{ rows, total }, types, agents] = await Promise.all([searchAudit(filters), auditResourceTypes(), listActiveAgentsLite()]);
  return (
    <>
      <PageHeader title="Administration" description="Journal en ajout seul : personne, administrateur compris, ne peut le modifier ni l'effacer." />
      <AdminNav ctx={ctx} current="/administration/journal" />
      <ListFilters
        placeholder="Action, agent ou identifiant…"
        fields={[
          {
            name: "objet",
            label: "Élément",
            all: "Tous les éléments",
            options: types.map((t) => [t.resource_type, resourceLabel(t.resource_type)]).sort((a, b) => a[1].localeCompare(b[1])),
          },
          { name: "agent", label: "Agent", all: "Tous les agents", options: agents.map((a) => [a.id, a.full_name]) },
          { name: "du", label: "Du", type: "date" },
          { name: "au", label: "Au", type: "date" },
        ]}
      />
      <Card title="Traces" count={total} flush>
        <div className="px-5 pb-5">
          <AuditTable rows={rows} />
          <Pagination page={filters.page} pageSize={AUDIT_PAGE_SIZE} total={total} pathname="/administration/journal" params={params} />
        </div>
      </Card>
      <p className="mt-3 text-xs text-muted">Les traces liées à un document plus confidentiel que votre habilitation ne s’affichent pas.</p>
    </>
  );
}

export default function JournalPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
