"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/lib/services/auth";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});

  if (state.sent) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Demande enregistrée">
          Si cette adresse correspond à un compte actif, un e-mail vient d&apos;être envoyé. Pensez à vérifier les
          courriers indésirables.
        </Alert>
        <Link href="/connexion" className="block text-center text-sm text-brand-700 hover:underline">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <Field id="email" label="Adresse e-mail" error={state.errors?.email}>
        {(a11y) => (
          <input
            {...a11y}
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            autoFocus
            className={inputClasses}
          />
        )}
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Envoi…" : "Recevoir le lien"}
      </Button>
      <Link href="/connexion" className="block text-center text-sm text-brand-700 hover:underline">
        Retour à la connexion
      </Link>
    </form>
  );
}
