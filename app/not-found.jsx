import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="text-center">
        <p className="text-sm font-semibold text-brand-700">404</p>
        <h1 className="mt-1 text-lg font-semibold text-ink">Page introuvable</h1>
        <p className="mt-2 text-sm text-muted">Cette adresse ne correspond à aucune page de la plateforme.</p>
        <Link href="/tableau-de-bord" className="mt-5 inline-block text-sm text-brand-700 hover:underline">
          Retour au tableau de bord
        </Link>
      </div>
    </main>
  );
}
