import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { MailForm } from "@/components/mail/MailForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, canIn, requireUser } from "@/lib/auth/session";
import { creatableDepartments, getDocumentReferences } from "@/lib/data/documents";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

export const metadata = { title: "Préparer un courrier sortant" };

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
}

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "mail.outgoing.create") || !can(ctx, "documents.create")) return <AccessDenied />;
  const [params, refs] = await Promise.all([searchParams, getDocumentReferences()]);
  const type = refs.types.find((t) => t.code === "courrier" && t.is_active);
  const departments = creatableDepartments(ctx, refs).filter((d) => canIn(ctx, "mail.outgoing.create", d.id));
  const allowed = new Set(departments.map((d) => d.id));
  const primary = ctx.departments.find((d) => d.isPrimary && allowed.has(d.id))?.id ?? departments[0]?.id ?? "";

  // Réponse à un courrier : destinataire, objet, service, classement et niveau repris de la lettre.
  let reply = null;
  const defaults = { department_id: primary, confidentiality_rank: type?.default_confidentiality_rank ?? 1 };
  if (UUID_RE.test(params?.reponse ?? "")) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("documents")
      .select("id, title, registration_number, department_id, category_id, confidentiality_rank, status, mail:mail_incoming(reference, sender_name)")
      .eq("id", params.reponse)
      .maybeSingle();
    if (data && !["draft", "cancelled"].includes(data.status)) {
      const mail = Array.isArray(data.mail) ? data.mail[0] : data.mail;
      reply = { id: data.id, title: data.title, registration_number: data.registration_number, reference: mail?.reference };
      Object.assign(defaults, {
        recipient_name: mail?.sender_name ?? "",
        title: `Réponse : ${data.title}`.slice(0, 300),
        category_id: data.category_id,
        confidentiality_rank: Math.min(data.confidentiality_rank, ctx.profile.clearance_rank),
        department_id: allowed.has(data.department_id) ? data.department_id : primary,
      });
    }
  }

  return (
    <>
      <PageHeader title={reply ? "Préparer la réponse" : "Préparer un courrier sortant"} description="Le projet de courrier passe au visa du chef de service, à la signature de la Direction générale, puis au bureau du courrier pour l'envoi." />
      <MailForm
        kind="outgoing"
        tree={refs.tree.map((r) => ({ ...r, children: r.children.filter((c) => c.is_active) })).filter((r) => r.is_active)}
        typeId={type?.id ?? ""}
        levels={refs.levels.filter((l) => l.rank <= ctx.profile.clearance_rank)}
        departments={departments}
        defaults={defaults}
        today={today()}
        reply={reply}
      />
    </>
  );
}

export default function NewOutgoingMailPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
