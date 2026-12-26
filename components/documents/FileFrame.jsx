// Cadres d'aperçu d'un fichier de la GED. À part, car la maquette les remplace (fichiers du navigateur).
export function PdfFrame({ src, title, className }) {
  return <iframe src={src} loading="lazy" title={title} className={className} />;
}

export function ImageFrame({ src, alt, className }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} />;
}
