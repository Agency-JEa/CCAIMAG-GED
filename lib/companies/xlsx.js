// Lecture d'un classeur Excel (.xlsx), côté serveur uniquement, avec read-excel-file.
// Renvoie la même forme que parseCsv : { rows: [{ line, cells }] }, cellules en texte,
// numéro de ligne du classeur conservé pour le rapport d'import.

import readWorkbook from "read-excel-file/node";
import { parseClasseur } from "./classeur.js";

const pad = (n) => String(n).padStart(2, "0");

/** Valeur de cellule vers texte, comme Excel l'affiche pour l'agent. */
function cellText(value) {
  if (value == null) return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
  }
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  return String(value).trim();
}

const MESSAGES = {
  XLS_FILE_NOT_SUPPORTED:
    "Ancien format Excel (.xls) : ouvrez-le dans Excel et enregistrez-le en « Classeur Excel (.xlsx) » ou en « CSV UTF-8 ».",
  NO_DATA: "Le classeur est vide.",
};

/**
 * Classeur de la Chambre (une feuille par section) lu en entier ; tout autre fichier : première
 * feuille. Les nombres restent tels qu'écrits dans le fichier
 * (un NIF ou un téléphone saisi comme nombre ne perd ni chiffres ni précision).
 */
export async function parseXlsx(bytes, { maxRows = 50_000, maxColumns = 100 } = {}) {
  let sheets;
  try {
    sheets = await readWorkbook(Buffer.from(bytes), { parseNumber: (s) => s });
  } catch (e) {
    throw new Error(MESSAGES[e?.code] ?? "Ce classeur Excel est illisible. Enregistrez-le en « CSV UTF-8 » puis déposez ce fichier.");
  }

  const chamber = parseClasseur(sheets.map((s) => ({ sheet: s.sheet, data: s.data.map((row) => (row ?? []).map(cellText)) })));
  if (chamber) {
    if (chamber.rows.length > maxRows) throw new Error(`Plus de ${maxRows - 1} lignes : découpez le fichier.`);
    return chamber;
  }

  const rows = [];
  (sheets[0]?.data ?? []).forEach((row, index) => {
    const cells = (row ?? []).map(cellText);
    while (cells.length && cells.at(-1) === "") cells.pop();
    if (cells.length === 0) return;
    if (cells.length > maxColumns) throw new Error(`Trop de colonnes (${cells.length}) : ${maxColumns} au maximum.`);
    if (rows.length >= maxRows) throw new Error(`Plus de ${maxRows - 1} lignes : découpez le fichier.`);
    rows.push({ line: index + 1, cells });
  });
  return { rows };
}
