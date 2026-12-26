// En-tête de page : titre (avec compteur éventuel), description, actions à droite
// (bascule de vue, bouton principal…).
export function PageHeader({ title, count, description, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">
          {title}
          {count != null && <span className="ml-2 font-normal text-muted">{count}</span>}
        </h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">{actions}</div>}
    </div>
  );
}
