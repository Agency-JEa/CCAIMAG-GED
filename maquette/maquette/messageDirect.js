import { prepareDirectMessage as preparer } from "@/lib/services/source/messages";
import { action } from "./action";
import { etat } from "./base/etat";

/** Le message est enregistré comme dans l'application, puis s'ouvre dans un écran de simulation. */
export const prepareDirectMessage = action(async (companyId, input) => {
  const result = await preparer(companyId, input);
  return result.url ? { url: `/simulation/${etat.tables.company_messages.at(-1).id}` } : result;
});
