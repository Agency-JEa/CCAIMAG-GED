import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { EditDocumentForm } from "@/components/documents/EditDocumentForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { canEditDocument, creatableDepartments, getDocument, getDocumentReferences } from "@/lib/data/documents";
import { getCircuit } from "@/lib/data/mail";
import { updateDocument } from "@/lib/services/documents";

export const metadata = { title: "Modifier le document" };

async function Content({ params }) {
  const ctx = await requireUser();
  const [{ id }, refs] = await Promise.all([params, getDocumentReferences()]);
  const doc = await getDocument(id);
  if (!doc) notFound();
  const circuit = await getCircuit(doc.id, ctx.userId);
  if (!canEditDocument(ctx, doc, circuit) || doc.status === "draft") return <AccessDenied />;

  // Le service peut changer vers un service où l'agent peut aussi enregistrer ; l'actuel reste proposé.
  const departments = creatableDepartments(ctx, refs);
  if (!departments.some((d) => d.id === doc.department_id) && refs.byId.departments[doc.department_id]) {
    departments.unshift(refs.byId.departments[doc.department_id]);
  }
  const values = {
    title: doc.title,
    subject: doc.subject ?? "",
    description: doc.description ?? "",
    category_id: doc.category_id,
    type_id: doc.type_id,
    department_id: doc.department_id,
    confidentiality_rank: String(doc.confidentiality_rank),
    document_date: doc.document_date ?? "",
    sender_label: doc.sender_label ?? "",
    recipient_label: doc.recipient_label ?? "",
    keywords: (doc.keywords ?? []).join(", "),
  };
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Modifier le document" description={`${doc.registration_number} · le fichier ne change pas : pour le remplacer, déposez une nouvelle version.`} />
      <EditDocumentForm
        action={updateDocument.bind(null, doc.id)}
        refs={refs}
        clearance={ctx.profile.clearance_rank}
        departments={departments}
        values={values}
        company={doc.company ? { id: doc.company.id, label: doc.company.legal_name, number: doc.company.consular_number } : null}
        canLinkCompany={can(ctx, "companies.read")}
        cancelHref={`/documents/${doc.id}`}
      />
    </div>
  );
}

export default function EditDocumentPage({ params }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
