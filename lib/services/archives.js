"use server";

import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { locationSchema, postponeSchema, reasonSchema, ruleSchema } from "@/lib/validation/archives";
import { UUID_RE } from "@/lib/validation/companies";

// Actions des archives. Le droit est revérifié ici puis par la base (RLS, fonctions) : la base
// reste seule juge. La clé secrète ne sert qu'à effacer les fichiers d'une élimination, après
// que la base a vérifié la double validation, et avant qu'elle constate leur disparition.

const DENIED = { message: "Vous n'avez pas le droit de faire cette opération." };
const okId = (v) => UUID_RE.test(String(v ?? ""));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());

function dbMessage(error, fallback = "L'opération a échoué. Réessayez.") {
  if (!error) return null;
  if (["42501", "23514", "22023", "P0001"].includes(error.code) && /[éèàç]|Vous|Ce |Une |Le |La |L'|Seul|Des /.test(error.message ?? "")) {
    return { message: error.message };
  }
  if (error.code === "42501") return DENIED;
  if (error.code === "23505") return { message: "Une règle existe déjà pour cette cible." };
  return { message: fallback };
}

async function guard(...codes) {
  const ctx = await requireUser();
  return codes.some((c) => can(ctx, c)) ? ctx : null;
}

function touch(documentIds = []) {
  revalidatePath("/archives");
  for (const id of documentIds) revalidatePath(`/documents/${id}`);
}

export async function archiveDocuments(ids, location) {
  if (!(await guard("archives.manage"))) return DENIED;
  const list = [...new Set((ids ?? []).filter(okId))];
  if (!list.length) return { message: "Choisissez au moins un document." };
  if (list.length > 200) return { message: "Versez 200 documents au plus à la fois." };
  const loc = String(location ?? "").trim();
  if (loc.length > 200) return { message: "Lieu trop long (200 caractères au plus)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("archive_documents", { p_document_ids: list, p_location: loc || null });
  if (error) return dbMessage(error);
  touch(list);
  return { ok: true, count: data };
}

export async function saveArchiveRecord(documentId, _prev, formData) {
  if (!(await guard("archives.manage")) || !okId(documentId)) return DENIED;
  const parsed = locationSchema.safeParse({ location: formData.get("location") ?? "", sae_reference: formData.get("sae_reference") ?? "" });
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("archive_records").update(parsed.data).eq("document_id", documentId).select("document_id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touch([documentId]);
  return { ok: true };
}

export async function setHold(documentId, _prev, formData) {
  if (!(await guard("archives.hold")) || !okId(documentId)) return DENIED;
  const parsed = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("legal_holds").insert({ document_id: documentId, reason: parsed.data });
  if (error?.code === "23505") return { message: "Ce document est déjà gelé." };
  if (error) return dbMessage(error);
  touch([documentId]);
  return { ok: true };
}

export async function releaseHold(holdId, documentId, _prev, formData) {
  if (!(await guard("archives.hold")) || !okId(holdId)) return DENIED;
  const parsed = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("legal_holds").update({ release_reason: parsed.data }).eq("id", holdId).select("id");
  if (error) return dbMessage(error);
  if (!data?.length) return DENIED;
  touch(okId(documentId) ? [documentId] : []);
  return { ok: true };
}

export async function openDueReviews() {
  if (!(await guard("retention.manage"))) return DENIED;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_due_reviews");
  if (error) return dbMessage(error);
  touch();
  return { ok: true, count: data };
}

// decision : approve | keep | postpone
export async function decideReview(reviewId, documentId, decision, _prev, formData) {
  if (!(await guard("archives.destroy")) || !okId(reviewId)) return DENIED;
  if (!["approve", "keep", "postpone"].includes(decision)) return DENIED;
  const raw = String(formData?.get("reason") ?? "").trim();
  let reason = raw || null;
  let until = null;
  if (decision === "keep") {
    const parsed = reasonSchema.safeParse(raw);
    if (!parsed.success) return { message: parsed.error.issues[0].message };
    reason = parsed.data;
  } else if (decision === "postpone") {
    const parsed = postponeSchema(today()).safeParse({ reason: raw, until: formData.get("until") ?? "" });
    if (!parsed.success) return { message: parsed.error.issues[0].message };
    ({ reason, until } = parsed.data);
  } else if (raw.length > 500) {
    return { message: "Motif trop long (500 caractères au plus)." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_retention_review", {
    p_review_id: reviewId,
    p_decision: decision,
    p_reason: reason,
    p_until: until,
  });
  if (error) return dbMessage(error);
  touch(okId(documentId) ? [documentId] : []);
  return { ok: true, status: data };
}

// Élimination : 1. la base liste les fichiers (droit, double validation, aucun gel) ;
// 2. le serveur les efface ; 3. la base constate leur absence et marque la fiche « éliminée ».
export async function destroyDocumentFiles(reviewId, documentId) {
  if (!(await guard("archives.destroy")) || !okId(reviewId)) return DENIED;
  const supabase = await createClient();
  const { data: paths, error } = await supabase.rpc("destruction_targets", { p_review_id: reviewId });
  if (error) return dbMessage(error);
  if (!paths?.length) {
    // Rien à effacer (déjà fait) ou élimination non autorisée : la base tranche.
    const done = await supabase.rpc("confirm_destruction", { p_review_id: reviewId });
    if (done.error) return dbMessage(done.error, "Élimination non autorisée.");
    touch(okId(documentId) ? [documentId] : []);
    return { ok: true };
  }
  const { error: removeError } = await createAdminClient().storage.from("documents").remove(paths);
  if (removeError) return { message: "Les fichiers n'ont pas pu être effacés. Réessayez." };
  const { error: confirmError } = await supabase.rpc("confirm_destruction", { p_review_id: reviewId });
  if (confirmError) return dbMessage(confirmError);
  touch(okId(documentId) ? [documentId] : []);
  return { ok: true };
}

export async function saveRule(ruleId, _prev, formData) {
  if (!(await guard("retention.manage"))) return DENIED;
  const parsed = ruleSchema.safeParse({
    target: formData.get("target") ?? "",
    target_id: formData.get("target_id") ?? "",
    duration_years: formData.get("duration_years") ?? "",
    start_event: formData.get("start_event") ?? "",
    disposition: formData.get("disposition") ?? "",
    legal_basis: formData.get("legal_basis") ?? "",
    notes: formData.get("notes") ?? "",
    is_provisional: formData.get("is_provisional") === "on",
  });
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const { target, target_id, ...values } = parsed.data;
  const supabase = await createClient();
  const { error } = okId(ruleId)
    ? await supabase.from("retention_rules").update(values).eq("id", ruleId)
    : await supabase.from("retention_rules").insert({ ...values, [target === "type" ? "type_id" : "category_id"]: target_id });
  if (error) return dbMessage(error);
  revalidatePath("/archives/regles");
  touch();
  return { ok: true };
}

export async function removeRule(ruleId) {
  if (!(await guard("retention.manage")) || !okId(ruleId)) return DENIED;
  const supabase = await createClient();
  const { error } = await supabase.from("retention_rules").update({ is_active: false }).eq("id", ruleId);
  if (error) return dbMessage(error);
  revalidatePath("/archives/regles");
  touch();
  return { ok: true };
}
