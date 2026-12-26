import { notFound } from "@/remplace/next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Envoi } from "./Envoi";

export const metadata = { title: "Simulation d'envoi" };

export default async function Simulation({ params }) {
  await requireUser();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("company_messages").select("id, channel, recipient, subject, body, created_at, company:companies(id, legal_name)").eq("id", id).maybeSingle();
  if (!data) notFound();
  return <Envoi message={data} />;
}
