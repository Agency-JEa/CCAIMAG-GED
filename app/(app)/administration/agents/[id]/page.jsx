import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessToggle, ClearanceSelect, Memberships, ProfileForm, RoleGrants } from "@/components/admin/AgentForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getAgent, getReferenceLists, getRoleAdminRights } from "@/lib/data/admin";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Agent" };

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  const users = can(ctx, "admin.users");
  const clearances = can(ctx, "admin.clearances");
  if (!users && !clearances) return <AccessDenied />;
  const { id } = await params;
  const { invitation } = await searchParams;
  const [agent, refs, adminRights] = await Promise.all([getAgent(id), getReferenceLists(), getRoleAdminRights()]);
  if (!agent) notFound();

  const self = agent.id === ctx.userId;
  const editable = users && !self;
  const blockedRoles = Object.entries(adminRights)
    .filter(([, codes]) => codes.some((c) => !can(ctx, c)))
    .map(([rid]) => rid);
  const adminRoles = Object.keys(adminRights);
  const myClearance = ctx.profile.clearance_rank;
  const level = refs.levels.find((l) => l.rank === agent.clearance_rank);

  return (
    <>
      <Link href="/administration/agents" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Agents
      </Link>
      <PageHeader
        title={agent.full_name || agent.email}
        description={[agent.job_title, agent.email].filter(Boolean).join(" · ")}
        actions={
          <>
            {!agent.is_active ? <Badge tone="danger">Désactivé</Badge> : !agent.last_sign_in_at ? <Badge tone="warning">Invitation en attente</Badge> : null}
            {editable && <AccessToggle agent={agent} />}
          </>
        }
      />

      {invitation === "envoyee" && (
        <div className="mb-6">
          <Alert tone="success" title="Invitation envoyée">
            {agent.email} a reçu un lien pour choisir son mot de passe. Vous pouvez compléter ses services et ses rôles ci-dessous.
          </Alert>
        </div>
      )}
      {invitation === "incomplete" && (
        <div className="mb-6">
          <Alert tone="warning" title="Invitation envoyée, fiche à compléter">
            Le compte est créé, mais son service ou son rôle n’a pas pu être enregistré. Ajoutez-les ci-dessous.
          </Alert>
        </div>
      )}
      {self && (
        <div className="mb-6">
          <Alert tone="info">C’est votre propre compte : vos rôles, services et habilitation se changent par un autre administrateur.</Alert>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Fiche">
            <ProfileForm agent={agent} editable={editable} />
          </Card>
          <Card title="Habilitation" description="Niveau de confidentialité le plus élevé que l'agent peut consulter, quels que soient ses rôles.">
            {clearances && !self ? (
              <ClearanceSelect key={agent.clearance_rank} agent={agent} levels={refs.levels} max={myClearance} />
            ) : (
              <p className="text-sm text-ink">
                {agent.clearance_rank} · {level?.label ?? "Niveau inconnu"}
                {!clearances && <span className="ml-2 text-xs text-muted">Fixée par la Direction générale.</span>}
              </p>
            )}
          </Card>
          <dl className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-panel p-5 text-sm">
            <div>
              <dt className="text-muted">Compte créé le</dt>
              <dd className="mt-0.5 text-ink">{formatDateTime(agent.created_at)}</dd>
            </div>
            <div>
              <dt className="text-muted">Dernière connexion</dt>
              <dd className="mt-0.5 text-ink">{agent.last_sign_in_at ? formatDateTime(agent.last_sign_in_at) : "Jamais"}</dd>
            </div>
          </dl>
        </div>
        <div className="space-y-6">
          <Card title="Services" count={agent.memberships.length} description="Le service principal reçoit ses tâches de service par défaut.">
            <Memberships agent={agent} departments={refs.departments} editable={editable} />
          </Card>
          {users && (
            <Card title="Rôles" count={agent.roles.length} description="Un rôle vaut dans tous ses services, sauf s'il est limité à un seul.">
              <RoleGrants agent={agent} roles={refs.roles} departments={refs.departments} blockedRoles={blockedRoles} adminRoles={adminRoles} editable={editable} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export default function AgentPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
