// Tableau de données, style des références : en-tête gris clair, lignes aérées à séparateur fin.
// columns : [{ key, header, className, render(row) }]
export function Table({ columns, rows, rowKey, caption, empty = "Aucun élément." }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                className={`h-10 border-y border-line bg-surface px-5 text-left text-[13px] font-medium text-muted ${
                  i === 0 ? "border-l" : ""
                } ${i === columns.length - 1 ? "border-r" : ""} first:rounded-l-lg last:rounded-r-lg ${c.className ?? ""}`}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-5 py-10 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="group">
                {columns.map((c) => (
                  <td key={c.key} className={`h-12 border-b border-line px-5 text-ink group-last:border-b-0 ${c.className ?? ""}`}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
