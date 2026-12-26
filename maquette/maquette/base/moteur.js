// Petit moteur de requêtes : la partie de l'API Supabase que les écrans de ce poste utilisent.
import { avantLecture, ecrire, supprimer } from "./regles";

// Clés étrangères : [table, colonne, table visée, nom de la contrainte si différent de table_colonne_fkey]
const LIENS = [
  ["company_contacts", "company_id", "companies"],
  ["company_activities", "company_id", "companies"],
  ["company_memberships", "company_id", "companies"],
  ["company_status_history", "company_id", "companies"],
  ["company_messages", "company_id", "companies"],
  ["membership_applications", "company_id", "companies"],
  ["membership_application_files", "application_id", "membership_applications"],
  ["membership_application_files", "document_id", "documents"],
  ["documents", "company_id", "companies"],
  ["documents", "type_id", "document_types"],
  ["documents", "category_id", "document_categories"],
  ["documents", "department_id", "departments"],
  ["documents", "current_version_id", "document_versions", "documents_current_version_fkey"],
  ["document_versions", "document_id", "documents"],
  ["document_relations", "from_document_id", "documents"],
  ["document_relations", "to_document_id", "documents"],
  ["department_members", "department_id", "departments"],
  ["user_roles", "department_id", "departments"],
  ["user_roles", "role_id", "roles"],
  ...[
    ["companies", "created_by"], ["companies", "updated_by"], ["company_status_history", "decided_by"], ["membership_applications", "created_by"],
    ["membership_applications", "registered_by"], ["mailings", "created_by"], ["company_messages", "created_by"], ["documents", "created_by"], ["documents", "updated_by"],
    ["document_versions", "created_by"], ["company_import_batches", "created_by"], ["company_import_batches", "applied_by"], ["company_import_batches", "rolled_back_by"],
  ].map(([t, c]) => [t, c, "profiles"]),
];

/** Découpe à la virgule, hors parenthèses et accolades. */
export function decouper(text) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if ("({".includes(ch)) depth++;
    if (")}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function lireSelection(text) {
  return decouper(text).map((item) => {
    const embed = item.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\s*\(([\s\S]*)\)$/);
    if (embed) return { name: embed[1] ?? embed[2], table: embed[2], hint: embed[3], fields: lireSelection(embed[4]) };
    const [, alias, path] = item.match(/^(?:(\w+):)?([\s\S]+)$/);
    return { name: alias ?? path.split("->>").at(-1), path };
  });
}

function valeur(row, path) {
  const [column, key] = path.split("->>");
  return key ? (row[column]?.[key] ?? null) : row[column];
}

function lien(table, field) {
  const named = (l) => l[3] ?? `${l[0]}_${l[1]}_fkey`;
  const hinted = field.hint && field.hint !== "inner";
  const match = LIENS.filter((l) => (!hinted || named(l) === field.hint) && ((l[0] === table && l[2] === field.table) || (l[0] === field.table && l[2] === table)));
  if (match.length !== 1) throw new Error(`Lien ${table} vers ${field.table} : ${match.length} possible(s)`);
  return match[0];
}

function projeter(table, row, fields) {
  const out = {};
  for (const f of fields) {
    if (f.path === "*") Object.assign(out, row);
    else if (f.path) out[f.name] = valeur(row, f.path) ?? null;
    else {
      const l = lien(table, f);
      if (l[0] === table) {
        const other = avantLecture(f.table).find((r) => r.id === row[l[1]]);
        out[f.name] = other ? projeter(f.table, other, f.fields) : null;
      } else out[f.name] = avantLecture(f.table).filter((r) => r[l[1]] === row.id).map((r) => projeter(f.table, r, f.fields));
    }
  }
  return out;
}

const vide = (v) => v === null || v === undefined;
const texte = (v) => (Array.isArray(v) ? `{${v.join(",")}}` : String(v));
const comparer = (a, b) => {
  if (typeof a === "number") return a - Number(b);
  return typeof a === "string" && typeof b === "string" ? a.localeCompare(b, "fr") : Number(a) - Number(b);
};

function motif(pattern) {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\" && i + 1 < pattern.length) source += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") source += "[\\s\\S]*";
    else if (c === "_") source += "[\\s\\S]";
    else source += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`, "i");
}

const OPERATEURS = {
  eq: (v, x) => !vide(v) && texte(v) === texte(x),
  neq: (v, x) => !vide(v) && texte(v) !== texte(x),
  lt: (v, x) => !vide(v) && (typeof v === "number" ? v < Number(x) : v < x),
  gt: (v, x) => !vide(v) && (typeof v === "number" ? v > Number(x) : v > x),
  lte: (v, x) => !vide(v) && (typeof v === "number" ? v <= Number(x) : v <= x),
  gte: (v, x) => !vide(v) && (typeof v === "number" ? v >= Number(x) : v >= x),
  is: (v, x) => (x === null || x === "null" ? vide(v) : v === (x === true || x === "true")),
  in: (v, x) => x.some((y) => texte(y) === texte(v ?? "")),
  ilike: (v, x) => !vide(v) && motif(x).test(v),
  cs: (v, x) => (Array.isArray(x) ? x : x.slice(1, -1).split(",")).every((y) => v?.includes(y)),
};

function condition(text) {
  const group = text.match(/^(and|or)\(([\s\S]*)\)$/);
  if (group) {
    const tests = decouper(group[2]).map(condition);
    return (row) => (group[1] === "and" ? tests.every((t) => t(row)) : tests.some((t) => t(row)));
  }
  const [, path, not, op, value] = text.match(/^([\w>-]+)\.(not\.)?(\w+)\.([\s\S]*)$/);
  return (row) => OPERATEURS[op](valeur(row, path), value) !== Boolean(not);
}

class Requete {
  constructor(table) {
    this.table = table;
    this.tests = [];
    this.orders = [];
    this.action = "select";
  }
  select(fields = "*", { count, head } = {}) {
    this.fields = lireSelection(fields);
    this.count = count;
    this.head = head;
    return this;
  }
  insert(values) {
    return Object.assign(this, { action: "insert", values });
  }
  update(values) {
    return Object.assign(this, { action: "update", values });
  }
  delete() {
    return Object.assign(this, { action: "delete" });
  }
  filter(path, op, value) {
    const [parent, column] = path.split(".");
    this.tests.push(
      column
        ? (row) => avantLecture(parent).some((r) => r[lien(this.table, { table: parent })[1]] === row.id && OPERATEURS[op](r[column], value))
        : (row) => OPERATEURS[op](valeur(row, path), value),
    );
    return this;
  }
  not(path, op, value) {
    this.tests.push((row) => !OPERATEURS[op](valeur(row, path), value));
    return this;
  }
  or(text) {
    const tests = decouper(text).map(condition);
    this.tests.push((row) => tests.some((t) => t(row)));
    return this;
  }
  order(path, { ascending = true, nullsFirst = !ascending } = {}) {
    this.orders.push({ path, ascending, nullsFirst });
    return this;
  }
  range(from, to) {
    this.window = [from, to + 1];
    return this;
  }
  limit(n) {
    this.window = [0, n];
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  executer() {
    let rows;
    if (this.action === "insert") rows = ecrire(this.table, null, Array.isArray(this.values) ? this.values : [this.values]);
    else {
      rows = avantLecture(this.table).filter((r) => this.tests.every((t) => t(r)));
      if (this.action === "update") rows = ecrire(this.table, rows, this.values);
      if (this.action === "delete") supprimer(this.table, rows);
    }
    const count = this.count ? rows.length : null;
    if (this.head || !this.fields) return { data: null, count, error: null };
    if (this.orders.length) {
      rows = [...rows].sort((a, b) => {
        for (const o of this.orders) {
          const [x, y] = [valeur(a, o.path), valeur(b, o.path)];
          if (vide(x) !== vide(y)) return vide(x) === o.nullsFirst ? -1 : 1;
          const d = vide(x) ? 0 : comparer(x, y);
          if (d) return o.ascending ? d : -d;
        }
        return 0;
      });
    }
    if (this.window) rows = rows.slice(...this.window);
    const data = structuredClone(rows.map((r) => projeter(this.table, r, this.fields)));
    if (this.one) return data.length || this.one === "maybe" ? { data: data[0] ?? null, error: null } : { data: null, error: { code: "PGRST116", message: "Aucune ligne." } };
    return { data, count, error: null };
  }
  then(resolve, reject) {
    return Promise.resolve()
      .then(() => {
        try {
          return this.executer();
        } catch (e) {
          // Règle métier non respectée : même forme d'erreur que l'API. Le reste est un vrai défaut.
          if (e.code) return { data: null, count: null, error: { code: e.code, message: e.message } };
          throw e;
        }
      })
      .then(resolve, reject);
  }
}
for (const op of ["eq", "neq", "lt", "gt", "lte", "gte", "is", "in", "ilike"]) {
  Requete.prototype[op] = function filtrer(path, value) {
    return this.filter(path, op, value);
  };
}
Requete.prototype.contains = function contient(path, value) {
  return this.filter(path, "cs", value);
};

export const from = (table) => new Requete(table);
