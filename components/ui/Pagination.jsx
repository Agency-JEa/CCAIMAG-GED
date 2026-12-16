import Link from "next/link";
import { Icon } from "@/components/layout/Icon";

// Pagination par liens : garde les filtres de l'adresse.
export function Pagination({ page, pageSize, total, pathname, params }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set("page", String(p));
    else next.delete("page");
    return `${pathname}${next.size ? `?${next}` : ""}`;
  };
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const link = "flex h-9 items-center gap-1 rounded-lg border border-line bg-panel px-3 text-sm text-ink hover:bg-surface";
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between gap-4 text-sm text-muted">
      <p className="tabular-nums">
        {first} à {last} sur {total}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 && (
          <Link href={href(page - 1)} className={link}>
            <Icon name="arrowLeft" className="h-4 w-4" />
            Précédent
          </Link>
        )}
        <span className="tabular-nums">
          Page {page} / {pages}
        </span>
        {page < pages && (
          <Link href={href(page + 1)} className={link}>
            Suivant
            <Icon name="chevronRight" className="h-4 w-4" />
          </Link>
        )}
      </div>
    </nav>
  );
}
