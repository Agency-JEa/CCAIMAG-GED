"use client";

import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/Alert";
import { signInAsDemo } from "@/lib/services/demo";

function initials(name) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

// Connexion en un clic à un compte de démonstration : un profil, un clic.
export function DemoAccounts({ accounts }) {
  const [pending, start] = useTransition();
  const [chosen, setChosen] = useState(null);
  const [message, setMessage] = useState(null);

  function signIn(email) {
    setChosen(email);
    setMessage(null);
    start(async () => {
      const result = await signInAsDemo(email);
      if (result?.message) {
        setMessage(result.message);
        setChosen(null);
      }
    });
  }

  return (
    <div>
      {message && (
        <div className="mb-4">
          <Alert tone="danger">{message}</Alert>
        </div>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {accounts.map((a) => (
          <li key={a.email}>
            <button
              type="button"
              onClick={() => signIn(a.email)}
              disabled={pending}
              title={`Se connecter en tant que ${a.nom} (${a.profil})`}
              className="flex h-full w-full items-start gap-3 rounded-xl border border-line bg-panel p-3 text-left transition-colors hover:border-brand-300 hover:bg-surface disabled:cursor-wait disabled:opacity-60"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-700">
                {initials(a.nom)}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink">{chosen === a.email ? "Connexion…" : a.profil}</span>
                <span className="block text-[13px] text-muted">{a.nom}</span>
                <span className="mt-1 block text-xs leading-snug text-muted">{a.montre}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
