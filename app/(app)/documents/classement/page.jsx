import Link from "next/link";
import { Suspense } from "react";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { CategoryButton, TypeButton } from "@/components/documents/ClassificationForms";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { getDocumentReferences } from "@/lib/data/documents";
import { REQUIRED_FIELD_LABELS } from "@/lib/validation/documents";

export const metadata = { title: "Plan de classement" };

async function Content() {
  const ctx = await requireUser();
  const canView = ["documents.read", "documents.create", "documents.read_metadata", "classification.manage"].some((c) => can(ctx, c));
  if (!canView) return <AccessDenied />;
  const refs = await getDocumentReferences();
  const manage = can(ctx, "classification.manage");
  const provisional = refs.types.filter((t) => t.is_provisional).length;

  return (
    <>
      <PageHeader
        title="Plan de classement"
        description="Catégories, sous-catégories et types de documents. Proposition initiale, à valider par la Chambre."
        actions={manage ? <CategoryButton departments={refs.departments} label="Nouvelle catégorie" nextOrder={Math.max(0, ...refs.tree.map((r) => r.sort_order)) + 10} /> : null}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Catégories" count={refs.categories.length} flush>
          <ul className="divide-y divide-line border-t border-line">
            {refs.tree.map((root) => (
              <li key={root.id} className="px-5 py-3">
                <div className="flex items-center justify-between gap-3">
                  <Link href={`/documents?categorie=${root.code}`} className={`min-w-0 hover:text-brand-700 ${root.is_active ? "" : "opacity-60"}`}>
                    <span className="mr-2 font-medium tabular-nums text-muted">{root.code}</span>
                    <span className="font-medium text-ink">{root.label}</span>
                    {!root.is_active && <span className="ml-2 text-xs text-muted">désactivée</span>}
                  </Link>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="text-xs text-muted">{refs.byId.departments[root.default_department_id]?.code}</span>
                    {manage && <CategoryButton category={root} departments={refs.departments} />}
                  </span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-6">
                  {root.children.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3">
                      <Link href={`/documents?categorie=${c.code}`} className={`min-w-0 truncate text-sm hover:text-brand-700 ${c.is_active ? "text-ink" : "text-muted line-through"}`}>
                        <span className="mr-2 tabular-nums text-muted">{c.code}</span>
                        {c.label}
                      </Link>
                      {manage && <CategoryButton category={c} parent={root} departments={refs.departments} />}
                    </li>
                  ))}
                </ul>
                {manage && (
                  <div className="mt-1 pl-4">
                    <CategoryButton parent={root} departments={refs.departments} label="Sous-catégorie" nextOrder={Math.max(0, ...root.children.map((c) => c.sort_order)) + 10} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="Types de documents"
          count={refs.types.length}
          description={provisional ? `${provisional} type(s) provisoire(s), à valider.` : null}
          actions={manage ? <TypeButton tree={refs.tree} levels={refs.levels} /> : null}
          flush
        >
          <ul className="divide-y divide-line border-t border-line">
            {refs.types.map((t) => {
              const cat = refs.byId.categories[t.category_id];
              return (
                <li key={t.id} className={`px-5 py-3 ${t.is_active ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {t.label}
                        {!t.is_active && <span className="ml-2 text-xs font-normal text-muted">désactivé</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {cat ? `${cat.code} ${cat.label}` : "Toutes catégories"} · {refs.byId.levels[t.default_confidentiality_rank]?.label} ·{" "}
                        {t.allowed_extensions ? t.allowed_extensions.join(", ") : "tous formats"} · {t.max_size_mb} Mo
                      </p>
                      {t.required_fields.length > 0 && (
                        <p className="mt-0.5 text-xs text-muted">Obligatoire : {t.required_fields.map((f) => REQUIRED_FIELD_LABELS[f]).join(", ")}</p>
                      )}
                    </div>
                    <span className="flex shrink-0 items-center gap-1">
                      {t.is_provisional && <Badge tone="warning">Provisoire</Badge>}
                      {manage && <TypeButton type={t} tree={refs.tree} levels={refs.levels} />}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}

export default function ClassificationPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
