import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { ConfidentialityBadge, DocumentStatusBadge } from "@/components/documents/DocumentBadges";
import { AbandonDraftButton, RelationsPanel, VersionUpload } from "@/components/documents/DocumentPanels";
import { Alert } from "@/components/ui/Alert";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { canEditDocument, canReadFile, getDocument, getDocumentHistory, getDocumentReferences } from "@/lib/data/documents";
import { FORMATS, formatSize } from "@/lib/documents/formats";
import { DOCUMENT_STATUSES, RELATIONS } from "@/lib/validation/documents";
import { formatDate, formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Document" };

const FLASH = {
  depose: "Document enregistré. Le fichier a été contrôlé et rangé dans le stockage privé.",
  version: "Nouvelle version enregistrée. La précédente reste disponible.",
  modifie: "Métadonnées mises à jour.",
};

const FIELD_LABELS = {
  title: "Intitulé",
  subject: "Objet",
  description: "Description",
  document_date: "Date du document",
  sender_label: "Émetteur",
  recipient_label: "Destinataire",
  keywords: "Mots-clés",
  status: "Statut",
  confidentiality_rank: "Confidentialité",
  type_id: "Type",
  category_id: "Catégorie",
  department_id: "Service responsable",
  company_id: "Entreprise",
};

function describe(h, refs) {
  const value = (key, v) => {
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return "vide";
    if (key === "status") return DOCUMENT_STATUSES[v]?.label ?? v;
    if (key === "confidentiality_rank") return refs.byId.levels[v]?.label ?? v;
    if (key === "type_id") return refs.byId.types[v]?.label ?? "autre type";
    if (key === "category_id") return refs.byId.categories[v] ? `${refs.byId.categories[v].code} ${refs.byId.categories[v].label}` : "autre catégorie";
    if (key === "department_id") return refs.byId.departments[v]?.name ?? "autre service";
    if (key === "company_id") return "entreprise modifiée";
    if (key === "document_date") return formatDate(v);
    if (Array.isArray(v)) return v.join(", ");
    return String(v);
  };
  const after = h.after ?? {};
  const before = h.before ?? {};
  switch (h.action) {
    case "documents.insert":
      return { title: "Dépôt commencé", changes: [] };
    case "documents.update": {
      if (before.status === "draft" && after.status === "registered") {
        return { title: `Enregistré sous le numéro ${after.registration_number}`, changes: [] };
      }
      if (after.status === "cancelled") return { title: "Dépôt abandonné", changes: [] };
      const changes = Object.keys(FIELD_LABELS)
        .filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
        .map((k) => ({ label: FIELD_LABELS[k], from: value(k, before[k]), to: value(k, after[k]) }));
      if (changes.length === 0) return null;
      return { title: "Métadonnées modifiées", changes };
    }
    case "document_versions.insert":
      return null;
    case "document_versions.update":
      if (after.status === "verified") return { title: `Version ${after.version_number} déposée : ${after.original_filename}`, changes: [] };
      if (after.status === "rejected") return { title: `Fichier refusé : ${after.original_filename}`, detail: after.rejection_reason, changes: [] };
      return null;
    case "document_relations.insert":
      return { title: `Lien ajouté : ${RELATIONS[after.relation]?.label.toLowerCase() ?? "lié à"} un autre document`, changes: [] };
    case "document_relations.delete":
      return { title: "Lien retiré", changes: [] };
    case "documents.previewed":
      return { title: `Consulté (version ${after.version_number})`, changes: [] };
    case "documents.downloaded":
      return { title: `Téléchargé (version ${after.version_number})`, changes: [] };
    default:
      return null;
  }
}

function Meta({ label, children }) {
  return (
    <div className="py-2.5 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink sm:mt-0">{children ?? <span className="text-muted">Non renseigné</span>}</dd>
    </div>
  );
}

function Preview({ doc, version, allowed }) {
  if (!version) return null;
  if (!allowed) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-line bg-surface/60 px-6 py-12 text-center">
        <Icon name="shield" className="h-6 w-6 text-muted" />
        <p className="mt-3 text-sm font-medium text-ink">Fiche descriptive seulement</p>
        <p className="mt-1 max-w-sm text-sm text-muted">Votre rôle permet de consulter les métadonnées de ce document, pas son contenu.</p>
      </div>
    );
  }
  const src = `/documents/${doc.id}/fichier?version=${version.id}&mode=apercu`;
  const kind = Object.values(FORMATS).find((f) => f.mime === version.mime_type)?.preview;
  if (kind === "pdf") {
    return (
      <>
        {/* Les navigateurs de téléphone n'affichent pas un PDF dans la page : on l'ouvre à part. */}
        <a
          href={src}
          target="_blank"
          rel="noopener"
          className="flex items-center gap-3 rounded-xl border border-line bg-panel p-4 hover:bg-surface md:hidden"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-600">
            <Icon name="documents" className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Ouvrir le PDF</span>
            <span className="block truncate text-xs text-muted">{version.original_filename}</span>
          </span>
        </a>
        <iframe
          src={src}
          loading="lazy"
          title={`Aperçu de ${doc.title}`}
          className="hidden h-[75vh] min-h-[28rem] w-full rounded-xl border border-line bg-surface md:block"
        />
      </>
    );
  }
  if (kind === "image") {
    return (
      <div className="flex justify-center rounded-xl border border-line bg-surface p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={`Aperçu de ${doc.title}`} className="max-h-[75vh] w-auto rounded-lg" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center rounded-xl border border-line bg-surface/60 px-6 py-12 text-center">
      <Icon name="documents" className="h-6 w-6 text-muted" />
      <p className="mt-3 text-sm font-medium text-ink">{version.original_filename}</p>
      <p className="mt-1 text-sm text-muted">Pas d&apos;aperçu pour ce format : téléchargez le fichier pour l&apos;ouvrir.</p>
    </div>
  );
}

async function Content({ params, searchParams }) {
  const ctx = await requireUser();
  const [{ id }, sp, refs] = await Promise.all([params, searchParams, getDocumentReferences()]);
  const doc = await getDocument(id);
  if (!doc) {
    if (!can(ctx, "documents.read") && !can(ctx, "documents.create") && !can(ctx, "documents.read_metadata")) return <AccessDenied />;
    notFound();
  }
  const history = await getDocumentHistory(doc.id);
  const fileAllowed = canReadFile(ctx, doc);
  const canEdit = canEditDocument(ctx, doc);
  const current = doc.versions.find((v) => v.id === doc.current_version_id) ?? doc.versions[0] ?? null;
  const type = refs.byId.types[doc.type_id];
  const category = refs.byId.categories[doc.category_id];
  const parent = category?.parent_id ? refs.byId.categories[category.parent_id] : null;
  const accept = (type?.allowed_extensions ?? Object.keys(FORMATS)).map((e) => `.${e}`).join(",");
  const flash = FLASH[sp?.enregistre];
  const isDraft = doc.status === "draft";
  const events = history.map((h) => ({ h, d: describe(h, refs) })).filter((e) => e.d);

  return (
    <>
      {flash && (
        <div className="mb-5">
          <Alert tone="success">{flash}</Alert>
        </div>
      )}

      <Link href={category ? `/documents?categorie=${category.code}` : "/documents"} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <Icon name="arrowLeft" className="h-4 w-4" />
        {category ? `${category.code} · ${category.label}` : "Documents"}
      </Link>

      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{doc.title}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
            {doc.registration_number && (
              <span className="rounded-md bg-surface px-2 py-0.5 font-medium tabular-nums text-ink">{doc.registration_number}</span>
            )}
            <DocumentStatusBadge status={doc.status} />
            <ConfidentialityBadge rank={doc.confidentiality_rank} label={refs.byId.levels[doc.confidentiality_rank]?.label} />
            {type && <span>{type.label}</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {isDraft && doc.created_by === ctx.userId && <AbandonDraftButton documentId={doc.id} />}
          {current && fileAllowed && (
            <a href={`/documents/${doc.id}/fichier?version=${current.id}`} className={buttonClasses({ variant: "secondary" })}>
              <Icon name="download" className="h-4 w-4" />
              Télécharger
            </a>
          )}
          {canEdit && (isDraft ? doc.version_count === 0 : true) && <VersionUpload documentId={doc.id} accept={accept} firstFile={isDraft} />}
          {canEdit && !isDraft && (
            <Link href={`/documents/${doc.id}/modifier`} className={buttonClasses()}>
              <Icon name="edit" className="h-4 w-4" />
              Modifier
            </Link>
          )}
        </div>
      </div>

      {isDraft && (
        <div className="mb-5">
          <Alert tone="warning" title="Dépôt inachevé">
            Aucun fichier contrôlé pour l&apos;instant : ce document n&apos;a pas encore de numéro et n&apos;est visible que par vous.
          </Alert>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Preview doc={doc} version={current} allowed={fileAllowed} />

          <Card title="Versions" count={doc.versions.length}>
            {doc.versions.length === 0 ? (
              <p className="text-sm text-muted">Aucune version contrôlée.</p>
            ) : (
              <ol className="divide-y divide-line">
                {doc.versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm text-ink">
                        <span className="font-medium">Version {v.version_number}</span>
                        {v.id === doc.current_version_id && <span className="ml-2 text-xs text-success">actuelle</span>}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {v.original_filename} · {formatSize(v.size_bytes)} · {formatDateTime(v.verified_at ?? v.created_at)}
                        {v.creator?.full_name ? ` · ${v.creator.full_name}` : ""}
                      </p>
                      {v.comment && <p className="mt-0.5 text-xs text-ink">{v.comment}</p>}
                    </div>
                    {fileAllowed && (
                      <a
                        href={`/documents/${doc.id}/fichier?version=${v.id}`}
                        className="shrink-0 rounded-lg p-2 text-muted hover:bg-surface hover:text-ink"
                        aria-label={`Télécharger la version ${v.version_number}`}
                      >
                        <Icon name="download" className="h-4 w-4" />
                      </a>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {doc.pendingVersions.some((v) => v.status === "rejected") && (
              <p className="mt-2 text-xs text-muted">
                {doc.pendingVersions.filter((v) => v.status === "rejected").length} fichier(s) refusé(s) au contrôle, voir l&apos;historique.
              </p>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Description">
            <dl className="divide-y divide-line">
              <Meta label="Classement">
                {category && (
                  <Link href={`/documents?categorie=${category.code}`} className="hover:text-brand-700">
                    {parent ? `${parent.code} ${parent.label} › ` : ""}
                    {category.code} {category.label}
                  </Link>
                )}
              </Meta>
              <Meta label="Objet">{doc.subject}</Meta>
              <Meta label="Date du document">{doc.document_date ? formatDate(doc.document_date) : null}</Meta>
              <Meta label="Émetteur">{doc.sender_label}</Meta>
              <Meta label="Destinataire">{doc.recipient_label}</Meta>
              <Meta label="Service responsable">{refs.byId.departments[doc.department_id]?.name}</Meta>
              <Meta label="Entreprise">
                {doc.company ? (
                  <Link href={`/entreprises/${doc.company.id}?onglet=documents`} className="hover:text-brand-700">
                    {doc.company.legal_name} <span className="tabular-nums text-muted">{doc.company.consular_number}</span>
                  </Link>
                ) : doc.company_id ? (
                  <span className="text-muted">Rattaché à une entreprise (fiche non accessible avec votre rôle)</span>
                ) : null}
              </Meta>
              <Meta label="Mots-clés">
                {doc.keywords?.length ? (
                  <span className="flex flex-wrap gap-1.5">
                    {doc.keywords.map((k) => (
                      <Link key={k} href={`/documents?motcle=${encodeURIComponent(k)}`} className="rounded-md bg-surface px-2 py-0.5 text-xs text-muted hover:text-ink">
                        {k}
                      </Link>
                    ))}
                  </span>
                ) : null}
              </Meta>
              {doc.description && <Meta label="Description"><span className="whitespace-pre-line">{doc.description}</span></Meta>}
              <Meta label="Enregistrement">
                {doc.registered_at ? formatDateTime(doc.registered_at) : "En attente du fichier"}
                {doc.creator?.full_name ? ` · ${doc.creator.full_name}` : ""}
              </Meta>
            </dl>
          </Card>

          {!isDraft && (
            <Card title="Documents liés" count={doc.relations.length || null}>
              <RelationsPanel documentId={doc.id} relations={doc.relations} canEdit={canEdit} />
            </Card>
          )}

          <Card title="Historique" count={events.length}>
            {events.length === 0 ? (
              <p className="text-sm text-muted">Aucun événement.</p>
            ) : (
              <ol className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
                {events.map(({ h, d }, i) => (
                  <li key={`${h.occurred_at}-${i}`} className="border-l-2 border-line pl-3">
                    <p className="text-sm text-ink">{d.title}</p>
                    {d.detail && <p className="text-xs text-danger">{d.detail}</p>}
                    <p className="text-xs text-muted">
                      {formatDateTime(h.occurred_at)}
                      {h.actor_name ? ` · ${h.actor_name}` : ""}
                    </p>
                    {d.changes.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {d.changes.map((c) => (
                          <li key={c.label} className="text-muted">
                            <span className="text-ink">{c.label}</span> : <span className="line-through decoration-muted/60">{c.from}</span> → <span className="text-ink">{c.to}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

export default function DocumentPage({ params, searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
