"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireUser } from "@/lib/auth/session";
import { ALL_EXTENSIONS } from "@/lib/documents/formats";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { REQUIRED_FIELD_LABELS } from "@/lib/validation/documents";

// Administration du plan de classement et des types documentaires (classification.manage).
// Rien ne se supprime : une catégorie ou un type devenu inutile est désactivé, les documents
// déjà classés gardent leur classement. Les codes ne changent plus après création.

const optional = (max) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((v) => (v === "" ? null : v));
const uuidOrNull = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || UUID_RE.test(v), "Valeur invalide.");

const categorySchema = z.object({
  label: z.string().trim().min(2, "Libellé requis.").max(150, "150 caractères au maximum."),
  description: optional(500),
  default_department_id: uuidOrNull,
  sort_order: z.coerce.number().int().min(0).max(9999),
  is_active: z.boolean(),
});

const typeSchema = z.object({
  label: z.string().trim().min(2, "Libellé requis.").max(150, "150 caractères au maximum."),
  description: optional(500),
  category_id: uuidOrNull,
  default_confidentiality_rank: z.coerce.number().int().min(1).max(9),
  required_fields: z.array(z.enum(Object.keys(REQUIRED_FIELD_LABELS))),
  allowed_extensions: z.array(z.enum(ALL_EXTENSIONS)).transform((v) => (v.length ? v : null)),
  max_size_mb: z.coerce.number({ message: "Taille invalide." }).int().min(1, "1 Mo au minimum.").max(50, "50 Mo au maximum."),
  is_active: z.boolean(),
  is_provisional: z.boolean(),
});

function errorsOf(issues) {
  const errors = {};
  for (const i of issues) if (i.path[0] && !errors[i.path[0]]) errors[i.path[0]] = i.message;
  return errors;
}

function dbMessage(error) {
  if (error?.code === "23505") return { errors: { code: "Ce code existe déjà." } };
  if (error?.code === "42501") return { message: "Vous n'avez pas le droit de modifier le plan de classement." };
  if (error?.code === "23514") return { message: error.message?.includes("niveau") ? error.message : "Une valeur ne respecte pas le format attendu." };
  return { message: "L'enregistrement a échoué. Réessayez." };
}

function readCategory(formData) {
  return {
    label: String(formData.get("label") ?? ""),
    description: String(formData.get("description") ?? ""),
    default_department_id: String(formData.get("default_department_id") ?? ""),
    sort_order: String(formData.get("sort_order") ?? "0"),
    is_active: formData.get("is_active") === "on",
  };
}

function readType(formData) {
  return {
    label: String(formData.get("label") ?? ""),
    description: String(formData.get("description") ?? ""),
    category_id: String(formData.get("category_id") ?? ""),
    default_confidentiality_rank: String(formData.get("default_confidentiality_rank") ?? "1"),
    required_fields: formData.getAll("required_fields").map(String),
    allowed_extensions: formData.getAll("allowed_extensions").map(String),
    max_size_mb: String(formData.get("max_size_mb") ?? "20"),
    is_active: formData.get("is_active") === "on",
    is_provisional: formData.get("is_provisional") === "on",
  };
}

async function guard() {
  const ctx = await requireUser();
  return can(ctx, "classification.manage") ? null : { message: "Vous n'avez pas le droit de modifier le plan de classement." };
}

export async function saveCategory(id, parentId, _prev, formData) {
  const denied = await guard();
  if (denied) return denied;
  const values = readCategory(formData);
  const parsed = categorySchema.safeParse(values);
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();

  let error;
  if (id) {
    if (!UUID_RE.test(id)) return { message: "Catégorie introuvable." };
    ({ error } = await supabase.from("document_categories").update(parsed.data).eq("id", id));
  } else {
    const code = String(formData.get("code") ?? "").trim().toUpperCase();
    if (!/^[0-9A-Z]{1,10}$/.test(code)) return { errors: { code: "Chiffres et lettres majuscules, 10 caractères au plus." } };
    if (parentId && !UUID_RE.test(parentId)) return { message: "Catégorie parente introuvable." };
    ({ error } = await supabase.from("document_categories").insert({ ...parsed.data, code, parent_id: parentId || null }));
  }
  if (error) return dbMessage(error);
  revalidatePath("/documents/classement");
  return { ok: true };
}

export async function saveType(id, _prev, formData) {
  const denied = await guard();
  if (denied) return denied;
  const parsed = typeSchema.safeParse(readType(formData));
  if (!parsed.success) return { errors: errorsOf(parsed.error.issues) };
  const supabase = await createClient();

  let error;
  if (id) {
    if (!UUID_RE.test(id)) return { message: "Type introuvable." };
    ({ error } = await supabase.from("document_types").update(parsed.data).eq("id", id));
  } else {
    const code = String(formData.get("code") ?? "").trim().toLowerCase();
    if (!/^[a-z0-9_]{2,40}$/.test(code)) return { errors: { code: "Lettres minuscules, chiffres et _ (2 à 40 caractères)." } };
    ({ error } = await supabase.from("document_types").insert({ ...parsed.data, code }));
  }
  if (error) return dbMessage(error);
  revalidatePath("/documents/classement");
  return { ok: true };
}
