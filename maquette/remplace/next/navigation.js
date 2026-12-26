"use client";

// Navigation de la maquette : une seule page, les adresses sont gérées dans le navigateur.
import { useMemo, useSyncExternalStore } from "react";
import { charge, courant, ecouter, naviguer } from "@/maquette/navigation";

class Saut extends Error {}

export function redirect(url) {
  throw Object.assign(new Saut("REDIRECTION"), { vers: url });
}
export const permanentRedirect = redirect;
export function notFound() {
  throw Object.assign(new Saut("INTROUVABLE"), { introuvable: true });
}

const useCourant = () => useSyncExternalStore(ecouter, courant, courant);
export const usePathname = () => useCourant().pathname;
export const useParams = () => useCourant().params;
export function useSearchParams() {
  const { search } = useCourant();
  return useMemo(() => new URLSearchParams(search), [search]);
}

const router = {
  push: (href, options) => naviguer(href, options),
  replace: (href, options) => naviguer(href, { ...options, replace: true }),
  refresh: () => charge(),
  back: () => window.history.back(),
  forward: () => window.history.forward(),
  prefetch: () => {},
};
export const useRouter = () => router;
