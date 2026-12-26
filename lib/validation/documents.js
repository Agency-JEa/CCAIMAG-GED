import { z } from "zod";
import { UUID_RE } from "@/lib/validation/companies";

// Métadonnées d'un document. Les champs obligatoires dépendent du type (requiredFields) :
// vérifiés ici pour un message clair, revérifiés par la base.

const text = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const uuid = (message) => z.string().regex(UUID_RE, message);
const optionalUuid = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || UUID_RE.test(v), "Valeur invalide.");

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

export const REQUIRED_FIELD_LABELS = {
  subject: "Objet",
  description: "Description",
  document_date: "Date du document",
  sender_label: "Émetteur",
  recipient_label: "Destinataire",
  company_id: "Entreprise associée",
  keywords: "Mots-clés",
};

export function parseKeywords(value) {
  const seen = new Set();
  return String(value ?? "")
    .split(/[,;\n]/)
    .map((k) => k.trim().replace(/\s+/g, " ").toLowerCase())
    .filter((k) => k && !seen.has(k) && seen.add(k));
}

export function documentSchema(requiredFields = [], maxRank = 1) {
  return z
    .object({
      title: z.string().trim().min(2, "Intitulé requis.").max(300, "300 caractères au maximum."),
      subject: text(500),
      description: text(5000),
      category_id: uuid("Choisissez une catégorie."),
      type_id: uuid("Choisissez un type."),
      department_id: uuid("Choisissez le service responsable."),
      confidentiality_rank: z.coerce
        .number({ message: "Niveau invalide." })
        .int()
        .min(1)
        .max(maxRank, "Ce niveau dépasse votre habilitation."),
      document_date: text(10)
        .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date invalide.")
        .refine((v) => v === null || (v > "1850-01-01" && v <= today()), "Date hors période plausible."),
      sender_label: text(300),
      recipient_label: text(300),
      company_id: optionalUuid,
      keywords: z
        .string()
        .optional()
        .transform((v) => parseKeywords(v))
        .refine((v) => v.length <= 20, "20 mots-clés au maximum.")
        .refine((v) => v.every((k) => k.length <= 60), "Mot-clé trop long (60 caractères au plus)."),
    })
    .superRefine((v, ctx) => {
      for (const field of requiredFields) {
        const value = v[field];
        if (value == null || (Array.isArray(value) && value.length === 0)) {
          ctx.addIssue({ code: "custom", path: [field], message: `${REQUIRED_FIELD_LABELS[field]} obligatoire pour ce type.` });
        }
      }
    });
}

export const RELATIONS = {
  reply_to: { label: "Répond à", inverse: "A reçu pour réponse" },
  attachment_of: { label: "Pièce jointe de", inverse: "A pour pièce jointe" },
  replaces: { label: "Remplace", inverse: "Remplacé par" },
  related: { label: "Lié à", inverse: "Lié à" },
};

export const DOCUMENT_STATUSES = {
  draft: { label: "Brouillon", tone: "neutral" },
  registered: { label: "Enregistré", tone: "brand" },
  in_progress: { label: "En traitement", tone: "warning" },
  pending_validation: { label: "En attente de validation", tone: "warning" },
  validated: { label: "Validé", tone: "success" },
  closed: { label: "Clos", tone: "neutral" },
  archived: { label: "Archivé", tone: "neutral" },
  cancelled: { label: "Abandonné", tone: "neutral" },
  destroyed: { label: "Éliminé", tone: "danger" },
};

export const SORTS = {
  registered_desc: "Enregistrés récemment",
  registered_asc: "Enregistrés anciennement",
  date_desc: "Date du document, récente d'abord",
  date_asc: "Date du document, ancienne d'abord",
  title_asc: "Intitulé (A à Z)",
  number_asc: "Numéro d'enregistrement",
};
