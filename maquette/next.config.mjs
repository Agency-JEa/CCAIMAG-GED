import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Maquette : un site statique, sans serveur ni base. Les vrais écrans, des données dans le navigateur. */
const nextConfig = {
  output: "export",
  images: { unoptimized: true },
  turbopack: {
    root: path.dirname(here),
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
