import Image from "next/image";
import { signOut } from "@/lib/services/auth";
import { Button } from "@/components/ui/Button";

export const metadata = { title: "Compte désactivé" };

export default function DisabledAccountPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-line bg-panel p-8 text-center shadow-[var(--shadow-panel)]">
        <Image src="/marque/logo-ccaimag.png" alt="CCAIMAG" width={640} height={323} className="mx-auto mb-6 h-auto w-44 dark:rounded-xl dark:bg-white dark:px-3 dark:py-2" />
        <h1 className="text-[20px] font-semibold tracking-tight text-ink">Compte désactivé</h1>
        <p className="mt-2 text-sm text-muted">
          Votre compte n&apos;a plus accès à la plateforme. Contactez l&apos;administrateur si vous pensez qu&apos;il
          s&apos;agit d&apos;une erreur.
        </p>
        <form action={signOut} className="mt-6">
          <Button type="submit" variant="secondary" className="w-full">
            Se déconnecter
          </Button>
        </form>
      </div>
    </main>
  );
}
