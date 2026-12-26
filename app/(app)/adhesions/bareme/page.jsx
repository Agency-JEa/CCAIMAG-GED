import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { FeeRow } from "@/components/memberships/ApplicationPanels";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/Table";
import { can, requireUser } from "@/lib/auth/session";
import { getFees } from "@/lib/data/memberships";
import { formatAmount } from "@/lib/utils/format";

export const metadata = { title: "Barème des adhésions" };

async function Content({ searchParams }) {
  const ctx = await requireUser();
  const editable = can(ctx, "memberships.fees");
  if (!editable && !can(ctx, "memberships.manage")) return <AccessDenied />;
  const [fees, params] = await Promise.all([getFees(), searchParams]);
  return (
    <div className="mx-auto max-w-4xl">
      {params?.enregistre && (
        <div className="mb-5">
          <Alert tone="success">Tarif enregistré. Il s&apos;applique aux prochains dossiers.</Alert>
        </div>
      )}
      <PageHeader title="Barème des adhésions" description="Cotisation annuelle en FCFA, décision n° 04/21/0062, en vigueur depuis le 2 janvier 2020." />
      {editable ? (
        <Card flush>
          <div className="divide-y divide-line">
            {fees.map((f) => (
              <FeeRow key={`${f.code}-${f.updated_at}`} fee={f} />
            ))}
          </div>
        </Card>
      ) : (
        <Table
          caption="Barème des adhésions"
          rowKey={(f) => f.code}
          rows={fees}
          columns={[
            { key: "label", header: "Statut juridique" },
            { key: "national_amount", header: "Nationaux", className: "whitespace-nowrap text-right tabular-nums", render: (f) => formatAmount(f.national_amount) },
            { key: "foreign_amount", header: "Non nationaux", className: "whitespace-nowrap text-right tabular-nums", render: (f) => formatAmount(f.foreign_amount) },
          ]}
        />
      )}
    </div>
  );
}

export default function FeesPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
