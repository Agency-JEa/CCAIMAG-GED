import { Suspense } from "react";
import { CertificateForm } from "@/components/certificates/CertificateForm";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, canIn, requireUser } from "@/lib/auth/session";
import { listPieceKinds } from "@/lib/data/certificates";
import { creatableDepartments, getDocumentReferences } from "@/lib/data/documents";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

export const metadata = { title: "Nouvelle demande de certificat d'origine" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "certificates.instruct") || !can(ctx, "documents.create") || !can(ctx, "companies.read")) return <AccessDenied />;
  const [refs, kinds, sp] = await Promise.all([getDocumentReferences(), listPieceKinds(), searchParams]);
  const type = refs.types.find((t) => t.code === "demande_certificat_origine" && t.is_active);
  const pieceType = refs.types.find((t) => t.code === "piece_justificative" && t.is_active);
  const category = refs.categories.find((c) => c.code === "310" && c.is_active);
  // Service qui instruit : celui de l'agent où il a le droit d'instruire (Formalités en pratique).
  const candidates = creatableDepartments(ctx, refs).filter((d) => canIn(ctx, "certificates.instruct", d.id));
  const department = candidates.find((d) => ctx.departments.some((m) => m.isPrimary && m.id === d.id)) ?? candidates.find((d) => d.code === "FORM") ?? candidates[0] ?? null;
  if (!type || !pieceType || !category || !department) {
    return (
      <>
        <PageHeader title="Nouvelle demande de certificat d'origine" />
        <Alert tone="warning">Le type de document, le classement 310 ou le service instructeur n&apos;est pas configuré : voyez l&apos;administrateur.</Alert>
      </>
    );
  }

  // Ouverte depuis la fiche d'une entreprise : elle est déjà choisie.
  let company = null;
  if (UUID_RE.test(sp?.entreprise ?? "")) {
    const supabase = await createClient();
    const { data } = await supabase.from("companies").select("id, legal_name, consular_number, status").eq("id", sp.entreprise).maybeSingle();
    if (data) company = { id: data.id, label: data.legal_name, number: data.consular_number, status: data.status };
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
  return (
    <>
      <PageHeader
        title="Nouvelle demande de certificat d'origine"
        description="La demande signée, ses pièces et ce que le certificat doit porter : l'instruction, le visa et la signature suivent le circuit."
      />
      <CertificateForm
        ids={{ typeId: type.id, pieceTypeId: pieceType.id, categoryId: category.id, departmentId: department.id }}
        kinds={kinds}
        levels={refs.levels.filter((l) => l.rank <= ctx.profile.clearance_rank)}
        today={today}
        company={company}
      />
    </>
  );
}

export default function NewCertificatePage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
