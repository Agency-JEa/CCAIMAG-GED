// Données de la maquette : gardées dans le navigateur (IndexedDB), jamais envoyées ailleurs.
import depart from "../donnees.json";

export const BASE = "ccaimag-maquette";
const DAY = 86_400_000;
export const etat = { tables: {}, counters: {} };
export const USER_ID = depart.userId;
export const DEPARTMENT_ID = depart.departmentId;

export function aujourdhui() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
}

/** Données d'origine, avec des dates ramenées à aujourd'hui : la maquette reste fraîche. */
export function donneesDepart(day = aujourdhui(), source = depart) {
  const { tables, counters } = structuredClone({ tables: source.tables, counters: source.counters });
  const shift = Math.round((Date.parse(day) - Date.parse(source.day)) / DAY);
  const from = Number(source.day.slice(0, 4));
  const move = (v) => (v ? (v.length === 10 ? new Date(Date.parse(v) + shift * DAY).toISOString().slice(0, 10) : new Date(Date.parse(v) + shift * DAY).toISOString()) : v);
  const years = Number(day.slice(0, 4)) - from;
  const swap = (v) => (typeof v === "string" ? v.replace(/20\d\d/, (y) => String(Number(y) + years)) : v);

  for (const table of ["companies", "company_contacts", "company_activities", "company_memberships", "company_status_history", "membership_applications", "membership_application_files", "documents", "document_versions"]) {
    for (const r of tables[table]) for (const k of ["created_at", "updated_at", "registered_at", "verified_at", "decided_on", "document_date", "status_changed_on"]) if (r[k]) r[k] = move(r[k]);
  }
  const recent = new Set();
  for (const a of tables.membership_applications) {
    a.paid_on = move(a.paid_on);
    a.signed_on = move(a.signed_on);
    a.year += years;
    a.reference = swap(a.reference);
    a.receipt_reference = swap(a.receipt_reference);
    if (a.company_id) recent.add(a.company_id);
  }
  for (const c of tables.companies) {
    if (!recent.has(c.id)) continue;
    c.registered_on = move(c.registered_on);
    c.consular_number = swap(c.consular_number);
  }
  for (const m of tables.company_memberships) {
    m.year += years;
    const own = recent.has(m.company_id);
    if (m.paid_on) m.paid_on = own ? move(m.paid_on) : swap(m.paid_on);
    m.receipt_reference = swap(m.receipt_reference);
    // En début d'année, une cotisation de février ou mars n'est pas encore passée.
    if (m.paid_on > day) m.paid_on = day;
  }
  for (const d of tables.documents) {
    d.registration_number = swap(d.registration_number);
    d.subject = swap(d.subject);
  }
  // Leurs fichiers sont livrés avec la maquette (public/pieces).
  for (const v of tables.document_versions) v.origine = true;
  return { tables, counters: Object.fromEntries(Object.entries(counters).map(([k, v]) => [k.endsWith("-0") ? k : swap(k), v])) };
}

// ------------------------------------------------------------------ IndexedDB

let opened;
function open() {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("etat");
      r.result.createObjectStore("fichiers");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return opened;
}

async function run(store, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const fichiers = {
  put: (path, blob) => run("fichiers", "readwrite", (s) => s.put(blob, path)),
  get: (path) => run("fichiers", "readonly", (s) => s.get(path)),
  remove: (path) => run("fichiers", "readwrite", (s) => s.delete(path)),
};

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(BASE);
channel?.unref?.(); // Node (tests) : ne garde pas le programme ouvert.
// À augmenter quand la forme des données change : les anciennes laissent la place aux données de départ.
const VERSION = 2; // 2 : jeu de départ réduit à 6 entreprises.
let timer;
let waiting = Promise.resolve();

/** Enregistre tout de suite après l'action en cours (plusieurs écritures = un seul enregistrement). */
export function enregistrer() {
  if (typeof indexedDB === "undefined") return waiting;
  clearTimeout(timer);
  waiting = new Promise((resolve) => {
    timer = setTimeout(async () => {
      try {
        await run("etat", "readwrite", (s) => s.put({ version: VERSION, tables: etat.tables, counters: etat.counters }, "courant"));
        channel?.postMessage("change");
      } catch {
        window.dispatchEvent(new Event("maquette-non-enregistre"));
      }
      resolve();
    }, 20);
  });
  return waiting;
}

/** Attend la fin de l'enregistrement en cours. */
export const enregistre = () => waiting;

export async function charger() {
  let saved;
  try {
    saved = await run("etat", "readonly", (s) => s.get("courant"));
  } catch {
    // Navigation privée sans stockage : la maquette marche, sans garder les données.
  }
  if (saved?.version !== VERSION) saved = null;
  Object.assign(etat, saved ?? donneesDepart());
  if (!saved) await enregistrer();
}

/** Un autre onglet a modifié les données : on les relit. */
export function surChangement(callback) {
  if (!channel) return;
  channel.onmessage = async () => {
    await charger();
    callback();
  };
}

export async function reinitialiser() {
  await run("fichiers", "readwrite", (s) => s.clear()).catch(() => {});
  Object.assign(etat, donneesDepart());
  await enregistrer();
}
