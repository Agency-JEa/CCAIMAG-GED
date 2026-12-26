// Moteur de l'import consulaire : correspondance des colonnes, lecture des valeurs, simulation.
// Fonctions pures (aucun accès à la base) : la même logique sert à l'écran et aux tests.
//
// Règles de prudence (cahier des charges, section import) :
// - une cellule vide n'efface jamais une valeur existante ;
// - le numéro consulaire et le statut d'une fiche existante ne sont jamais modifiés par un import ;
// - une valeur non reconnue (province, forme juridique, date...) est laissée vide et signalée,
//   jamais devinée ;
// - les doublons forts (numéro, NIF) bloquent la ligne ; une ressemblance de nom est signalée.

import { companySchema } from "../validation/companies.js";
import { COMPANY_FIELDS, normalizeLabel } from "./fields.js";

export const IMPORT_FIELDS = COMPANY_FIELDS;

// ------------------------------------------------------------------ correspondance des colonnes

/** Propose une colonne du fichier pour chaque champ, d'après les libellés d'en-tête. */
export function autoMapping(headers) {
  const normalized = headers.map(normalizeLabel);
  const used = new Set();
  const mapping = {};
  const candidates = (f) => [normalizeLabel(f.label), ...f.aliases.map(normalizeLabel)];

  // 1. Correspondances exactes d'abord, 2. puis en-têtes qui contiennent un alias.
  for (const pass of ["exact", "contains"]) {
    for (const field of IMPORT_FIELDS) {
      if (mapping[field.key] != null) continue;
      let best = null;
      normalized.forEach((h, index) => {
        if (used.has(index) || !h) return;
        for (const alias of candidates(field)) {
          const ok = pass === "exact" ? h === alias : alias.length >= 4 && (` ${h} `).includes(` ${alias} `);
          if (ok && (!best || alias.length > best.len)) best = { index, len: alias.length };
        }
      });
      if (best) {
        mapping[field.key] = best.index;
        used.add(best.index);
      }
    }
  }
  return mapping;
}

/** Nettoie une correspondance reçue du formulaire : indices valides, une colonne par champ. */
export function sanitizeMapping(input, columnCount) {
  const mapping = {};
  const used = new Set();
  for (const field of IMPORT_FIELDS) {
    const raw = input?.[field.key];
    if (raw === "" || raw == null) continue;
    const index = Number(raw);
    if (!Number.isInteger(index) || index < 0 || index >= columnCount || used.has(index)) continue;
    mapping[field.key] = index;
    used.add(index);
  }
  return mapping;
}

// ------------------------------------------------------------------ lecture des valeurs

const pad = (n) => String(n).padStart(2, "0");

function validDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Date du tableur vers AAAA-MM-JJ. Accepte jj/mm/aaaa (ordre français), aaaa-mm-jj, jj-mm-aaaa,
 * jj.mm.aaaa, années sur 2 chiffres, et numéros de série Excel. Retourne null si illisible.
 */
export function parseDate(value, todayYear = new Date().getUTCFullYear()) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    let y = Number(m[3]);
    if (m[3].length === 2) y += y <= todayYear % 100 ? 2000 : 1900;
    const [d, mo] = [Number(m[1]), Number(m[2])];
    return validDate(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  // Numéro de série Excel (jours depuis le 30/12/1899), plage 1900 à 2100.
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial >= 1 && serial <= 73050) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
      return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    }
  }
  return null;
}

/** Valeur de référentiel (code ou libellé, accents et casse ignorés) vers son code. */
export function matchReference(value, list) {
  const n = normalizeLabel(value);
  if (!n) return null;
  for (const item of list) {
    if (normalizeLabel(item.code) === n || normalizeLabel(item.label) === n) return item.code;
  }
  // Libellé du référentiel plus long que la saisie, par exemple « Haut Ogooue » pour « Haut-Ogooué ».
  const contained = list.filter((item) => {
    const label = normalizeLabel(item.label);
    return n.length >= 4 && (label.startsWith(`${n} `) || label === n);
  });
  return contained.length === 1 ? contained[0].code : null;
}

const STATUS_WORDS = {
  active: ["active", "actif", "actives", "en activite", "a jour", "valide", "en cours"],
  suspended: ["suspendue", "suspendu", "suspension", "en suspens"],
  struck_off: ["radiee", "radie", "radiation", "fermee", "ferme", "cessation", "dissoute"],
};

export function matchStatus(value) {
  const n = normalizeLabel(value);
  if (!n) return null;
  for (const [code, words] of Object.entries(STATUS_WORDS)) {
    if (n === code.replace("_", " ") || words.includes(n)) return code;
  }
  return null;
}

const REF_LABELS = { provinces: "Province", legalForms: "Forme juridique", sectors: "Section", categories: "Catégorie" };

// Autres noms courants d'une même forme juridique.
const LEGAL_FORM_SYNONYMS = { eurl: "SARLU", suarl: "SARLU", scoop: "COOP", scoops: "COOP", tpi: "TPE", ets: "EI" };

function matchField(field, raw, values, refs) {
  if (field.ref === "categories") {
    // Une catégorie se lit toujours dans sa section : « Services » existe à deux endroits.
    return matchReference(raw, (refs.categories ?? []).filter((c) => c.sector_code === values.sector_code));
  }
  const code = matchReference(raw, refs[field.ref] ?? []);
  if (code || field.ref !== "legalForms") return code;
  const synonym = LEGAL_FORM_SYNONYMS[normalizeLabel(raw).replace(/ /g, "")];
  return refs.legalForms?.some((f) => f.code === synonym) ? synonym : null;
}

export function matchGender(value) {
  const n = normalizeLabel(value);
  if (["f", "femme", "feminin", "mme", "madame"].includes(n)) return "F";
  if (["m", "h", "homme", "masculin", "monsieur"].includes(n)) return "M";
  return null;
}

/**
 * Une ligne du fichier vers les valeurs d'une fiche.
 * Retourne { data, messages, error } : data ne contient que les valeurs renseignées et valides.
 */
export function readRow(cells, mapping, refs) {
  const messages = [];
  const values = {};
  for (const field of IMPORT_FIELDS) {
    const index = mapping[field.key];
    if (index == null) continue;
    const raw = String(cells[index] ?? "").replace(/\s+/g, " ").trim();
    if (!raw) continue;

    if (field.ref) {
      const code = matchField(field, raw, values, refs);
      if (code) values[field.key] = code;
      else messages.push(`${REF_LABELS[field.ref]} « ${raw} » non reconnue : laissée vide.`);
    } else if (field.type === "date") {
      const date = parseDate(raw);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
      if (!date) messages.push(`${field.label} « ${raw} » illisible : laissée vide.`);
      else if (date <= "1850-01-01" || date > today) messages.push(`${field.label} « ${raw} » hors période plausible : laissée vide.`);
      else values[field.key] = date;
    } else if (field.type === "gender") {
      const gender = matchGender(raw);
      if (gender) values[field.key] = gender;
      else messages.push(`${field.label} « ${raw} » non reconnu : laissé vide.`);
    } else if (field.type === "integer") {
      const digits = raw.replace(/fcfa|f cfa|[\s\u00a0\u202f.]/gi, "").replace(/,0+$/, "");
      if (/^\d{1,15}$/.test(digits)) values[field.key] = Number(digits);
      else messages.push(`${field.label} « ${raw} » n'est pas un nombre : laissé vide.`);
    } else if (field.key === "status") {
      const status = matchStatus(raw);
      if (status) values.status = status;
      else messages.push(`Statut « ${raw} » non reconnu : la fiche sera créée active.`);
    } else if (field.type === "email") {
      const email = raw.toLowerCase();
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) values[field.key] = email;
      else messages.push(`${field.label} « ${raw} » invalide : laissé vide.`);
    } else {
      values[field.key] = raw;
    }
  }

  const { status, ...rest } = values;
  const parsed = companySchema.safeParse({ ...rest, legal_name: rest.legal_name ?? "", consular_number: rest.consular_number ?? "" });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => {
      const label = IMPORT_FIELDS.find((f) => f.key === i.path[0])?.label ?? i.path[0];
      return `${label} : ${i.message}`;
    });
    return { data: values, messages: [...messages, ...problems], error: true };
  }

  const data = Object.fromEntries(Object.entries({ ...parsed.data, status: status ?? null }).filter(([, v]) => v != null));
  return { data, messages, error: false };
}

// ------------------------------------------------------------------ simulation

const COMPARED = IMPORT_FIELDS.map((f) => f.key).filter((k) => k !== "consular_number" && k !== "status");

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * Simule l'import, ligne par ligne, sans rien écrire.
 * - rows : [{ row_number, cells }]
 * - existing : fiches du référentiel (id + colonnes importables)
 * Retourne { results: [{ row_number, data, outcome, messages, company_id, changes }], stats }.
 */
export function simulateImport(rows, mapping, refs, existing) {
  const byNumber = new Map();
  const byTax = new Map();
  const byName = new Map();
  for (const c of existing) {
    if (c.consular_number) byNumber.set(c.consular_number.toUpperCase(), c);
    if (c.tax_id) byTax.set(c.tax_id.toUpperCase(), c);
    const name = normalizeLabel(c.legal_name);
    if (name && !byName.has(name)) byName.set(name, c);
  }
  const seenNumber = new Map();
  const seenTax = new Map();
  const seenName = new Map();
  const ref = (c) => `${c.legal_name} (${c.consular_number})`;

  const results = rows.map(({ row_number, cells }) => {
    const { data, messages, error } = readRow(cells, mapping, refs);
    const result = { row_number, data, outcome: "error", messages, company_id: null, changes: null };
    if (error) return result;

    const number = data.consular_number?.toUpperCase();
    const tax = data.tax_id?.toUpperCase();
    const name = normalizeLabel(data.legal_name);

    // Doublons à l'intérieur du fichier.
    const repeat = (number && seenNumber.get(number)) || (tax && seenTax.get(tax)) || (!number && seenName.get(name));
    if (number && !seenNumber.has(number)) seenNumber.set(number, row_number);
    if (tax && !seenTax.has(tax)) seenTax.set(tax, row_number);
    if (name && !seenName.has(name)) seenName.set(name, row_number);
    if (repeat) {
      result.outcome = "duplicate";
      messages.push(`Même entreprise que la ligne ${repeat} du fichier : ligne ignorée.`);
      return result;
    }

    // Rapprochement avec le référentiel : par numéro, à défaut par NIF.
    let match = number ? byNumber.get(number) : null;
    if (!match && !number && tax && byTax.get(tax)) {
      match = byTax.get(tax);
      messages.push(`Rapprochée par le NIF de ${ref(match)}.`);
    }

    if (match) {
      const taxOwner = tax ? byTax.get(tax) : null;
      if (taxOwner && taxOwner.id !== match.id) {
        messages.push(`NIF déjà attribué à ${ref(taxOwner)}.`);
        return result;
      }
      const changes = {};
      for (const key of COMPARED) {
        if (data[key] != null && !same(data[key], match[key])) changes[key] = { from: match[key] ?? null, to: data[key] };
      }
      if (data.status && data.status !== match.status) {
        messages.push("Statut différent dans le fichier : non modifié par l'import (utilisez « Changer le statut »).");
      }
      result.company_id = match.id;
      result.outcome = Object.keys(changes).length ? "update" : "unchanged";
      result.changes = Object.keys(changes).length ? changes : null;
      return result;
    }

    // Nouvelle entreprise : refuse un NIF déjà connu, signale un nom identique.
    if (tax && byTax.get(tax)) {
      result.outcome = "duplicate";
      messages.push(`NIF déjà enregistré pour ${ref(byTax.get(tax))}.`);
      return result;
    }
    const homonym = byName.get(name);
    if (homonym && !number) {
      result.outcome = "duplicate";
      messages.push(`Une fiche porte déjà ce nom : ${ref(homonym)}. Ajoutez le numéro consulaire pour la mettre à jour.`);
      return result;
    }
    if (homonym) messages.push(`Nom identique à ${ref(homonym)}, numéro différent : vérifiez qu'il s'agit bien d'une autre entreprise.`);
    if (!number) messages.push("Sans numéro consulaire : un numéro sera attribué à la création.");
    result.outcome = "create";
    return result;
  });

  const stats = { total: results.length, create: 0, update: 0, unchanged: 0, duplicate: 0, error: 0, warnings: 0 };
  for (const r of results) {
    stats[r.outcome]++;
    if (r.outcome !== "error" && r.outcome !== "duplicate" && r.messages.length) stats.warnings++;
  }
  return { results, stats };
}
