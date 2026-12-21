"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireUser } from "@/lib/auth/session";
import { findDocumentsBySha, getDocumentReferences, quickSearchDocuments } from "@/lib/data/documents";
import { BUCKET_MAX_MB, contentMatches, formatFor } from "@/lib/documents/formats";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { documentSchema, RELATIONS } from "@/lib/validation/documents";
import { incomingMailSchema, MAIL_FIELDS, outgoingMailSchema } from "@/lib/validation/mail";
import { CERTIFICATE_FIELDS, certificateRequestSchema, cleanGoods } from "@/lib/validation/certificates";

// Dépôt d'un document, en trois temps :
// 1. le serveur vérifie les droits et les métadonnées, crée le brouillon et réserve le chemin du
//    fichier (ligne de version « en attente ») avec le client de l'agent : la RLS s'applique ;
// 2. le navigateur envoie le fichier directement au stockage, au seul chemin réservé ;
// 3. le serveur relit le fichier, contrôle son vrai format, sa taille, calcule son empreinte,
//    puis le fait valider par la base (clé secrète, fonction dédiée) : numéro de version et,
//    au premier fichier, numéro d'enregistrement. Un fichier refusé est retiré du stockage.

const META_KEYS = [
  "title", "subject", "description", "category_id", "type_id", "department_id", "confidentiality_rank",
  "document_date", "sender_label", "recipient_label", "company_id", "keywords",
];

function fieldErrors(issues) {
  const errors = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

function dbMessage(error) {
  if (error?.code === "42501") return "Vous n'avez pas le droit d'effectuer cette action (service, habilitation ou statut du document).";
  if (["23502", "23514"].includes(error?.code) && error.message) return error.message;
  if (error?.code === "23505") return "Ce lien existe déjà.";
  return "L'enregistrement a échoué. Réessayez.";
}

async function validateMeta(ctx, raw) {
  const refs = await getDocumentReferences();
  const values = Object.fromEntries(META_KEYS.map((k) => [k, String(raw?.[k] ?? "")]));
  const type = refs.byId.types[values.type_id];
  const category = refs.byId.categories[values.category_id];
  const parsed = documentSchema(type?.required_fields ?? [], ctx.profile.clearance_rank).safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };
  if (!type || !type.is_active) return { values, errors: { type_id: "Choisissez un type." } };
  if (!category || !category.is_active) return { values, errors: { category_id: "Choisissez une catégorie." } };
  if (type.category_id && type.category_id !== category.id && type.category_id !== category.parent_id) {
    return { values, errors: { type_id: "Ce type ne s'utilise pas dans cette catégorie." } };
  }
  return { values, data: parsed.data, type, category };
}

/** Chemin neutre : {année}/{code de classement}/{document}/v-{aléa}.{ext}. */
function storagePath(categoryCode, documentId, ext) {
  const year = new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: "Africa/Libreville" }).format(new Date());
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const tag = Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
  return `${year}/${categoryCode}/${documentId}/v-${tag}.${ext}`;
}

function checkFile(file, type) {
  const name = String(file?.name ?? "").slice(0, 255);
  const size = Number(file?.size);
  if (!name || !Number.isFinite(size) || size <= 0) return { message: "Fichier vide ou illisible." };
  const format = formatFor(name, type.allowed_extensions);
  if (!format) {
    return {
      message: type.allowed_extensions
        ? `Format non admis pour ce type. Formats acceptés : ${type.allowed_extensions.join(", ")}.`
        : "Format non admis. Formats acceptés : PDF, images, Word, Excel, PowerPoint, OpenDocument, texte.",
    };
  }
  const max = Math.min(type.max_size_mb, BUCKET_MAX_MB);
  if (size > max * 1024 * 1024) return { message: `Fichier trop volumineux : ${max} Mo au maximum pour ce type.` };
  return { name, format };
}

async function reserve(supabase, { documentId, categoryCode, file, type, comment }) {
  const checked = checkFile(file, type);
  if (checked.message) return checked;
  const path = storagePath(categoryCode, documentId, checked.format.ext);
  const { data, error } = await supabase
    .from("document_versions")
    .insert({ document_id: documentId, storage_path: path, original_filename: checked.name, comment: comment || null })
    .select("id")
    .single();
  if (error) return { message: dbMessage(error) };
  return { versionId: data.id, path, mime: checked.format.mime };
}

/** Courrier joint au brouillon : vérifié avant toute écriture. */
function validateCertificate(ctx, request) {
  if (!can(ctx, "certificates.instruct")) return { message: "Vous n'avez pas le droit d'instruire les demandes de certificat." };
  const values = Object.fromEntries(CERTIFICATE_FIELDS.map((k) => [k, String(request[k] ?? "")]));
  const parsed = certificateRequestSchema.safeParse({ ...values, goods: cleanGoods(request.goods) });
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues) };
  return { kind: "certificate", data: parsed.data };
}

function validateMail(ctx, mail) {
  if (!mail) return {};
  if (mail.kind === "certificate") return validateCertificate(ctx, mail);
  const kind = mail.kind === "outgoing" ? "outgoing" : "incoming";
  if (kind === "incoming" && !can(ctx, "mail.incoming.register")) return { message: "Vous n'avez pas le droit d'enregistrer le courrier entrant." };
  if (kind === "outgoing" && !can(ctx, "mail.outgoing.create")) return { message: "Vous n'avez pas le droit de rédiger un courrier sortant." };
  const values = Object.fromEntries(MAIL_FIELDS[kind].map((k) => [k, String(mail[k] ?? "")]));
  const parsed = (kind === "incoming" ? incomingMailSchema : outgoingMailSchema).safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error.issues) };
  return { kind, data: parsed.data };
}

/** Étape 1 d'un dépôt : brouillon et chemin réservé pour son fichier. Avec `mail`, le brouillon
 *  porte aussi un courrier entrant ou sortant : son numéro et son circuit démarrent quand le
 *  fichier est contrôlé. */
export async function createDraft(meta, file, mail = null) {
  const ctx = await requireUser();
  if (!can(ctx, "documents.create")) return { message: "Vous n'avez pas le droit d'enregistrer des documents." };
  const checked = await validateMeta(ctx, meta);
  const mailChecked = validateMail(ctx, mail);
  if (checked.errors || mailChecked.errors) return { errors: { ...checked.errors, ...mailChecked.errors } };
  if (mailChecked.message) return { message: mailChecked.message };
  const fileCheck = checkFile(file, checked.type);
  if (fileCheck.message) return { message: fileCheck.message };

  const supabase = await createClient();
  const { data: doc, error } = await supabase.from("documents").insert(checked.data).select("id").single();
  if (error) return { message: dbMessage(error) };
  if (mailChecked.kind) {
    const table = { incoming: "mail_incoming", outgoing: "mail_outgoing", certificate: "origin_certificate_requests" }[mailChecked.kind];
    const { error: mailError } = await supabase.from(table).insert({ document_id: doc.id, ...mailChecked.data });
    if (mailError) {
      await supabase.from("documents").update({ status: "cancelled" }).eq("id", doc.id);
      return { message: dbMessage(mailError) };
    }
  }
  const reserved = await reserve(supabase, { documentId: doc.id, categoryCode: checked.category.code, file, type: checked.type });
  return { documentId: doc.id, ...reserved };
}

/** Nouvelle version d'un document (ou nouvel essai pour un brouillon). */
export async function reserveVersion(documentId, file, comment) {
  await requireUser();
  if (!UUID_RE.test(documentId ?? "")) return { message: "Document introuvable." };
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, type:document_types(allowed_extensions, max_size_mb), category:document_categories(code)")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc) return { message: "Document introuvable." };
  return reserve(supabase, {
    documentId,
    categoryCode: doc.category.code,
    file,
    type: doc.type,
    comment: String(comment ?? "").trim().slice(0, 500),
  });
}

/** Lit un objet du stockage en flux : empreinte SHA-256, premiers octets et taille, sans le
 *  garder en mémoire. S'arrête dès que la taille maximale est dépassée. */
async function readObject(admin, path, maxBytes) {
  const { data: signed, error } = await admin.storage.from("documents").createSignedUrl(path, 60);
  if (error || !signed?.signedUrl) return { missing: true };
  const response = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!response.ok || !response.body) return { missing: true };
  const hash = createHash("sha256");
  const head = new Uint8Array(65536);
  let headLength = 0;
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return { tooLarge: true };
    }
    if (headLength < head.length) {
      const take = Math.min(head.length - headLength, value.length);
      head.set(value.subarray(0, take), headLength);
      headLength += take;
    }
    hash.update(value);
  }
  return { size, head: head.subarray(0, headLength), sha256: hash.digest("hex") };
}

/** Étape 3 : contrôle du fichier déposé et validation par la base. */
export async function finishUpload(versionId) {
  const ctx = await requireUser();
  if (!UUID_RE.test(versionId ?? "")) return { message: "Dépôt introuvable." };

  // Lecture avec le client de l'agent : seule sa propre réservation en attente est visible.
  const supabase = await createClient();
  const { data: version } = await supabase
    .from("document_versions")
    .select("id, document_id, storage_path, original_filename, status, created_by, document:documents!document_versions_document_id_fkey(type:document_types(allowed_extensions, max_size_mb))")
    .eq("id", versionId)
    .maybeSingle();
  if (!version || version.status !== "pending" || version.created_by !== ctx.userId) return { message: "Dépôt introuvable." };

  // Le droit d'ajouter un fichier est revérifié avec la session de l'agent avant tout travail.
  const { data: allowed } = await supabase.rpc("can_add_document_version", { p_document_id: version.document_id });

  const admin = createAdminClient();
  // Le fichier n'est retiré que si c'est bien cet appel qui a refusé la version (jamais une
  // version déjà contrôlée par un appel concurrent).
  const refuse = async (message) => {
    const { data: rejected } = await admin.rpc("reject_document_version", { p_version_id: versionId, p_reason: message });
    if (rejected === true) await admin.storage.from("documents").remove([version.storage_path]);
    return { message };
  };
  if (allowed !== true) return refuse("Vous ne pouvez plus ajouter de fichier à ce document.");

  const type = version.document.type;
  const format = formatFor(version.original_filename, type.allowed_extensions);
  if (!format) return refuse("Format non admis pour ce type de document.");

  const file = await readObject(admin, version.storage_path, Math.min(type.max_size_mb, BUCKET_MAX_MB) * 1024 * 1024);
  if (file.missing) return refuse("Le fichier n'est pas arrivé jusqu'au serveur. Réessayez.");
  if (file.tooLarge) return refuse("Fichier trop volumineux pour ce type.");
  if (!contentMatches(format.ext, file.head)) {
    return refuse(`Le contenu ne correspond pas à un fichier ${format.label} : fichier refusé.`);
  }

  const { data, error } = await admin.rpc("verify_document_version", {
    p_version_id: versionId,
    p_sha256: file.sha256,
    p_mime_type: format.mime,
  });
  if (error) return refuse(["23514", "23502", "42501", "22023"].includes(error.code) ? error.message : "Contrôle du fichier impossible.");
  const discarded = data.discarded_paths ?? [];
  if (discarded.length) await admin.storage.from("documents").remove(discarded);
  return {
    documentId: version.document_id,
    registrationNumber: data.registration_number,
    versionNumber: data.version_number,
  };
}

/** Fichiers déjà enregistrés (même empreinte) parmi les documents visibles. */
export async function checkDuplicates(hashes) {
  const ctx = await requireUser();
  if (!can(ctx, "documents.create") && !can(ctx, "documents.update_metadata")) return [];
  const found = await findDocumentsBySha(hashes);
  return found.map((v) => ({
    sha256: v.sha256,
    documentId: v.document.id,
    registrationNumber: v.document.registration_number,
    title: v.document.title,
  }));
}

export async function abandonDraft(documentId) {
  await requireUser();
  if (!UUID_RE.test(documentId ?? "")) return { message: "Document introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .update({ status: "cancelled" })
    .eq("id", documentId)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) return { message: "Ce dépôt ne peut pas être abandonné." };
  // Les dépôts en attente ont été refusés par la base : leurs fichiers sont retirés du stockage.
  const { data: dropped } = await supabase
    .from("document_versions")
    .select("storage_path")
    .eq("document_id", documentId)
    .eq("status", "rejected");
  const paths = (dropped ?? []).map((v) => v.storage_path);
  if (paths.length) await createAdminClient().storage.from("documents").remove(paths);
  return { ok: true };
}

export async function updateDocument(id, _prev, formData) {
  const ctx = await requireUser();
  if (!UUID_RE.test(id ?? "")) return { message: "Document introuvable." };
  const raw = Object.fromEntries(META_KEYS.map((k) => [k, formData.get(k)]));
  const checked = await validateMeta(ctx, raw);
  if (checked.errors) return { values: checked.values, errors: checked.errors };

  const supabase = await createClient();
  const { data, error } = await supabase.from("documents").update(checked.data).eq("id", id).select("id");
  if (error) return { values: checked.values, message: dbMessage(error) };
  if (!data?.length) return { values: checked.values, message: "Vous ne pouvez pas modifier ce document." };
  redirect(`/documents/${id}?enregistre=modifie`);
}

export async function searchForLink(q, excludeId) {
  const ctx = await requireUser();
  if (!can(ctx, "documents.read") && !can(ctx, "documents.update_metadata")) return [];
  const query = String(q ?? "").trim().slice(0, 100);
  if (query.length < 2) return [];
  const rows = await quickSearchDocuments(query, excludeId);
  return rows.map((r) => ({ id: r.id, registrationNumber: r.registration_number, title: r.title }));
}

export async function addRelation(fromId, toId, relation) {
  await requireUser();
  if (!UUID_RE.test(fromId ?? "") || !UUID_RE.test(toId ?? "") || !RELATIONS[relation]) return { message: "Lien invalide." };
  if (fromId === toId) return { message: "Un document ne peut pas être lié à lui-même." };
  const supabase = await createClient();
  const { error } = await supabase.from("document_relations").insert({ from_document_id: fromId, to_document_id: toId, relation });
  if (error) return { message: dbMessage(error) };
  return { ok: true };
}

export async function removeRelation(relationId) {
  await requireUser();
  if (!UUID_RE.test(relationId ?? "")) return { message: "Lien introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("document_relations").delete().eq("id", relationId).select("id");
  if (error || !data?.length) return { message: "Vous ne pouvez pas retirer ce lien." };
  return { ok: true };
}

/** Entreprises proposées pour l'association (référentiel lisible par l'agent). */
export async function searchCompaniesForLink(q) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.read")) return [];
  const words = String(q ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[%_\\]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);
  if (words.length === 0) return [];
  const supabase = await createClient();
  let query = supabase.from("companies").select("id, legal_name, consular_number, status");
  for (const w of words) query = query.ilike("search_text", `%${w}%`);
  const { data } = await query.order("legal_name").limit(8);
  return (data ?? []).map((c) => ({ id: c.id, label: c.legal_name, number: c.consular_number, status: c.status }));
}

/** Rattache un document déjà déposé (brouillon de l'agent) comme pièce d'une demande de
 *  certificat. La base vérifie que la demande se complète encore et que la pièce est à l'agent. */
export async function attachCertificatePiece(requestId, pieceDocumentId, kind) {
  await requireUser();
  if (!UUID_RE.test(requestId ?? "") || !UUID_RE.test(pieceDocumentId ?? "")) return { message: "Pièce introuvable." };
  if (!/^[a-z_]{2,30}$/.test(String(kind ?? ""))) return { message: "Choisissez la nature de la pièce." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("origin_certificate_attachments")
    .insert({ document_id: pieceDocumentId, request_document_id: requestId, kind });
  if (error) return { message: error.code === "42501" ? "La demande ne se complète plus à cette étape." : dbMessage(error) };
  revalidatePath(`/documents/${requestId}`);
  return { ok: true };
}

/** Retire une pièce de la demande (le document reste dans la GED). */
export async function detachCertificatePiece(requestId, pieceDocumentId) {
  await requireUser();
  if (!UUID_RE.test(requestId ?? "") || !UUID_RE.test(pieceDocumentId ?? "")) return { message: "Pièce introuvable." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("origin_certificate_attachments")
    .delete()
    .eq("request_document_id", requestId)
    .eq("document_id", pieceDocumentId)
    .select("document_id");
  if (error || !data?.length) return { message: "La demande ne se complète plus à cette étape." };
  revalidatePath(`/documents/${requestId}`);
  return { ok: true };
}

/** Métadonnées d'une pièce ajoutée à une demande : reprises de la demande (classement,
 *  service, entreprise, confidentialité), lues avec les droits de l'agent. */
export async function getPieceDepositContext(requestId) {
  await requireUser();
  if (!UUID_RE.test(requestId ?? "")) return { message: "Demande introuvable." };
  const supabase = await createClient();
  const [{ data: doc }, { data: type }] = await Promise.all([
    supabase.from("documents").select("category_id, department_id, company_id, confidentiality_rank").eq("id", requestId).maybeSingle(),
    supabase.from("document_types").select("id").eq("code", "piece_justificative").eq("is_active", true).maybeSingle(),
  ]);
  if (!doc || !type) return { message: "Demande introuvable." };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date());
  return {
    meta: {
      subject: "",
      description: "",
      category_id: doc.category_id,
      type_id: type.id,
      department_id: doc.department_id,
      confidentiality_rank: String(doc.confidentiality_rank),
      document_date: today,
      sender_label: "",
      recipient_label: "",
      company_id: doc.company_id ?? "",
      keywords: "",
    },
  };
}
