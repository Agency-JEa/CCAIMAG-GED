// Petits PDF lisibles pour la démonstration (lettres, factures, certificats), sans dépendance :
// une page A4 en Helvetica, texte coupé à la largeur de la page. Le contenu est inventé.

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;

// Helvetica, largeurs approchées (en millièmes de corps) pour couper les lignes.
function textWidth(text, size) {
  let w = 0;
  for (const ch of text) {
    if ("il.,;:'|!".includes(ch)) w += 250;
    else if ("mwMW@".includes(ch)) w += 850;
    else if (ch === " ") w += 278;
    else if (ch >= "A" && ch <= "Z") w += 680;
    else w += 540;
  }
  return (w * size) / 1000;
}

function wrap(text, size, width) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// Texte en WinAnsi (Latin-1 pour l'essentiel), caractères spéciaux du PDF échappés.
function encode(text) {
  const clean = String(text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u0153/g, "oe")
    .replace(/\u0152/g, "OE")
    .replace(/\u20AC/g, "EUR")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00A0|\u202F/g, " ");
  let out = "";
  for (const ch of clean) {
    const code = ch.codePointAt(0);
    if (ch === "(" || ch === ")" || ch === "\\") out += `\\${ch}`;
    else if (code < 32) continue;
    else if (code < 128) out += ch;
    else if (code < 256) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += "?";
  }
  return out;
}

/**
 * Construit un PDF d'une page.
 * blocks : [{ text, size?, bold?, gap?, color? }] dans l'ordre, du haut vers le bas.
 * footer : texte en bas de page.
 */
export function buildPdf({ title, blocks, footer }) {
  const ops = [];
  // Bandeau vert de la Chambre.
  ops.push("0.067 0.42 0.25 rg", `0 ${PAGE_H - 70} ${PAGE_W} 70 re f`);
  ops.push("BT", "1 1 1 rg", "/F2 11 Tf", `${MARGIN} ${PAGE_H - 34} Td`, `(${encode("CHAMBRE DE COMMERCE, D'AGRICULTURE, D'INDUSTRIE, DES MINES ET DE L'ARTISANAT")}) Tj`, "ET");
  ops.push("BT", "1 1 1 rg", "/F1 9 Tf", `${MARGIN} ${PAGE_H - 50} Td`, `(${encode("République Gabonaise · Libreville · Document de démonstration, données fictives")}) Tj`, "ET");

  let y = PAGE_H - 110;
  const width = PAGE_W - 2 * MARGIN;
  for (const block of [{ text: title, size: 15, bold: true, gap: 10 }, ...blocks]) {
    const size = block.size ?? 10.5;
    const leading = size * 1.45;
    y -= block.gap ?? 4;
    for (const line of wrap(block.text ?? "", size, width)) {
      if (y < 90) break;
      const color = block.color ?? "0.12 0.14 0.13";
      ops.push("BT", `${color} rg`, `/${block.bold ? "F2" : "F1"} ${size} Tf`, `${MARGIN} ${y.toFixed(1)} Td`, `(${encode(line)}) Tj`, "ET");
      y -= leading;
    }
  }
  if (footer) {
    ops.push("0.8 0.82 0.81 RG", `${MARGIN} 62 m ${PAGE_W - MARGIN} 62 l S`);
    ops.push("BT", "0.4 0.42 0.41 rg", "/F1 8 Tf", `${MARGIN} 48 Td`, `(${encode(footer)}) Tj`, "ET");
  }

  const content = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    `<< /Title (${encode(title)}) /Producer (CCAIMAG GED, demonstration) >>`,
  ];
  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/** Texte brut du PDF (pour la recherche plein texte de la démonstration). */
export function pdfPlainText({ title, blocks }) {
  return [title, ...blocks.map((b) => b.text ?? "")].join("\n");
}
