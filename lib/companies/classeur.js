// Le classeur « BASE DE DONNEE CCAIMAG » : une feuille par section, un tableau par catégorie,
// 22 colonnes sous deux lignes d'en-tête. Lu à l'import et reproduit à l'export.
// Fonctions pures (aucun accès à la base).

import { buildZip } from "../utils/zip.js";
import { normalizeLabel } from "./fields.js";

const SHEETS = [
  { section: "IND", name: "INDUSTRIE ET MINES", word: "industrie" },
  { section: "ART", name: "ARTISANAT ET METIERS", word: "artisanat" },
  { section: "COM", name: "COMMERCE", word: "commerce" },
  { section: "AGR", name: "AGRICULTURE-PECHE-ELEVAGE-E", word: "agriculture" },
  { section: "SER", name: "SERVICES", word: "services" },
];

// Colonnes B à W, dans l'ordre du classeur. `head` sert à l'import, `title` et `sub` à l'export.
const COLUMNS = [
  { title: "N°" },
  { key: "legal_name", head: "Raison sociale", title: "NOMS DE L'ENTREPRISE", width: 34 },
  { key: "legal_representative", head: "Représentant légal", title: "NOM DU MANDATAIRE", width: 26 },
  { key: "phone", head: "Téléphone", title: "TELEPHONE", width: 18 },
  { key: "email", head: "E-mail", title: "MAIL", width: 28 },
  { key: "registered_on", head: "Date d'inscription à la Chambre", title: "DATE D'ADHESION", date: true, width: 14 },
  { key: "consular_number", head: "Numéro consulaire", title: "NIC", width: 18 },
  { key: "representative_gender", head: "Genre du mandataire", title: "GENRE", width: 9 },
  { key: "nationality", head: "Nationalité", title: "NATIONALITE", width: 15 },
  { key: "activity_label", head: "Activité", title: "ACTIVITE", width: 28 },
  { key: "cnss_number", head: "N° CNSS", title: "N° CNSS", width: 16 },
  { key: "rccm_number", head: "N° RCCM", title: "N° RCMM", width: 22 },
  { key: "tax_id", head: "NIF", title: "N° NIF", width: 16 },
  { key: "statistical_number", head: "N° statistique", title: "N° STATISTIQUE", width: 16 },
  { key: "founded_on", head: "Date de création", title: "DATE DE CREATION DE L'ENTREPRISE", date: true, width: 16 },
  { key: "legal_form_code", head: "Forme juridique", title: "STATUT JURIDIQUE", width: 14 },
  { key: "employees_men", head: "Employés hommes", title: "NOMBRE D'EMPLOYES", sub: "HOMMES", span: 2 },
  { key: "employees_women", head: "Employées femmes", sub: "FEMMES" },
  { key: "revenue_national", head: "Chiffre d'affaires national", title: "CHIFFRES D'AFFAIRES", sub: "NATIONAL", span: 2, width: 16 },
  { key: "revenue_international", head: "Chiffre d'affaires international", sub: "INTERNATIONAL", width: 16 },
  { key: "branch_international", head: "Entreprise mère ou filiale internationale", title: "ENTREPRISE MERE/FILIALE", sub: "INTERNATIONAL", span: 2, width: 18 },
  { key: "branch_regional", head: "Entreprise mère ou filiale régionale", sub: "REGIONAL", width: 18 },
];

const PROVINCES = ["estuaire", "haut ogooue", "moyen ogooue", "ngounie", "nyanga", "ogooue ivindo", "ogooue lolo", "ogooue maritime", "woleu ntem"];

/**
 * Reconnaît le classeur de la Chambre. sheets : [{ sheet, data }] (cellules déjà en texte).
 * Retourne { rows } au format des autres fichiers (première ligne = en-têtes), ou null si le
 * fichier n'a pas cette forme. Les colonnes se lisent par position sous chaque « NOMS DE L'ENTREPRISE » :
 * leurs sous-titres varient d'un tableau à l'autre dans le fichier d'origine.
 */
export function parseClasseur(sheets) {
  const fields = COLUMNS.filter((c) => c.key);
  const head = ["Origine", "Section", "Catégorie", "Province", ...fields.map((c) => c.head)];
  const rows = [];
  let tables = 0;
  for (const { sheet, data } of sheets) {
    let section = null;
    let province = "";
    let category = "";
    let nameColumn = -1;
    data.forEach((cells, index) => {
      const texts = cells.map((c) => String(c ?? "").replace(/\s+/g, " ").trim());
      const titled = texts.find((t) => /^section\s*:/i.test(t));
      if (titled) {
        const words = normalizeLabel(titled.replace(/^section\s*:/i, ""));
        section = SHEETS.find((s) => words.startsWith(s.word))?.section ?? null;
        const p = normalizeLabel(texts.find((t) => /^province/i.test(t)) ?? "");
        province = PROVINCES.find((name) => p.endsWith(name)) ?? "";
        return;
      }
      const cat = texts.map((t) => t.match(/^cat[ée]gorie\s*\d+\s*:\s*(.+)$/i)).find(Boolean);
      if (cat) {
        category = cat[1].trim();
        nameColumn = -1;
        return;
      }
      const at = texts.findIndex((t) => normalizeLabel(t) === "noms de l entreprise");
      if (at >= 0) {
        nameColumn = at;
        tables++;
        return;
      }
      if (nameColumn < 0 || !section) return;
      const values = fields.map((_, i) => texts[nameColumn + i] ?? "");
      // Lignes numérotées mais vides, et seconde ligne d'en-tête : rien à reprendre.
      if (values.every((v) => v === "") || (values[0] === "" && values.some((v) => /^(hommes|femmes)$/i.test(v)))) return;
      rows.push({ line: rows.length + 2, cells: [`${sheet}, ligne ${index + 1}`, section, category, province, ...values] });
    });
  }
  if (tables === 0) return null;
  return { rows: [{ line: 1, cells: head }, ...rows] };
}

// ------------------------------------------------------------------ export

const esc = (v) =>
  String(v)
    // Caractères interdits en XML 1.0.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const col = (n) => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

// Styles : 0 normal, 1 titre, 2 catégorie, 3 en-tête, 4 cellule, 5 date, 6 nombre.
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F6B45"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4F1EA"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFB8C4BE"/></left><right style="thin"><color rgb="FFB8C4BE"/></right><top style="thin"><color rgb="FFB8C4BE"/></top><bottom style="thin"><color rgb="FFB8C4BE"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="3" borderId="1" applyNumberFormat="1" applyBorder="1"/></cellXfs></styleSheet>`;

function sheetXml(section, categories, companies, province) {
  const lines = [];
  const merges = [];
  let r = 0;
  const line = (cells, height) => {
    r++;
    lines.push(`<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells.map(([c, v, s]) => cell(c, v, s)).join("")}</row>`);
  };
  // Texte toujours écrit comme texte (inlineStr) : une valeur ne devient jamais une formule.
  const cell = (c, v, s) => {
    const ref = `${col(c)}${r}`;
    if (v == null || v === "") return `<c r="${ref}" s="${s}"/>`;
    if (typeof v === "number") return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const last = COLUMNS.length + 1;
  line([]);
  line([[4, `Section: ${section.label.toUpperCase()}`, 1], ...(province ? [[8, `PROVINCE : ${province.toUpperCase()}`, 1]] : [])], 24);

  for (const category of categories) {
    line([]);
    line([[2, `${category.number ? `CATEGORIE ${category.number} : ` : ""}${category.label.toUpperCase()}`, 2], ...Array.from({ length: last - 2 }, (_, i) => [i + 3, "", 2])], 20);
    line(COLUMNS.map((c, i) => [i + 2, c.title ?? "", 3]), 32);
    line(COLUMNS.map((c, i) => [i + 2, c.sub ?? "", 3]), 18);
    COLUMNS.forEach((c, i) => {
      if (c.span) merges.push(`${col(i + 2)}${r - 1}:${col(i + 1 + c.span)}${r - 1}`);
      else if (!c.sub) merges.push(`${col(i + 2)}${r - 1}:${col(i + 2)}${r}`);
    });
    const rows = companies.filter((c) => (c.category_code ?? null) === category.code);
    rows.forEach((company, index) => {
      line(
        COLUMNS.map((c, i) => {
          if (!c.key) return [i + 2, index + 1, 4];
          const v = company[c.key];
          if (c.date && v) return [i + 2, Math.round((Date.parse(`${v.slice(0, 10)}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000), 5];
          return [i + 2, v, typeof v === "number" ? 6 : 4];
        }),
      );
    });
  }
  const widths = COLUMNS.map((c, i) => `<col min="${i + 2}" max="${i + 2}" width="${c.width ?? (c.key ? 11 : 6)}" customWidth="1"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="3" customWidth="1"/>${widths}</cols><sheetData>${lines.join("")}</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells><pageSetup orientation="landscape" paperSize="9"/></worksheet>`;
}

/**
 * Classeur au format de la Chambre. companies : fiches ; refs : { sectors, categories }.
 * Les fiches sans section ou sans catégorie ne disparaissent pas : elles ont leur propre tableau.
 */
export function buildClasseur(companies, refs, { province = "" } = {}) {
  const sheets = SHEETS.map((s) => {
    const mine = companies.filter((c) => c.sector_code === s.section);
    const categories = refs.categories.filter((c) => c.sector_code === s.section);
    if (mine.some((c) => !c.category_code)) categories.push({ code: null, label: "Catégorie à préciser" });
    return { name: s.name, xml: sheetXml({ label: refs.sectors.find((x) => x.code === s.section)?.label ?? s.name }, categories, mine, province) };
  });
  const orphans = companies.filter((c) => !SHEETS.some((s) => s.section === c.sector_code));
  if (orphans.length) {
    sheets.push({ name: "A CLASSER", xml: sheetXml({ label: "à classer" }, [{ code: null, label: "Section à préciser" }], orphans.map((c) => ({ ...c, category_code: null })), province) });
  }
  const main = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return buildZip([
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${main}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${main}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${main}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${main}/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: "xl/styles.xml", data: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}

export const CLASSEUR_COLUMNS = COLUMNS.filter((c) => c.key).map((c) => c.key);
