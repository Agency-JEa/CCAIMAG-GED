import { Suspense } from "react";
import { CertificateList } from "@/components/certificates/CertificateList";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { parseCertificateFilters, searchCertificates } from "@/lib/data/certificates";

export const metadata = { title: "Certificats d'origine" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "certificates.read") && !can(ctx, "certificates.instruct")) return <AccessDenied />;
  const params = await searchParams;
  const filters = parseCertificateFilters(params);
  const { rows, total } = await searchCertificates(filters);
  const canCreate = can(ctx, "certificates.instruct") && can(ctx, "documents.create") && can(ctx, "companies.read");
  return <CertificateList rows={rows} total={total} filters={filters} params={params} canCreate={canCreate} />;
}

export default function CertificatesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
