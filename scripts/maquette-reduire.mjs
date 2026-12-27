// Garde un petit jeu de départ (6 entreprises, 3 dossiers d'adhésion) pour que les ajouts
// faits pendant les essais se voient. Appliqué par maquette-donnees.mjs, ou seul sur le JSON actuel.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ENTREPRISES = [
  "Pressing du Rond-Point",
  "Coopérative Maraîchère de Kango",
  "Agence Digitale Mbolo",
  "Boulangerie Moderne d'Oyem",
  "Ciments de l'Estuaire SAS",
  "BTP Ogooué-Ivindo SARL",
];

export function reduire(tables) {
  const t = { ...tables };
  const companies = new Set(t.companies.filter((c) => ENTREPRISES.includes(c.legal_name)).map((c) => c.id));
  if (companies.size !== ENTREPRISES.length) throw new Error("Entreprise du jeu réduit introuvable.");
  const garde = (name) => (t[name] = t[name].filter((r) => companies.has(r.company_id)));
  t.companies = t.companies.filter((c) => companies.has(c.id));
  ["company_contacts", "company_activities", "company_memberships", "company_status_history"].forEach(garde);

  // Dossiers : ceux des entreprises gardées, plus un brouillon vide à reprendre.
  const avecPieces = new Set(t.membership_application_files.map((f) => f.application_id));
  const brouillon = t.membership_applications.find((a) => !a.company_id && a.status === "draft" && !avecPieces.has(a.id));
  t.membership_applications = t.membership_applications.filter((a) => companies.has(a.company_id) || a === brouillon);
  const dossiers = new Set(t.membership_applications.map((a) => a.id));
  t.membership_application_files = t.membership_application_files.filter((f) => dossiers.has(f.application_id));

  const docs = new Set(t.membership_application_files.map((f) => f.document_id));
  t.documents = t.documents.filter((d) => docs.has(d.id) || (d.company_id && companies.has(d.company_id)));
  const gardes = new Set(t.documents.map((d) => d.id));
  t.document_versions = t.document_versions.filter((v) => gardes.has(v.document_id));
  return t;
}

// Retire les PDF fictifs qui ne servent plus.
export function nettoyerPieces(tables, dir = "maquette/public/pieces") {
  const utiles = new Set(tables.document_versions.map((v) => `${v.id}.pdf`));
  for (const f of readdirSync(dir)) if (!utiles.has(f)) rmSync(`${dir}/${f}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = "maquette/maquette/donnees.json";
  const data = JSON.parse(readFileSync(file, "utf8"));
  data.tables = reduire(data.tables);
  nettoyerPieces(data.tables);
  writeFileSync(file, `${JSON.stringify(data)}\n`);
  console.log(Object.entries(data.tables).map(([k, v]) => `${k} ${v.length}`).join(", "));
}
