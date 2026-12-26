import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { ImportUpload } from "@/components/companies/ImportForms";
import { ImportStatusBadge } from "@/components/companies/ImportStatus";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { listImportBatches } from "@/lib/data/imports";
import { formatShortDateTime } from "@/lib/utils/format";

export const metadata = { title: "Import du fichier consulaire" };

const STEPS = [
  ["Déposer le fichier", "Il est conservé tel quel, en lecture seule."],
  ["Vérifier les colonnes", "La correspondance est proposée d'après les en-têtes."],
  ["Lire la simulation", "Chaque ligne reçoit un verdict, rien n'est encore écrit."],
  ["Importer", "Puis annuler le lot entier si besoin."],
];

async function Content({ searchParams }) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.import")) return <AccessDenied />;
  const [batches, sp] = await Promise.all([listImportBatches(), searchParams]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Importer un fichier Excel" description="Reprise des entreprises depuis la base de données tenue sous Excel." />
      {sp?.abandonne && (
        <div className="mb-5">
          <Alert tone="success">Import abandonné. Rien n&apos;a été écrit dans le référentiel.</Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {/* Vercel refuse un envoi de plus de 4,5 Mo. */}
          <ImportUpload maxMb={process.env.VERCEL ? 4 : 20} />
        </div>
        <ol className="space-y-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>
              <span className="text-sm">
                <span className="font-medium text-ink">{title}</span>
                <span className="block text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <p className="mt-4 text-sm text-muted">
        Le classeur de la Chambre est reconnu tel quel : toutes les provinces, sections et catégories sont lues d&apos;un coup. Pour un autre fichier, seule la première feuille est lue, avec les en-têtes sur la première ligne. Un ancien fichier .xls doit d&apos;abord être enregistré en .xlsx depuis Excel.
      </p>

      {batches.length > 0 && (
        <Card title="Imports précédents" count={batches.length} flush className="mt-8">
          <ul className="divide-y divide-line">
            {batches.map((b) => (
              <li key={b.id}>
                <Link href={`/entreprises/import/${b.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-surface">
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{b.file_name}</span>
                  <span className="text-muted tabular-nums">{b.row_count} ligne{b.row_count > 1 ? "s" : ""}</span>
                  <span className="text-muted">
                    {formatShortDateTime(b.created_at)}
                    {b.creator?.full_name ? ` · ${b.creator.full_name}` : ""}
                  </span>
                  <ImportStatusBadge status={b.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function ImportPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
