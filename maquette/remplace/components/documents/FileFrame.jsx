"use client";

import { useEffect, useState } from "react";
import { lireRoute } from "@/maquette/fichiers";

function useFichier(src) {
  const [state, setState] = useState({});
  useEffect(() => {
    let url;
    let alive = true;
    lireRoute(src).then(async (response) => {
      const blob = response.ok ? await response.blob() : null;
      if (!alive) return;
      if (!blob) return setState({ missing: true });
      url = URL.createObjectURL(blob);
      setState({ url });
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);
  return state;
}

const Missing = () => <p className="py-12 text-center text-sm text-muted">Fichier indisponible dans ce navigateur.</p>;

export function PdfFrame({ src, title, className }) {
  const { url, missing } = useFichier(src);
  return missing ? <Missing /> : <iframe src={url} title={title} className={className} />;
}

export function ImageFrame({ src, alt, className }) {
  const { url, missing } = useFichier(src);
  // eslint-disable-next-line @next/next/no-img-element
  return missing ? <Missing /> : url ? <img src={url} alt={alt} className={className} /> : null;
}
