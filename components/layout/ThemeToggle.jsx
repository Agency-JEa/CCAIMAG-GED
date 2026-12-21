"use client";

import { useTheme } from "@/lib/theme/useTheme";
import { Icon } from "./Icon";

/** Bouton jour / nuit : bascule directement vers l'autre mode. */
export function ThemeToggle({ className = "", tone = "neutral" }) {
  const { resolved, setPreference } = useTheme();
  const dark = resolved === "dark";
  const label = dark ? "Passer en mode clair" : "Passer en mode sombre";
  const toneClass =
    tone === "brand"
      ? "text-white hover:bg-white/15 focus-visible:outline-white"
      : "text-muted hover:bg-surface hover:text-ink";
  return (
    <button
      type="button"
      onClick={() => setPreference(dark ? "light" : "dark")}
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${toneClass} ${className}`}
    >
      {/* Avant hydratation, on ne connaît pas le thème : les deux icônes, une seule visible par CSS. */}
      <Icon name="moon" className="h-[18px] w-[18px] dark:hidden" />
      <Icon name="sun" className="hidden h-[18px] w-[18px] dark:block" />
    </button>
  );
}

const OPTIONS = [
  { value: "light", label: "Clair", icon: "sun", hint: "Toujours en mode clair" },
  { value: "dark", label: "Sombre", icon: "moon", hint: "Toujours en mode sombre" },
  { value: "system", label: "Auto", icon: "monitor", hint: "Suit le réglage clair ou sombre de l'appareil" },
];

/** Choix complet (menu du compte) : clair, sombre ou selon l'appareil. */
export function ThemeChoice() {
  const { preference, setPreference } = useTheme();
  return (
    <div role="radiogroup" aria-label="Apparence" className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
      {OPTIONS.map((o) => {
        const active = preference === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(o.value)}
            title={o.hint}
            className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-xs transition-colors ${
              active ? "bg-panel font-medium text-ink shadow-[var(--shadow-pill)]" : "text-muted hover:text-ink"
            }`}
          >
            <Icon name={o.icon} className="h-3.5 w-3.5" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
