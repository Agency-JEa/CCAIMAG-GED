"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { sendNextBatch } from "@/lib/services/messages";

// Envoie les lots l'un après l'autre. Page fermée en route : l'envoi reprend à la réouverture.
export function MailingProgress({ id, total, pending }) {
  const router = useRouter();
  const [left, setLeft] = useState(pending);
  const [error, setError] = useState(null);
  const started = useRef(false);

  const run = useCallback(async () => {
    for (;;) {
      let r;
      try {
        r = await sendNextBatch(id);
      } catch {
        r = { message: "Connexion interrompue." };
      }
      if (r.message) return setError(r.message);
      if (r.done) return router.refresh();
      setLeft((n) => Math.max(0, n - r.processed));
    }
  }, [id, router]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
  }, [run]);

  if (error) {
    return (
      <Alert tone="danger" title={error}>
        <Button variant="secondary" size="sm" onClick={() => { setError(null); run(); }}>
          Reprendre l&apos;envoi
        </Button>
      </Alert>
    );
  }
  const done = total - left;
  return (
    <div className="rounded-xl border border-line bg-panel p-5" role="status">
      <p className="text-sm text-ink">Envoi en cours : {done} sur {total}. Gardez cette page ouverte.</p>
      <progress value={done} max={total} className="mt-3 h-2 w-full accent-brand-600" />
    </div>
  );
}
