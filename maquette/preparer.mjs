// Avant la construction : copie les vrais écrans de l'application dans genere/, puis y remplace
// tout ce qui parle au serveur ou à la base. Rien n'est à modifier dans genere/ : relancer suffit.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const out = path.join(here, "genere");

const MODULES = {
  "next/navigation": "@/remplace/next/navigation",
  "next/link": "@/remplace/next/link",
  "next/cache": "@/remplace/next/cache",
  "next/headers": "@/remplace/next/headers",
  "node:crypto": "@/remplace/node/crypto",
  "node:zlib": "@/remplace/node/zlib",
  "read-excel-file/node": "@/remplace/lecture-excel",
};
// Écrans et modules d'autres postes, ou propres au serveur.
const EXCLUS = [/^app\/(api|auth|sante)(\/|$)/, /^app\/\(app\)\/(administration|archives|certificats|courriers|taches)(\/|$)/, /^app\/\(auth\)\/connexion\/verification(\/|$)/, /^lib\/(demo|supabase)(\/|$)/, /^lib\/(demo|demo-reset|env|exploitation)\.js$/];

function transformer(code) {
  let result = code.replace(/^import "server-only";\n/m, "");
  for (const [from, to] of Object.entries(MODULES)) result = result.replaceAll(`from "${from}"`, `from "${to}"`);
  return result;
}

function copier(dir) {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (EXCLUS.some((r) => r.test(relative))) continue;
    if (entry.isDirectory()) {
      copier(relative);
      continue;
    }
    const target = path.join(out, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    if (/\.jsx?$/.test(entry.name)) writeFileSync(target, transformer(readFileSync(path.join(root, relative), "utf8")));
    else cpSync(path.join(root, relative), target);
  }
}

rmSync(out, { recursive: true, force: true });
for (const dir of ["app", "components", "lib"]) copier(dir);

// Actions : même code, sans serveur ; leurs redirections deviennent des navigations.
const services = path.join(out, "lib/services");
mkdirSync(path.join(services, "source"));
for (const file of readdirSync(services).filter((f) => f.endsWith(".js"))) {
  const code = readFileSync(path.join(services, file), "utf8");
  if (!code.startsWith('"use server";')) continue;
  const names = [...code.matchAll(/^export async function (\w+)/gm)].map((m) => m[1]);
  writeFileSync(path.join(services, "source", file), code.replace('"use server";\n', ""));
  writeFileSync(
    path.join(services, file),
    `import { action } from "@/maquette/action";\nimport * as source from "./source/${file}";\n\n${names
      .map((n) => (n === "prepareDirectMessage" ? `export { ${n} } from "@/maquette/messageDirect";` : `export const ${n} = action(source.${n});`))
      .join("\n")}\n`,
  );
}

for (const dir of ["lib", "components"]) cpSync(path.join(here, "remplace", dir), path.join(out, dir), { recursive: true });

// Tailwind ignore les dossiers absents de git : on lui montre celui-ci.
const css = path.join(out, "app/globals.css");
writeFileSync(css, readFileSync(css, "utf8").replace('@import "tailwindcss";', '@import "tailwindcss";\n@source "..";\n@source "../../maquette";'));

cpSync(path.join(root, "public/marque"), path.join(here, "public/marque"), { recursive: true });
for (const icon of ["icon.png", "apple-icon.png"]) cpSync(path.join(root, "app", icon), path.join(here, "app", icon));
if (!existsSync(path.join(here, "maquette/donnees.json"))) throw new Error("maquette/maquette/donnees.json manque : npm run maquette:donnees.");
