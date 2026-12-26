import "server-only";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

export const PAGE_SIZE = 25;

async function page(query, number) {
  const from = (number - 1) * PAGE_SIZE;
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error("Lecture des messages impossible.");
  return { rows: data, total: count ?? 0 };
}

export async function listMailings(number) {
  const supabase = await createClient();
  return page(
    supabase.from("mailings").select("id, subject, filters, recipient_count, is_simulated, created_at, finished_at, author:profiles!mailings_created_by_fkey(full_name)", { count: "exact" }),
    number,
  );
}

export async function listDirectMessages(number) {
  const supabase = await createClient();
  return page(
    supabase.from("company_messages").select("id, channel, recipient, body, created_at, company:companies(id, legal_name), author:profiles!company_messages_created_by_fkey(full_name)", { count: "exact" }),
    number,
  );
}

export async function getMailing(id, number = 1) {
  if (!UUID_RE.test(String(id))) return null;
  const supabase = await createClient();
  const from = (number - 1) * PAGE_SIZE;
  const count = (status) => supabase.from("mailing_recipients").select("id", { count: "exact", head: true }).eq("mailing_id", id).eq("status", status);
  const [mailing, recipients, sent, failed, pending] = await Promise.all([
    supabase.from("mailings").select("*, author:profiles!mailings_created_by_fkey(full_name)").eq("id", id).maybeSingle(),
    supabase.from("mailing_recipients").select("id, company_id, legal_name, email, status, error", { count: "exact" }).eq("mailing_id", id).order("legal_name").order("id").range(from, from + PAGE_SIZE - 1),
    count("sent"),
    count("failed"),
    count("pending"),
  ]);
  if (mailing.error || recipients.error) throw new Error("Lecture de l'envoi impossible.");
  if (!mailing.data) return null;
  return { ...mailing.data, recipients: recipients.data, total: recipients.count ?? 0, counts: { sent: sent.count ?? 0, failed: failed.count ?? 0, pending: pending.count ?? 0 } };
}
