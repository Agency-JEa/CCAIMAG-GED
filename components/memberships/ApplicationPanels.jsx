"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses } from "@/components/ui/Field";
import { PAYMENT_METHODS } from "@/lib/memberships/form";
import { sendScan } from "@/lib/memberships/scans";
import { cancelApplication, detachScan, saveFee, savePayment } from "@/lib/services/memberships";
import { PiecesField, sortScans } from "./PiecesField";

/** Suivi d'un dossier enregistré : pièces reçues ensuite, paiement. */
export function FollowUpForm({ application, today, canScan }) {
  const [state, action, pending] = useActionState(savePayment.bind(null, application.id), {});
  const [pieces, setPieces] = useState(application.pieces);
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [scanErrors, setScanErrors] = useState({});
  const [method, setMethod] = useState(application.payment_method ?? "");
  const errors = state.errors ?? {};

  // Dossier déjà enregistré : le scan part aussitôt choisi, la pièce se coche avec lui.
  async function addScans(piece, list) {
    const { accepted, message } = sortScans(list);
    let problem = message;
    setBusy(piece);
    for (const file of accepted) {
      const sent = await sendScan(application.id, piece, file);
      if (!sent.ok) problem ??= `${file.name} : ${sent.message}`;
      else if (piece !== "formulaire") setPieces((p) => (p.includes(piece) ? p : [...p, piece]));
    }
    setScanErrors((e) => ({ ...e, [piece]: problem }));
    setBusy(null);
    router.refresh();
  }
  async function removeScan(file) {
    setBusy(file.piece);
    const done = await detachScan(application.id, file.id);
    setScanErrors((e) => ({ ...e, [file.piece]: done.message }));
    setBusy(null);
  }

  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-5">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <PiecesField
        name="pieces"
        entityType={application.entity_type}
        value={pieces}
        onToggle={(code) => setPieces((p) => (p.includes(code) ? p.filter((x) => x !== code) : [...p, code]))}
        files={application.files}
        busy={busy}
        errors={scanErrors}
        onAdd={canScan ? addScans : undefined}
        onRemove={removeScan}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="payment_method" label="Mode de paiement" error={errors.payment_method}>
          {(a11y) => (
            <select {...a11y} name="payment_method" value={method} onChange={(e) => setMethod(e.target.value)} className={selectClasses}>
              <option value="">Pas encore payé</option>
              {Object.entries(PAYMENT_METHODS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        {method && (
          <>
            <Field id="paid_on" label="Payé le" error={errors.paid_on}>
              {(a11y) => <input {...a11y} type="date" name="paid_on" max={today} defaultValue={application.paid_on ?? today} className={inputClasses} />}
            </Field>
            <div className="sm:col-span-2">
              <Field id="receipt_reference" label="N° de reçu ou de transaction" error={errors.receipt_reference}>
                {(a11y) => <input {...a11y} name="receipt_reference" defaultValue={application.receipt_reference ?? ""} autoComplete="off" className={inputClasses} />}
              </Field>
            </div>
          </>
        )}
      </div>
      <Button type="submit" disabled={pending || Boolean(busy)} className="w-full">
        {pending ? "Enregistrement…" : "Mettre à jour"}
      </Button>
    </form>
  );
}

export function CancelButton({ id, reference }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Abandonner
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Abandonner le dossier ${reference} ?`} description="Il reste consultable dans les dossiers abandonnés. Aucune entreprise n'est créée ni modifiée.">
        {error && <div className="mb-4"><Alert tone="danger">{error}</Alert></div>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Garder le dossier
          </Button>
          <Button variant="danger" disabled={pending} onClick={() => startTransition(async () => setError((await cancelApplication(id))?.message ?? null))}>
            Abandonner
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export function FeeRow({ fee }) {
  const [state, action, pending] = useActionState(saveFee.bind(null, fee.code), {});
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="flex flex-wrap items-center gap-3 px-5 py-3">
      <span className="min-w-52 flex-1 text-sm text-ink">{fee.label}</span>
      {[
        ["national_amount", "Nationaux"],
        ["foreign_amount", "Non nationaux"],
      ].map(([key, label]) => (
        <input key={key} name={key} inputMode="numeric" defaultValue={Number(fee[key]).toLocaleString("fr-FR")} aria-label={`${label}, ${fee.label} (FCFA)`} title={label} className={`${inputClasses} w-32! text-right tabular-nums`} />
      ))}
      <Button type="submit" variant="secondary" disabled={pending} title={`Enregistrer le tarif ${fee.label}`} aria-label={`Enregistrer le tarif ${fee.label}`}>
        <Icon name="check" className="h-4 w-4" />
      </Button>
      {state.message && <p className="w-full text-xs text-danger">{state.message}</p>}
    </form>
  );
}
