import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { AccessDenied } from "./AccessDenied";
import { ModulePending } from "./ModulePending";
import { can, requireUser } from "@/lib/auth/session";
import { MODULE_PHASES, NAVIGATION } from "@/lib/navigation";

// Page d'un module pas encore livré : vérifie l'accès côté serveur, puis indique la phase.
export function modulePage(href) {
  const nav = NAVIGATION.find((n) => n.href === href);
  const { label, phase } = MODULE_PHASES[href];

  async function Content() {
    const ctx = await requireUser();
    if (nav.anyOf && !nav.anyOf.some((code) => can(ctx, code))) return <AccessDenied />;
    return <ModulePending label={label} phase={phase} icon={nav.icon} />;
  }

  // La limite de chargement est dans la page : elle couvre aussi les navigations entre pages.
  function Page() {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <Content />
      </Suspense>
    );
  }
  return Page;
}
