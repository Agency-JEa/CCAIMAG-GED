"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { inputClasses, selectClasses } from "@/components/ui/Field";
import { DOCUMENT_STATUSES, SORTS } from "@/lib/validation/documents";

// Recherche multicritère. Les filtres vivent dans l'adresse : une recherche se partage,
// se met en favori et survit au rechargement. Les critères avancés restent repliés tant
// qu'aucun n'est utilisé.

const ADVANCED = ["service", "statut", "niveau", "motcle", "emetteur", "destinataire", "du", "au"];

export function DocumentFilters({ types, departments, levels }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(ADVANCED.some((k) => params.get(k)));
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

  const debounced = (key) => (e) => {
    const value = e.target.value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({ [key]: value.trim() }), 350);
  };

  const select = (key, label, options, className = "") => (
    <select aria-label={label} value={params.get(key) ?? ""} onChange={(e) => apply({ [key]: e.target.value })} className={`${selectClasses} ${className}`}>
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  const activeCount = ADVANCED.filter((k) => params.get(k)).length;
  const anyActive = ["q", "type", "categorie", ...ADVANCED].some((k) => params.get(k));

  return (
    <div className="mb-4 space-y-2" aria-busy={pending}>
      <div className="flex flex-col gap-2 md:flex-row">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              debounced("q")(e);
            }}
            placeholder="Numéro, intitulé, objet, émetteur, entreprise, numéro consulaire…"
            aria-label="Rechercher un document"
            className={`${inputClasses} pl-9`}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex">
          {select(
            "type",
            "Tous les types",
            types.map((t) => ({ value: t.code, label: t.label })),
            "md:w-48",
          )}
          {select(
            "tri",
            "Tri par défaut",
            Object.entries(SORTS)
              .filter(([k]) => k !== "registered_desc")
              .map(([value, label]) => ({ value, label })),
            "md:w-52",
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title={open ? "Masquer les critères de recherche" : "Plus de critères : service, statut, confidentialité, période…"}
          className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm text-ink hover:bg-surface"
        >
          <Icon name="filter" className="h-4 w-4" />
          Critères
          {activeCount > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-on-accent">{activeCount}</span>}
        </button>
      </div>

      {open && (
        <div className="grid gap-2 rounded-xl border border-line bg-surface/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
          {select(
            "service",
            "Tous les services",
            departments.map((d) => ({ value: d.code, label: d.name })),
          )}
          {select(
            "statut",
            "Tous les statuts",
            Object.entries(DOCUMENT_STATUSES)
              .filter(([k]) => !["draft", "cancelled"].includes(k))
              .map(([value, s]) => ({ value, label: s.label })),
          )}
          {select(
            "niveau",
            "Toute confidentialité",
            levels.map((l) => ({ value: String(l.rank), label: l.label })),
          )}
          <input
            aria-label="Mot-clé"
            placeholder="Mot-clé exact"
            defaultValue={params.get("motcle") ?? ""}
            onChange={debounced("motcle")}
            className={inputClasses}
          />
          <input aria-label="Émetteur" placeholder="Émetteur" defaultValue={params.get("emetteur") ?? ""} onChange={debounced("emetteur")} className={inputClasses} />
          <input
            aria-label="Destinataire"
            placeholder="Destinataire"
            defaultValue={params.get("destinataire") ?? ""}
            onChange={debounced("destinataire")}
            className={inputClasses}
          />
          <label className="flex items-center gap-2 text-sm text-muted">
            <span className="w-8 shrink-0">Du</span>
            <input type="date" defaultValue={params.get("du") ?? ""} onChange={(e) => apply({ du: e.target.value })} className={inputClasses} />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted">
            <span className="w-8 shrink-0">au</span>
            <input type="date" defaultValue={params.get("au") ?? ""} onChange={(e) => apply({ au: e.target.value })} className={inputClasses} />
          </label>
        </div>
      )}

      {anyActive && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            const keep = new URLSearchParams();
            if (params.get("entreprise")) keep.set("entreprise", params.get("entreprise"));
            startTransition(() => router.replace(`${pathname}${keep.size ? `?${keep}` : ""}`, { scroll: false }));
          }}
          className="text-sm text-muted hover:text-ink"
        >
          Effacer la recherche et les filtres
        </button>
      )}
    </div>
  );
}
