import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { ActivitiesPanel, ContactsPanel, MembershipsPanel } from "@/components/companies/CompanyPanels";
import { StatusBadge } from "@/components/companies/StatusBadge";
import { StatusChange } from "@/components/companies/StatusChange";
import { TabsScroller } from "@/components/companies/TabsScroller";
import { WriteButton } from "@/components/messages/WriteButton";
import { Alert } from "@/components/ui/Alert";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { COMPANY_STATUSES, FIELD_LABELS, MEMBERSHIP_STATUSES } from "@/lib/companies/fields";
import { getCompany, getCompanyHistory, getCompanyReferences } from "@/lib/data/companies";
import { getDocumentReferences, listCompanyDocuments } from "@/lib/data/documents";
import { ConfidentialityBadge, DocumentStatusBadge } from "@/components/documents/DocumentBadges";
import { formatAmount, formatDate, formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Fiche entreprise" };

const TABS = [
  { key: "identite", label: "Identité" },
  { key: "contacts", label: "Contacts" },
  { key: "activites", label: "Activités" },
  { key: "adhesions", label: "Adhésions" },
  { key: "documents", label: "Documents" },
  { key: "historique", label: "Historique" },
];

const FLASH = {
  cree: "Fiche créée.",
  modifie: "Modifications enregistrées.",
  statut: "Statut mis à jour. La décision figure dans l'historique.",
  contact: "Contact enregistré.",
  "contact-retire": "Contact retiré.",
  adhesion: "Adhésion enregistrée.",
};

function Item({ label, children, wide }) {
  const empty = children == null || children === "" || children === false;
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 text-sm ${empty ? "text-muted" : "text-ink"}`}>{empty ? "Non renseigné" : children}</dd>
    </div>
  );
}

function IdentityTab({ company, refs }) {
  const L = refs.labels;
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-6 xl:col-span-2">
        <Card title="Identité">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Raison sociale" wide>{company.legal_name}</Item>
            <Item label="Nom commercial">{company.trade_name}</Item>
            <Item label="Forme juridique">{L.legalForms[company.legal_form_code]}</Item>
            <Item label="Section">{L.sectors[company.sector_code]}</Item>
            <Item label="Catégorie">{L.categories[company.category_code]}</Item>
            <Item label="Activité">{company.activity_label}</Item>
            <Item label="NIF">{company.tax_id}</Item>
            <Item label="N° RCCM">{company.rccm_number}</Item>
            <Item label="N° CNSS">{company.cnss_number}</Item>
            <Item label="N° statistique">{company.statistical_number}</Item>
            <Item label="Date de création">{formatDate(company.founded_on)}</Item>
            <Item label="Inscription à la Chambre">{formatDate(company.registered_on)}</Item>
          </dl>
        </Card>
        <Card title="Coordonnées">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Adresse" wide>{company.address}</Item>
            <Item label="Ville">{company.city}</Item>
            <Item label="Province">{L.provinces[company.province_code]}</Item>
            <Item label="Téléphone">
              {company.phone && (
                <a href={`tel:${company.phone.replace(/\s/g, "")}`} className="hover:text-brand-700">
                  {company.phone}
                </a>
              )}
            </Item>
            <Item label="WhatsApp">{company.whatsapp}</Item>
            <Item label="E-mails groupés">{company.mailing_opt_out ? "Ne souhaite plus en recevoir" : "Accepte"}</Item>
            <Item label="E-mail">
              {company.email && (
                <a href={`mailto:${company.email}`} className="break-all hover:text-brand-700">
                  {company.email}
                </a>
              )}
            </Item>
          </dl>
        </Card>
        <Card title="Représentant et responsable">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Mandataire (représentant légal)">
              {[company.legal_representative, { F: "Femme", M: "Homme" }[company.representative_gender]].filter(Boolean).join(", ")}
            </Item>
            <Item label="Nationalité">{company.nationality}</Item>
            <Item label="Responsable à contacter">{company.manager_name}</Item>
            <Item label="Téléphone du responsable">{company.manager_phone}</Item>
            <Item label="E-mail du responsable">{company.manager_email}</Item>
          </dl>
        </Card>
        <Card title="Effectifs, chiffre d'affaires et filiales">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Item label="Employés">
              {[company.employees_men != null && `${company.employees_men} hommes`, company.employees_women != null && `${company.employees_women} femmes`].filter(Boolean).join(", ")}
            </Item>
            <Item label="Chiffre d'affaires national">{formatAmount(company.revenue_national)}</Item>
            <Item label="Chiffre d'affaires international">{formatAmount(company.revenue_international)}</Item>
            <Item label="Filiale internationale">{company.branch_international}</Item>
            <Item label="Filiale régionale">{company.branch_regional}</Item>
          </dl>
        </Card>
        {company.notes && (
          <Card title="Observations">
            <p className="whitespace-pre-line text-sm text-ink">{company.notes}</p>
          </Card>
        )}
      </div>
      <Card title="Suivi de la fiche" className="h-fit">
        <dl className="space-y-4">
          <Item label="Statut">
            <span className="flex items-center gap-2">
              <StatusBadge status={company.status} />
              {company.status_changed_on && <span className="text-muted">depuis le {formatDate(company.status_changed_on)}</span>}
            </span>
          </Item>
          <Item label="Créée">
            {formatDateTime(company.created_at)}
            {company.creator?.full_name && <span className="block text-muted">par {company.creator.full_name}</span>}
          </Item>
          <Item label="Dernière mise à jour">
            {formatDateTime(company.updated_at)}
            {company.editor?.full_name && <span className="block text-muted">par {company.editor.full_name}</span>}
          </Item>
          {company.import_batch_id && <Item label="Origine">Reprise du fichier consulaire</Item>}
        </dl>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ historique

const NOISE = new Set(["updated_at", "updated_by", "search_text", "status_changed_on", "created_at", "created_by", "id", "company_id"]);

function displayValue(key, value, refs) {
  if (value == null || value === "") return "vide";
  const L = refs.labels;
  if (key === "legal_form_code") return L.legalForms[value] ?? value;
  if (key === "sector_code") return L.sectors[value] ?? value;
  if (key === "category_code") return L.categories[value] ?? value;
  if (key === "province_code") return L.provinces[value] ?? value;
  if (key === "activity_code") return L.activities[value] ?? value;
  if (key === "status") return COMPANY_STATUSES[value]?.label ?? MEMBERSHIP_STATUSES[value]?.label ?? value;
  if (key === "founded_on" || key === "registered_on" || key === "paid_on" || key.endsWith("_date")) return formatDate(value);
  if (typeof value === "boolean") return value ? "oui" : "non";
  return String(value);
}

const CHILD_LABELS = {
  company_contacts: { insert: "Contact ajouté", update: "Contact modifié", delete: "Contact retiré", name: (r) => r.full_name },
  company_activities: { insert: "Activité ajoutée", update: "Activité modifiée", delete: "Activité retirée", name: (r, refs) => refs.labels.activities[r.activity_code] ?? r.activity_code },
  company_memberships: { insert: "Adhésion enregistrée", update: "Adhésion modifiée", delete: "Adhésion retirée", name: (r) => String(r.year) },
};

const EXTRA_LABELS = { full_name: "Nom", role: "Fonction", is_primary: "Contact principal", is_main: "Activité principale", year: "Année", amount: "Montant", paid_on: "Date de règlement", receipt_reference: "Reçu" };

function describe(entry, refs) {
  const op = entry.action.split(".").pop();
  const before = entry.before ?? {};
  const after = entry.after ?? {};
  const changes = op === "update"
    ? Object.keys({ ...before, ...after })
        .filter((k) => !NOISE.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
        .map((k) => ({ label: FIELD_LABELS[k] ?? EXTRA_LABELS[k] ?? k, from: displayValue(k, before[k], refs), to: displayValue(k, after[k], refs) }))
    : [];
  if (entry.resource_type === "companies") {
    if (op === "insert") return { title: after.import_batch_id ? "Fiche reprise du fichier consulaire" : "Fiche créée", changes };
    if (op === "delete") return { title: "Fiche retirée (annulation d'import)", changes };
    return { title: "Fiche modifiée", changes };
  }
  const child = CHILD_LABELS[entry.resource_type];
  const row = op === "delete" ? before : after;
  return { title: `${child?.[op] ?? "Modification"} : ${child?.name(row, refs) ?? ""}`, changes };
}

function HistoryTab({ history, statuses, refs }) {
  if (history.length === 0 && statuses.length === 0) {
    return <EmptyState icon="history" title="Aucun historique" />;
  }
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card title="Modifications" count={history.length} className="xl:col-span-2">
        <ol className="space-y-4">
          {history.map((h, i) => {
            const d = describe(h, refs);
            return (
              <li key={`${h.occurred_at}-${i}`} className="border-l-2 border-line pl-4">
                <p className="text-sm font-medium text-ink">{d.title}</p>
                <p className="text-xs text-muted">
                  {formatDateTime(h.occurred_at)}
                  {h.actor_name ? ` · ${h.actor_name}` : ""}
                </p>
                {d.changes.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-sm">
                    {d.changes.map((c) => (
                      <li key={c.label} className="text-muted">
                        <span className="text-ink">{c.label}</span> : <span className="line-through decoration-muted/60">{c.from}</span> → <span className="text-ink">{c.to}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
      <Card title="Décisions de statut" count={statuses.length} className="h-fit">
        <ol className="space-y-4">
          {statuses.map((s) => (
            <li key={s.id} className="border-l-2 border-line pl-4">
              <p className="flex flex-wrap items-center gap-1.5 text-sm">
                {s.from_status && (
                  <>
                    <StatusBadge status={s.from_status} />
                    <Icon name="chevronRight" className="h-3.5 w-3.5 text-muted" />
                  </>
                )}
                <StatusBadge status={s.to_status} />
              </p>
              <p className="mt-1 text-sm text-ink">{s.reason}</p>
              <p className="text-xs text-muted">
                Décision du {formatDate(s.decided_on)}
                {s.decider?.full_name ? ` · ${s.decider.full_name}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function DocumentsTab({ company, rows, docRefs, canCreate, canRead }) {
  const addHref = `/documents/nouveau?entreprise=${company.id}&categorie=200`;
  if (!canRead) {
    return (
      <EmptyState icon="documents" title="Documents de l'entreprise">
        Votre rôle ne donne pas accès à la gestion documentaire.
      </EmptyState>
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon="documents"
        title="Aucun document rattaché"
        action={
          canCreate ? (
            <Link href={addHref} className={buttonClasses()}>
              Ajouter un document
            </Link>
          ) : null
        }
      >
        Statuts, attestations, formulaires d&apos;adhésion : rattachez-les à {company.legal_name} pour les retrouver ici.
      </EmptyState>
    );
  }
  return (
    <Card
      title="Documents rattachés"
      count={rows.length}
      description="Seuls les documents que vous êtes autorisé à consulter apparaissent."
      actions={
        <span className="flex gap-2">
          <Link href={`/documents?entreprise=${company.id}`} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            Rechercher
          </Link>
          {canCreate && (
            <Link href={addHref} className={buttonClasses({ size: "sm" })}>
              <Icon name="plus" className="h-4 w-4" />
              Ajouter
            </Link>
          )}
        </span>
      }
      flush
    >
      <ul className="divide-y divide-line border-t border-line">
        {rows.map((d) => (
          <li key={d.id}>
            <Link href={`/documents/${d.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">{d.title}</span>
                <span className="block text-xs text-muted">
                  <span className="tabular-nums">{d.registration_number}</span> · {docRefs.byId.types[d.type_id]?.label}
                  {d.document_date ? ` · ${formatDate(d.document_date)}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {d.confidentiality_rank > 1 && <ConfidentialityBadge rank={d.confidentiality_rank} label={docRefs.byId.levels[d.confidentiality_rank]?.label} />}
                <DocumentStatusBadge status={d.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ------------------------------------------------------------------ page

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.read")) return <AccessDenied />;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab = TABS.some((t) => t.key === sp?.onglet) ? sp.onglet : "identite";
  const [company, refs] = await Promise.all([getCompany(id), getCompanyReferences()]);
  if (!company) notFound();
  const history = tab === "historique" ? await getCompanyHistory(company.id) : [];
  const canReadDocs = can(ctx, "documents.read") || can(ctx, "documents.read_metadata") || can(ctx, "documents.create");
  const [companyDocs, docRefs] =
    tab === "documents" && canReadDocs ? await Promise.all([listCompanyDocuments(company.id), getDocumentReferences()]) : [{ rows: [] }, null];
  const canWrite = can(ctx, "companies.write");
  const flash = FLASH[sp?.enregistre];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
  const counts = {
    contacts: company.contacts.length,
    activites: company.activities.length,
    adhesions: company.memberships.length,
  };

  return (
    <>
      {flash && (
        <div className="mb-5">
          <Alert tone="success">{flash}</Alert>
        </div>
      )}

      <Link href="/entreprises" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        Entreprises
      </Link>

      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{company.legal_name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="rounded-md bg-surface px-2 py-0.5 font-medium tabular-nums text-ink">{company.consular_number}</span>
            <StatusBadge status={company.status} />
            {company.trade_name && <span>{company.trade_name}</span>}
            {company.city && (
              <span className="inline-flex items-center gap-1">
                <Icon name="pin" className="h-3.5 w-3.5" />
                {company.city}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {can(ctx, "companies.status") && <StatusChange companyId={company.id} current={company.status} today={today} />}
          {can(ctx, "certificates.instruct") && can(ctx, "documents.create") && (
            <Link
              href={`/certificats/nouvelle?entreprise=${company.id}`}
              className={buttonClasses({ variant: "secondary" })}
              title={`Enregistrer une demande de certificat d'origine pour ${company.legal_name}`}
            >
              <Icon name="certificate" className="h-4 w-4" />
              Certificat d&apos;origine
            </Link>
          )}
          {can(ctx, "companies.message") && (
            <WriteButton
              company={{ id: company.id, legal_name: company.legal_name, legal_representative: company.legal_representative, phone: company.phone, whatsapp: company.whatsapp, email: company.email }}
              year={Number(today.slice(0, 4))}
            />
          )}
          {can(ctx, "memberships.manage") && company.status === "active" && (
            <Link href={`/adhesions/nouvelle?entreprise=${company.id}`} className={buttonClasses({ variant: "secondary" })} title="Ouvrir le dossier d'adhésion de l'année, déjà prérempli">
              <Icon name="list" className="h-4 w-4" />
              Réinscrire
            </Link>
          )}
          {canWrite && (
            <Link href={`/entreprises/${company.id}/modifier`} className={buttonClasses()}>
              <Icon name="edit" className="h-4 w-4" />
              Modifier
            </Link>
          )}
        </div>
      </div>

      {company.status === "struck_off" && (
        <div className="mb-5">
          <Alert tone="warning">
            Entreprise radiée{company.status_changed_on ? ` depuis le ${formatDate(company.status_changed_on)}` : ""}.
            {company.statuses[0]?.reason ? ` Motif : ${company.statuses[0].reason}` : ""}
          </Alert>
        </div>
      )}

      <TabsScroller label="Rubriques de la fiche">
        <ul className="flex min-w-max gap-1">
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <li key={t.key}>
                <Link
                  href={t.key === "identite" ? `/entreprises/${company.id}` : `/entreprises/${company.id}?onglet=${t.key}`}
                  aria-current={active ? "page" : undefined}
                  scroll={false}
                  className={`-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm ${
                    active ? "border-brand-500 font-medium text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                  {counts[t.key] > 0 && <span className="text-xs text-muted tabular-nums">{counts[t.key]}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </TabsScroller>

      {tab === "identite" && <IdentityTab company={company} refs={refs} />}
      {tab === "contacts" && <ContactsPanel companyId={company.id} contacts={company.contacts} canWrite={canWrite} />}
      {tab === "activites" && (
        <ActivitiesPanel companyId={company.id} activities={company.activities} options={refs.activities} labels={refs.labels.activities} canWrite={canWrite} />
      )}
      {tab === "adhesions" && (
        <MembershipsPanel companyId={company.id} memberships={company.memberships} canWrite={canWrite} currentYear={Number(today.slice(0, 4))} />
      )}
      {tab === "documents" && (
        <DocumentsTab company={company} rows={companyDocs.rows} docRefs={docRefs} canCreate={can(ctx, "documents.create")} canRead={canReadDocs} />
      )}
      {tab === "historique" && <HistoryTab history={history} statuses={company.statuses} refs={refs} />}
    </>
  );
}

export default function CompanyPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
