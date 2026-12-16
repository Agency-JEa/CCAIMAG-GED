import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { CompanyForm } from "@/components/companies/CompanyForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompany, getCompanyReferences } from "@/lib/data/companies";
import { updateCompany } from "@/lib/services/companies";

export const metadata = { title: "Modifier une entreprise" };

async function Content({ params }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return <AccessDenied />;
  const { id } = await params;
  const [company, refs] = await Promise.all([getCompany(id), getCompanyReferences()]);
  if (!company) notFound();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={`Modifier ${company.legal_name}`} description={`N° consulaire ${company.consular_number}`} />
      <CompanyForm action={updateCompany.bind(null, company.id)} company={company} refs={refs} cancelHref={`/entreprises/${company.id}`} />
    </div>
  );
}

export default function EditCompanyPage({ params }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
