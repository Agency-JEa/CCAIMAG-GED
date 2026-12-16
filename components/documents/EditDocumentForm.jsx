"use client";

import Link from "next/link";
import { useActionState } from "react";
import { MetadataFields } from "@/components/documents/MetadataFields";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";

export function EditDocumentForm({ action, refs, clearance, departments, values, company, canLinkCompany, cancelHref }) {
  const [state, formAction, pending] = useActionState(action, { values });
  const current = state.values ?? values;
  return (
    <form action={formAction} key={JSON.stringify(state.values)} className="rounded-xl border border-line bg-panel p-5">
      <MetadataFields
        tree={refs.tree}
        types={refs.types}
        levels={refs.levels}
        departments={departments}
        clearance={clearance}
        values={current}
        errors={state.errors ?? {}}
        company={company}
        canLinkCompany={canLinkCompany}
      />
      {state.message && (
        <div className="mt-5">
          <Alert tone="danger">{state.message}</Alert>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2 border-t border-line pt-5">
        <Link href={cancelHref} className={buttonClasses({ variant: "ghost" })}>
          Annuler
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer les modifications"}
        </Button>
      </div>
    </form>
  );
}
