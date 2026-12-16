import { Icon } from "@/components/layout/Icon";

export function EmptyState({ icon = "documents", title, children, action }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-line bg-surface/60 px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-panel text-brand-600 shadow-[var(--shadow-pill)]">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <p className="mt-4 text-[15px] font-medium text-ink">{title}</p>
      {children && <div className="mt-1.5 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
