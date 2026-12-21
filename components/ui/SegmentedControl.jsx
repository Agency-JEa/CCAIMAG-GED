"use client";

import { Icon } from "@/components/layout/Icon";

// Bascule de vue (liste / grille…), style « pastille » des références.
export function SegmentedControl({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex items-center gap-1 rounded-lg bg-surface p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            title={o.hint}
            className={`flex h-8 items-center gap-2 rounded-md px-3 text-sm transition-colors ${
              active ? "bg-panel font-medium text-ink shadow-[var(--shadow-pill)]" : "text-muted hover:text-ink"
            }`}
          >
            {o.icon && <Icon name={o.icon} className="h-4 w-4" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
