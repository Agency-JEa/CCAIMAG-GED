import "server-only";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { MAIL_STATES, PRIORITIES } from "@/lib/validation/mail";

// Lecture du courrier, des circuits, des tâches et des notifications, toujours avec le client
// de l'agent : la RLS et les fonctions du moteur décident de ce qui est visible.

export const MAIL_PAGE_SIZE = 25;

export function parseMailFilters(params) {
  const q = typeof params?.q === "string" ? params.q.trim().slice(0, 200) : "";
  return {
    q: q || null,
    state: MAIL_STATES[params?.etat] ? params.etat : null,
    priority: PRIORITIES[params?.priorite] ? params.priorite : null,
    page: Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1)),
  };
}

export async function searchMail(kind, filters) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_mail", {
    p_kind: kind,
    p_query: filters.q,
    p_state: filters.state,
    p_priority: filters.priority,
    p_limit: MAIL_PAGE_SIZE,
    p_offset: (filters.page - 1) * MAIL_PAGE_SIZE,
  });
  if (error) throw new Error("Lecture du courrier impossible.");
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
}

/** Courrier rattaché à un document (entrant ou sortant), ou null. */
export async function getMail(documentId) {
  if (!UUID_RE.test(documentId ?? "")) return null;
  const supabase = await createClient();
  const [incoming, outgoing] = await Promise.all([
    supabase
      .from("mail_incoming")
      .select("reference, received_on, channel, sender_name, sender_reference, priority, response_due_on, company:companies(id, legal_name)")
      .eq("document_id", documentId)
      .maybeSingle(),
    supabase
      .from("mail_outgoing")
      .select(
        "reference, in_reply_to, recipient_name, recipient_address, recipient_email, signed_at, sent_on, sent_channel, signer:profiles!mail_outgoing_signed_by_fkey(full_name), reply:documents!mail_outgoing_in_reply_to_fkey(id, title, registration_number)",
      )
      .eq("document_id", documentId)
      .maybeSingle(),
  ]);
  if (incoming.data) return { kind: "incoming", ...incoming.data };
  if (outgoing.data) return { kind: "outgoing", ...outgoing.data };
  return null;
}

/**
 * Circuit d'un document : instance la plus récente, étapes, tâche ouverte, trace des actions
 * et, si la tâche ouverte est à l'agent connecté, les actions qu'il peut faire.
 */
export async function getCircuit(documentId, userId) {
  const supabase = await createClient();
  const { data: instance } = await supabase
    .from("workflow_instances")
    .select("id, workflow_id, status, started_at, completed_at, due_at, current_step_id, workflow:workflows(code, label, applies_to), department:departments(id, name)")
    .eq("document_id", documentId)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!instance) return null;

  const [steps, tasks, actions] = await Promise.all([
    supabase
      .from("workflow_steps")
      .select("id, code, label, position, allows_edit")
      .eq("workflow_id", instance.workflow_id)
      .order("position"),
    supabase
      .from("workflow_tasks")
      .select(
        "id, step_id, status, due_at, created_at, completed_at, assigned_user_id, taken_by, completed_by, assignee:profiles!workflow_tasks_assigned_user_id_fkey(full_name), taker:profiles!workflow_tasks_taken_by_fkey(full_name), team:departments(name)",
      )
      .eq("instance_id", instance.id)
      .order("created_at"),
    supabase
      .from("workflow_actions")
      .select(
        "id, action, comment, payload, created_at, actor:profiles(full_name), from_step:workflow_steps!workflow_actions_from_step_id_fkey(label), to_step:workflow_steps!workflow_actions_to_step_id_fkey(label)",
      )
      .eq("instance_id", instance.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  ]);
  if (steps.error || tasks.error || actions.error) throw new Error("Lecture du circuit impossible.");

  const openTask = tasks.data.find((t) => t.status === "open") ?? null;
  let available = [];
  let choices = null;
  if (openTask) {
    const { data } = await supabase.rpc("workflow_available_actions", { p_task_id: openTask.id });
    available = data ?? [];
    if (available.some((a) => a.payload_kind === "department" || a.payload_kind === "user")) {
      const { data: c } = await supabase.rpc("workflow_choices", { p_task_id: openTask.id });
      choices = c;
    }
  }
  const stepById = Object.fromEntries(steps.data.map((s) => [s.id, s]));
  const mine = available.length > 0;
  return {
    ...instance,
    steps: steps.data,
    tasks: tasks.data,
    actions: actions.data,
    openTask: openTask ? { ...openTask, step: stepById[openTask.step_id] } : null,
    available,
    choices,
    mine,
    involved: mine || tasks.data.some((t) => [t.assigned_user_id, t.taken_by, t.completed_by].includes(userId)),
    editTask: mine && Boolean(stepById[openTask?.step_id]?.allows_edit),
  };
}

export async function listMyTasks() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_tasks");
  if (error) throw new Error("Lecture des tâches impossible.");
  return data ?? [];
}

export const NOTIFICATIONS_PAGE_SIZE = 30;

export async function listNotifications(page = 1) {
  const supabase = await createClient();
  const from = (page - 1) * NOTIFICATIONS_PAGE_SIZE;
  const { data, error, count } = await supabase
    .from("notifications")
    .select("id, kind, title, body, document_id, read_at, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + NOTIFICATIONS_PAGE_SIZE - 1);
  if (error) throw new Error("Lecture des notifications impossible.");
  return { rows: data ?? [], total: count ?? 0 };
}

export async function countUnreadNotifications() {
  const supabase = await createClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}
