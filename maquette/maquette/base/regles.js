// Règles que la vraie base applique (déclencheurs et fonctions SQL), reprises pour la maquette.
// Les lignes ne sont jamais modifiées sur place : une opération refusée se défait entièrement.
import { IMPORT_FIELDS } from "@/lib/companies/importer";
import { aujourdhui, enregistrer, etat, USER_ID } from "./etat";

/** Taille des fichiers déposés, notée par le stockage pendant l'envoi. */
export const tailles = new Map();

const maintenant = () => new Date().toISOString();
const annee = () => Number(aujourdhui().slice(0, 4));

export class Refus extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function normaliser(...values) {
  return values.filter(Boolean).join(" ").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Colonnes des tables vides au départ (les autres se lisent sur les données d'origine).
const COLONNES = {
  company_messages: ["company_id", "channel", "recipient", "subject", "body"],
  mailings: ["subject", "body", "filters", "is_simulated", "recipient_count", "finished_at"],
  mailing_recipients: ["mailing_id", "company_id", "legal_name", "representative", "email", "status", "error", "processed_at", "attempted_at"],
  company_import_batches: ["file_name", "file_path", "file_size", "sheet_name", "headers", "mapping", "row_count", "status", "allow_updates", "stats", "simulated_at", "applied_at", "applied_by", "rolled_back_at", "rolled_back_by"],
  company_import_rows: ["batch_id", "row_number", "raw", "data", "outcome", "messages", "company_id", "changes", "before", "applied_outcome", "applied_hash"],
};

const DEFAUTS = {
  companies: { status: "active", mailing_opt_out: false },
  company_contacts: { is_primary: false },
  company_activities: { is_main: false },
  company_memberships: { status: "due" },
  membership_applications: { status: "draft", form: {}, pieces: [] },
  mailings: { filters: {}, is_simulated: false, recipient_count: 0 },
  mailing_recipients: { status: "pending" },
  documents: { status: "draft", keywords: [], version_count: 0, confidentiality_rank: 1 },
  document_versions: { status: "pending" },
  company_import_batches: { headers: [], mapping: {}, row_count: 0, status: "uploaded", allow_updates: false, stats: {} },
  company_import_rows: { messages: [] },
};

const lignes = (table) => etat.tables[table] ?? [];
const poser = (table, rows) => {
  etat.tables[table] = rows;
};

/** Tables et vue de suivi, avec leurs colonnes calculées. */
export function avantLecture(table) {
  if (table === "companies") {
    return lignes("companies").map((c) => ({ ...c, search_text: normaliser(c.consular_number, c.legal_name, c.trade_name, c.tax_id, c.legal_representative, c.manager_name, c.city) }));
  }
  if (table === "company_followup") {
    const last = {};
    for (const m of lignes("company_memberships")) if (["paid", "exempt"].includes(m.status)) last[m.company_id] = Math.max(last[m.company_id] ?? 0, m.year);
    return avantLecture("companies").map((c) => ({
      ...c,
      last_paid_year: last[c.id] ?? null,
      missing: [
        ["category_code", "catégorie"],
        ["phone", "téléphone"],
        ["email", "e-mail"],
        ["legal_representative", "mandataire"],
        ["tax_id", "NIF"],
        ["rccm_number", "RCCM"],
      ].flatMap(([k, label]) => (c[k] ? [] : [label])),
    }));
  }
  return lignes(table);
}

function prochainNumero(series, prefix = series) {
  const key = `${series}-${series === "CONS" ? 0 : annee()}`;
  etat.counters[key] = (etat.counters[key] ?? 0) + 1;
  return `${prefix}-${annee()}-${String(etat.counters[key]).padStart(6, "0")}`;
}

const pareil = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

function unique(table, row, test, name) {
  if (lignes(table).some((r) => r.id !== row.id && test(r))) throw new Refus("23505", `duplicate key value violates unique constraint "${name}"`);
}

let motifStatut = "";
let etapeDossier = "";

const AVANT = {
  companies(row, old) {
    if (old) row.consular_number = old.consular_number;
    else row.consular_number = row.consular_number?.trim().toUpperCase() || prochainNumero("CONS");
    unique("companies", row, (r) => pareil(r.consular_number, row.consular_number), "companies_consular_number_key");
    if (row.tax_id) unique("companies", row, (r) => r.tax_id && pareil(r.tax_id, row.tax_id), "companies_tax_id_key");
    if (row.category_code && !lignes("ref_categories").some((c) => c.code === row.category_code && c.sector_code === row.sector_code)) {
      throw new Refus("23514", "Cette catégorie n'appartient pas à la section choisie.");
    }
    if (row.status !== (old?.status ?? "active") || !old) row.status_changed_on ??= aujourdhui();
  },
  company_activities(row) {
    unique("company_activities", row, (r) => r.company_id === row.company_id && r.activity_code === row.activity_code, "company_activities_unique");
  },
  company_memberships(row) {
    unique("company_memberships", row, (r) => r.company_id === row.company_id && r.year === row.year, "company_memberships_company_id_year_key");
    const a = lignes("membership_applications").find((m) => m.company_id === row.company_id && m.year === row.year && m.status === "registered");
    if (a && (row.status !== (a.paid_on ? "paid" : "due") || row.amount !== a.amount || row.paid_on !== a.paid_on || row.receipt_reference !== a.receipt_reference)) {
      throw new Refus("23514", `Cette cotisation suit le dossier ${a.reference} : modifiez le paiement dans ce dossier.`);
    }
  },
  membership_applications(row, old) {
    if (row.paid_on > aujourdhui() || row.signed_on > aujourdhui()) throw new Refus("23514", "Une date ne peut pas être dans le futur.");
    if (!old) row.reference = prochainNumero("ADH");
    else {
      if (row.status !== old.status && etapeDossier !== row.status) throw new Refus("42501", "Changement d'état non autorisé.");
      if (old.status === "cancelled") throw new Refus("23514", "Ce dossier est annulé.");
      if (old.status === "registered") {
        const fixe = (r) => JSON.stringify([r.form, r.kind, r.entity_type, r.year, r.company_id, r.fee_code, r.fee_regime, r.signed_on]);
        if (fixe(row) !== fixe(old)) throw new Refus("23514", "Le contenu d'un dossier enregistré ne se modifie plus : corrigez la fiche.");
        row.amount = old.amount;
        return;
      }
      if (row.status === "registered") Object.assign(row, { registered_at: maintenant(), registered_by: USER_ID });
    }
    if (row.company_id && row.status !== "cancelled") {
      unique("membership_applications", row, (r) => r.company_id === row.company_id && r.year === row.year && r.status !== "cancelled", "membership_applications_one_per_year");
    }
    const fee = lignes("ref_membership_fees").find((f) => f.code === row.fee_code);
    row.amount = { national: fee?.national_amount, foreign: fee?.foreign_amount }[row.fee_regime] ?? null;
  },
  mailings(row) {
    if (row.finished_at && lignes("mailing_recipients").some((r) => r.mailing_id === row.id && r.status === "pending")) {
      throw new Refus("23514", "Des destinataires sont encore en attente.");
    }
  },
};

const APRES = {
  companies(row, old) {
    if (old && old.status === row.status) return;
    ecrire("company_status_history", null, [
      { company_id: row.id, from_status: old?.status ?? null, to_status: row.status, reason: motifStatut || "Création de la fiche", decided_on: row.status_changed_on, decided_by: USER_ID },
    ]);
  },
  membership_applications(row, old) {
    if (old && row.company_id && !old.company_id) {
      const ids = new Set(lignes("membership_application_files").filter((f) => f.application_id === row.id).map((f) => f.document_id));
      ecrire("documents", lignes("documents").filter((d) => ids.has(d.id) && !d.company_id), { company_id: row.company_id });
    }
    if (old?.status === "registered" && (row.paid_on !== old.paid_on || row.receipt_reference !== old.receipt_reference)) {
      ecrire(
        "company_memberships",
        lignes("company_memberships").filter((m) => m.company_id === row.company_id && m.year === row.year),
        { status: row.paid_on ? "paid" : "due", amount: row.amount, paid_on: row.paid_on, receipt_reference: row.receipt_reference },
      );
    }
  },
  membership_application_files(row, old) {
    if (old || row.piece === "formulaire") return;
    const app = lignes("membership_applications").find((a) => a.id === row.application_id);
    if (!app.pieces.includes(row.piece)) ecrire("membership_applications", [app], { pieces: [...app.pieces, row.piece] });
  },
};

// Tables dont l'historique s'affiche sur une fiche ou un document.
const JOURNAL = new Set(["companies", "company_contacts", "company_activities", "company_memberships", "documents", "document_versions", "document_relations"]);

function journaliser(action, table, before, after) {
  if (!JOURNAL.has(table)) return;
  poser("audit_logs", [...lignes("audit_logs"), { id: lignes("audit_logs").length + 1, occurred_at: maintenant(), action: `${table}.${action}`, resource_type: table, resource_id: (after ?? before).id, before, after }]);
}

/** Tout ou rien : en cas de refus, les données reviennent à leur état d'avant. */
export function transaction(work) {
  const before = { tables: { ...etat.tables }, counters: { ...etat.counters } };
  try {
    return work();
  } catch (e) {
    Object.assign(etat, before);
    throw e;
  } finally {
    motifStatut = "";
    etapeDossier = "";
    enregistrer();
  }
}

/** Ajoute des lignes (rows nul) ou applique les mêmes valeurs à des lignes existantes. */
export function ecrire(table, rows, values) {
  const before = { tables: { ...etat.tables }, counters: { ...etat.counters } };
  try {
    const now = maintenant();
    let result;
    if (!rows) {
      const columns = COLONNES[table] ?? Object.keys(lignes(table)[0] ?? {});
      const numeric = table === "mailing_recipients" || table === "company_import_rows";
      const start = lignes(table).length;
      result = values.map((v, i) => {
        const row = {
          ...Object.fromEntries(columns.map((c) => [c, null])),
          ...structuredClone(DEFAUTS[table]),
          created_by: USER_ID,
          created_at: now,
          ...("updated_at" in (lignes(table)[0] ?? {}) && { updated_at: now, updated_by: null }),
          ...structuredClone(v),
          id: numeric ? start + i + 1 : crypto.randomUUID(),
        };
        AVANT[table]?.(row, null);
        return row;
      });
      poser(table, [...lignes(table), ...result]);
      result.forEach((row) => {
        journaliser("insert", table, null, row);
        APRES[table]?.(row, null);
      });
    } else {
      const key = (r) => r.id ?? r.code;
      const pairs = rows.map((r) => {
        const old = lignes(table).find((x) => key(x) === key(r));
        const row = { ...old, ...structuredClone(values), ...("updated_at" in old && { updated_at: now, updated_by: USER_ID }) };
        delete row.search_text;
        AVANT[table]?.(row, old);
        return [row, old];
      });
      const next = new Map(pairs.map(([row]) => [key(row), row]));
      poser(table, lignes(table).map((r) => next.get(key(r)) ?? r));
      pairs.forEach(([row, old]) => {
        journaliser("update", table, old, row);
        APRES[table]?.(row, old);
      });
      result = pairs.map(([row]) => row);
    }
    enregistrer();
    return result;
  } catch (e) {
    Object.assign(etat, before);
    throw e;
  }
}

export function supprimer(table, rows) {
  const ids = new Set(rows.map((r) => r.id));
  poser(table, lignes(table).filter((r) => !ids.has(r.id)));
  rows.forEach((r) => journaliser("delete", table, r, null));
  enregistrer();
}

// ------------------------------------------------------------------ fonctions de la base

const CHAMPS_FICHE = [
  "legal_name", "trade_name", "legal_form_code", "sector_code", "category_code", "activity_label", "founded_on", "tax_id", "tax_id_date", "cnss_number", "cnss_date",
  "rccm_number", "rccm_date", "statistical_number", "address", "city", "province_code", "phone", "email", "website", "whatsapp", "legal_representative",
  "representative_gender", "nationality", "employees_men", "employees_women", "revenue_national", "revenue_international", "branch_international", "branch_regional",
];
const NOMBRES = new Set(["employees_men", "employees_women", "revenue_national", "revenue_international"]);
const valeurFiche = (k, v) => (v === "" || v == null ? null : NOMBRES.has(k) ? Number(v) : v);

function enregistrerDossier({ p_id }) {
  let a = lignes("membership_applications").find((x) => x.id === p_id);
  if (!a) throw new Refus("P0002", "Dossier introuvable.");
  if (a.status !== "draft") throw new Refus("22023", "Ce dossier est déjà traité.");
  const { form } = a;
  if (!form.legal_name?.trim() || !form.sector_code || !form.category_code) throw new Refus("22023", "Raison sociale, section et catégorie sont nécessaires pour enregistrer.");
  if (a.amount == null) throw new Refus("22023", "Choisissez le tarif avant d'enregistrer.");
  const values = Object.fromEntries(CHAMPS_FICHE.filter((k) => k in form).map((k) => [k, valeurFiche(k, form[k])]));
  const [company] = a.company_id
    ? ecrire("companies", lignes("companies").filter((c) => c.id === a.company_id), values)
    : ecrire("companies", null, [{ ...values, consular_number: form.consular_number || null, registered_on: a.signed_on ?? aujourdhui() }]);

  for (const c of form.contacts ?? []) {
    if (!c.full_name?.trim()) continue;
    const contact = { full_name: c.full_name.trim(), phone: c.phone || null, email: c.email || null };
    const mine = lignes("company_contacts").filter((x) => x.company_id === company.id);
    const same = mine.filter((x) => x.role === c.role);
    if (same.length) ecrire("company_contacts", same, contact);
    else ecrire("company_contacts", null, [{ ...contact, company_id: company.id, role: c.role, is_primary: !mine.some((x) => x.is_primary) }]);
  }

  const due = lignes("company_memberships").filter((m) => m.company_id === company.id && m.year === a.year);
  if (["paid", "exempt"].includes(due[0]?.status)) throw new Refus("22023", `La cotisation ${a.year} de cette entreprise est déjà réglée.`);
  etapeDossier = "registered";
  [a] = ecrire("membership_applications", [a], { status: "registered", company_id: company.id });
  const payment = { status: a.paid_on ? "paid" : "due", amount: a.amount, paid_on: a.paid_on, receipt_reference: a.receipt_reference };
  if (due.length) ecrire("company_memberships", due, payment);
  else ecrire("company_memberships", null, [{ company_id: company.id, year: a.year, ...payment }]);
  return company.id;
}

function cibles(f) {
  const refused = new Set(lignes("companies").filter((c) => c.mailing_opt_out && c.email).map((c) => c.email.toLowerCase()));
  return avantLecture("company_followup")
    .filter((c) => c.status === "active")
    .filter((c) => (!f.sector || c.sector_code === f.sector) && (!f.category || c.category_code === f.category) && (!f.province || c.province_code === f.province))
    .filter((c) => (f.dues === "late" ? (c.last_paid_year ?? 0) < annee() : f.dues === "paid" ? c.last_paid_year >= annee() : true))
    .map((c) => ({ ...c, mailing_opt_out: c.mailing_opt_out || refused.has(c.email?.toLowerCase()) }));
}

function destinataires(filters) {
  const byEmail = new Map();
  for (const c of cibles(filters).sort((a, b) => a.legal_name.localeCompare(b.legal_name, "fr"))) {
    if (c.email && !c.mailing_opt_out && !byEmail.has(c.email.toLowerCase())) byEmail.set(c.email.toLowerCase(), c);
  }
  return [...byEmail.values()];
}

const FORMES = /\b(sarl|sarlu|suarl|eurl|sas|sa|gie|ets|etablissements?|societe|entreprise)\b/g;
function trigrammes(text) {
  const set = new Set();
  for (const word of text.split(/[^a-z0-9]+/).filter(Boolean)) for (let i = 0, w = `  ${word} `; i < w.length - 2; i++) set.add(w.slice(i, i + 3));
  return set;
}
function ressemblance(a, b) {
  const [x, y] = [trigrammes(a), trigrammes(b)];
  const common = [...x].filter((t) => y.has(t)).length;
  return common / (x.size + y.size - common || 1);
}

const COLONNES_IMPORT = IMPORT_FIELDS.map((f) => f.key);
const empreinte = (c) => JSON.stringify(c, (k, v) => (["updated_at", "updated_by"].includes(k) ? undefined : v));
const majLigne = (r, values) => ecrire("company_import_rows", [r], values);

function lireImport(id, states, message) {
  const batch = lignes("company_import_batches").find((b) => b.id === id);
  if (!batch || !states.includes(batch.status)) throw new Refus("22023", message);
  return batch;
}
const lignesImport = (id) => lignes("company_import_rows").filter((r) => r.batch_id === id);

function appliquerImport({ p_batch_id, p_allow_updates }) {
  const batch = lireImport(p_batch_id, ["simulated"], "Cet import doit d'abord être simulé.");
  const stats = { created: 0, updated: 0, conflicts: 0, skipped: 0 };
  motifStatut = `Repris du fichier consulaire (import ${batch.file_name})`;
  for (const r of lignesImport(batch.id).filter((x) => ["create", "update"].includes(x.outcome))) {
    const data = Object.fromEntries(Object.entries(r.data ?? {}).filter(([k, v]) => COLONNES_IMPORT.includes(k) && v != null && v !== ""));
    const conflict = (text) => {
      majLigne(r, { applied_outcome: "conflict", messages: [...r.messages, text] });
      stats.conflicts++;
    };
    if (r.outcome === "create") {
      const note = [];
      if ((data.status ?? "active") !== "active") {
        delete data.status;
        note.push("Créée active : le statut du fichier demande le droit de changer le statut.");
      }
      try {
        const [c] = ecrire("companies", null, [{ ...data, import_batch_id: batch.id }]);
        majLigne(r, { applied_outcome: "created", company_id: c.id, applied_hash: empreinte(c), messages: [...r.messages, ...note] });
        stats.created++;
      } catch (e) {
        if (!e.code) throw e;
        conflict(`Non importée : ${e.code === "23505" ? "ce numéro ou ce NIF existe déjà." : e.message}`);
      }
    } else if (p_allow_updates && r.company_id && r.changes) {
      const c = lignes("companies").find((x) => x.id === r.company_id);
      if (!c || !(pareil(c.consular_number, data.consular_number) || (c.tax_id && pareil(c.tax_id, data.tax_id)))) {
        conflict("Fiche introuvable ou ne correspondant pas à la ligne.");
        continue;
      }
      const keys = Object.keys(r.changes).filter((k) => k in data && !["consular_number", "status"].includes(k));
      const fresh = keys.filter((k) => String(c[k] ?? "") === String(r.changes[k].from ?? ""));
      const stale = keys.filter((k) => !fresh.includes(k));
      const messages = stale.length ? [...r.messages, `Non remplacé, modifié depuis la simulation : ${stale.join(", ")}.`] : r.messages;
      if (!fresh.length) {
        majLigne(r, { applied_outcome: "skipped", messages });
        stats.skipped++;
        continue;
      }
      try {
        const [after] = ecrire("companies", [c], Object.fromEntries(fresh.map((k) => [k, data[k]])));
        majLigne(r, { applied_outcome: "updated", before: c, applied_hash: empreinte(after), messages });
        stats.updated++;
      } catch (e) {
        if (!e.code) throw e;
        conflict(`Mise à jour refusée : ${e.code === "23505" ? "ce NIF existe déjà." : e.message}`);
      }
    } else {
      majLigne(r, { applied_outcome: "skipped" });
      stats.skipped++;
    }
  }
  ecrire("company_import_batches", [batch], { status: "applied", allow_updates: p_allow_updates, applied_at: maintenant(), applied_by: USER_ID, stats: { ...batch.stats, ...stats } });
  return stats;
}

function annulerImport({ p_batch_id }) {
  const batch = lireImport(p_batch_id, ["applied"], "Seul un import appliqué peut être annulé.");
  const stats = { removed: 0, restored: 0, kept: 0 };
  const tied = (id) =>
    ["company_contacts", "company_activities", "company_memberships", "documents", "membership_applications", "company_messages"].some((t) => lignes(t).some((r) => r.company_id === id)) ||
    lignes("company_status_history").some((h) => h.company_id === id && h.from_status);
  for (const r of lignesImport(batch.id).filter((x) => ["created", "updated"].includes(x.applied_outcome)).reverse()) {
    const c = lignes("companies").find((x) => x.id === r.company_id);
    const reason = !c
      ? null
      : empreinte(c) !== r.applied_hash
        ? "Conservée : modifiée par un agent après l'import."
        : r.applied_outcome === "created" && tied(c.id)
          ? "Conservée : contacts, activités, adhésions, décisions ou documents ajoutés depuis l'import."
          : null;
    if (reason) {
      majLigne(r, { applied_outcome: "kept", messages: [...r.messages, reason] });
      stats.kept++;
      continue;
    }
    if (c && r.applied_outcome === "created") {
      supprimer("companies", [c]);
      supprimer("company_status_history", lignes("company_status_history").filter((h) => h.company_id === c.id));
      stats.removed++;
    } else if (c) {
      ecrire("companies", [c], Object.fromEntries(Object.keys(r.changes).filter((k) => !["consular_number", "status"].includes(k)).map((k) => [k, r.before[k]])));
      stats.restored++;
    }
    majLigne(r, { applied_outcome: "rolled_back" });
  }
  ecrire("company_import_batches", [batch], { status: "rolled_back", rolled_back_at: maintenant(), rolled_back_by: USER_ID, stats: { ...batch.stats, ...stats } });
  return stats;
}

function simulerImport({ p_batch_id, p_rows }) {
  const batch = lireImport(p_batch_id, ["uploaded", "simulated"], "Cet import ne peut pas être simulé.");
  const results = new Map(p_rows.map((r) => [r.row_number, r]));
  poser("company_import_rows", lignes("company_import_rows").map((r) => {
    if (r.batch_id !== batch.id) return r;
    const x = results.get(r.row_number);
    return { ...r, data: x.data ?? null, outcome: x.outcome, messages: x.messages ?? [], company_id: x.company_id ?? null, changes: x.changes ?? null };
  }));
  const rows = lignesImport(batch.id);
  const count = (o) => rows.filter((r) => r.outcome === o).length;
  const stats = { total: rows.length };
  for (const o of ["create", "update", "unchanged", "duplicate", "error"]) stats[o] = count(o);
  stats.warnings = rows.filter((r) => ["create", "update", "unchanged"].includes(r.outcome) && r.messages.length).length;
  ecrire("company_import_batches", [batch], { status: "simulated", stats, simulated_at: maintenant() });
  return rows.length;
}

function historique(id, own, linked, column, origin) {
  const author = lignes("profiles")[0].full_name;
  const events = lignes("audit_logs")
    .filter((a) => (a.resource_type === own && a.resource_id === id) || (linked.includes(a.resource_type) && (a.after ?? a.before)[column] === id))
    .map((a) => ({ ...a, full_name: author }));
  const row = lignes(own).find((r) => r.id === id);
  // Fiches d'origine : leur création précède le journal de la maquette.
  if (row && !events.some((e) => e.action === `${own}.insert`)) events.unshift({ id: 0, occurred_at: row.created_at, action: `${own}.insert`, resource_type: own, full_name: author, before: null, after: origin(row) });
  return events.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id);
}

function controlerFichier({ p_version_id, p_sha256, p_mime_type }) {
  const version = lignes("document_versions").find((v) => v.id === p_version_id && v.status === "pending");
  if (!version) throw new Refus("22023", "Version introuvable ou déjà contrôlée.");
  const doc = lignes("documents").find((d) => d.id === version.document_id);
  const number = Math.max(0, ...lignes("document_versions").filter((v) => v.document_id === doc.id).map((v) => v.version_number ?? 0)) + 1;
  ecrire("document_versions", [version], { status: "verified", version_number: number, mime_type: p_mime_type, sha256: p_sha256, size_bytes: tailles.get(version.storage_path) ?? null, verified_at: maintenant() });
  const [saved] = ecrire("documents", [doc], {
    current_version_id: version.id,
    version_count: doc.version_count + 1,
    status: doc.status === "draft" ? "registered" : doc.status,
    registration_number: doc.registration_number ?? prochainNumero("DOC", "CCAIMAG"),
    registered_at: doc.registered_at ?? maintenant(),
  });
  return { registration_number: saved.registration_number, version_number: number, discarded_paths: [] };
}

function chercherDocuments(p) {
  const words = normaliser(p.p_query).split(/\s+/).filter(Boolean);
  const inside = (value, wanted) => !wanted || normaliser(value).includes(normaliser(wanted));
  const children = lignes("document_categories").filter((c) => c.parent_id === p.p_category_id).map((c) => c.id);
  const rows = lignes("documents")
    .map((d) => {
      const c = lignes("companies").find((x) => x.id === d.company_id);
      return { ...d, legal_name: c?.legal_name ?? null, consular_number: c?.consular_number ?? null };
    })
    .filter((d) => !["draft", "cancelled"].includes(d.status))
    .filter((d) => !p.p_category_id || d.category_id === p.p_category_id || children.includes(d.category_id))
    .filter((d) => [["type_id"], ["department_id"], ["status"], ["confidentiality_rank"], ["company_id"]].every(([k]) => p[`p_${k}`] == null || String(d[k]) === String(p[`p_${k}`])))
    .filter((d) => !p.p_keyword || d.keywords.includes(p.p_keyword.trim().toLowerCase()))
    .filter((d) => inside(d.sender_label, p.p_sender) && inside(d.recipient_label, p.p_recipient))
    .filter((d) => (!p.p_date_from || d.document_date >= p.p_date_from) && (!p.p_date_to || (d.document_date && d.document_date <= p.p_date_to)))
    .filter((d) => {
      const text = normaliser(d.registration_number, d.title, d.subject, d.description, d.sender_label, d.recipient_label, d.keywords.join(" "), d.legal_name, d.consular_number);
      return words.every((w) => text.includes(w));
    });
  const [key, way] = { date_desc: ["document_date", -1], date_asc: ["document_date", 1], title_asc: ["title", 1], number_asc: ["registration_number", 1], registered_asc: ["registered_at", 1] }[p.p_sort] ?? ["registered_at", -1];
  rows.sort((a, b) => (!a[key] - !b[key]) || way * String(a[key] ?? "").localeCompare(String(b[key] ?? ""), "fr"));
  const from = p.p_offset ?? 0;
  return rows.slice(from, from + (p.p_limit ?? 25)).map((d) => ({ ...d, total_count: rows.length }));
}

const FONCTIONS = {
  my_permissions: () => [
    ...["companies.read", "companies.write", "companies.message", "companies.import", "companies.export", "memberships.manage", "dashboard.view"].map((code) => ({ code, scope: "all", department_id: null })),
    ...["documents.create", "documents.read"].map((code) => ({ code, scope: "department", department_id: null })),
  ],
  register_membership_application: enregistrerDossier,
  cancel_membership_application({ p_id }) {
    const a = lignes("membership_applications").filter((x) => x.id === p_id && x.status === "draft");
    if (!a.length) throw new Refus("P0002", "Dossier introuvable ou déjà traité.");
    etapeDossier = "cancelled";
    ecrire("membership_applications", a, { status: "cancelled" });
  },
  similar_companies({ p_name, p_exclude }) {
    const clean = (v) => normaliser(v).replace(FORMES, " ").trim();
    const q = clean(p_name);
    if (q.length < 3) return [];
    return lignes("companies")
      .filter((c) => c.id !== p_exclude)
      .map((c) => ({ ...c, score: Math.max(ressemblance(q, clean(c.legal_name)), ressemblance(q, normaliser(c.trade_name)), normaliser(c.legal_name).includes(q) ? 0.6 : 0) }))
      .filter((c) => c.score >= 0.4)
      .sort((a, b) => b.score - a.score || a.legal_name.localeCompare(b.legal_name, "fr"))
      .slice(0, 5)
      .map(({ id, consular_number, legal_name, city, status }) => ({ id, consular_number, legal_name, city, status }));
  },
  company_history: ({ p_company_id }) => historique(p_company_id, "companies", ["company_contacts", "company_activities", "company_memberships"], "company_id", (r) => r),
  mailing_audience({ p_filters }) {
    const rows = cibles(p_filters);
    return {
      targeted: rows.length,
      reachable: destinataires(p_filters).length,
      without_email: rows.filter((c) => !c.email && !c.mailing_opt_out).length,
      opted_out: rows.filter((c) => c.mailing_opt_out).length,
    };
  },
  create_mailing({ p_subject, p_body, p_filters, p_simulated }) {
    const people = destinataires(p_filters);
    if (!people.length) throw new Refus("22023", "Aucune entreprise joignable avec ces critères.");
    const [m] = ecrire("mailings", null, [{ subject: p_subject.trim(), body: p_body.trim(), filters: p_filters, is_simulated: p_simulated, recipient_count: people.length }]);
    ecrire("mailing_recipients", null, people.map((c) => ({ mailing_id: m.id, company_id: c.id, legal_name: c.legal_name, representative: c.legal_representative, email: c.email })));
    return m.id;
  },
  save_import_simulation: simulerImport,
  apply_company_import: appliquerImport,
  rollback_company_import: annulerImport,
  search_documents: chercherDocuments,
  document_category_counts() {
    const counts = new Map();
    for (const d of lignes("documents")) if (!["draft", "cancelled"].includes(d.status)) counts.set(d.category_id, (counts.get(d.category_id) ?? 0) + 1);
    return [...counts].map(([category_id, document_count]) => ({ category_id, document_count }));
  },
  document_history: ({ p_document_id }) => historique(p_document_id, "documents", ["document_versions"], "document_id", (r) => ({ ...r, status: "draft", registration_number: null })),
  can_add_document_version: ({ p_document_id }) => lignes("documents").some((d) => d.id === p_document_id && ["draft", "registered"].includes(d.status)),
  reject_document_version({ p_version_id, p_reason }) {
    const v = lignes("document_versions").filter((x) => x.id === p_version_id && x.status === "pending");
    if (v.length) ecrire("document_versions", v, { status: "rejected", rejection_reason: p_reason });
    return v.length > 0;
  },
  verify_document_version: controlerFichier,
  document_file_access({ p_version_id }) {
    const v = lignes("document_versions").find((x) => x.id === p_version_id && x.status === "verified");
    if (!v) throw new Refus("42501", "Fichier introuvable ou non autorisé.");
    return [v];
  },
  mark_notifications_read: () => 0,
};
// Circuits, conservation, certificats et courrier : hors du poste présenté.
const VIDES = new Set(["my_tasks", "document_retention", "search_mail", "search_certificates", "workflow_available_actions", "workflow_choices"]);

export async function rpc(name, params = {}) {
  if (VIDES.has(name)) return { data: [], error: null };
  if (!FONCTIONS[name]) throw new Error(`Fonction ${name} absente de la maquette.`);
  try {
    return { data: structuredClone(transaction(() => FONCTIONS[name](params)) ?? null), error: null };
  } catch (e) {
    if (e.code) return { data: null, error: { code: e.code, message: e.message } };
    throw e;
  }
}
