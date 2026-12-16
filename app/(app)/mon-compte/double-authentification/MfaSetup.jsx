"use client";

import { useActionState, useState, useTransition } from "react";
import { confirmTotpEnrollment, disableTotp, startTotpEnrollment } from "@/lib/services/mfa";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";

function CodeField({ error }) {
  return (
    <Field id="code" label="Code à 6 chiffres" error={error}>
      {(a11y) => (
        <input
          {...a11y}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          required
          className={`${inputClasses} max-w-48 text-center text-lg tracking-[0.4em] tabular-nums`}
        />
      )}
    </Field>
  );
}

export function EnableMfa() {
  const [enrollment, setEnrollment] = useState(null);
  const [pending, startTransition] = useTransition();
  const [state, action, confirming] = useActionState(confirmTotpEnrollment, {});

  if (!enrollment?.factorId) {
    return (
      <div className="space-y-4">
        {enrollment?.message && <Alert tone="danger">{enrollment.message}</Alert>}
        <Button disabled={pending} onClick={() => startTransition(async () => setEnrollment(await startTotpEnrollment()))}>
          {pending ? "Préparation…" : "Activer la double authentification"}
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-6" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <input type="hidden" name="factorId" value={enrollment.factorId} />
      <ol className="space-y-5 text-sm text-ink">
        <li>
          <p className="font-medium">1. Scannez ce QR code avec votre application d&apos;authentification</p>
          <p className="mt-0.5 text-muted">Google Authenticator, Microsoft Authenticator, 2FAS ou équivalent.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG généré par Supabase */}
          <img src={enrollment.qrCode} alt="QR code d'activation" className="mt-3 h-44 w-44 rounded-lg border border-line bg-white p-2 dark:border-transparent" />
          <details className="mt-2 text-muted">
            <summary className="cursor-pointer hover:text-ink">Impossible de scanner ? Saisir la clé à la main</summary>
            <code className="mt-2 block break-all rounded-lg bg-surface px-3 py-2 text-[13px] text-ink">{enrollment.secret}</code>
          </details>
        </li>
        <li>
          <p className="mb-2 font-medium">2. Saisissez le code affiché par l&apos;application</p>
          <CodeField error={state.errors?.code} />
        </li>
      </ol>
      <Button type="submit" disabled={confirming}>
        {confirming ? "Vérification…" : "Confirmer l'activation"}
      </Button>
    </form>
  );
}

export function DisableMfa() {
  const [state, action, pending] = useActionState(disableTotp, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <p className="text-sm text-muted">Pour la désactiver, saisissez le code actuel de votre application.</p>
      <CodeField error={state.errors?.code} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Désactivation…" : "Désactiver la double authentification"}
      </Button>
    </form>
  );
}
