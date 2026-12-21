import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Mon compte" };

const SCOPES = { own: "Ses dossiers", department: "Son service", all: "Tous services" };

function Row({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-sm text-ink sm:text-right">{children}</dd>
    </div>
  );
}

const FLASH = {
  active: { tone: "success", text: "Double authentification activée. Le code sera demandé à chaque connexion." },
  desactivee: { tone: "warning", text: "Double authentification désactivée." },
};

async function Content({ searchParams }) {
  const ctx = await requireUser();
  const params = await searchParams;
  const flash = FLASH[params?.mfa];
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const mfaActive = Boolean(factors?.totp?.some((f) => f.status === "verified"));
  const { profile } = ctx;
  const permissions = [...ctx.permissions.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, scopes]) => ({ code, scopes: [...new Set(scopes.map((s) => s.scope))] }));
  const initials = profile.full_name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {flash && (
        <div className="mb-6">
          <Alert tone={flash.tone}>{flash.text}</Alert>
        </div>
      )}
      <PageHeader
        title="Mon compte"
        actions={
          <Link href="/nouveau-mot-de-passe" className={buttonClasses({ variant: "secondary" })}>
            Changer mon mot de passe
          </Link>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <Card>
          <div className="flex items-center gap-4 pt-5 pb-2">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-lg font-semibold text-brand-700">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{profile.full_name || "Nom non renseigné"}</p>
              <p className="truncate text-sm text-muted">{profile.job_title || "Fonction non renseignée"}</p>
            </div>
          </div>
          <dl className="mt-2">
            <Row label="Adresse e-mail">
              <span className="break-all">{profile.email}</span>
            </Row>
            <Row label="Service principal">{ctx.departments.find((d) => d.isPrimary)?.name ?? "Aucun"}</Row>
            {ctx.departments.length > 1 && (
              <Row label="Autres services">
                {ctx.departments
                  .filter((d) => !d.isPrimary)
                  .map((d) => d.name)
                  .join(", ")}
              </Row>
            )}
            <Row label="Rôles">{ctx.roles.map((r) => (r.department ? `${r.name} (${r.department.code})` : r.name)).join(", ") || "Aucun"}</Row>
            <Row label="Dernière connexion">{formatDateTime(profile.last_sign_in_at) || "Première connexion"}</Row>
            <Row label="Double authentification">
              <span className="inline-flex items-center gap-2">
                {mfaActive ? <Badge tone="success">Activée</Badge> : <Badge>Désactivée</Badge>}
                <Link href="/mon-compte/double-authentification" className="font-medium text-brand-700 hover:underline">
                  {mfaActive ? "Gérer" : "Activer"}
                </Link>
              </span>
            </Row>
          </dl>
        </Card>

        <Card
          title="Mes droits"
          count={permissions.length}
          description="Attribués par l'administration. Vous ne pouvez pas les modifier vous-même."
          flush
        >
          <div className="px-5 pb-5">
            <Table
              caption="Mes droits"
              rowKey={(p) => p.code}
              empty="Aucun droit attribué."
              rows={permissions}
              columns={[
                { key: "code", header: "Permission", render: (p) => <code className="text-[13px]">{p.code}</code> },
                {
                  key: "scopes",
                  header: "Périmètre",
                  className: "text-right",
                  render: (p) => (
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      {p.scopes.map((s) => (
                        <Badge key={s}>{SCOPES[s]}</Badge>
                      ))}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </Card>
      </div>
    </>
  );
}

export default function AccountPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
