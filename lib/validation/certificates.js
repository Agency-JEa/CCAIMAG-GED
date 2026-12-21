import { z } from "zod";
import { UUID_RE } from "./companies.js";

// Demande de certificat d'origine. Les champs sont ceux d'un certificat d'origine usuel :
// proposition à ajuster au modèle officiel de la Chambre (question 5 de la phase 0).

export const TRANSPORT_MODES = {
  sea: "Maritime",
  air: "Aérien",
  road: "Routier",
  rail: "Ferroviaire",
  multimodal: "Multimodal",
  other: "Autre",
};

export const CERTIFICATE_STATES = {
  running: "En cours",
  overdue: "En retard",
  issued: "Délivrés",
  rejected: "Rejetés",
};

export const GOODS_MAX = 50;

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au plus.`)
    .transform((v) => v || null);

const decimal = (label) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,12}([.,]\d{1,3})?$/.test(v), `${label} invalide.`)
    .transform((v) => (v ? v.replace(",", ".") : ""));

export const goodsLineSchema = z.object({
  description: z.string().trim().min(2, "Décrivez la marchandise.").max(500, "500 caractères au plus."),
  hs_code: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4}([. ]?\d{2}){0,3}$/.test(v), "Code SH : 4 à 10 chiffres.")
    .default(""),
  quantity: decimal("Quantité").default(""),
  unit: z.string().trim().max(20, "20 caractères au plus.").default(""),
  gross_weight: decimal("Poids").default(""),
  marks: z.string().trim().max(200, "200 caractères au plus.").default(""),
});

export const certificateRequestSchema = z.object({
  company_id: z.string().refine((v) => UUID_RE.test(v), "Choisissez l'entreprise exportatrice."),
  exporter_name: z.string().trim().min(2, "Indiquez l'exportateur.").max(300, "300 caractères au plus."),
  exporter_address: optionalText(500),
  consignee_name: z.string().trim().min(2, "Indiquez le destinataire des marchandises.").max(300, "300 caractères au plus."),
  consignee_address: optionalText(500),
  origin_country: z.string().trim().min(2, "Indiquez le pays d'origine.").max(100, "100 caractères au plus."),
  destination_country: z.string().trim().min(2, "Indiquez le pays de destination.").max(100, "100 caractères au plus."),
  transport_mode: z
    .string()
    .refine((v) => v === "" || TRANSPORT_MODES[v], "Mode de transport invalide.")
    .transform((v) => v || null),
  transport_details: optionalText(300),
  invoice_reference: optionalText(100),
  invoice_date: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Date invalide.")
    .transform((v) => v || null),
  remarks: optionalText(2000),
  goods: z.array(goodsLineSchema).min(1, "Ajoutez au moins une ligne de marchandises.").max(GOODS_MAX, `${GOODS_MAX} lignes au plus.`),
});

export const CERTIFICATE_FIELDS = [
  "company_id",
  "exporter_name",
  "exporter_address",
  "consignee_name",
  "consignee_address",
  "origin_country",
  "destination_country",
  "transport_mode",
  "transport_details",
  "invoice_reference",
  "invoice_date",
  "remarks",
];

/** Lignes de marchandises venant d'un formulaire : garde les lignes où quelque chose est saisi. */
export function cleanGoods(lines) {
  return (Array.isArray(lines) ? lines : [])
    .slice(0, GOODS_MAX + 1)
    .map((l) => Object.fromEntries(["description", "hs_code", "quantity", "unit", "gross_weight", "marks"].map((k) => [k, String(l?.[k] ?? "")])))
    .filter((l) => Object.values(l).some((v) => v.trim()));
}
