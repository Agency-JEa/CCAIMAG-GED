import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { StepButton } from "@/components/admin/ConfigForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { listWorkflows } from "@/lib/data/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Circuits" };

function holder(step, perms) {
  if (step.assignee_kind === "initiator") return "L'agent qui a lancé le circuit";
  if (step.assignee_kind === "chosen_user") return "L'agent désigné à l'étape précédente";
  const who = `Droit « ${perms[step.pool_permission] ?? step.pool_permission} »`;
  return step.pool_department_code ? `${who}, service ${step.pool_department_code}` : `${who}, dans le service du dossier`;
}

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "admin.settings")) return <AccessDenied />;
  const supabase = await createClient();
  const [workflows, { data: permRows }] = await Promise.all([listWorkflows(), supabase.from("permissions").select("code, description")]);
  const perms = Object.fromEntries((permRows ?? []).map((p) => [p.code, p.description]));

  return (
    <>
      <PageHeader title="Administration" description="Étapes des circuits de validation. Ordre et titulaires proposés, à valider par la Chambre." />
      <AdminNav ctx={ctx} current="/administration/circuits" />
      <div className="grid gap-6 xl:grid-cols-2">
        {workflows.map((w) => (
          <Card key={w.id} title={w.label} actions={w.is_provisional ? <Badge tone="warning">Proposition</Badge> : <Badge tone="success">Validé</Badge>} flush>
            <ol className="border-t border-line">
              {w.steps.map((s, i) => (
                <li key={s.id} className="flex items-start gap-3 border-b border-line px-5 py-3 last:border-b-0">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-medium tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ink">{s.label}</span>
                    <span className="block text-xs text-muted">{holder(s, perms)}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-muted" title="Délai en jours ouvrés">
                    {s.sla_days === 0 ? "Sans délai" : `${s.sla_days} j ouvré${s.sla_days > 1 ? "s" : ""}`}
                  </span>
                  <StepButton step={s} />
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">L’ordre des étapes et leurs titulaires se fixent avec la Chambre : ils touchent aux règles de validation et ne se changent pas depuis cet écran.</p>
    </>
  );
}

export default function CircuitsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
