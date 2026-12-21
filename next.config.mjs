import { isSecretKey } from "./lib/env.js";

// En-têtes de sécurité envoyés sur toutes les réponses.
// L'aperçu des fichiers s'affiche dans un cadre de l'application : cadres autorisés depuis la même origine seulement.
const contentSecurityPolicy = { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" };
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

// Les variables NEXT_PUBLIC_ partent dans le code du navigateur dès la construction :
// une clé secrète glissée dans l'une d'elles arrête la construction.
for (const [name, value] of Object.entries(process.env)) {
  if (name.startsWith("NEXT_PUBLIC_") && isSecretKey(value)) {
    throw new Error(`${name} contient une clé secrète : construction refusée.`);
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Image Docker légère : serveur autonome sans node_modules complet.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // La route des fichiers fixe sa propre politique (plus stricte hors PDF) : on ne l'écrase pas.
      { source: "/:path((?!documents/[^/]+/fichier$).*)", headers: [contentSecurityPolicy] },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Import du fichier consulaire : jusqu'à 20 Mo (plafond du bucket), plus l'enveloppe multipart.
    serverActions: { bodySizeLimit: "21mb" },
    proxyClientMaxBodySize: "21mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
