"use client";

import { useRef } from "react";
import { Icon } from "@/components/layout/Icon";
import { formatSize } from "@/lib/documents/formats";
import { pieceRows, SCAN_ACCEPT, scanProblem } from "@/lib/memberships/form";

const iconButton = "grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted hover:bg-panel hover:text-ink disabled:opacity-50";

/**
 * Pièces remises : une ligne par pièce, sa case et ses scans.
 * files : scans déjà enregistrés ; staged : fichiers choisis, pas encore envoyés.
 */
export function PiecesField({ entityType, value, onToggle, name, files = [], staged = [], onAdd, onDrop, onRemove, busy, errors = {} }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-ink">Pièces remises (original et copie)</legend>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {pieceRows(entityType, files).map(({ code, label, tick }) => (
          <li key={code} className="px-3 py-1.5">
            <div className="flex min-h-9 items-center gap-2">
              {tick ? (
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1 text-sm text-ink">
                  <input type="checkbox" name={name} value={code} checked={value.includes(code)} onChange={() => onToggle(code)} className="h-4 w-4 shrink-0 accent-brand-600" />
                  {label}
                </label>
              ) : (
                <span className="min-w-0 flex-1 py-1 pl-7 text-sm text-ink">{label}</span>
              )}
              {onAdd && <ScanButton label={label} busy={busy === code} disabled={Boolean(busy)} onPick={(list) => onAdd(code, list)} />}
            </div>
            {errors[code] && (
              <p role="alert" className="pb-1.5 pl-7 text-sm text-danger">
                {errors[code]}
              </p>
            )}
            <ul className="pl-7">
              {files
                .filter((f) => f.piece === code)
                .map((f) => (
                  <li key={f.id} className="mb-1.5 flex items-center gap-1 rounded-md bg-surface pl-2.5 text-sm">
                    <Icon name="documents" className="h-4 w-4 shrink-0 text-brand-700" />
                    <a href={f.href} target="_blank" rel="noopener" title={`Ouvrir ${f.name}`} className="min-w-0 flex-1 truncate px-1 py-1.5 text-ink hover:underline">
                      {f.name}
                    </a>
                    {onRemove && (
                      <button type="button" disabled={Boolean(busy)} onClick={() => onRemove(f)} className={iconButton} title="Retirer du dossier (le fichier reste dans les documents)" aria-label={`Retirer ${f.name} du dossier`}>
                        <Icon name="close" className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              {staged
                .filter((s) => s.piece === code)
                .map((s) => (
                  <li key={s.key} className="mb-1.5 flex items-center gap-1 rounded-md border border-dashed border-line pl-2.5 text-sm">
                    <Icon name="upload" className="h-4 w-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate px-1 py-1.5 text-ink">{s.file.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted">{formatSize(s.file.size)}</span>
                    <button type="button" onClick={() => onDrop(s.key)} className={iconButton} title="Ne pas joindre ce fichier" aria-label={`Ne pas joindre ${s.file.name}`}>
                      <Icon name="close" className="h-4 w-4" />
                    </button>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function ScanButton({ label, busy, disabled, onPick }) {
  const input = useRef(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={SCAN_ACCEPT}
        aria-label={`Scan : ${label}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (list.length) onPick(list);
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current.click()}
        title={`Joindre le scan ou la photo : ${label}`}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2.5 text-xs font-medium text-ink hover:bg-surface disabled:opacity-50"
      >
        <Icon name="upload" className="h-3.5 w-3.5" />
        {busy ? "Envoi…" : "Joindre un scan"}
      </button>
    </>
  );
}

/** Trie les fichiers choisis : { accepted, message } (premier refus expliqué). */
export function sortScans(list) {
  const accepted = [];
  let message = null;
  for (const file of list) {
    const problem = scanProblem(file);
    if (problem) message ??= `${file.name} : ${problem}`;
    else accepted.push(file);
  }
  return { accepted, message };
}
