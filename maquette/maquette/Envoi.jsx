"use client";

import Link from "@/remplace/next/link";
import { useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";

/** Ce que l'agent verrait dans WhatsApp ou sa messagerie. Rien ne part. */
export function Envoi({ message }) {
  const [sent, setSent] = useState(false);
  const whatsapp = message.channel === "whatsapp";
  return (
    <main className="flex min-h-screen items-start justify-center bg-canvas p-4 sm:items-center">
      <section className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-panel shadow-[var(--shadow-panel)]">
        <header className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Icon name="send" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold text-ink">{message.company?.legal_name}</h1>
            <p className="truncate text-sm text-muted">{whatsapp ? `WhatsApp, +${message.recipient}` : message.recipient}</p>
          </div>
        </header>
        <div className="space-y-4 p-5">
          {!whatsapp && message.subject && <p className="text-sm font-semibold text-ink">{message.subject}</p>}
          <p className={`text-sm whitespace-pre-line text-ink ${whatsapp ? "ml-6 rounded-2xl rounded-tr-sm bg-brand-50 px-4 py-3" : ""}`}>{message.body}</p>
          {sent ? (
            <Alert tone="success" title="Message envoyé (simulation)">Rien n&apos;est parti : dans la vraie plateforme, l&apos;entreprise le recevrait maintenant.</Alert>
          ) : (
            <Button className="w-full" onClick={() => setSent(true)}>
              Envoyer
            </Button>
          )}
          <Link href="/messages" className={buttonClasses({ variant: sent ? "primary" : "ghost", className: "w-full" })}>
            Voir les messages
          </Link>
        </div>
      </section>
    </main>
  );
}
