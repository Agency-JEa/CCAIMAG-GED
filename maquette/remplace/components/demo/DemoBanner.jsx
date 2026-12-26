"use client";

import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { resetDemoData } from "@/lib/services/demo";

export function DemoBanner() {
  const [open, setOpen] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    const warn = () => setUnsaved(true);
    window.addEventListener("maquette-non-enregistre", warn);
    return () => window.removeEventListener("maquette-non-enregistre", warn);
  }, []);

  return (
    <div className="flex items-center gap-3 border-b border-warning-line bg-warning-soft px-4 py-1.5 text-[13px] text-warning sm:px-6 lg:rounded-t-2xl">
      <Icon name="alert" className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1 truncate" role="status">
        <span className="font-medium">Maquette</span>
        <span className={unsaved ? "" : "hidden sm:inline"}>
          {unsaved ? " · ce navigateur refuse de garder les données : elles seront perdues au prochain chargement." : " · données fictives, gardées dans ce navigateur seulement."}
        </span>
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium hover:bg-warning/10"
        title="Revenir aux données de départ"
      >
        <Icon name="undo" className="h-4 w-4" />
        <span className="hidden sm:inline">Réinitialiser</span>
      </button>
      <Dialog
        open={open}
        onClose={() => !pending && setOpen(false)}
        title="Réinitialiser la maquette ?"
        description="Tout ce qui a été ajouté ou modifié dans ce navigateur est effacé. Les données fictives de départ reviennent."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
            Annuler
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                await resetDemoData();
                setOpen(false);
              })
            }
          >
            {pending ? "Réinitialisation…" : "Réinitialiser"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
