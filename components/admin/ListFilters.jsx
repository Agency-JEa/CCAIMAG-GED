"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { inputClasses, selectClasses } from "@/components/ui/Field";

// Filtres de liste gardés dans l'adresse : recherche (au fil de la frappe) et listes ou dates.
// fields : [{ name, label, type: "select" | "date", options: [[valeur, libellé]], all, className }]
export function ListFilters({ placeholder = "Rechercher…", fields = [], search = true }) {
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
      {search && (
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Rechercher"
            placeholder={placeholder}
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
      )}
      {fields.map((f) =>
        f.type === "date" ? (
          <input
            key={f.name}
            type="date"
            aria-label={f.label}
            title={f.label}
            value={params.get(f.name) ?? ""}
            onChange={(e) => apply({ [f.name]: e.target.value })}
            className={`${inputClasses} md:w-40 ${f.className ?? ""}`}
          />
        ) : (
          <select
            key={f.name}
            aria-label={f.label}
            title={f.label}
            value={params.get(f.name) ?? ""}
            onChange={(e) => apply({ [f.name]: e.target.value })}
            className={`${selectClasses} ${f.className ?? "md:w-48"}`}
          >
            <option value="">{f.all ?? "Tous"}</option>
            {f.options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        ),
      )}
    </div>
  );
}
