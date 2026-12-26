import { z } from "zod";
import {
  BRANCH_FIELDS, BRANCHES, branchText, COMPANY_KEYS, CONTACT_ROLES, PAYMENT_METHODS, PIECES, REVENUE_BRACKETS,
} from "../memberships/form.js";
import { companySchema, optionalEmail, optionalInteger, optionalPastDate, optionalText } from "./companies.js";

const choice = (values, message) =>
  z.string().nullable().optional().transform((v) => v || null).refine((v) => v === null || values.includes(v), message);

const companyShape = Object.fromEntries(COMPANY_KEYS.map((k) => [k, companySchema.shape[k]]));

const branchSchema = z.object(Object.fromEntries(BRANCH_FIELDS.map(([f]) => [f, optionalText(60)]))).partial();

export const applicationFormSchema = z
  .object({
    ...companyShape,
    consular_number: companySchema.shape.consular_number,
    postal_code: optionalText(20),
    fax: optionalText(40),
    capital: optionalInteger(999_999_999_999_999),
    capital_split: optionalText(300),
    revenue_local: optionalInteger(999_999_999_999_999),
    revenue_bracket: choice(Object.keys(REVENUE_BRACKETS), "Tranche inconnue."),
    secondary_activities: optionalText(500),
    foreign_ceeac: optionalInteger(1_000_000),
    foreign_other: optionalInteger(1_000_000),
    foreign_other_detail: optionalText(200),
    expectation_1: optionalText(300),
    expectation_2: optionalText(300),
    expectation_3: optionalText(300),
    contacts: z
      .array(z.object({ role: z.enum(CONTACT_ROLES), full_name: optionalText(200), phone: optionalText(40), email: optionalEmail }))
      .max(CONTACT_ROLES.length)
      .default([]),
    branches: z.object(Object.fromEntries(BRANCHES.map(([k]) => [k, branchSchema.default({})]))).default({ international: {}, regional: {}, local: {} }),
  })
  // Colonnes « entreprise mère ou filiale » du fichier Excel.
  .transform((v) => ({
    ...v,
    branch_international: branchText(v.branches.international) || null,
    branch_regional: branchText(v.branches.regional) || null,
  }));

const paymentShape = {
  pieces: z.array(z.enum([...new Set(Object.values(PIECES).flat().map(([code]) => code))])).default([]),
  payment_method: choice(Object.keys(PAYMENT_METHODS), "Mode de paiement inconnu."),
  paid_on: optionalPastDate,
  receipt_reference: optionalText(80),
};

const paymentRule = [(v) => !v.paid_on || v.payment_method, { message: "Indiquez le mode de paiement.", path: ["payment_method"] }];

/** Pièces et paiement seuls : complétés après l'enregistrement. */
export const paymentSchema = z.object(paymentShape).refine(...paymentRule);

export const applicationSchema = z
  .object({
    kind: z.enum(["new", "renewal"]),
    entity_type: z.enum(["company", "cooperative"]),
    year: z.coerce.number().int().min(1950, "Année invalide.").max(2200, "Année invalide."),
    company_id: z.uuid().nullable(),
    fee_code: z.string().regex(/^[A-Z0-9_]{2,16}$/).nullable().or(z.literal("").transform(() => null)),
    fee_regime: choice(["national", "foreign"], "Choix inconnu."),
    signed_on: optionalPastDate,
    ...paymentShape,
    form: applicationFormSchema,
  })
  .refine((v) => v.kind === "new" || v.company_id, { message: "Choisissez l'entreprise à réinscrire.", path: ["company_id"] })
  .refine(...paymentRule);

/** Ce qui manque encore pour enregistrer l'adhésion (un brouillon peut rester incomplet). */
export function registrationErrors(data) {
  const errors = {};
  if (!data.form.sector_code) errors["form.sector_code"] = "Choisissez la section.";
  if (!data.form.category_code) errors["form.category_code"] = "Choisissez la catégorie.";
  if (!data.fee_code) errors.fee_code = "Choisissez le tarif.";
  if (!data.fee_regime) errors.fee_regime = "Précisez nationaux ou non nationaux.";
  return errors;
}

export const feeSchema = z.object({
  code: z.string().regex(/^[A-Z0-9_]{2,16}$/),
  national_amount: optionalInteger(99_999_999).refine((v) => v !== null, "Montant obligatoire."),
  foreign_amount: optionalInteger(99_999_999).refine((v) => v !== null, "Montant obligatoire."),
});
