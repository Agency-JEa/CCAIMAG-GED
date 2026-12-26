"use client";

import { Button } from "@/components/ui/Button";

export function PrintButton() {
  return (
    <div className="mx-auto mb-4 flex max-w-[210mm] justify-end print:hidden">
      <Button onClick={() => window.print()}>Imprimer</Button>
    </div>
  );
}
