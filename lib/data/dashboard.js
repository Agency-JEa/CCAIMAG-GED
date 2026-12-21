import "server-only";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

// Indicateurs du tableau de bord, calculés par la base avec les droits de l'agent :
// chacun ne compte que ce qu'il peut voir.

export const PERIODS = { 7: "7 jours", 30: "30 jours", 90: "3 mois", 365: "12 mois" };

export function parseDashboardFilters(params, global) {
  const days = PERIODS[params?.periode] ? Number(params.periode) : 30;
  return { days, departmentId: global && UUID_RE.test(params?.service ?? "") ? params.service : null };
}

function libreville(daysAgo = 0) {
  const d = new Date(Date.now() + 3600_000 - daysAgo * 86_400_000); // UTC+1, sans heure d'été
  return d.toISOString().slice(0, 10);
}

export async function getDashboardStats({ days, departmentId }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_stats", {
    p_from: libreville(days - 1),
    p_to: libreville(0),
    p_department: departmentId,
  });
  if (error) throw new Error("Lecture des indicateurs impossible.");
  return data;
}

export async function getMyOpenTasks() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_tasks");
  const rows = data ?? [];
  const now = Date.now();
  const mine = rows.filter((t) => t.assigned_to_me);
  return {
    rows: [...rows].sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9")).slice(0, 6),
    total: rows.length,
    mine: mine.length,
    overdue: rows.filter((t) => t.due_at && new Date(t.due_at).getTime() < now).length,
  };
}
