"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Button } from "@/components/ui/Button";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/services/workflow";
import { formatShortDateTime } from "@/lib/utils/format";

const ICONS = { task: "workflow", returned: "undo", rejected: "alert", completed: "check", due_soon: "clock", overdue: "alert", instruction: "edit" };
const TONES = { rejected: "text-danger bg-danger-soft", overdue: "text-danger bg-danger-soft", due_soon: "text-warning bg-warning-soft", completed: "text-success bg-success-soft" };

export function NotificationList({ rows, unread }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function open(n) {
    startTransition(async () => {
      if (!n.read_at) await markNotificationRead(n.id);
      if (n.document_id) router.push(`/documents/${n.document_id}`);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {unread > 0 && (
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => startTransition(async () => { await markAllNotificationsRead(); router.refresh(); })}>
            <Icon name="check" className="h-4 w-4" />
            Tout marquer comme lu
          </Button>
        </div>
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
        {rows.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => open(n)} disabled={pending} className="flex w-full items-start gap-4 px-4 py-3.5 text-left hover:bg-surface/70 sm:px-5">
              <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[n.kind] ?? "bg-surface text-brand-600"}`}>
                <Icon name={ICONS[n.kind] ?? "bell"} className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${n.read_at ? "text-muted" : "font-medium text-ink"}`}>{n.title}</span>
                {n.body && <span className="mt-0.5 block whitespace-pre-line text-sm text-muted">{n.body}</span>}
                <span className="mt-0.5 block text-xs text-muted">{formatShortDateTime(n.created_at)}</span>
              </span>
              {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Non lue" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
