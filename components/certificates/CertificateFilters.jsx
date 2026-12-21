"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { inputClasses, selectClasses } from "@/components/ui/Field";
import { CERTIFICATE_STATES } from "@/lib/validation/certificates";

// Filtres des demandes de certificat, gardés dans l'adresse.
export function CertificateFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  return (
    <div className="mb-4 flex flex-col gap-2 md:flex-row" aria-busy={pending}>
      <div className="relative flex-1">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          aria-label="Rechercher"
          placeholder="Numéro, entreprise, numéro consulaire, destination…"
          value={q}
          onChange={(e) => {
            const value = e.target.value;
            setQ(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply({ q: value.trim() }), 350);
          }}
          className={`${inputClasses} pl-9`}
        />
      </div>
      <select aria-label="Avancement" value={params.get("etat") ?? ""} onChange={(e) => apply({ etat: e.target.value })} className={`${selectClasses} md:w-44`}>
        <option value="">Toutes</option>
        {Object.entries(CERTIFICATE_STATES).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}
