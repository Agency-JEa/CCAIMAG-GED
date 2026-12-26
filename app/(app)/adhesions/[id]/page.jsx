import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { ApplicationState } from "@/components/memberships/ApplicationBadges";
import { ApplicationForm } from "@/components/memberships/ApplicationForm";
import { CancelButton, FollowUpForm } from "@/components/memberships/ApplicationPanels";
import { WriteButton } from "@/components/messages/WriteButton";
import { Alert } from "@/components/ui/Alert";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences } from "@/lib/data/companies";
import { getApplication, getFees } from "@/lib/data/memberships";
import { ENTITY_TYPES, initialForm, KINDS, missingPieces, REGIMES } from "@/lib/memberships/form";
import { formatAmount, formatDate, formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Dossier d'adhésion" };

const FLASH = {
  brouillon: "Dossier mis en attente. Vous pourrez le reprendre ici.",
  adhesion: "Adhésion enregistrée. La base des entreprises est à jour.",
  suivi: "Dossier mis à jour.",
};

function Item({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 text-sm ${children ? "text-ink" : "text-muted"}`}>{children || "Non renseigné"}</dd>
    </div>
  );
}

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.manage")) return <AccessDenied />;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [a, refs, fees] = await Promise.all([getApplication(id), getCompanyReferences(), getFees()]);
  if (!a) notFound();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
  const L = refs.labels;
  const f = a.form;
  const missing = missingPieces(a.entity_type, a.pieces);
  const text = (v) => v ?? "";
  const canScan = can(ctx, "documents.create");
  const refused = Number.parseInt(sp?.scans, 10) || 0;

  return (
    <>
      {FLASH[sp?.enregistre] && (
        <div className="mb-5">
          <Alert tone="success">{FLASH[sp.enregistre]}</Alert>
        </div>
      )}
      {refused > 0 && (
        <div className="mb-5">
          <Alert tone="warning">{refused === 1 ? "Un scan n'a pas pu être joint" : `${refused} scans n'ont pas pu être joints`}. Le reste est enregistré : recommencez avec un autre fichier dans « Pièces remises ».</Alert>
        </div>
      )}
      <Link href="/adhesions" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Adhésions
      </Link>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{f.legal_name || "Sans nom"}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="rounded-md bg-surface px-2 py-0.5 font-medium tabular-nums text-ink">{a.reference}</span>
            {KINDS[a.kind]} {a.year}
            <ApplicationState application={a} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.status === "draft" && <CancelButton id={a.id} reference={a.reference} />}
          <a href={`/adhesions/${a.id}/imprimer`} target="_blank" rel="noopener" className={buttonClasses({ variant: "secondary" })}>
            Imprimer
          </a>
          {a.status === "registered" && (
            <>
              {can(ctx, "companies.message") && <WriteButton company={a.company} year={a.year} template={!missing.length && !a.paid_on ? "relance" : missing.length ? "pieces" : "coordonnees"} />}
              <Link href="/adhesions/nouvelle" className={buttonClasses()}>
                <Icon name="plus" className="h-4 w-4" />
                Adhésion suivante
              </Link>
            </>
          )}
        </div>
      </div>

      {a.status === "draft" ? (
        <ApplicationForm
          key={a.updated_at}
          id={a.id}
          initial={{
            kind: a.kind,
            entity_type: a.entity_type,
            year: a.year,
            company_id: a.company_id,
            fee_code: text(a.fee_code),
            fee_regime: text(a.fee_regime),
            payment_method: text(a.payment_method),
            paid_on: text(a.paid_on),
            receipt_reference: text(a.receipt_reference),
            signed_on: text(a.signed_on),
            pieces: a.pieces,
            form: initialForm(null, f),
          }}
          company={a.company}
          refs={{ provinces: refs.provinces, legalForms: refs.legalForms, sectors: refs.sectors, categories: refs.categories }}
          fees={fees}
          today={today}
          files={a.files}
          canScan={canScan}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <Card
              title="Formulaire enregistré"
              actions={
                a.company && (
                  <Link href={`/entreprises/${a.company.id}`} className="shrink-0 text-sm text-brand-700 hover:underline">
                    Voir la fiche {a.company.consular_number}
                  </Link>
                )
              }
            >
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <Item label="Type">{ENTITY_TYPES[a.entity_type]}</Item>
                <Item label="Section">{L.sectors[f.sector_code]}</Item>
                <Item label="Catégorie">{L.categories[f.category_code]}</Item>
                <Item label="Statut juridique">{L.legalForms[f.legal_form_code]}</Item>
                <Item label="Mandataire">{f.legal_representative}</Item>
                <Item label="Téléphone">{f.phone}</Item>
                <Item label="E-mail">{f.email}</Item>
                <Item label="Adresse">{[f.address, f.city].filter(Boolean).join(", ")}</Item>
                <Item label="Activités">{f.activity_label}</Item>
                <Item label="NIF">{f.tax_id}</Item>
                <Item label="RCCM">{f.rccm_number}</Item>
                <Item label="CNSS">{f.cnss_number}</Item>
              </dl>
            </Card>
            <Card title="Attentes">
              {[f.expectation_1, f.expectation_2, f.expectation_3].some(Boolean) ? (
                <ol className="list-inside list-decimal space-y-1 text-sm text-ink">
                  {[f.expectation_1, f.expectation_2, f.expectation_3].filter(Boolean).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Aucune attente notée.</p>
              )}
            </Card>
          </div>
          <div className="space-y-6">
            <Card title="Pièces et paiement" description={missing.length ? `Manque : ${missing.map((m) => m[0].toLowerCase() + m.slice(1)).join(", ")}.` : null}>
              <p className="mb-5 flex items-baseline justify-between gap-3 rounded-lg bg-surface px-4 py-3">
                <span className="text-sm text-muted">{REGIMES[a.fee_regime]}</span>
                <span className="text-xl font-semibold tabular-nums text-ink">{formatAmount(a.amount)}</span>
              </p>
              {a.status === "registered" && <FollowUpForm key={`${a.payment_method}|${a.paid_on}|${a.receipt_reference}`} application={a} today={today} canScan={canScan} />}
            </Card>
            <Card title="Suivi">
              <dl className="space-y-4">
                <Item label="Signé le">{formatDate(a.signed_on)}</Item>
                <Item label="Saisi">
                  {formatDateTime(a.created_at)}
                  {a.creator && `, par ${a.creator.full_name}`}
                </Item>
                {a.registered_at && (
                  <Item label="Enregistré">
                    {formatDateTime(a.registered_at)}
                    {a.registrar && `, par ${a.registrar.full_name}`}
                  </Item>
                )}
              </dl>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

export default function MembershipPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
