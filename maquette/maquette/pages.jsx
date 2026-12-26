import { cloneElement, Fragment, isValidElement } from "react";
import { notFound, redirect } from "@/remplace/next/navigation";

const APP = () => import("@/app/(app)/layout");
const AUTH = () => import("@/app/(auth)/layout");

// Les vraies pages de l'application, du plus précis au plus général.
const PAGES = [
  ["/", null, () => import("@/app/page")],
  ["/connexion", AUTH, () => import("@/app/(auth)/connexion/page")],
  ["/mot-de-passe-oublie", AUTH, () => import("@/app/(auth)/mot-de-passe-oublie/page")],
  ["/nouveau-mot-de-passe", AUTH, () => import("@/app/(auth)/nouveau-mot-de-passe/page")],
  ["/tableau-de-bord", APP, () => import("@/app/(app)/tableau-de-bord/page")],
  ["/adhesions", APP, () => import("@/app/(app)/adhesions/page")],
  ["/adhesions/nouvelle", APP, () => import("@/app/(app)/adhesions/nouvelle/page")],
  ["/adhesions/bareme", APP, () => import("@/app/(app)/adhesions/bareme/page")],
  ["/adhesions/:id", APP, () => import("@/app/(app)/adhesions/[id]/page")],
  ["/adhesions/:id/imprimer", null, () => import("@/app/(impression)/adhesions/[id]/imprimer/page")],
  ["/messages", APP, () => import("@/app/(app)/messages/page")],
  ["/messages/nouveau", APP, () => import("@/app/(app)/messages/nouveau/page")],
  ["/messages/:id", APP, () => import("@/app/(app)/messages/[id]/page")],
  ["/simulation/:id", null, () => import("./Simulation")],
  ["/entreprises", APP, () => import("@/app/(app)/entreprises/page")],
  ["/entreprises/nouvelle", APP, () => import("@/app/(app)/entreprises/nouvelle/page")],
  ["/entreprises/import", APP, () => import("@/app/(app)/entreprises/import/page")],
  ["/entreprises/import/:id", APP, () => import("@/app/(app)/entreprises/import/[id]/page")],
  ["/entreprises/:id", APP, () => import("@/app/(app)/entreprises/[id]/page")],
  ["/entreprises/:id/modifier", APP, () => import("@/app/(app)/entreprises/[id]/modifier/page")],
  ["/documents", APP, () => import("@/app/(app)/documents/page")],
  ["/documents/nouveau", APP, () => import("@/app/(app)/documents/nouveau/page")],
  ["/documents/classement", APP, () => import("@/app/(app)/documents/classement/page")],
  ["/documents/:id", APP, () => import("@/app/(app)/documents/[id]/page")],
  ["/documents/:id/modifier", APP, () => import("@/app/(app)/documents/[id]/modifier/page")],
  ["/notifications", APP, () => import("@/app/(app)/notifications/page")],
  ["/mon-compte", APP, () => import("@/app/(app)/mon-compte/page")],
  ["/mon-compte/double-authentification", APP, () => import("@/app/(app)/mon-compte/double-authentification/page")],
];

function trouver(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  for (const [pattern, layout, load] of PAGES) {
    const wanted = pattern.split("/").filter(Boolean);
    if (wanted.length !== parts.length) continue;
    const params = {};
    if (wanted.every((w, i) => (w.startsWith(":") ? ((params[w.slice(1)] = decodeURIComponent(parts[i])), true) : w === parts[i]))) return { layout, load, params };
  }
  return null;
}

const AsyncFunction = (async () => {}).constructor;

/** Exécute les composants asynchrones (prévus pour le serveur) et rend un arbre affichable. */
async function resoudre(node) {
  if (Array.isArray(node)) return Promise.all(node.map(resoudre));
  if (!isValidElement(node)) return node;
  if (node.type instanceof AsyncFunction) {
    const content = await resoudre(await node.type(node.props));
    return node.key == null ? content : <Fragment key={node.key}>{content}</Fragment>;
  }
  const changes = {};
  await Promise.all(
    Object.entries(node.props).map(async ([name, value]) => {
      if (name === "children" ? value && typeof value === "object" : isValidElement(value)) changes[name] = await resoudre(value);
    }),
  );
  const { children, ...props } = changes;
  if (!children && !Object.keys(props).length) return node;
  return Array.isArray(children) ? cloneElement(node, props, ...children) : cloneElement(node, { ...props, ...(children && { children }) });
}

const PUBLIQUES = ["/connexion", "/mot-de-passe-oublie"];

export async function composer(url) {
  const { client } = await import("@/lib/supabase/client");
  const { data } = await client.auth.getClaims();
  const open = PUBLIQUES.includes(url.pathname);
  if (!data && !open) redirect(url.pathname === "/" ? "/connexion" : `/connexion?suite=${encodeURIComponent(url.pathname)}`);
  if (data && open) redirect("/tableau-de-bord");

  const found = trouver(url.pathname);
  try {
    if (!found) notFound();
    const [page, layout] = await Promise.all([found.load(), found.layout?.()]);
    const search = {};
    for (const key of new Set(url.searchParams.keys())) {
      const values = url.searchParams.getAll(key);
      search[key] = values.length > 1 ? values : values[0];
    }
    const Page = page.default;
    const element = await Page({ params: Promise.resolve(found.params), searchParams: Promise.resolve(search) });
    // La clé repart d'un écran neuf quand l'adresse change, comme le fait l'application.
    const content = <Fragment key={url.pathname + url.search}>{element}</Fragment>;
    const contenu = await resoudre(layout ? layout.default({ children: content }) : content);
    const titre = page.metadata?.title?.absolute ?? page.metadata?.title;
    return { params: found.params, contenu, titre: titre ? `${titre} | CCAIMAG GED` : "CCAIMAG GED" };
  } catch (e) {
    if (!e.introuvable) throw e;
    const { default: NotFound } = await import("@/app/not-found");
    return { params: {}, contenu: <NotFound />, titre: "Page introuvable | CCAIMAG GED" };
  }
}
