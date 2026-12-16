import { Suspense } from "react";
import { safeNextPath } from "@/lib/validation/auth";
import { MfaForm } from "./MfaForm";

export const metadata = { title: "Vérification" };

async function Form({ searchParams }) {
  const params = await searchParams;
  return <MfaForm next={safeNextPath(typeof params?.suite === "string" ? params.suite : "")} />;
}

export default function VerificationPage({ searchParams }) {
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-tight text-ink">Vérification</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Ouvrez votre application d&apos;authentification et saisissez le code affiché pour CCAIMAG.
      </p>
      <Suspense fallback={<MfaForm next="/tableau-de-bord" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}
