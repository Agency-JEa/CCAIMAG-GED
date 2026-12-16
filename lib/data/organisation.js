import "server-only";
import { createClient } from "@/lib/supabase/server";

// Compteurs réels de l'organisation (soumis à la RLS de l'agent connecté).
export async function getOrganisationCounts() {
  const supabase = await createClient();
  const [agents, departments] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("departments").select("id", { count: "exact", head: true }).eq("is_active", true),
  ]);
  if (agents.error || departments.error) throw new Error("Lecture des compteurs impossible.");
  return { activeAgents: agents.count ?? 0, activeDepartments: departments.count ?? 0 };
}
