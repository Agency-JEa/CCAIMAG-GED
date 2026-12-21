const dayFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

function niceMax(v) {
  if (v <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= v) return m * step;
  return v;
}

// Colonnes d'une seule série (couleur unique, pas de légende) : survol par colonne,
// axe à valeurs rondes, chiffres complets dans un tableau dépliable.
export function ColumnChart({ title, series, field, daily, unit }) {
  const points = series.map((p) => ({ date: new Date(`${p.bucket}T00:00:00Z`), value: Number(p[field] ?? 0) }));
  const total = points.reduce((s, p) => s + p.value, 0);
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const ticks = [max, max / 2, 0];
  const label = (d) => (daily ? dayFmt : monthFmt).format(d);
  const full = (d) => (daily ? longDay : longMonth).format(d);
  const every = Math.ceil(points.length / 6);

  return (
    <figure>
      <figcaption className="mb-3 flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-ink">{title}</span>
        <span className="text-sm tabular-nums text-muted">
          {total} {unit}
        </span>
      </figcaption>
      <div className="flex gap-2">
        <div className="flex h-40 w-8 shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-muted" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40 border-b border-line">
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-line/70" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-line/70" />
            <div className="absolute inset-0 flex items-end gap-0.5" role="img" aria-label={`${title} : ${total} ${unit} sur la période`}>
              {points.map((p, i) => (
                <div key={p.date.toISOString()} className="group relative flex h-full flex-1 items-end justify-center">
                  <div
                    className="w-full max-w-6 rounded-t-[4px] bg-chart transition-opacity group-hover:opacity-80"
                    style={{ height: p.value ? `${Math.max(2, (p.value / max) * 100)}%` : 0 }}
                  />
                  <div className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap ${i > points.length * 0.66 ? "right-0" : i < points.length * 0.33 ? "left-0" : "left-1/2 -translate-x-1/2"} rounded-md border border-line bg-panel px-2 py-1 text-xs text-ink shadow-[var(--shadow-panel)] group-hover:block`}>
                    <span className="text-muted">{full(p.date)}</span>
                    <span className="ml-2 font-medium tabular-nums">{p.value}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="relative mt-1 h-4 text-[11px] text-muted" aria-hidden="true">
            {points.map((p, i) =>
              i % every === 0 ? (
                <span key={p.date.toISOString()} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / points.length) * 100}%` }}>
                  {label(p.date)}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer select-none hover:text-ink">Voir les chiffres</summary>
        <table className="mt-2 w-full max-w-xs">
          <tbody>
            {points.map((p) => (
              <tr key={p.date.toISOString()}>
                <td className="py-0.5 pr-4">{full(p.date)}</td>
                <td className="py-0.5 text-right tabular-nums text-ink">{p.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// Barres horizontales d'une série : libellé à gauche, valeur au bout.
export function BarList({ rows, empty = "Rien sur la période." }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-center gap-3 text-sm" title={`${r.label} : ${r.value}`}>
          <span className="truncate text-ink">{r.label}</span>
          <span className="flex items-center gap-2">
            <span className="h-3 rounded-r-[4px] bg-chart" style={{ width: `${Math.max(2, (r.value / max) * 85)}%` }} />
            <span className="tabular-nums text-muted">{r.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
