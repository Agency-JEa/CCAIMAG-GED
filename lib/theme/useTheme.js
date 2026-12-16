"use client";

import { useCallback, useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./script";

const EVENT = "ccaimag-theme-change";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function subscribe(callback) {
  const m = media();
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  m.addEventListener("change", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
    m.removeEventListener("change", callback);
  };
}

const readPreference = () => localStorage.getItem(THEME_STORAGE_KEY) || "system";
const readResolved = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/**
 * Préférence de thème de l'agent : "light", "dark" ou "system".
 * `resolved` donne le thème réellement affiché (null pendant le rendu serveur).
 */
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, () => null);
  const resolved = useSyncExternalStore(subscribe, readResolved, () => null);

  const setPreference = useCallback((value) => {
    localStorage.setItem(THEME_STORAGE_KEY, value);
    const dark = value === "dark" || (value === "system" && media().matches);
    document.documentElement.classList.toggle("dark", dark);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { preference, resolved, setPreference };
}
