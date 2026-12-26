"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { selectClasses } from "@/components/ui/Field";
import { applyBatch, cancelBatch, rollbackBatch, simulateBatch, uploadImport } from "@/lib/services/imports";

// ------------------------------------------------------------------ dépôt

// Glisser-déposer ou choisir le fichier : l'envoi part dès le choix, sans bouton à cliquer.
export function ImportUpload({ maxMb = 20 }) {
  const [state, action, pending] = useActionState(uploadImport, {});
  const [over, setOver] = useState(false);
  const form = useRef(null);
  const input = useRef(null);
  const [tooBig, setTooBig] = useState(false);
  const message = tooBig ? `Fichier trop volumineux : ${maxMb} Mo au maximum.` : state.message;

  function send() {
    const big = input.current.files[0].size > maxMb * 1024 * 1024;
    setTooBig(big);
    if (big) input.current.value = "";
    else form.current.requestSubmit();
  }

  return (
    <form ref={form} action={action} className="space-y-3">
      {message && <Alert tone="danger">{message}</Alert>}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length && input.current) {
            input.current.files = e.dataTransfer.files;
            send();
          }
        }}
        className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          over ? "border-brand-500 bg-brand-50" : "border-line bg-surface/60 hover:border-brand-300"
        } ${pending ? "pointer-events-none opacity-70" : ""}`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-panel text-brand-600 shadow-[var(--shadow-pill)]">
          <Icon name="upload" className="h-6 w-6" />
        </span>
        <span className="mt-4 text-[15px] font-medium text-ink">
          {pending ? "Lecture du fichier…" : "Déposez le fichier consulaire ici, ou cliquez pour le choisir"}
        </span>
        <span className="mt-1 text-sm text-muted">Excel (.xlsx) ou CSV, {maxMb} Mo au maximum. Rien n&apos;est importé à cette étape.</span>
        <input
          ref={input}
          type="file"
          name="file"
          accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => e.target.files?.length && send()}
        />
      </label>
    </form>
  );
}

// ------------------------------------------------------------------ correspondance

export function MappingForm({ batchId, headers, mapping, fields, samples, submitLabel }) {
  const [state, action, pending] = useActionState(simulateBatch.bind(null, batchId), {});
  const [current, setCurrent] = useState(mapping ?? {});
  const taken = new Set(Object.values(current).map(String));
  const sample = (index) =>
    index == null
      ? ""
      : samples
          .map((row) => String(row?.[index] ?? "").trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(" · ");

  return (
    // Remonté après une erreur : React 19 réinitialiserait sinon les listes contrôlées.
    <form key={JSON.stringify(state)} action={action} className="space-y-4">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <div className="overflow-hidden rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Champ de la fiche</th>
              <th className="px-4 py-2.5 font-medium">Colonne du fichier</th>
              <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Exemple lu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {fields.map((f) => {
              const value = current[f.key];
              return (
                <tr key={f.key}>
                  <td className="px-4 py-2 text-ink">
                    {f.label}
                    {f.required && <span className="text-danger"> *</span>}
                  </td>
                  <td className="px-4 py-2">
                    <select
                      name={`map_${f.key}`}
                      aria-label={`Colonne pour ${f.label}`}
                      value={value ?? ""}
                      onChange={(e) =>
                        setCurrent((m) => {
                          const next = { ...m };
                          if (e.target.value === "") delete next[f.key];
                          else next[f.key] = Number(e.target.value);
                          return next;
                        })
                      }
                      className={`${selectClasses} h-9 ${value == null ? "text-muted" : ""}`}
                    >
                      <option value="">Ne pas importer</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i} disabled={taken.has(String(i)) && value !== i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="hidden max-w-xs truncate px-4 py-2 text-muted lg:table-cell">{sample(value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">La simulation n&apos;écrit rien dans le référentiel : vous relirez le résultat avant d&apos;importer.</p>
        <Button type="submit" disabled={pending || current.legal_name == null}>
          {pending ? "Simulation en cours…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ application

export function ApplyForm({ batchId, toCreate, toUpdate }) {
  const [state, action, pending] = useActionState(applyBatch.bind(null, batchId), {});
  const [updates, setUpdates] = useState(false);
  const total = toCreate + (updates ? toUpdate : 0);
  return (
    <form
      key={JSON.stringify(state)}
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Importer ${total} fiche${total > 1 ? "s" : ""} dans le référentiel ? L'import pourra être annulé.`)) e.preventDefault();
      }}
      className="space-y-4"
    >
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      {toUpdate > 0 && (
        <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
          <input type="checkbox" name="allow_updates" checked={updates} onChange={(e) => setUpdates(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand-600)]" />
          <span>
            <span className="font-medium text-ink">Mettre aussi à jour {toUpdate} fiche{toUpdate > 1 ? "s" : ""} existante{toUpdate > 1 ? "s" : ""}</span>
            <span className="block text-muted">
              Seules les valeurs renseignées et différentes sont remplacées. Une cellule vide n&apos;efface rien ; le numéro consulaire et le statut ne
              changent jamais.
            </span>
          </span>
        </label>
      )}
      <Button type="submit" disabled={pending || total === 0}>
        {pending ? "Import en cours…" : total === 0 ? "Aucune fiche à importer" : `Importer ${total} fiche${total > 1 ? "s" : ""}`}
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ annulation, abandon

export function RollbackButton({ batchId, created, updated }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState(null);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Icon name="undo" className="h-4 w-4" />
        Annuler cet import
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Annuler cet import ?">
        <div className="space-y-4 text-sm">
          {error && <Alert tone="danger">{error}</Alert>}
          <ul className="list-disc space-y-1 pl-5 text-ink">
            <li>
              {created} fiche{created > 1 ? "s" : ""} créée{created > 1 ? "s" : ""} par l&apos;import {created > 1 ? "seront retirées" : "sera retirée"}.
            </li>
            <li>
              {updated} fiche{updated > 1 ? "s" : ""} mise{updated > 1 ? "s" : ""} à jour {updated > 1 ? "retrouveront" : "retrouvera"} leurs valeurs d&apos;avant.
            </li>
          </ul>
          <Alert tone="warning">
            Une fiche retouchée par un agent depuis l&apos;import est conservée telle quelle et signalée dans le rapport : aucun travail n&apos;est écrasé.
          </Alert>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Garder l&apos;import
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await rollbackBatch(batchId);
                  if (res?.message) setError(res.message);
                })
              }
            >
              {pending ? "Annulation…" : "Annuler l'import"}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

export function AbandonButton({ batchId }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState(null);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Abandonner cet import ? Rien n'a été importé ; le fichier reste archivé.")) return;
          start(async () => {
            const res = await cancelBatch(batchId);
            if (res?.message) setError(res.message);
          });
        }}
      >
        Abandonner
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
