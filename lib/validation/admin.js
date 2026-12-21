import { z } from "zod";
import { UUID_RE } from "./companies.js";

// Règles de saisie de l'administration. La base revérifie tout (RLS, déclencheurs).

export const ADMIN_PAGE_SIZE = 25;
export const AUDIT_PAGE_SIZE = 50;

export const SCOPES = { own: "Ses dossiers", department: "Son service", all: "Toute la Chambre" };

export const MODULE_LABELS = {
  dashboard: "Tableau de bord",
  documents: "Documents",
  mail: "Courrier",
  workflow: "Circuits",
  companies: "Fichier consulaire",
  certificates: "Certificats d'origine",
  classification: "Plan de classement",
  archives: "Archives",
  retention: "Conservation",
  audit: "Journal",
  admin: "Administration",
};

// Paramètres modifiables ici ; les autres restent affichés en lecture.
export const EDITABLE_SETTINGS = {
  "organisation.nom": { label: "Nom de l'organisation", kind: "text" },
  "organisation.sigle": { label: "Sigle", kind: "text" },
  "circuits.heure_echeance": { label: "Heure d'échéance des tâches", kind: "int", min: 8, max: 20, suffix: "h, heure de Libreville" },
  "circuits.alerte_echeance_heures": { label: "Alerte avant l'échéance", kind: "int", min: 1, max: 168, suffix: "heures" },
};

const uuid = z.string().regex(UUID_RE, "Valeur invalide.");
const uuidOrNull = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || UUID_RE.test(v), "Valeur invalide.");
const optional = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((v) => (v === "" ? null : v));

export const inviteSchema = z.object({
  full_name: z.string().trim().min(3, "Nom complet requis.").max(120, "120 caractères au maximum."),
  email: z.string().trim().toLowerCase().email("Adresse électronique invalide.").max(254),
  job_title: optional(120),
  department_id: uuid,
  role_id: uuid,
});

export const profileSchema = z.object({
  full_name: z.string().trim().min(3, "Nom complet requis.").max(120, "120 caractères au maximum."),
  job_title: optional(120),
  phone: optional(40),
});

export const departmentSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,16}$/, "2 à 16 lettres majuscules, chiffres, tiret."),
  name: z.string().trim().min(2, "Nom requis.").max(160, "160 caractères au maximum."),
  description: optional(500),
  parent_id: uuidOrNull,
  head_user_id: uuidOrNull,
  is_active: z.boolean(),
});

export const roleSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z_]{2,40}$/, "2 à 40 lettres minuscules ou soulignés."),
  name: z.string().trim().min(2, "Nom requis.").max(120, "120 caractères au maximum."),
  description: optional(500),
});

export const stepSchema = z.object({
  label: z.string().trim().min(2, "Libellé requis.").max(120, "120 caractères au maximum."),
  sla_days: z.coerce.number({ message: "Nombre de jours invalide." }).int("Nombre entier attendu.").min(0, "0 au minimum.").max(60, "60 jours au maximum."),
});

export const holidaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide."),
  label: z.string().trim().min(2, "Libellé requis.").max(120, "120 caractères au maximum."),
});

export function errorsOf(issues) {
  const errors = {};
  for (const i of issues) if (i.path[0] && !errors[i.path[0]]) errors[i.path[0]] = i.message;
  return errors;
}

// Libellé lisible d'une action du journal (resource.opération).
const RESOURCE_LABELS = {
  profiles: "Compte",
  user_roles: "Rôle d'un agent",
  department_members: "Rattachement",
  departments: "Service",
  roles: "Rôle",
  role_permissions: "Droits d'un rôle",
  app_settings: "Paramètre",
  holidays: "Jour férié",
  numbering_series: "Numérotation",
  confidentiality_levels: "Niveau de confidentialité",
  workflow_steps: "Étape de circuit",
  documents: "Document",
  document_versions: "Version de document",
  document_relations: "Lien entre documents",
  mail_incoming: "Courrier entrant",
  mail_outgoing: "Courrier sortant",
  workflow_instances: "Circuit",
  workflow_tasks: "Tâche",
  companies: "Entreprise",
  company_contacts: "Contact d'entreprise",
  company_activities: "Activité d'entreprise",
  company_import_batches: "Import",
  origin_certificate_requests: "Certificat d'origine",
  origin_certificate_attachments: "Pièce de certificat",
  document_categories: "Catégorie",
  document_types: "Type de document",
  auth: "Connexion",
};
const OPERATION_LABELS = { insert: "création", update: "modification", delete: "suppression" };
const ACTION_LABELS = {
  "auth.sign_in": "Connexion",
  "auth.sign_in_failed": "Connexion refusée (mot de passe)",
  "auth.sign_in_throttled": "Connexion bloquée (trop d'essais)",
  "auth.sign_in_refused": "Connexion refusée (compte désactivé)",
  "auth.sign_out": "Déconnexion",
  "auth.password_changed": "Mot de passe changé",
  "auth.mfa_enrolled": "Double authentification activée",
  "auth.mfa_removed": "Double authentification retirée",
  "auth.mfa_failed": "Code de double authentification refusé",
  "auth.mfa_verified": "Double authentification vérifiée",
  "auth.password_reset_requested": "Réinitialisation du mot de passe demandée",
  "documents.previewed": "Document consulté",
  "documents.downloaded": "Document téléchargé",
  "companies.exported": "Export du fichier consulaire",
  "workflow.start": "Circuit : démarrage",
  "workflow.submit": "Circuit : transmission",
  "workflow.approve": "Circuit : visa ou signature",
  "workflow.reject": "Circuit : rejet",
  "workflow.request_changes": "Circuit : renvoi pour correction",
  "workflow.instruct": "Circuit : annotation",
  "workflow.assign_department": "Circuit : attribution à un service",
  "workflow.assign_user": "Circuit : attribution à un agent",
  "workflow.record_delivery": "Circuit : remise",
  "workflow.record_sending": "Circuit : envoi",
  "workflow.take": "Circuit : prise en charge",
  "workflow.release": "Circuit : remise au pot commun",
  "workflow.comment": "Circuit : commentaire",
};

export function resourceLabel(type) {
  return RESOURCE_LABELS[type] ?? type;
}

export function actionLabel(action) {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const [res, op] = String(action).split(".");
  if (OPERATION_LABELS[op]) return `${resourceLabel(res)} : ${OPERATION_LABELS[op]}`;
  return String(action).replaceAll("_", " ").replaceAll(".", " : ");
}
