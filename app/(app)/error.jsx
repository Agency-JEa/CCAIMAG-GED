"use client";

import { Button } from "@/components/ui/Button";

export default function AppError({ reset }) {
  return (
    <div className="rounded-lg border border-line bg-panel px-6 py-12 text-center">
      <p className="text-base font-medium text-ink">Une erreur est survenue</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">
        L&apos;opération n&apos;a pas pu aboutir. Réessayez ; si le problème persiste, signalez-le à l&apos;administrateur
        avec l&apos;heure à laquelle il s&apos;est produit.
      </p>
      <Button variant="secondary" className="mt-5" onClick={() => reset()}>
        Réessayer
      </Button>
    </div>
  );
}
