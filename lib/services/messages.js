"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireUser } from "@/lib/auth/session";
import { companyWhatsapp, fillMessage } from "@/lib/messages/model";
import { BATCH_SIZE, mailMode, sendBatch } from "@/lib/messages/send";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

const DENIED = "Vous n'avez pas le droit d'écrire aux entreprises.";
const code = z.string().regex(/^[A-Z0-9_]{0,16}$/).default("");

const filtersSchema = z.object({ sector: code, category: code, province: code, dues: z.enum(["", "late", "paid"]).default("") });

const mailingSchema = z.object({
  subject: z.string().trim().min(3, "L'objet est obligatoire.").max(200, "200 caractères au maximum."),
  body: z.string().trim().min(10, "Écrivez le message.").max(20_000, "Message trop long."),
  filters: filtersSchema,
});

const SAFE_RETRY_MS = 20 * 3_600_000;

async function guard() {
  return can(await requireUser(), "companies.message");
}

/** Nombre d'entreprises visées et réellement joignables. */
export async function countAudience(filters) {
  if (!(await guard())) return null;
  const parsed = filtersSchema.safeParse(filters);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mailing_audience", { p_filters: parsed.data });
  return error ? null : data;
}

export async function createMailing(input) {
  if (!(await guard())) return { message: DENIED };
  const mode = mailMode();
  if (mode === "missing") return { message: "Le service d'envoi d'e-mails n'est pas encore configuré." };
  const parsed = mailingSchema.safeParse(input);
  if (!parsed.success) return { errors: Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])) };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_mailing", {
    p_subject: parsed.data.subject,
    p_body: parsed.data.body,
    p_filters: parsed.data.filters,
    p_simulated: mode === "simulated",
  });
  if (error) return { message: error.code === "22023" ? error.message : "L'envoi n'a pas pu être préparé." };
  redirect(`/messages/${id}`);
}

/** Envoie le lot suivant. L'écran rappelle cette action jusqu'à la fin ; un envoi interrompu se reprend. */
export async function sendNextBatch(id) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(id))) return { message: "Envoi introuvable." };
  const ctx = await requireUser();
  const supabase = await createClient();
  const { data: mailing } = await supabase.from("mailings").select("id, subject, body, is_simulated, recipient_count, created_at, created_by, finished_at").eq("id", id).maybeSingle();
  if (!mailing || mailing.created_by !== ctx.userId) return { message: "Seul l'auteur peut poursuivre cet envoi." };
  if (mailing.finished_at) return { done: true };
  if (!mailing.recipient_count) return { message: "Cet envoi n'a pas de liste de destinataires." };

  const { data: batch, error } = await supabase
    .from("mailing_recipients").select("id, legal_name, representative, email, attempted_at").eq("mailing_id", id).eq("status", "pending").order("id").limit(BATCH_SIZE);
  if (error) return { message: "Lecture des destinataires impossible." };

  // Le service d'envoi oublie sa protection contre les doublons après 24 h : au-delà, un lot dont
  // on ignore l'issue n'est jamais rejoué. Il est signalé en échec, l'agent décide.
  const uncertain = batch.filter((r) => r.attempted_at && Date.now() - Date.parse(r.attempted_at) > SAFE_RETRY_MS);
  if (uncertain.length) {
    const { error: e } = await supabase
      .from("mailing_recipients")
      .update({ status: "failed", error: "Issue inconnue : l'e-mail est peut-être déjà parti.", processed_at: new Date().toISOString() })
      .in("id", uncertain.map((r) => r.id));
    return e ? { message: "Le suivi de l'envoi n'a pas pu être enregistré. Réessayez." } : { done: false, processed: uncertain.length };
  }

  // Désinscrit depuis la préparation : on ne lui écrit plus. Une adresse déjà tentée garde son lot.
  const waiting = batch.filter((r) => !r.attempted_at);
  if (waiting.length) {
    const { data: gone, error: goneError } = await supabase.from("companies").select("email").eq("mailing_opt_out", true).in("email", waiting.map((r) => r.email));
    if (goneError) return { message: "Lecture des désinscriptions impossible. Réessayez." };
    const refused = new Set(gone.map((c) => c.email.toLowerCase()));
    const removed = waiting.filter((r) => refused.has(r.email.toLowerCase())).map((r) => r.id);
    if (removed.length) {
      const { error: e } = await supabase
        .from("mailing_recipients")
        .update({ status: "failed", error: "Désinscrit avant l'envoi.", processed_at: new Date().toISOString() })
        .in("id", removed);
      return e ? { message: "Le suivi de l'envoi n'a pas pu être enregistré. Réessayez." } : { done: false, processed: removed.length };
    }
  }

  if (batch.length) {
    let result = { ok: true };
    // Un envoi créé en simulation ne part jamais, et une démonstration n'envoie jamais rien.
    if (!mailing.is_simulated) {
      if (mailMode() !== "ready") return { message: "Le service d'envoi d'e-mails n'est pas configuré." };
      const year = Number(mailing.created_at.slice(0, 4));
      const fresh = batch.filter((r) => !r.attempted_at).map((r) => r.id);
      if (fresh.length) {
        const { error: e } = await supabase.from("mailing_recipients").update({ attempted_at: new Date().toISOString() }).in("id", fresh);
        if (e) return { message: "Le suivi de l'envoi n'a pas pu être enregistré. Réessayez." };
      }
      try {
        result = await sendBatch(
          batch.map((r) => ({
            to: r.email,
            subject: fillMessage(mailing.subject, { ...r, year }).replace(/[\r\n]+/g, " "),
            body: fillMessage(mailing.body, { ...r, year }),
          })),
          `mailing-${id}-${batch[0].id}-${batch.at(-1).id}`,
        );
      } catch {
        return { message: "Le service d'envoi ne répond pas. Réessayez : personne ne recevra le message deux fois." };
      }
      if (!result.ok && result.retry) return { message: "Le service d'envoi refuse la demande pour le moment. Réessayez plus tard." };
    }
    const { error: saveError } = await supabase
      .from("mailing_recipients")
      .update({ status: result.ok ? "sent" : "failed", error: result.ok ? null : `Refusé par le service d'envoi (${result.status})`, processed_at: new Date().toISOString() })
      .in("id", batch.map((r) => r.id));
    if (saveError) return { message: "Le suivi de l'envoi n'a pas pu être enregistré. Réessayez." };
  }
  if (batch.length < BATCH_SIZE) {
    await supabase.from("mailings").update({ finished_at: new Date().toISOString() }).eq("id", id);
    return { done: true };
  }
  return { done: false, processed: batch.length };
}

const directSchema = z.object({
  channel: z.enum(["whatsapp", "email"]),
  subject: z.string().trim().max(200).default(""),
  body: z.string().trim().min(1, "Écrivez le message.").max(4000, "4000 caractères au maximum."),
});

/**
 * Garde la trace d'un message individuel et retourne le lien qui l'ouvre dans WhatsApp ou la
 * messagerie. Le destinataire est relu dans la fiche, jamais reçu du navigateur.
 */
export async function prepareDirectMessage(companyId, input) {
  if (!(await guard())) return { message: DENIED };
  if (!UUID_RE.test(String(companyId))) return { message: "Entreprise introuvable." };
  const parsed = directSchema.safeParse(input);
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const { channel, subject, body } = parsed.data;
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("id, phone, whatsapp, email").eq("id", companyId).maybeSingle();
  if (!company) return { message: "Entreprise introuvable." };
  const recipient = channel === "whatsapp" ? companyWhatsapp(company) : company.email;
  if (!recipient) return { message: channel === "whatsapp" ? "Aucun numéro mobile utilisable sur la fiche." : "Aucun e-mail sur la fiche." };
  const { error } = await supabase.from("company_messages").insert({ company_id: company.id, channel, recipient, subject: channel === "email" ? subject || null : null, body });
  if (error) return { message: "Le message n'a pas pu être enregistré." };
  return {
    url:
      channel === "whatsapp"
        ? `https://wa.me/${recipient}?text=${encodeURIComponent(body)}`
        : `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}
