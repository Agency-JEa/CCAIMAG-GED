import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { MailForm } from "@/components/mail/MailForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { creatableDepartments, getDocumentReferences } from "@/lib/data/documents";

export const metadata = { title: "Enregistrer un courrier entrant" };

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
}

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "mail.incoming.register") || !can(ctx, "documents.create")) return <AccessDenied />;
  const refs = await getDocumentReferences();
  const type = refs.types.find((t) => t.code === "courrier" && t.is_active);
  const departments = creatableDepartments(ctx, refs);
  // Tout courrier entrant part à la Direction générale : classement et service proposés en conséquence.
  const dg = departments.find((d) => d.code === "DG");
  const category = refs.categories.find((c) => c.code === "130" && c.is_active);
  return (
    <>
      <PageHeader title="Enregistrer un courrier entrant" description="La lettre numérisée et ce qui figure sur l'enveloppe et l'en-tête : le reste suit le circuit." />
      <MailForm
        kind="incoming"
        tree={refs.tree.map((r) => ({ ...r, children: r.children.filter((c) => c.is_active) })).filter((r) => r.is_active)}
        typeId={type?.id ?? ""}
        levels={refs.levels.filter((l) => l.rank <= ctx.profile.clearance_rank)}
        departments={departments}
        defaults={{ category_id: category?.id ?? "", department_id: dg?.id ?? "", confidentiality_rank: type?.default_confidentiality_rank ?? 1 }}
        today={today()}
      />
    </>
  );
}

export default function NewIncomingMailPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
