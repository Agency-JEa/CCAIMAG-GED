"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo";
import { resetDemo } from "@/lib/demo-reset";

/** Remet les fausses données d'origine (dates avancées à aujourd'hui). Tout compte connecté peut
 *  le faire en démonstration ; la base refuse deux remises à moins d'une minute d'écart. */
export async function resetDemoData() {
  if (!isDemoMode()) return { message: "Réservé à la démonstration." };
  await requireUser();
  const result = await resetDemo();
  if (result.message) return result;
  redirect("/tableau-de-bord?demo=reinitialisee");
}
