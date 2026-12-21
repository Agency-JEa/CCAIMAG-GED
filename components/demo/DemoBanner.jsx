"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { resetDemoData } from "@/lib/services/demo";

// Bandeau de la démonstration : rappelle que les données sont fictives et permet de les remettre
// à leur état d'origine avant une présentation.
export function DemoBanner() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(null);
  const [pending, start] = useTransition();

  function reset() {
    setMessage(null);
    start(async () => {
      const result = await resetDemoData();
      if (result?.message) setMessage(result.message);
    });
  }

  return (
    <div className="flex items-center gap-3 border-b border-warning-line bg-warning-soft px-4 py-1.5 text-[13px] text-warning sm:px-6 lg:rounded-t-2xl">
      <Icon name="alert" className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 truncate">
        <span className="font-medium">Démonstration</span>
        <span className="hidden sm:inline"> · toutes les données sont fictives et reviennent à leur état d&apos;origine chaque nuit.</span>
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium hover:bg-warning/10"
        title="Remettre les données de démonstration à leur état d'origine"
      >
        <Icon name="undo" className="h-4 w-4" />
        <span className="hidden sm:inline">Réinitialiser</span>
      </button>

      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title="Réinitialiser la démonstration ?"
        description="Tout ce qui a été créé ou modifié pendant la présentation est effacé : courriers, documents, certificats, entreprises, comptes ajoutés. Les données fictives d'origine reviennent, datées d'aujourd'hui."
      >
        {message && (
          <div className="mb-4">
            <Alert tone="danger">{message}</Alert>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
            Annuler
          </Button>
          <Button onClick={reset} disabled={pending}>
            {pending ? "Réinitialisation… (une minute environ)" : "Réinitialiser"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
