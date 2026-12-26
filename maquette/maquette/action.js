import { enregistre } from "./base/etat";
import { naviguer } from "./navigation";

/** Rend une action « serveur » utilisable dans le navigateur : ses redirections deviennent des navigations. */
export function action(run) {
  return async (...args) => {
    try {
      const result = await run(...args);
      await enregistre();
      return result;
    } catch (e) {
      if (!e.vers) throw e;
      await enregistre();
      await naviguer(e.vers);
      // Un formulaire attend un état ; un appel direct reconnaît une redirection à l'absence de réponse.
      return args.at(-1) instanceof FormData ? {} : undefined;
    }
  };
}
