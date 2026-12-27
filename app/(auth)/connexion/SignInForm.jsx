"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/lib/services/auth";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function SignInForm({ next }) {
  const [state, action, pending] = useActionState(signIn, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <input type="hidden" name="suite" value={next} />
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
            defaultValue={state.email}
            className={`${inputClasses} h-11`}
          />
        )}
      </Field>
      <Field id="password" label="Mot de passe" error={state.errors?.password}>
        {(a11y) => (
          <PasswordInput
            {...a11y}
            name="password"
            autoComplete="current-password"
            required
            className={`${inputClasses} h-11`}
          />
        )}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Connexion…" : "Se connecter"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/mot-de-passe-oublie" className="font-medium text-brand-700 hover:underline">
          Mot de passe oublié ?
        </Link>
      </p>
    </form>
  );
}
