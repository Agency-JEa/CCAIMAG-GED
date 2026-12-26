"use client";

import { Component, useEffect, useSyncExternalStore } from "react";
import ErrorPage from "@/app/(app)/error";
import { charger, surChangement } from "./base/etat";
import { estFichier, ouvrirFichier } from "./fichiers";
import { brancher, charge, courant, ecouter, naviguer } from "./navigation";
import { composer } from "./pages";

class Barriere extends Component {
  state = {};
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <ErrorPage error={this.state.error} reset={() => this.setState({ error: null })} />;
  }
}

/** Liens et recherches écrits en HTML simple : la page ne se recharge pas. */
function surClic(e) {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.origin !== window.location.origin) return;
  if (estFichier(a.href)) {
    e.preventDefault();
    ouvrirFichier(a.href, a.target === "_blank" ? window.open("", "_blank") : null);
  } else if (!a.target && !a.hasAttribute("download") && a.getAttribute("href").startsWith("/")) {
    e.preventDefault();
    naviguer(a.pathname + a.search);
  }
}

function surEnvoi(e) {
  const form = e.target;
  const path = form.getAttribute("action");
  if (e.defaultPrevented || form.method !== "get" || !path?.startsWith("/")) return;
  e.preventDefault();
  naviguer(`${path}?${new URLSearchParams(new FormData(form))}`);
}

export default function Maquette() {
  const page = useSyncExternalStore(ecouter, courant, courant);

  useEffect(() => {
    const surRetour = () => charge(window.location.pathname + window.location.search);
    brancher(composer);
    charger().then(() => charge(window.location.pathname + window.location.search));
    surChangement(() => charge());
    window.addEventListener("popstate", surRetour);
    document.addEventListener("click", surClic);
    document.addEventListener("submit", surEnvoi);
    return () => {
      window.removeEventListener("popstate", surRetour);
      document.removeEventListener("click", surClic);
      document.removeEventListener("submit", surEnvoi);
    };
  }, []);

  if (!page.contenu) return <div className="min-h-screen bg-canvas" role="status" aria-label="Chargement" />;
  return <Barriere key={page.pathname.startsWith("/connexion") ? "public" : "agent"}>{page.contenu}</Barriere>;
}
