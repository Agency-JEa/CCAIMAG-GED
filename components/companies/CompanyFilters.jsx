"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { selectClasses } from "@/components/ui/Field";

// Filtres de la liste : appliqués à la frappe (recherche) ou au choix (listes), sans bouton.
// L'adresse de la page porte les filtres : une recherche se partage et survit au rechargement.
export function CompanyFilters({ sectors, provinces, categories }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef(null);

  function apply(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const active = ["q", "statut", "secteur", "province", "categorie"].some((k) => params.get(k));

  const select = (key, label, options, disabled = false) => (
    <select
      aria-label={label}
      value={params.get(key) ?? ""}
      disabled={disabled}
      title={disabled ? "Choisissez d'abord une section" : undefined}
      // Changer de section retire la catégorie, qui lui est propre.
      onChange={(e) => apply({ [key]: e.target.value, ...(key === "secteur" && { categorie: "" }) })}
      className={`${selectClasses} w-full md:w-auto md:min-w-44 md:max-w-64 disabled:opacity-60`}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.code} value={o.code}>
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="mb-5 space-y-2" aria-busy={pending}>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            clearTimeout(timer.current);
            const value = e.target.value;
            timer.current = setTimeout(() => apply({ q: value.trim() }), 300);
          }}
          placeholder="Nom, numéro consulaire, NIF, représentant, ville…"
          aria-label="Rechercher une entreprise"
          className="h-10 w-full rounded-lg border border-line bg-panel pl-9 pr-3 text-base text-ink placeholder:text-muted/70 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:text-sm"
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
        {select("statut", "Tous les statuts", [
          { code: "active", label: "Actives" },
          { code: "suspended", label: "Suspendues" },
          { code: "struck_off", label: "Radiées" },
        ])}
        {select("secteur", "Toutes les sections", sectors)}
        {select("categorie", "Toutes les catégories", categories.filter((c) => c.sector_code === params.get("secteur")), !params.get("secteur"))}
        {select("province", "Toutes les provinces", provinces)}
        {active && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              startTransition(() => router.replace(pathname, { scroll: false }));
            }}
            className="h-10 rounded-lg px-3 text-sm text-muted hover:bg-surface hover:text-ink"
          >
            Effacer
          </button>
        )}
      </div>
    </div>
  );
}
