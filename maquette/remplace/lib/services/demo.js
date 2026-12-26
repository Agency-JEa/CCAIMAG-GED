import { reinitialiser } from "@/maquette/base/etat";
import { naviguer } from "@/maquette/navigation";

export async function resetDemoData() {
  await reinitialiser();
  await naviguer("/tableau-de-bord");
  return {};
}
