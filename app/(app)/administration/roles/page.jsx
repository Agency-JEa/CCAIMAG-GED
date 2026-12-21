import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { CreateRoleButton, ScopeSelect } from "@/components/admin/ConfigForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getRolesMatrix } from "@/lib/data/admin";
import { MODULE_LABELS, SCOPES } from "@/lib/validation/admin";

export const metadata = { title: "Rôles et droits" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "admin.roles")) return <AccessDenied />;
  const { roles, permissions, grants, holders } = await getRolesMatrix();
  const { role: wanted } = await searchParams;
  const current = roles.find((r) => r.code === wanted) ?? roles[0];
  const held = new Set(ctx.roles.map((r) => r.code));
  const locked = current.is_system || held.has(current.code);
  const modules = Object.entries(
    permissions.reduce((acc, p) => {
      (acc[p.module] ??= []).push(p);
      return acc;
    }, {}),
  );
  const granted = grants[current.id] ?? {};

  return (
    <>
      <PageHeader title="Administration" description="Ce que chaque rôle permet, et sur quel périmètre." actions={<CreateRoleButton />} />
      <AdminNav ctx={ctx} current="/administration/roles" />
      <div className="grid gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <Card title="Rôles" count={roles.length} flush>
          <ul className="border-t border-line p-2">
            {roles.map((r) => {
              const active = r.id === current.id;
              return (
                <li key={r.id}>
                  <Link
                    href={`/administration/roles?role=${r.code}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${active ? "bg-surface font-medium text-ink" : "text-muted hover:bg-surface hover:text-ink"}`}
                  >
                    <span className="min-w-0 truncate">{r.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted" title={`${holders[r.id] ?? 0} agent(s) actif(s) ont ce rôle`}>
                      {holders[r.id] ?? 0}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card
          title={current.name}
          description={current.description || null}
          actions={current.is_system ? <Badge>Rôle système</Badge> : <Badge tone="brand">Rôle de la Chambre</Badge>}
          flush
        >
          <div className="space-y-5 px-5 pb-5">
            {current.is_system && (
              <Alert tone="info">Les droits d’un rôle système sont fixés par la plateforme et ne se modifient pas ici. Pour un besoin particulier, créez un rôle de la Chambre.</Alert>
            )}
            {!current.is_system && held.has(current.code) && <Alert tone="warning">Vous avez ce rôle : ses droits se changent par un autre administrateur.</Alert>}
            <p className="text-xs text-muted">
              Périmètres : {Object.values(SCOPES).join(", ")}. Une permission ne contourne jamais l’habilitation de l’agent.
            </p>
            {modules.map(([module, perms]) => (
              <section key={module}>
                <h3 className="mb-1 text-[13px] font-medium uppercase tracking-wide text-muted">{MODULE_LABELS[module] ?? module}</h3>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {perms.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-2">
                      <span className="min-w-0">
                        <span className="block text-sm text-ink">{p.description}</span>
                        <span className="block text-xs text-muted">{p.code}</span>
                      </span>
                      <ScopeSelect key={`${current.id}-${p.id}-${granted[p.id] ?? ""}`} roleId={current.id} roleName={current.name} permission={p} scope={granted[p.id]} disabled={locked} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}

export default function RolesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
