// Adresses de téléchargement : le vrai code de l'application compose la réponse, ici sans serveur.
const ROUTES = [
  [/^\/documents\/([^/]+)\/fichier$/, () => import("@/app/(app)/documents/[id]/fichier/route")],
  [/^\/entreprises\/export$/, () => import("@/app/(app)/entreprises/export/route")],
  [/^\/entreprises\/import\/([^/]+)\/rapport$/, () => import("@/app/(app)/entreprises/import/[id]/rapport/route")],
];

const trouver = (pathname) => ROUTES.find(([pattern]) => pattern.test(pathname));
export const estFichier = (href) => Boolean(trouver(new URL(href, window.location.origin).pathname));

export async function lireRoute(href) {
  const url = new URL(href, window.location.origin);
  const [pattern, load] = trouver(url.pathname);
  const { GET } = await load();
  return GET(new Request(url), { params: Promise.resolve({ id: url.pathname.match(pattern)[1] }) });
}

/** Ouvre le fichier dans l'onglet donné, ou le télécharge. */
export async function ouvrirFichier(href, tab) {
  const response = await lireRoute(href);
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const url = URL.createObjectURL(await response.blob());
  if (!response.ok || (tab && disposition.startsWith("inline"))) {
    (tab ?? window).location.href = url;
    return;
  }
  tab?.close();
  const name = disposition.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? disposition.match(/filename="([^"]+)"/)?.[1] ?? "document";
  Object.assign(document.createElement("a"), { href: url, download: decodeURIComponent(name) }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
