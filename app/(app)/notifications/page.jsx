import { Suspense } from "react";
import { NotificationList } from "@/components/mail/NotificationList";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/lib/auth/session";
import { countUnreadNotifications, listNotifications, NOTIFICATIONS_PAGE_SIZE } from "@/lib/data/mail";

export const metadata = { title: "Notifications" };

async function Content({ searchParams }) {
  await requireUser();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params?.page, 10) || 1);
  const [{ rows, total }, unread] = await Promise.all([listNotifications(page), countUnreadNotifications()]);
  return (
    <>
      <PageHeader
        title="Notifications"
        count={unread || null}
        description={unread > 0 ? `${unread} non lue${unread > 1 ? "s" : ""}. Un clic ouvre le dossier concerné.` : "Tâches confiées, retours, échéances et clôtures des dossiers que vous suivez."}
      />
      {total === 0 ? (
        <EmptyState icon="bell" title="Aucune notification">
          Vous serez prévenu ici quand un dossier vous est confié, vous revient ou approche de son échéance.
        </EmptyState>
      ) : (
        <>
          <NotificationList rows={rows} unread={unread} />
          <Pagination page={page} pageSize={NOTIFICATIONS_PAGE_SIZE} total={total} pathname="/notifications" params={new URLSearchParams()} />
        </>
      )}
    </>
  );
}

export default function NotificationsPage({ searchParams }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
