"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { DUES, fillMessage, OPT_OUT_NOTE, TEMPLATES } from "@/lib/messages/model";
import { countAudience, createMailing } from "@/lib/services/messages";

const SAMPLE = { legal_name: "Entreprise Exemple", representative: "Prénom Nom" };

export function MailingForm({ refs, mode, year, initial }) {
  const [filters, setFilters] = useState(initial);
  const [audience, setAudience] = useState(null);
  const start = initial.dues === "late" ? TEMPLATES.relance : { subject: "", body: "" };
  const [subject, setSubject] = useState(start.subject);
  const [body, setBody] = useState(start.body);
  const [result, setResult] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    countAudience(filters).then((a) => current && setAudience(a));
    return () => {
      current = false;
    };
  }, [filters]);

  function change(changes) {
    setAudience(null);
    setFilters((f) => ({ ...f, ...changes }));
  }

  const select = (key, label, options, { all, disabled, onChange } = {}) => (
    <Field id={`filter-${key}`} label={label}>
      {(a11y) => (
        <select {...a11y} value={filters[key]} disabled={disabled} onChange={(e) => (onChange ?? ((v) => change({ [key]: v })))(e.target.value)} className={selectClasses}>
          {all && <option value="">{all}</option>}
          {options.map((o) => (
            <option key={o.code} value={o.code}>{o.label}</option>
          ))}
        </select>
      )}
    </Field>
  );

  const reachable = audience?.reachable ?? 0;
  const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-6">
        {mode === "missing" && (
          <Alert tone="warning">Le service d&apos;envoi n&apos;est pas encore configuré : vous pouvez préparer et relire le message, pas l&apos;expédier.</Alert>
        )}
        {mode === "simulated" && <Alert>Démonstration : l&apos;envoi est simulé, aucun e-mail ne part.</Alert>}
        {result.message && <Alert tone="danger">{result.message}</Alert>}
        <Card title="À qui ?">
          <div className="grid gap-4 md:grid-cols-2">
            {select("sector", "Section", refs.sectors, { all: "Toutes les sections", onChange: (v) => change({ sector: v, category: "" }) })}
            {select("category", "Catégorie", refs.categories.filter((c) => c.sector_code === filters.sector), {
              all: filters.sector ? "Toutes les catégories" : "Choisir d'abord la section",
              disabled: !filters.sector,
            })}
            {select("province", "Province", refs.provinces, { all: "Toutes les provinces" })}
            {select("dues", "Cotisation", Object.entries(DUES).map(([code, label]) => ({ code, label })))}
          </div>
          <div className="mt-5 rounded-lg bg-surface px-4 py-3" aria-live="polite">
            <p className="text-sm text-ink">
              <span className="text-xl font-semibold tabular-nums">{audience ? reachable : "…"}</span> {reachable > 1 ? "destinataires" : "destinataire"}
            </p>
            {audience && (audience.without_email > 0 || audience.opted_out > 0) && (
              <p className="mt-1 text-xs text-muted">
                Non joints : {[audience.without_email > 0 && `${audience.without_email} sans e-mail`, audience.opted_out > 0 && plural(audience.opted_out, "désinscrite")].filter(Boolean).join(", ")}.{" "}
                {audience.without_email > 0 && (
                  <Link href="/adhesions?vue=completer" className="text-brand-700 hover:underline">
                    Compléter les fiches
                  </Link>
                )}
              </p>
            )}
          </div>
        </Card>
        <Card title="Message">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {Object.entries(TEMPLATES).map(([key, t]) => (
                <Button
                  key={key}
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSubject(t.subject);
                    setBody(t.body);
                  }}
                >
                  {t.label}
                </Button>
              ))}
            </div>
            <Field id="subject" label="Objet" error={result.errors?.subject}>
              {(a11y) => <input {...a11y} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} className={inputClasses} />}
            </Field>
            <Field id="body" label="Texte" error={result.errors?.body} hint="{entreprise}, {mandataire} et {annee} sont remplacés pour chaque destinataire.">
              {(a11y) => <textarea {...a11y} rows={12} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} className={textareaClasses} />}
            </Field>
          </div>
        </Card>
      </div>
      <div className="space-y-4 xl:sticky xl:top-24 xl:h-fit">
        <Card title="Aperçu">
          <p className="border-b border-line pb-3 text-sm font-medium text-ink">{fillMessage(subject, { ...SAMPLE, year }) || "Objet"}</p>
          <p className="whitespace-pre-line break-words pt-3 text-sm text-ink">{fillMessage(body, { ...SAMPLE, year }) || "Votre message apparaîtra ici."}</p>
          <p className="mt-5 text-xs text-muted">{OPT_OUT_NOTE}</p>
        </Card>
        <div className="flex gap-2">
          <Link href="/messages" className={buttonClasses({ variant: "ghost" })}>
            Annuler
          </Link>
          <Button className="flex-1" disabled={pending || mode === "missing" || !reachable || subject.trim().length < 3 || body.trim().length < 10} onClick={() => setConfirming(true)}>
            Envoyer
          </Button>
        </div>
      </div>
      <Dialog open={confirming} onClose={() => setConfirming(false)} title={`Envoyer à ${plural(reachable, "entreprise")} ?`} description={mode === "simulated" ? "Envoi simulé : aucun e-mail ne partira." : "Un e-mail envoyé ne peut pas être rappelé."}>
        <p className="mb-5 text-sm text-ink">{fillMessage(subject, { ...SAMPLE, year })}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Relire
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await createMailing({ subject, body, filters });
                if (r) {
                  setResult(r);
                  setConfirming(false);
                }
              })
            }
          >
            {pending ? "Préparation…" : "Envoyer"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
