import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-tight text-ink">Mot de passe oublié</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Saisissez votre adresse professionnelle : vous recevrez un lien pour choisir un nouveau mot de passe.
      </p>
      <ForgotPasswordForm />
    </>
  );
}
