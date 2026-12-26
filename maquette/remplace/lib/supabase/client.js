// Même forme que le client Supabase, mais tout reste dans le navigateur. Aucune base n'est contactée.
import { ecrire, rpc, tailles } from "@/maquette/base/regles";
import { etat, fichiers, USER_ID } from "@/maquette/base/etat";
import { from } from "@/maquette/base/moteur";
import { IDENTIFIANT, MOT_DE_PASSE } from "@/maquette/identifiants";

const SESSION = "ccaimag-maquette-session";
const connecte = () => localStorage.getItem(SESSION) === "oui";
const ok = (data = {}) => ({ data, error: null });

const auth = {
  async signInWithPassword({ email, password }) {
    if (email.trim().toLowerCase() !== IDENTIFIANT || password !== MOT_DE_PASSE) return { data: {}, error: { status: 400 } };
    localStorage.setItem(SESSION, "oui");
    ecrire("profiles", etat.tables.profiles, { last_sign_in_at: new Date().toISOString() });
    return ok({ user: { id: USER_ID } });
  },
  getClaims: async () => ok(connecte() ? { claims: { sub: USER_ID, email: IDENTIFIANT } } : null),
  async signOut() {
    localStorage.removeItem(SESSION);
    return ok();
  },
  mfa: { listFactors: async () => ok({ totp: [] }), getAuthenticatorAssuranceLevel: async () => ok({ currentLevel: "aal1", nextLevel: "aal1" }) },
};

const storage = {
  from: () => ({
    async upload(path, file, { contentType } = {}) {
      try {
        const blob = new Blob([file], { type: contentType });
        await fichiers.put(path, blob);
        tailles.set(path, blob.size);
        return ok({ path });
      } catch (e) {
        return { data: null, error: { message: e?.name === "QuotaExceededError" ? "size exceeded" : "refus" } };
      }
    },
    async createSignedUrl(path) {
      const blob = await fichiers.get(path);
      if (blob) return ok({ signedUrl: URL.createObjectURL(blob) });
      // Pièces fictives d'origine : livrées avec la maquette.
      const version = etat.tables.document_versions.find((v) => v.storage_path === path && v.origine);
      return version ? ok({ signedUrl: `/pieces/${version.id}.pdf` }) : { data: null, error: { message: "absent" } };
    },
    async remove(paths) {
      await Promise.all(paths.map((p) => fichiers.remove(p)));
      return ok();
    },
  }),
};

const channel = () => {
  const c = { on: () => c, subscribe: () => c };
  return c;
};

export const client = { from, rpc, auth, storage, channel, removeChannel() {}, realtime: { setAuth: async () => {} } };
