import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

export function AccessDenied() {
  return (
    <EmptyState
      icon="shield"
      title="Accès non autorisé"
      action={
        <Link href="/tableau-de-bord" className="text-sm font-medium text-brand-700 hover:underline">
          Retour au tableau de bord
        </Link>
      }
    >
      Votre profil ne donne pas accès à cette page. Si vous en avez besoin pour votre travail, adressez-vous à
      l&apos;administrateur de la plateforme.
    </EmptyState>
  );
}
