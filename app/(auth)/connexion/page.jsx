import { Suspense } from "react";
import { Alert } from "@/components/ui/Alert";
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

export default function ConnexionPage({ searchParams }) {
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
