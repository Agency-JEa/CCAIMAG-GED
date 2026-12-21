// Carte blanche à bord fin. `flush` retire le rembourrage (pour un tableau ou une liste).
export function Card({ title, description, count, actions, children, flush = false, className = "" }) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-panel ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-semibold text-ink">
                {title}
                {count != null && <span className="ml-1.5 font-normal text-muted">{count}</span>}
              </h2>
            )}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={flush ? "" : "px-5 pb-5"}>{children}</div>
    </section>
  );
}
