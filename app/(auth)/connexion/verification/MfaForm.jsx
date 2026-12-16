"use client";

import { useActionState } from "react";
import { signOut, verifyMfa } from "@/lib/services/auth";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";

export function MfaForm({ next }) {
  const [state, action, pending] = useActionState(verifyMfa, {});

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4" noValidate>
        {state.message && <Alert tone="danger">{state.message}</Alert>}
        <input type="hidden" name="suite" value={next} />
        <Field id="code" label="Code à 6 chiffres" error={state.errors?.code}>
          {(a11y) => (
            <input
              {...a11y}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              required
              autoFocus
              className={`${inputClasses} text-center text-lg tracking-[0.4em] tabular-nums`}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Vérification…" : "Valider"}
        </Button>
      </form>
      <form action={signOut} className="text-center">
        <button type="submit" className="text-sm text-muted hover:text-ink hover:underline">
          Utiliser un autre compte
        </button>
      </form>
    </div>
  );
}
