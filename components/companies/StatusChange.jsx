"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, textareaClasses } from "@/components/ui/Field";
import { COMPANY_STATUSES } from "@/lib/companies/fields";
import { changeCompanyStatus } from "@/lib/services/companies";

// Suspension, radiation, réactivation : motif et date de décision obligatoires.
// On propose directement les statuts possibles depuis le statut actuel.
export function StatusChange({ companyId, current, today }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(changeCompanyStatus.bind(null, companyId), {});
  const choices = Object.entries(COMPANY_STATUSES).filter(([code]) => code !== current);
  const [status, setStatus] = useState(state.values?.status ?? choices[0][0]);
  const errors = state.errors ?? {};
  const verb = { active: "Réactiver", suspended: "Suspendre", struck_off: "Radier" }[status];

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Changer le statut
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Changer le statut"
        description="La décision et son motif sont conservés dans l'historique de la fiche."
      >
        <form key={state.values ? JSON.stringify(state.values) : "initial"} action={action} className="space-y-4" noValidate>
          {state.message && <Alert tone="danger">{state.message}</Alert>}
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Nouveau statut</legend>
            <div className="grid grid-cols-2 gap-2">
              {choices.map(([code, s]) => (
                <label
                  key={code}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                    status === code ? "border-brand-500 bg-brand-50 font-medium" : "border-line hover:bg-surface"
                  }`}
                >
                  <input type="radio" name="status" value={code} checked={status === code} onChange={() => setStatus(code)} className="accent-[var(--color-brand-600)]" />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="reason" label="Motif *" error={errors.reason} hint="Exemple : cessation d'activité déclarée, décision du bureau du…">
            {(a11y) => <textarea {...a11y} name="reason" rows={3} defaultValue={state.values?.reason ?? ""} required className={textareaClasses} />}
          </Field>
          <Field id="decided_on" label="Date de la décision" error={errors.decided_on}>
            {(a11y) => (
              <input {...a11y} type="date" name="decided_on" max={today} defaultValue={state.values?.decided_on ?? today} className={`${inputClasses} max-w-48`} />
            )}
          </Field>
          {status === "struck_off" && (
            <Alert tone="warning">La radiation retire l&apos;entreprise des entreprises actives. Elle reste consultable et peut être réactivée.</Alert>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant={status === "struck_off" ? "danger" : "primary"} disabled={pending}>
              {pending ? "Enregistrement…" : verb}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
