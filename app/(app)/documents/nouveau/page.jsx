import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { DepositForm } from "@/components/documents/DepositForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { creatableDepartments, getDocumentReferences, listMyDrafts } from "@/lib/data/documents";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Enregistrer des documents" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "documents.create")) return <AccessDenied />;

  const [params, refs, drafts] = await Promise.all([searchParams, getDocumentReferences(), listMyDrafts(ctx.userId)]);
  const departments = creatableDepartments(ctx, refs);

  // Préremplissage depuis la fiche entreprise ou une catégorie de la liste.
  const category = refs.categories.find((c) => c.code === params?.categorie && c.is_active);
  let company = null;
  if (UUID_RE.test(params?.entreprise ?? "") && can(ctx, "companies.read")) {
    const supabase = await createClient();
    const { data } = await supabase.from("companies").select("id, legal_name, consular_number").eq("id", params.entreprise).maybeSingle();
    if (data) company = { id: data.id, label: data.legal_name, number: data.consular_number };
  }
  const allowed = new Set(departments.map((d) => d.id));
  const primary = ctx.departments.find((d) => d.isPrimary && allowed.has(d.id))?.id ?? null;
  const initial = {
    category_id: category?.id ?? "",
    department_id: category?.default_department_id && allowed.has(category.default_department_id) ? category.default_department_id : primary ?? "",
  };

  return (
    <>
      <PageHeader
        title="Enregistrer des documents"
        description="Déposez un ou plusieurs fichiers, classez-les, et la GED leur attribue un numéro d'enregistrement unique."
      />
      {drafts.length > 0 && (
        <div className="mb-5 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning">
          <p className="font-medium">Dépôts inachevés</p>
          <ul className="mt-1 space-y-0.5">
            {drafts.map((d) => (
              <li key={d.id}>
                <Link href={`/documents/${d.id}`} className="underline">
                  {d.title}
                </Link>{" "}
                <span className="opacity-80">· {formatShortDateTime(d.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <DepositForm
        refs={refs}
        clearance={ctx.profile.clearance_rank}
        departments={departments}
        primaryDepartmentId={primary}
        initial={initial}
        company={company}
        canLinkCompany={can(ctx, "companies.read")}
      />
    </>
  );
}

export default function NewDocumentPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
