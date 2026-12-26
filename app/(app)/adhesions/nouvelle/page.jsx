import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { ApplicationForm } from "@/components/memberships/ApplicationForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getCompany, getCompanyReferences } from "@/lib/data/companies";
import { currentYear, findOpenApplication, getFees, getLastForm } from "@/lib/data/memberships";
import { feeForLegalForm, initialForm, suggestedYear } from "@/lib/memberships/form";

export const metadata = { title: "Nouvelle adhésion" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.manage")) return <AccessDenied />;
  const companyId = (await searchParams)?.entreprise;
  const [refs, fees, company] = await Promise.all([getCompanyReferences(), getFees(), companyId ? getCompany(companyId) : null]);
  if (companyId && !company) notFound();

  const year = suggestedYear(currentYear(), company?.memberships);
  let last = null;
  if (company) {
    // Un dossier de la même année est déjà ouvert : on le reprend au lieu d'en créer un second.
    const open = await findOpenApplication(company.id, year);
    if (open) redirect(`/adhesions/${open.id}`);
    last = await getLastForm(company.id);
  }
  const form = initialForm(company, last?.form);
  const known = feeForLegalForm(fees, form.legal_form_code);
  const initial = {
    // Une fiche sans aucune cotisation réglée peut être une première adhésion.
    kind: company ? "renewal" : "new",
    entity_type: last?.entity_type ?? (form.legal_form_code === "COOP" ? "cooperative" : "company"),
    year,
    company_id: company?.id ?? null,
    fee_code: known?.code ?? last?.fee_code ?? "",
    fee_regime: last?.fee_regime ?? "",
    payment_method: "",
    paid_on: "",
    receipt_reference: "",
    signed_on: "",
    pieces: [],
    form,
  };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

  return (
    <>
      <PageHeader
        title={company ? `Réinscription ${year}` : "Nouvelle adhésion"}
        description={company ? "La fiche est déjà remplie : corrigez seulement ce qui a changé." : "Même ordre que le formulaire papier."}
      />
      <ApplicationForm
        key={company?.id ?? "new"}
        id={null}
        initial={initial}
        company={company && { id: company.id, legal_name: company.legal_name, consular_number: company.consular_number }}
        refs={{ provinces: refs.provinces, legalForms: refs.legalForms, sectors: refs.sectors, categories: refs.categories }}
        fees={fees}
        today={today}
        canScan={can(ctx, "documents.create")}
      />
    </>
  );
}

export default function NewMembershipPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
