import { NewPasswordForm } from "./NewPasswordForm";

export const metadata = { title: "Nouveau mot de passe" };

// Page protégée par proxy.js : on y arrive connecté, via le lien d'invitation ou de
// réinitialisation (/auth/confirm ouvre la session avant de rediriger ici).
export default function NewPasswordPage() {
  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-tight text-ink">Choisir votre mot de passe</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Au moins 10 caractères, avec une minuscule, une majuscule et un chiffre.
      </p>
      <NewPasswordForm />
    </>
  );
}
