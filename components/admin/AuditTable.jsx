"use client";

import { Fragment, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { actionLabel, resourceLabel } from "@/lib/validation/admin";

const NOISE = new Set(["updated_at", "updated_by", "created_at", "search_vector", "fts"]);
const fmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "medium", timeZone: "Africa/Libreville" });

function show(v) {
  if (v === null || v === undefined || v === "") return "vide";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// Ce qui a changé : avant et après, champ par champ, sans le bruit technique.
function Changes({ before, after, context }) {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter((k) => !NOISE.has(k));
  const changed = keys.filter((k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]));
  const rows = before && after ? changed : keys;
  return (
    <div className="space-y-2 text-xs">
      {rows.length > 0 && (
        <table className="w-full">
          <thead>
            <tr className="text-left text-muted">
              <th className="w-48 py-1 pr-3 font-medium">Champ</th>
              {before && <th className="py-1 pr-3 font-medium">Avant</th>}
              {after && <th className="py-1 font-medium">{before ? "Après" : "Valeur"}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((k) => (
              <tr key={k} className="align-top">
                <td className="py-0.5 pr-3 font-mono text-muted">{k}</td>
                {before && <td className="break-all py-0.5 pr-3 text-ink">{show(before[k])}</td>}
                {after && <td className="break-all py-0.5 text-ink">{show(after[k])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {context && Object.keys(context).length > 0 && (
        <p className="break-all text-muted">
          {Object.entries(context)
            .map(([k, v]) => `${k} : ${show(v)}`)
            .join(" · ")}
        </p>
      )}
      {rows.length === 0 && !context && <p className="text-muted">Aucun détail.</p>}
    </div>
  );
}

export function AuditTable({ rows }) {
  const [open, setOpen] = useState(null);
  if (rows.length === 0) return <p className="px-5 py-10 text-center text-sm text-muted">Aucune trace ne correspond.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Journal d’audit</caption>
        <thead>
          <tr>
            {["Date", "Agent", "Action", "Élément", ""].map((h, i) => (
              <th key={i} scope="col" className="h-10 border-y border-line bg-surface px-4 text-left text-[13px] font-medium text-muted first:rounded-l-lg first:border-l last:rounded-r-lg last:border-r">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const expanded = open === r.id;
            return (
              <Fragment key={r.id}>
                <tr className="cursor-pointer hover:bg-surface/60" onClick={() => setOpen(expanded ? null : r.id)}>
                  <td className="h-11 w-48 whitespace-nowrap border-b border-line px-4 tabular-nums text-muted">{fmt.format(new Date(r.occurred_at))}</td>
                  <td className="border-b border-line px-4 text-ink">{r.actor_name || r.actor_email || <span className="text-muted">Système</span>}</td>
                  <td className="border-b border-line px-4 text-ink">{actionLabel(r.action)}</td>
                  <td className="max-w-64 truncate border-b border-line px-4 font-mono text-[11px] text-muted" title={`${resourceLabel(r.resource_type)} ${r.resource_id ?? ""}`}>
                    {r.resource_id ?? ""}
                  </td>
                  <td className="w-10 border-b border-line px-2 text-right">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      title={expanded ? "Masquer le détail" : "Voir le détail"}
                      aria-label={expanded ? "Masquer le détail" : "Voir le détail"}
                      className="rounded p-1 text-muted hover:bg-surface hover:text-ink"
                    >
                      <Icon name="chevron" className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                    </button>
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={5} className="border-b border-line bg-surface/50 px-4 py-3">
                      <Changes before={r.before} after={r.after} context={r.context} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
