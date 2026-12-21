import Link from "next/link";
import { Suspense } from "react";
import { visibleSections } from "@/components/admin/AdminNav";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Administration" };

async function Content() {
  const ctx = await requireUser();
  const sections = visibleSections(ctx);
  if (sections.length === 0) return <AccessDenied />;
  return (
    <>
      <PageHeader title="Administration" description="Chaque modification est tracée dans le journal, avec son auteur et sa date." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map((s) => (
          <Link key={s.href} href={s.href} className="group rounded-xl border border-line bg-panel p-5 transition-colors hover:border-brand-200 hover:bg-surface/60">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <Icon name={s.icon} className="h-[18px] w-[18px]" />
            </span>
            <p className="mt-4 flex items-center gap-1 font-medium text-ink">
              {s.label}
              <Icon name="chevronRight" className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" />
            </p>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </Link>
        ))}
      </div>
    </>
  );
}

export default function AdministrationPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
