"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses } from "@/components/ui/Field";
import { enterDemoCode } from "@/lib/services/demo";

// Code d'accès à la démonstration (facultatif, défini par DEMO_CODE_ACCES).
export function DemoCodeForm() {
  const [state, action, pending] = useActionState(enterDemoCode, {});
  return (
    <form action={action} className="space-y-3" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <Field id="code" label="Code d'accès à la démonstration">
        {(a11y) => <input {...a11y} name="code" type="password" autoComplete="off" required className={inputClasses} />}
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Vérification…" : "Accéder aux comptes de démonstration"}
      </Button>
    </form>
  );
}
