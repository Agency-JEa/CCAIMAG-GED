"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/lib/services/auth";
import { Icon } from "./Icon";
import { ThemeChoice } from "./ThemeToggle";

export function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const initials = (user.name || user.email)
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Mon compte, apparence et déconnexion"
        aria-label={`Menu du compte de ${user.name || user.email}`}
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 transition-colors hover:bg-white/15 focus-visible:outline-white"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-xs font-semibold text-brand-800 ring-1 ring-white/40 dark:bg-brand-900 dark:text-brand-50">{initials}</span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-sm font-semibold text-white">{user.name || user.email}</span>
          <span className="block text-xs text-white/90">{user.subtitle}</span>
        </span>
        <Icon name="chevron" className="hidden h-4 w-4 text-white/90 md:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-panel p-1 shadow-[var(--shadow-panel)]">
          <div className="mb-1 border-b border-line px-3 py-2.5 md:hidden">
            <p className="text-sm font-medium text-ink">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link role="menuitem" href="/mon-compte" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface">
            <Icon name="user" className="h-4 w-4 text-muted" />
            Mon compte
          </Link>
          <div className="my-1 border-y border-line px-2 py-2.5">
            <p className="mb-1.5 px-1 text-xs text-muted">Apparence</p>
            <ThemeChoice />
          </div>
          <form action={signOut}>
            <button role="menuitem" type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-surface">
              <Icon name="logout" className="h-4 w-4 text-muted" />
              Se déconnecter
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
