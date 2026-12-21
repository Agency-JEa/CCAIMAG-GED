import { z } from "zod";
import { UUID_RE } from "@/lib/validation/companies";

export const CHANNELS = {
  post: "Courrier postal",
  hand: "Remis en main propre",
  email: "Courrier électronique",
  courier: "Coursier ou transporteur",
  other: "Autre",
};

export const PRIORITIES = {
  normal: "Normale",
  urgent: "Urgente",
};

// Avancement d'un circuit, pour les listes et les filtres.
export const MAIL_STATES = {
  running: "En cours",
  overdue: "En retard",
  done: "Terminés",
};

export const INSTANCE_STATUSES = {
  running: { label: "En cours", tone: "warning" },
  completed: { label: "Terminé", tone: "success" },
  rejected: { label: "Refusé", tone: "danger" },
  cancelled: { label: "Annulé", tone: "neutral" },
};

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
}

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .transform((v) => v || null);

const optionalUuid = z
  .string()
  .trim()
  .refine((v) => v === "" || UUID_RE.test(v), "Valeur invalide.")
  .transform((v) => v || null);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.");

export const incomingMailSchema = z
  .object({
    sender_name: z.string().trim().min(2, "Indiquez l'expéditeur.").max(300, "300 caractères au plus."),
    sender_reference: optionalText(100),
    sender_company_id: optionalUuid,
    received_on: isoDate.refine((v) => v <= today(), "La date de réception ne peut pas être dans le futur."),
    channel: z.enum(Object.keys(CHANNELS), { message: "Choisissez le mode de réception." }),
    priority: z.enum(Object.keys(PRIORITIES), { message: "Choisissez la priorité." }),
    response_due_on: z
      .string()
      .trim()
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date invalide.")
      .transform((v) => v || null),
  })
  .refine((v) => !v.response_due_on || v.response_due_on >= v.received_on, {
    path: ["response_due_on"],
    message: "La réponse ne peut pas être attendue avant la réception.",
  });

export const outgoingMailSchema = z.object({
  recipient_name: z.string().trim().min(2, "Indiquez le destinataire.").max(300, "300 caractères au plus."),
  recipient_company_id: optionalUuid,
  recipient_address: optionalText(500),
  recipient_email: z
    .string()
    .trim()
    .max(254, "Adresse trop longue.")
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Adresse électronique invalide.")
    .transform((v) => v || null),
  in_reply_to: optionalUuid,
});

export const MAIL_FIELDS = {
  incoming: ["sender_name", "sender_reference", "sender_company_id", "received_on", "channel", "priority", "response_due_on"],
  outgoing: ["recipient_name", "recipient_company_id", "recipient_address", "recipient_email", "in_reply_to"],
};
