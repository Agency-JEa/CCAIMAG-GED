"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { createClient } from "@/lib/supabase/browser";

// Cloche du bandeau : nombre de notifications non lues, mis à jour en temps réel (Supabase
// Realtime, soumis à la RLS : chacun ne reçoit que les siennes).
export function NotificationBell({ userId, initialUnread }) {
  const [unread, setUnread] = useState(initialUnread);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    const refresh = async () => {
      const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
      if (alive && typeof count === "number") setUnread(count);
    };
    refresh();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (payload) => {
        refresh();
        // Une nouvelle tâche ou un retour : la boîte de tâches et la page ouverte se rafraîchissent.
        if (payload.eventType === "INSERT") router.refresh();
      })
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(channel);
    };
  }, [userId, pathname, router]);

  const label = unread > 0 ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications";
  return (
    <Link href="/notifications" className="relative rounded-lg p-2 text-white transition-colors hover:bg-white/15 focus-visible:outline-white" title={label} aria-label={label}>
      <Icon name="bell" className="h-[18px] w-[18px]" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold tabular-nums text-brand-800 ring-2 ring-brand-800 dark:bg-brand-900 dark:text-brand-50 dark:ring-brand-200">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
