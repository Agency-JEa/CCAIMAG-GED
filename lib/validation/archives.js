import { z } from "zod";
import { UUID_RE } from "./companies.js";

// Conservation et archives : libellés et règles de saisie. La base revérifie tout.

export const ARCHIVE_PAGE_SIZE = 25;

export const DISPOSITIONS = {
  destroy: { label: "Élimination", hint: "Proposée à l'échéance, après double validation" },
  review: { label: "Tri à l'échéance", hint: "Deux personnes décident : conserver ou éliminer" },
  keep: { label: "Conservation définitive", hint: "Jamais éliminé" },
};

export const START_EVENTS = {
  closure: "Clôture du dossier",
  registration: "Enregistrement",
  document_date: "Date du document",
};

export const REVIEW_STATUSES = {
  open: { label: "À décider", tone: "warning" },
  approved_once: { label: "1 validation sur 2", tone: "warning" },
  approved: { label: "Élimination validée", tone: "danger" },
  kept: { label: "Conservé", tone: "success" },
  postponed: { label: "Reporté", tone: "neutral" },
  destroyed: { label: "Éliminé", tone: "neutral" },
};

export const EVENT_LABELS = {
  archived: "Versé aux archives",
  hold_set: "Gelé pour litige",
  hold_released: "Gel levé",
  review_opened: "Arrivé à échéance",
  review_approved: "Élimination validée",
  review_kept: "Conservé définitivement",
  review_postponed: "Échéance reportée",
  destroyed: "Éliminé",
  exported: "Exporté vers un SAE",
  location_changed: "Lieu ou référence modifié",
};

export const TEXT_STATUSES = {
  pending: { label: "Lecture du texte en attente", tone: "neutral" },
  done: { label: "Texte lu, cherchable", tone: "success" },
  empty: { label: "Aucun texte trouvé", tone: "neutral" },
  needs_ocr: { label: "Scan en attente d'OCR", tone: "warning" },
  unsupported: { label: "Format non lu", tone: "neutral" },
  failed: { label: "Lecture impossible", tone: "danger" },
  destroyed: { label: "Effacé avec le fichier", tone: "neutral" },
};

export const ARCHIVE_TABS = [
  { key: "a-verser", label: "À verser", icon: "upload", anyOf: ["archives.manage"] },
  { key: "archives", label: "Archivés", icon: "archive", anyOf: ["archives.read", "archives.manage"] },
  { key: "echeances", label: "Échéances", icon: "clock", anyOf: ["archives.read", "archives.destroy", "retention.manage"] },
  { key: "revues", label: "Revues", icon: "check", anyOf: ["archives.destroy", "retention.manage", "archives.read"] },
  { key: "gels", label: "Gels", icon: "shield", anyOf: ["archives.hold", "archives.read"] },
  { key: "registre", label: "Registre", icon: "history", anyOf: ["archives.read", "archives.manage", "archives.destroy"] },
];

const optText = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .transform((v) => v || null);

export const reasonSchema = z.string().trim().min(5, "Indiquez un motif (5 caractères au moins).").max(500, "500 caractères au plus.");

export const ruleSchema = z.object({
  target: z.enum(["category", "type"]),
  target_id: z.string().regex(UUID_RE, "Choisissez une catégorie ou un type."),
  duration_years: z.coerce.number({ message: "Durée en années." }).int("Nombre entier d'années.").min(0).max(100, "100 ans au plus."),
  start_event: z.enum(Object.keys(START_EVENTS)),
  disposition: z.enum(Object.keys(DISPOSITIONS)),
  legal_basis: optText(500),
  notes: optText(1000),
  is_provisional: z.boolean(),
});

export const locationSchema = z.object({ location: optText(200), sae_reference: optText(120) });

export function postponeSchema(today) {
  return z.object({
    reason: reasonSchema,
    until: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choisissez une date.")
      .refine((d) => d > today, "Choisissez une date future."),
  });
}

export function disposalLabel(rule) {
  if (!rule) return "Aucune règle";
  const d = DISPOSITIONS[rule.disposition]?.label ?? rule.disposition;
  if (rule.duration_years === 0) return rule.disposition === "keep" ? d : `${d} dès le point de départ`;
  return `${rule.duration_years} an${rule.duration_years > 1 ? "s" : ""} puis ${d.toLowerCase()}`;
}
