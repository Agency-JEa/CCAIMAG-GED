"use client";

import { useEffect, useRef } from "react";

// Barre d'onglets défilante : sur téléphone, l'onglet ouvert est ramené dans le champ de vision.
export function TabsScroller({ children, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const active = ref.current?.querySelector('[aria-current="page"]');
    active?.scrollIntoView({ block: "nearest", inline: "center" });
  });
  return (
    <nav ref={ref} aria-label={label} className="mb-6 overflow-x-auto border-b border-line [scrollbar-width:none]">
      {children}
    </nav>
  );
}
