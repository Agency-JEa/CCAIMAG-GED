// Lecture et écriture CSV, sans dépendance.
// Lecture : encodage UTF-8 (avec ou sans BOM) ou Windows-1252 (CSV enregistré par un Excel
// français), séparateur détecté (point-virgule, virgule ou tabulation), guillemets RFC 4180.

/** Octets du fichier vers texte : UTF-8 si valide, sinon Windows-1252. */
export function decodeText(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(view);
  } catch {
    return new TextDecoder("windows-1252").decode(view);
  }
}

/** Fichier Excel (zip .xlsx ou ancien .xls) plutôt que texte ? */
export function looksLikeSpreadsheet(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const zip = b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
  const ole = b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  return zip || ole;
}

/** Texte binaire déguisé (octets nuls) : refusé. */
export function looksBinary(text) {
  return text.slice(0, 4096).includes("\u0000");
}

function detectDelimiter(text) {
  const counts = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length && i < 20_000; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && c in counts) counts[c]++;
  }
  const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return count > 0 ? best : ";";
}

/**
 * Découpe le texte en lignes de cellules. Chaque ligne garde son numéro dans le fichier
 * (1 = en-têtes), pour que le rapport parle le même langage que le tableur de l'agent.
 * Les lignes entièrement vides sont ignorées.
 */
export function parseCsv(input, { maxRows = 50_000, maxColumns = 100 } = {}) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endCell = () => {
    if (row.length >= maxColumns) throw new Error(`Plus de ${maxColumns} colonnes : fichier refusé.`);
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim() !== "")) {
      if (rows.length >= maxRows) throw new Error(`Plus de ${maxRows - 1} lignes : découpez le fichier.`);
      rows.push({ line: rowLine, cells: row });
    }
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (c === "\n") line++;
        cell += c;
      }
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === delimiter) {
      endCell();
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      cell += c;
    }
  }
  if (cell !== "" || row.length) endRow();
  if (quoted) throw new Error("Guillemet non refermé : le fichier semble tronqué.");
  return { delimiter, rows };
}

/**
 * Cellule CSV sûre : entre guillemets, et neutralisée si elle commence par un caractère qui
 * ferait exécuter une formule au tableur (=, +, -, @, tabulation, retour chariot).
 */
export function csvCell(value) {
  if (value == null) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Fichier CSV pour Excel : BOM UTF-8, point-virgule, fins de ligne Windows. */
export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(";"), ...rows.map((r) => r.map(csvCell).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}
