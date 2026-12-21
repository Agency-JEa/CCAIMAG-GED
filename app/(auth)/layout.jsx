import Image from "next/image";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { isDemoMode } from "@/lib/demo";

export default function AuthLayout({ children }) {
  const demo = isDemoMode();
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <ThemeToggle className="absolute right-4 top-4" />
      <div className={`w-full ${demo ? "max-w-[720px]" : "max-w-[400px]"} rounded-2xl border border-line bg-panel p-7 shadow-[var(--shadow-panel)] sm:p-9`}>
        <Image
          src="/marque/logo-ccaimag.png"
          alt="Chambre de Commerce, d'Agriculture, d'Industrie, des Mines et de l'Artisanat du Gabon"
          width={640}
          height={323}
          priority
          className="mx-auto mb-7 h-auto w-56 dark:rounded-xl dark:bg-white dark:px-4 dark:py-3"
        />
        {children}
      </div>
      <p className="mt-6 max-w-[400px] text-center text-xs text-muted">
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
  );
}
