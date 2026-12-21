"use client";

import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

// Bouton qui lance une action serveur, avec confirmation facultative et message d'erreur.
// action : () => Promise<{ ok } | { message }>
export function ActionButton({ action, children, confirm, confirmLabel = "Confirmer", tone = "primary", variant = "secondary", size = "sm", title, className, onDone }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      setError(null);
      const res = await action();
      if (res?.ok) {
        setOpen(false);
        onDone?.(res);
      } else setError(res?.message ?? "L'opération a échoué. Réessayez.");
    });

  return (
    <>
      <Button variant={variant} size={size} title={title} aria-label={title} className={className} disabled={pending} onClick={() => (confirm ? setOpen(true) : run())}>
        {children}
      </Button>
      {error && !open && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
      {confirm && (
        <Dialog open={open} onClose={() => setOpen(false)} title={confirm.title} description={confirm.text}>
          {error && (
            <div className="mb-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button variant={tone === "danger" ? "danger" : "primary"} disabled={pending} onClick={run}>
              {pending ? "Un instant…" : confirmLabel}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
