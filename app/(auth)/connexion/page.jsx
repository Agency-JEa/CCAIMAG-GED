import { Suspense } from "react";
import { connection } from "next/server";
import { DemoAccounts } from "@/components/demo/DemoAccounts";
import { DemoCodeForm } from "@/components/demo/DemoCodeForm";
import { Alert } from "@/components/ui/Alert";
import { DEMO_ACCOUNTS, isDemoMode } from "@/lib/demo";
import { demoAccessGranted } from "@/lib/services/demo";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Connexion" };

const ERRORS = {
  lien: "Ce lien n'est plus valable. Demandez un nouveau lien.",
};

async function SignIn({ searchParams }) {
  const params = await searchParams;
  const error = ERRORS[params?.erreur];
  return (
    <>
      {error && (
        <div className="mb-4">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      <SignInForm next={typeof params?.suite === "string" ? params.suite : ""} />
    </>
  );
}

// Démonstration : un profil, un clic. Le formulaire classique reste disponible en dessous.
async function DemoSignIn({ searchParams }) {
  await connection();
  const granted = await demoAccessGranted();
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-tight text-ink">Choisissez un profil</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        Démonstration avec des données fictives : chaque profil voit la plateforme avec ses propres droits.
      </p>
      {granted ? <DemoAccounts accounts={DEMO_ACCOUNTS} /> : <DemoCodeForm />}
      <details className="group mt-6 border-t border-line pt-4">
        <summary className="cursor-pointer list-none text-sm text-muted hover:text-ink">
          Se connecter avec une adresse et un mot de passe
        </summary>
        <div className="mx-auto mt-4 max-w-[340px]">
          <SignIn searchParams={searchParams} />
        </div>
      </details>
    </>
  );
}

export default function ConnexionPage({ searchParams }) {
  if (isDemoMode()) {
    return (
      <Suspense fallback={<p className="text-sm text-muted">Chargement des profils…</p>}>
        <DemoSignIn searchParams={searchParams} />
      </Suspense>
    );
  }
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-tight text-ink">Connexion</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Identifiez-vous avec votre compte professionnel.</p>
      <Suspense fallback={<SignInForm next="" />}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </>
  );
}
