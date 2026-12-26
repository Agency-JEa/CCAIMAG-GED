import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppFrame } from "@/components/layout/AppFrame";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo";
import { countUnreadNotifications } from "@/lib/data/mail";
import { visibleNavigation } from "@/lib/navigation";

async function AppShell({ children }) {
  const ctx = await requireUser();
  const primary = ctx.departments.find((d) => d.isPrimary) ?? ctx.departments[0];
  const user = {
    id: ctx.userId,
    unread: await countUnreadNotifications(),
    name: ctx.profile.full_name,
    email: ctx.profile.email,
    subtitle: [ctx.roles[0]?.name, primary?.code].filter(Boolean).join(" · "),
  };
  // Préférence d'affichage seulement (menu replié ou non), sans incidence sur les droits.
  const collapsed = (await cookies()).get("ccaimag_sidebar")?.value === "collapsed";
  return (
    <AppFrame navigation={visibleNavigation(ctx.permissions)} user={user} initialCollapsed={collapsed} demo={isDemoMode()} searchCompanies={can(ctx, "memberships.manage") && !can(ctx, "workflow.tasks")}>
      {children}
    </AppFrame>
  );
}

export default function AppLayout({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas lg:flex lg:gap-3 lg:p-3">
          <div className="hidden w-64 shrink-0 lg:block" />
          <div className="min-h-screen flex-1 bg-panel lg:min-h-[calc(100vh-1.5rem)] lg:rounded-2xl lg:border lg:border-line">
            <div className="h-14 border-b border-line" />
            <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              <PageSkeleton />
            </div>
          </div>
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
