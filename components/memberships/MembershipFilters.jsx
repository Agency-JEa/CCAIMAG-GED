"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { selectClasses } from "@/components/ui/Field";

const STATES = [
  ["draft", "En préparation"],
  ["unpaid", "À payer"],
  ["pieces", "Pièces manquantes"],
  ["paid", "Payés"],
  ["cancelled", "Abandonnés"],
];

export function MembershipFilters({ withState }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(key, value) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    next.delete("enregistre");
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  return (
    <div className="mb-5 flex flex-col gap-2 sm:flex-row" aria-busy={pending}>
      <div className="relative flex-1">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply("q", v.trim()), 300);
          }}
          placeholder={withState ? "Nom de l'entreprise ou numéro de dossier" : "Nom, numéro consulaire, NIF…"}
          aria-label="Rechercher"
          className="h-10 w-full rounded-lg border border-line bg-panel pl-9 pr-3 text-base text-ink placeholder:text-muted/70 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:text-sm"
        />
      </div>
      {withState && (
        <select aria-label="État du dossier" value={params.get("etat") ?? ""} onChange={(e) => apply("etat", e.target.value)} className={`${selectClasses} sm:w-52`}>
          <option value="">Tous les dossiers</option>
          {STATES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
