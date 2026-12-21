import Image from "next/image";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { isDemoMode } from "@/lib/demo";

export default function AuthLayout({ children }) {
  const demo = isDemoMode();
  return (
    <div className="min-h-screen bg-panel lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Panneau visuel (desktop) : remplacez public/marque/illustration-connexion.jpg par une photo officielle si besoin. */}
      <aside className="hidden p-4 pr-0 lg:flex" aria-hidden="true">
        <div className="relative flex w-full flex-col justify-between overflow-hidden rounded-3xl bg-brand-900 p-10 text-white shadow-[var(--shadow-panel)]">
          <Image
            src="/marque/illustration-connexion.jpg"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 52vw, 0px"
            className="object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b2a08]/95 via-[#0b2a08]/35 to-[#0b2a08]/15" />

          <p className="relative z-10 text-xs font-medium tracking-wide text-white/90">
            CCAIMAG · Gabon
          </p>

          <div className="relative z-10 max-w-md space-y-4">
            <h2 className="text-2xl font-semibold leading-tight tracking-tight text-white xl:text-3xl">
              Gestion documentaire et courrier officiel
            </h2>
            <p className="text-sm leading-relaxed text-white/90 xl:text-[15px]">
              Centralisez les documents, suivez les circuits de validation et préservez les archives de la Chambre dans
              un espace sécurisé et lisible.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs font-medium text-white/95">
              <span className="rounded-lg bg-white/15 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur-sm">
                Traçabilité complète
              </span>
              <span className="rounded-lg bg-white/15 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur-sm">
                Accès par habilitation
              </span>
              <span className="rounded-lg bg-white/15 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur-sm">
                Archives pérennes
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Panneau du formulaire */}
      <main className="relative flex min-h-screen flex-col px-6 py-6 sm:px-10 lg:px-12">
        <div className="flex justify-end">
          <ThemeToggle />
        </div>

        <div className="flex flex-1 items-center justify-center py-6">
          <div className={`w-full ${demo ? "max-w-[580px]" : "max-w-[400px]"}`}>
            <Image
              src="/marque/logo-ccaimag.png"
              alt="Chambre de Commerce, d'Agriculture, d'Industrie, des Mines et de l'Artisanat du Gabon"
              width={640}
              height={323}
              priority
              className="mx-auto mb-8 h-auto w-52 sm:w-56 dark:rounded-xl dark:bg-white dark:px-4 dark:py-3"
            />
            {children}
          </div>
        </div>

        <p className="mx-auto max-w-[460px] pt-4 text-center text-xs leading-relaxed text-muted">
          {demo ? (
            <>Version de démonstration : entreprises, courriers et documents sont fictifs.</>
          ) : (
            <>
              Accès réservé aux agents de la Chambre de Commerce, d&apos;Agriculture, d&apos;Industrie, des Mines et de
              l&apos;Artisanat du Gabon.
            </>
          )}
        </p>
      </main>
    </div>
  );
}
