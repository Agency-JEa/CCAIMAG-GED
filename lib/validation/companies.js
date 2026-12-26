import { z } from "zod";

export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Adresse e-mail invalide.");

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

export const optionalPastDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date invalide.")
  .refine((v) => v === null || (v > "1850-01-01" && v <= today()), "Date hors période plausible.");

const optionalCode = optionalText(16);

/** Nombre entier facultatif : espaces et points de milliers acceptés (« 15 000 000 »). */
export const optionalInteger = (max) =>
  z
    .union([z.string(), z.number()])
    .nullable()
    .optional()
    .transform((v) => String(v ?? "").replace(/fcfa|[\s\u00a0\u202f.]/gi, ""))
    .refine((v) => v === "" || (/^\d{1,15}$/.test(v) && Number(v) <= max), "Nombre entier attendu.")
    .transform((v) => (v === "" ? null : Number(v)));

const optionalGender = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || v === "F" || v === "M", "Choisissez Femme ou Homme.");

export const companySchema = z.object({
  consular_number: z
    .string()
    .trim()
    .toUpperCase()
    .max(40, "40 caractères au maximum.")
    .refine((v) => v === "" || /^[A-Z0-9][A-Z0-9 /._-]*$/.test(v), "Lettres, chiffres, espace, / . _ - uniquement.")
    .transform((v) => (v === "" ? null : v))
    .optional(),
  legal_name: z.string().trim().min(1, "La raison sociale est obligatoire.").max(300),
  trade_name: optionalText(300),
  legal_form_code: optionalCode,
  sector_code: optionalCode,
  category_code: optionalCode,
  activity_label: optionalText(300),
  founded_on: optionalPastDate,
  registered_on: optionalPastDate,
  tax_id: optionalText(40).transform((v) => (v ? v.toUpperCase() : v)),
  tax_id_date: optionalPastDate,
  cnss_number: optionalText(60),
  cnss_date: optionalPastDate,
  rccm_number: optionalText(60),
  rccm_date: optionalPastDate,
  statistical_number: optionalText(60),
  address: optionalText(500),
  city: optionalText(120),
  province_code: optionalCode,
  phone: optionalText(40),
  email: optionalEmail,
  website: optionalText(200),
  whatsapp: optionalText(40),
  // Absent du formulaire ou du fichier importé : reste indéfini, la fiche garde sa valeur.
  mailing_opt_out: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  legal_representative: optionalText(200),
  representative_gender: optionalGender,
  nationality: optionalText(80),
  employees_men: optionalInteger(1_000_000),
  employees_women: optionalInteger(1_000_000),
  revenue_national: optionalInteger(999_999_999_999_999),
  revenue_international: optionalInteger(999_999_999_999_999),
  branch_international: optionalText(200),
  branch_regional: optionalText(200),
  manager_name: optionalText(200),
  manager_phone: optionalText(40),
  manager_email: optionalEmail,
  notes: optionalText(5000),
});

export const statusChangeSchema = z.object({
  status: z.enum(["active", "suspended", "struck_off"], { message: "Choisissez un statut." }),
  reason: z.string().trim().min(3, "Indiquez le motif de la décision.").max(2000),
  decided_on: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.")
    .refine((v) => v <= today(), "La date ne peut pas être dans le futur."),
});

export const contactSchema = z.object({
  full_name: z.string().trim().min(1, "Le nom est obligatoire.").max(200),
  role: optionalText(120),
  phone: optionalText(40),
  email: optionalEmail,
  is_primary: z.boolean().default(false),
});

export const membershipSchema = z
  .object({
    year: z.coerce.number().int().min(1950, "Année invalide.").max(2200, "Année invalide."),
    status: z.enum(["due", "paid", "exempt"]),
    amount: z
      .string()
      .trim()
      .transform((v) => v.replace(/\s/g, ""))
      .refine((v) => v === "" || /^\d{1,14}$/.test(v), "Montant en francs CFA, chiffres uniquement.")
      .transform((v) => (v === "" ? null : Number(v))),
    paid_on: optionalPastDate,
    receipt_reference: optionalText(80),
    notes: optionalText(1000),
  })
  .refine((v) => v.status !== "paid" || v.paid_on, { message: "Indiquez la date de règlement.", path: ["paid_on"] })
  // Date et reçu n'ont de sens que pour une adhésion réglée.
  .transform((v) => (v.status === "paid" ? v : { ...v, paid_on: null, receipt_reference: null }));

/** Recherche saisie par l'agent : sans accents, minuscules, caractères spéciaux du LIKE neutralisés. */
export function searchPattern(value) {
  const clean = String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .slice(0, 100)
    .replace(/[\\%_]/g, (c) => `\\${c}`);
  return clean ? `%${clean}%` : null;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
