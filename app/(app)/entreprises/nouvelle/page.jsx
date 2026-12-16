import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { CompanyForm } from "@/components/companies/CompanyForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences } from "@/lib/data/companies";
import { createCompany } from "@/lib/services/companies";

export const metadata = { title: "Nouvelle entreprise" };

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return <AccessDenied />;
  const refs = await getCompanyReferences();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Nouvelle entreprise" description="Seule la raison sociale est obligatoire. La fiche se complète ensuite à tout moment." />
      <CompanyForm action={createCompany} refs={refs} cancelHref="/entreprises" />
    </div>
  );
}

export default function NewCompanyPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
