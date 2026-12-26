"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireUser } from "@/lib/auth/session";
import { findOpenApplication } from "@/lib/data/memberships";
import { PIECE_LABELS } from "@/lib/memberships/form";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { applicationSchema, feeSchema, paymentSchema, registrationErrors } from "@/lib/validation/memberships";

// Dossiers d'adhésion. Le montant n'est jamais reçu du navigateur : la base le lit dans le barème.
// Écritures avec le client de l'agent : RLS, droits par colonne et déclencheurs s'appliquent.

const DENIED = "Vous n'avez pas le droit de traiter les adhésions.";

async function guard() {
  const ctx = await requireUser();
  return can(ctx, "memberships.manage");
}

function issuesToErrors(issues) {
  const errors = {};
  for (const issue of issues) errors[issue.path.join(".")] ??= issue.message;
  return errors;
}

async function dbError(error, data) {
  if (error.code === "23505") {
    if (/tax_id/.test(error.message)) return { errors: { "form.tax_id": "Ce NIF est déjà attribué à une autre entreprise de la base." } };
    if (/consular_number/.test(error.message)) return { errors: { "form.consular_number": "Ce numéro consulaire existe déjà." } };
    if (/one_per_year/.test(error.message)) {
      const open = await findOpenApplication(data.company_id, data.year);
      return { message: `Un dossier ${data.year} existe déjà pour cette entreprise.`, open };
    }
  }
  if (error.code === "42501") return { message: DENIED };
  // Messages rédigés par la base pour l'agent (règles du dossier).
  if (["22023", "P0002"].includes(error.code) || (error.code === "23514" && !/violates/.test(error.message))) return { message: error.message };
  if (["23514", "22P02", "22007", "22008"].includes(error.code)) return { message: "Une valeur ne respecte pas le format attendu." };
  return { message: "L'enregistrement a échoué. Réessayez." };
}

/**
 * Enregistre le dossier. register : crée ou met à jour aussitôt la fiche de l'entreprise.
 * Retourne { errors } ou { message } ; en cas de succès, redirige vers le dossier, ou rend
 * { saved: id } si stay est demandé (des scans restent à envoyer).
 */
export async function saveApplication(id, input, { register = false, stay = false } = {}) {
  if (!(await guard())) return { message: DENIED };
  if (id !== null && !UUID_RE.test(String(id))) return { message: "Dossier introuvable." };

  const parsed = applicationSchema.safeParse(input);
  if (!parsed.success) return { errors: issuesToErrors(parsed.error.issues) };
  const data = parsed.data;
  if (register) {
    const errors = registrationErrors(data);
    if (Object.keys(errors).length) return { errors };
  }

  const supabase = await createClient();
  const { data: saved, error } = id
    ? await supabase.from("membership_applications").update(data).eq("id", id).eq("status", "draft").select("id").maybeSingle()
    : await supabase.from("membership_applications").insert(data).select("id").single();
  if (error) return dbError(error, data);
  if (!saved) return { message: "Ce dossier n'est plus modifiable." };

  if (register) {
    const { error: registerError } = await supabase.rpc("register_membership_application", { p_id: saved.id });
    // Le dossier reste en préparation : rien n'est perdu, l'agent corrige et recommence.
    if (registerError) return { ...(await dbError(registerError, data)), id: saved.id };
  }
  if (stay) return { saved: saved.id };
  redirect(`/adhesions/${saved.id}?enregistre=${register ? "adhesion" : "brouillon"}`);
}

const SCAN_RANK = 2; // Restreint : pièces d'identité et statuts ne sont pas pour tous les agents.

/** Classement d'un scan dans la GED, composé par le serveur à partir du dossier. */
export async function scanContext(id, piece) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.manage")) return { message: DENIED };
  if (!UUID_RE.test(String(id)) || !Object.hasOwn(PIECE_LABELS, piece)) return { message: "Dossier introuvable." };
  if (!can(ctx, "documents.create")) return { message: "Vous n'avez pas le droit d'enregistrer des documents." };
  if (ctx.profile.clearance_rank < SCAN_RANK) return { message: "Votre habilitation ne permet pas de déposer des pièces d'adhésion." };
  const department = ctx.departments.find((d) => d.isPrimary) ?? ctx.departments[0];
  if (!department) return { message: "Vous n'êtes rattaché à aucun service : le scan ne peut pas être classé." };

  const supabase = await createClient();
  const [{ data: a }, { data: types }, { data: category }] = await Promise.all([
    supabase.from("membership_applications").select("reference, year, status, company_id, signed_on, name:form->>legal_name").eq("id", id).maybeSingle(),
    supabase.from("document_types").select("id, code").in("code", ["formulaire_adhesion", "piece_justificative"]).eq("is_active", true),
    supabase.from("document_categories").select("id").eq("code", "210").maybeSingle(),
  ]);
  if (!a || a.status === "cancelled") return { message: "Dossier introuvable ou abandonné." };
  // Le type « formulaire d'adhésion » exige l'entreprise, qui n'existe pas encore pour un dossier en attente.
  const code = piece === "formulaire" && a.company_id ? "formulaire_adhesion" : "piece_justificative";
  const type = types?.find((t) => t.code === code);
  if (!type || !category) return { message: "Le classement des adhésions n'est pas disponible. Prévenez l'administrateur." };
  return {
    meta: {
      title: `${PIECE_LABELS[piece]}, ${a.name || a.reference}`.slice(0, 300),
      subject: `Adhésion ${a.year}, dossier ${a.reference}`,
      category_id: category.id,
      type_id: type.id,
      department_id: department.id,
      confidentiality_rank: String(SCAN_RANK),
      document_date: piece === "formulaire" ? (a.signed_on ?? "") : "",
      company_id: a.company_id ?? "",
    },
  };
}

/** Rattache un scan déposé à sa pièce : la base coche la pièce et vérifie que le dépôt est à l'agent. */
export async function attachScan(id, piece, documentId) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(id)) || !UUID_RE.test(String(documentId)) || !Object.hasOwn(PIECE_LABELS, piece)) return { message: "Dossier introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.from("membership_application_files").insert({ application_id: id, document_id: documentId, piece });
  if (error) return { message: "Le scan est dans les documents, mais n'a pas pu être rattaché au dossier." };
  return { ok: true };
}

/** Retire un scan du dossier. Le document reste dans la GED : rien n'est supprimé. */
export async function detachScan(id, fileId) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(id)) || !UUID_RE.test(String(fileId))) return { message: "Scan introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("membership_application_files").delete().eq("id", fileId).eq("application_id", id).select("id");
  if (error || !data.length) return { message: "Le scan n'a pas pu être retiré." };
  revalidatePath(`/adhesions/${id}`);
  return { ok: true };
}

/** Pièces remises et paiement, complétés après l'enregistrement. */
export async function savePayment(id, _prev, formData) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(id))) return { message: "Dossier introuvable." };
  const parsed = paymentSchema.safeParse({
    pieces: formData.getAll("pieces").map(String),
    payment_method: String(formData.get("payment_method") ?? ""),
    paid_on: String(formData.get("paid_on") ?? ""),
    receipt_reference: String(formData.get("receipt_reference") ?? ""),
  });
  if (!parsed.success) return { errors: issuesToErrors(parsed.error.issues) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("membership_applications").update(parsed.data).eq("id", id).eq("status", "registered").select("id");
  if (error) return dbError(error, {});
  if (!data.length) return { message: "Dossier introuvable ou non modifiable." };
  redirect(`/adhesions/${id}?enregistre=suivi`);
}

export async function cancelApplication(id) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(id))) return { message: "Dossier introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_membership_application", { p_id: id });
  if (error) return dbError(error, {});
  redirect("/adhesions?enregistre=abandon");
}

export async function saveFee(code, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "memberships.fees")) return { message: "Vous n'avez pas le droit de modifier le barème." };
  const parsed = feeSchema.safeParse({
    code,
    national_amount: String(formData.get("national_amount") ?? ""),
    foreign_amount: String(formData.get("foreign_amount") ?? ""),
  });
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const { code: key, ...amounts } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("ref_membership_fees").update(amounts).eq("code", key).select("code");
  if (error || !data.length) return { message: "Le tarif n'a pas pu être enregistré." };
  redirect("/adhesions/bareme?enregistre=1");
}
