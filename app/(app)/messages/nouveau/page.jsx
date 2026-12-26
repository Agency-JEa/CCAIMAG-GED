import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { MailingForm } from "@/components/messages/MailingForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompanyReferences } from "@/lib/data/companies";
import { currentYear } from "@/lib/data/memberships";
import { mailMode } from "@/lib/messages/send";

export const metadata = { title: "Nouvel envoi groupé" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.message")) return <AccessDenied />;
  const [refs, params] = await Promise.all([getCompanyReferences(), searchParams]);
  const known = (value, list) => (list.some((x) => x.code === value) ? value : "");
  const sector = known(params?.secteur, refs.sectors);
  return (
    <>
      <PageHeader title="Nouvel envoi groupé" />
      <MailingForm
        refs={{ sectors: refs.sectors, categories: refs.categories, provinces: refs.provinces }}
        mode={mailMode()}
        year={currentYear()}
        initial={{
          sector,
          category: known(params?.categorie, refs.categories.filter((c) => c.sector_code === sector)),
          province: known(params?.province, refs.provinces),
          dues: ["late", "paid"].includes(params?.cotisation) ? params.cotisation : "",
        }}
      />
    </>
  );
}

export default function NewMailingPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
