"use client";

import { useActionState } from "react";
import { updatePassword } from "@/lib/services/auth";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <Field id="password" label="Nouveau mot de passe" error={state.errors?.password}>
        {(a11y) => (
          <PasswordInput {...a11y} name="password" autoComplete="new-password" required autoFocus className={inputClasses} />
        )}
      </Field>
      <Field id="confirm" label="Confirmer le mot de passe" error={state.errors?.confirm}>
        {(a11y) => <PasswordInput {...a11y} name="confirm" autoComplete="new-password" required className={inputClasses} />}
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Enregistrement…" : "Enregistrer et continuer"}
      </Button>
    </form>
  );
}
