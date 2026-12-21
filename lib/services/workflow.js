"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { CHANNELS } from "@/lib/validation/mail";

// Faire avancer un dossier. Le serveur ne décide rien : public.workflow_perform revérifie
// la tâche, le droit, le motif et le choix, puis fait tout dans une seule transaction.

const ACTION_RE = /^[a-z_]{2,40}$/;

function message(error) {
  if (["42501", "23502", "22023", "23514", "P0001"].includes(error?.code) && error.message) return error.message;
  return "L'action n'a pas abouti. Rechargez la page et réessayez.";
}

export async function performAction(input) {
  await requireUser();
  const taskId = String(input?.taskId ?? "");
  const action = String(input?.action ?? "");
  const documentId = String(input?.documentId ?? "");
  if (!UUID_RE.test(taskId) || !ACTION_RE.test(action) || !UUID_RE.test(documentId)) return { message: "Action invalide." };
  const comment = String(input?.comment ?? "").trim().slice(0, 4000);

  const payload = {};
  if (UUID_RE.test(input?.departmentId ?? "")) payload.department_id = input.departmentId;
  if (UUID_RE.test(input?.userId ?? "")) payload.user_id = input.userId;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input?.sentOn ?? "")) payload.sent_on = input.sentOn;
  if (CHANNELS[input?.channel]) payload.channel = input.channel;
  if (/^\d{4}-\d{2}-\d{2}$/.test(input?.deliveredOn ?? "")) payload.delivered_on = input.deliveredOn;
  const deliveredTo = String(input?.deliveredTo ?? "").trim().slice(0, 200);
  if (deliveredTo) payload.delivered_to = deliveredTo;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workflow_perform", {
    p_task_id: taskId,
    p_action: action,
    p_comment: comment || null,
    p_payload: payload,
  });
  if (error) return { message: message(error) };
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/taches");
  revalidatePath("/certificats");
  return { ok: true, status: data?.status ?? "running" };
}

export async function markNotificationRead(id) {
  await requireUser();
  if (!UUID_RE.test(String(id ?? ""))) return { ok: false };
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  return { ok: true };
}

export async function markAllNotificationsRead() {
  await requireUser();
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read");
  revalidatePath("/notifications");
  return { ok: true };
}
