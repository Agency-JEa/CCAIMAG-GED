"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { DemoBanner } from "@/components/demo/DemoBanner";
import { EXTRA_PAGES, NAVIGATION } from "@/lib/navigation";
import { Icon } from "./Icon";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu } from "./UserMenu";

function findPage(pathname) {
  return [...EXTRA_PAGES, ...NAVIGATION].find((p) => pathname === p.href || pathname.startsWith(`${p.href}/`));
}

function Brand({ collapsed }) {
  return (
    <Link href="/tableau-de-bord" className="flex min-w-0 items-center gap-2.5" title="CCAIMAG, accueil" aria-label="CCAIMAG, accueil">
      <Image src="/marque/symbole-ccaimag.png" alt="" width={36} height={36} priority className="h-9 w-9 shrink-0 dark:rounded-lg dark:bg-white dark:p-0.5" />
      {!collapsed && (
        <span className="min-w-0 leading-tight">
          <span className="block text-[15px] font-semibold text-ink">CCAIMAG</span>
          <span className="block truncate text-[11px] text-muted">Gestion documentaire</span>
        </span>
      )}
    </Link>
  );
}

function NavList({ groups, pathname, collapsed }) {
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto pb-6" aria-label="Navigation principale">
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed && <p className="mb-1.5 px-3 text-[13px] text-muted">{group.label}</p>}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-9 items-center gap-3 rounded-lg text-[14px] transition-colors ${
                      collapsed ? "justify-center px-0" : "px-3"
                    } ${
                      active
                        ? "relative bg-panel font-medium text-ink shadow-[var(--shadow-pill)] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand-500"
                        : "text-ink/75 hover:bg-panel/60 hover:text-ink"
                    }`}
                  >
                    <Icon name={item.icon} className={`h-[18px] w-[18px] shrink-0 ${active ? "text-brand-600" : "text-muted"}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

// Cadre de l'application, sur le modèle des références : barre latérale claire posée sur un
// fond gris, contenu dans un grand panneau blanc arrondi, fil d'Ariane en tête du panneau.
// Ne reçoit que des données déjà filtrées par le serveur.
export function AppFrame({ navigation, user, initialCollapsed, demo = false, searchCompanies = false, children }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // Le tiroir mobile n'est ouvert que pour la page où on l'a ouvert.
  const [drawerOn, setDrawerOn] = useState(null);
  const drawerOpen = drawerOn === pathname;
  const page = findPage(pathname);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `ccaimag_sidebar=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div className="min-h-screen bg-canvas lg:flex lg:gap-3 lg:p-3">
      {/* Barre latérale (desktop) */}
      <aside
        className={`hidden shrink-0 flex-col lg:sticky lg:top-3 lg:flex lg:h-[calc(100vh-1.5rem)] ${
          collapsed ? "w-[60px]" : "w-64"
        } transition-[width] duration-200`}
      >
        <div className={`flex items-center ${collapsed ? "h-auto flex-col gap-3 pt-3" : "h-14 justify-between px-3"}`}>
          <Brand collapsed={collapsed} />
          <button
            type="button"
            onClick={toggleCollapsed}
            className="rounded-md p-1.5 text-muted hover:bg-panel/70 hover:text-ink"
            title={collapsed ? "Déplier le menu" : "Replier le menu"} aria-label={collapsed ? "Déplier le menu" : "Replier le menu"}
            aria-expanded={!collapsed}
          >
            <Icon name="sidebar" className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="mt-4 flex min-h-0 flex-1 flex-col px-1">
          <NavList groups={navigation} pathname={pathname} collapsed={collapsed} />
        </div>
      </aside>

      {/* Tiroir (mobile et tablette) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-ink/30" onClick={() => setDrawerOn(null)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-canvas px-3 shadow-xl">
            <div className="flex h-16 items-center justify-between px-1">
              <Brand />
              <button type="button" onClick={() => setDrawerOn(null)} className="rounded-md p-1.5 text-muted hover:bg-panel" title="Fermer le menu" aria-label="Fermer le menu">
                <Icon name="close" />
              </button>
            </div>
            <div className="mt-2 flex min-h-0 flex-1 flex-col">
              <NavList groups={navigation} pathname={pathname} collapsed={false} />
            </div>
          </aside>
        </div>
      )}

      {/* Panneau principal */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col bg-panel lg:min-h-0 lg:rounded-2xl lg:border lg:border-line lg:shadow-[var(--shadow-panel)]">
        {demo && <DemoBanner />}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-brand-900/40 bg-brand-800 px-4 text-white sm:px-6 lg:top-3 lg:rounded-t-2xl dark:border-brand-300/60 dark:bg-brand-200">
          <button type="button" onClick={() => setDrawerOn(pathname)} className="-ml-1 rounded-md p-1.5 text-white transition-colors hover:bg-white/15 focus-visible:outline-white lg:hidden" title="Ouvrir le menu" aria-label="Ouvrir le menu">
            <Icon name="menu" />
          </button>

          <nav aria-label="Fil d'Ariane" className="min-w-0 flex-1">
            <ol className="flex items-center gap-2 text-sm">
              {page ? (
                <>
                  <li className="hidden items-center gap-2 whitespace-nowrap text-white/90 xl:flex">
                    <Icon name={page.icon ?? "user"} className="h-4 w-4" />
                    {page.group}
                  </li>
                  <li aria-hidden="true" className="hidden text-white/70 xl:block">
                    •
                  </li>
                  <li className="truncate font-semibold text-white">{page.label}</li>
                </>
              ) : (
                <li className="font-semibold text-white">CCAIMAG</li>
              )}
            </ol>
          </nav>

          <form action={searchCompanies ? "/entreprises" : "/documents"} role="search" className="relative hidden w-64 md:block xl:w-80">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-800 dark:text-brand-700" />
            <input
              type="search"
              name="q"
              placeholder={searchCompanies ? "Rechercher une entreprise" : "Rechercher un document"}
              aria-label={searchCompanies ? "Rechercher une entreprise" : "Rechercher dans les documents (titre, numéro, contenu du fichier)"}
              title={searchCompanies ? "Nom, numéro consulaire, NIF, mandataire, ville" : "Titre, numéro d'enregistrement, expéditeur ou texte du fichier"}
              className="h-9 w-full rounded-lg border border-white/80 bg-white pl-9 pr-3 text-sm text-ink placeholder:text-muted shadow-xs transition-colors focus:border-white focus:outline-none focus:ring-2 focus:ring-white/60 dark:border-brand-300 dark:bg-panel dark:focus:ring-brand-400"
            />
          </form>

          <div className="flex items-center gap-1">
            <ThemeToggle tone="brand" />
            <NotificationBell userId={user.id} initialUnread={user.unread ?? 0} />
            <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-white/30 sm:block" />
            <UserMenu user={user} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
