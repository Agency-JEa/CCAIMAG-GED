import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { MailList } from "@/components/mail/MailList";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { parseMailFilters, searchMail } from "@/lib/data/mail";

export const metadata = { title: "Courriers sortants" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "mail.outgoing.read") && !can(ctx, "mail.outgoing.create")) return <AccessDenied />;
  const params = await searchParams;
  const filters = parseMailFilters(params);
  const { rows, total } = await searchMail("outgoing", filters);
  const canCreate = can(ctx, "mail.outgoing.create") && can(ctx, "documents.create");
  return <MailList kind="outgoing" rows={rows} total={total} filters={filters} params={params} canCreate={canCreate} />;
}

export default function OutgoingMailPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
