import { Suspense } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { HolidayForm, RemoveHolidayButton, SettingForm } from "@/components/admin/ConfigForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { getSettingsData } from "@/lib/data/admin";
import { formatDate } from "@/lib/utils/format";
import { EDITABLE_SETTINGS } from "@/lib/validation/admin";

export const metadata = { title: "Paramètres" };

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "admin.settings")) return <AccessDenied />;
  const { settings, holidays, series, levels } = await getSettingsData();
  const byKey = Object.fromEntries(settings.map((s) => [s.key, s]));
  const years = [...new Set(holidays.map((h) => h.day.slice(0, 4)))];
  const mfa = byKey["securite.mfa_obligatoire_roles"];

  return (
    <>
      <PageHeader title="Administration" description="Réglages communs à toute la plateforme." />
      <AdminNav ctx={ctx} current="/administration/parametres" />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Card title="Organisation et échéances">
            <dl className="space-y-4">
              {Object.entries(EDITABLE_SETTINGS).map(([key, def]) =>
                byKey[key] ? (
                  <div key={key}>
                    <dt className="mb-1.5 flex items-center gap-2 text-sm font-medium text-ink">
                      {def.label}
                      {byKey[key].is_provisional && <Badge tone="warning">Proposition</Badge>}
                    </dt>
                    <dd>
                      <SettingForm settingKey={key} def={def} value={String(byKey[key].value ?? "")} />
                      <p className="mt-1 text-xs text-muted">{byKey[key].description}</p>
                    </dd>
                  </div>
                ) : null,
              )}
              <div>
                <dt className="text-sm font-medium text-ink">Fuseau horaire</dt>
                <dd className="mt-1 text-sm text-muted">Africa/Libreville (fixé)</dd>
              </div>
              {mfa && (
                <div>
                  <dt className="text-sm font-medium text-ink">Double authentification obligatoire</dt>
                  <dd className="mt-1 text-sm text-muted">En attente de la décision de la Chambre (question 9). Chaque agent peut déjà l’activer depuis Mon compte.</dd>
                </div>
              )}
            </dl>
          </Card>
          <Card title="Numérotation" description="Format des références attribuées par la base. Les compteurs ne se modifient pas." flush>
            <div className="px-5 pb-5">
              <Table
                caption="Séries de numérotation"
                rowKey={(s) => s.code}
                rows={series}
                columns={[
                  { key: "label", header: "Série" },
                  {
                    key: "ex",
                    header: "Exemple",
                    className: "w-48 tabular-nums",
                    render: (s) => `${s.prefix}-${s.yearly_reset ? `${new Date().getFullYear()}-` : ""}${"1".padStart(s.padding, "0")}`,
                  },
                  { key: "reset", header: "Remise à zéro", className: "w-36 text-muted", render: (s) => (s.yearly_reset ? "Chaque année" : "Jamais") },
                ]}
              />
            </div>
          </Card>
          <Card title="Niveaux de confidentialité" flush>
            <ul className="divide-y divide-line border-t border-line">
              {levels.map((l) => (
                <li key={l.rank} className="flex gap-3 px-5 py-2.5 text-sm">
                  <span className="w-5 tabular-nums text-muted">{l.rank}</span>
                  <span className="font-medium text-ink">{l.label}</span>
                  {l.description && <span className="text-muted">{l.description}</span>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <Card title="Jours fériés" count={holidays.length} description="Exclus du calcul des échéances. Les fêtes mobiles (Pâques, Aïd…) s'ajoutent chaque année.">
          <HolidayForm />
          {years.map((y) => (
            <section key={y} className="mt-5">
              <h3 className="mb-1 text-[13px] font-medium text-muted">{y}</h3>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {holidays
                  .filter((h) => h.day.startsWith(y))
                  .map((h) => (
                    <li key={h.day} className="flex items-center justify-between gap-3 px-4 py-1.5 text-sm">
                      <span className="w-36 shrink-0 whitespace-nowrap tabular-nums text-muted">{formatDate(h.day)}</span>
                      <span className="min-w-0 flex-1 truncate text-ink">{h.label}</span>
                      {h.is_provisional && <Badge tone="warning">Proposition</Badge>}
                      <RemoveHolidayButton day={h.day} label={h.label} dateText={formatDate(h.day)} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </Card>
      </div>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
