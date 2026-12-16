import { z } from "zod";

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  password: z.string().min(1, "Saisissez votre mot de passe."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
});

// Doit rester aligné sur supabase/config.jsonc (10 caractères, minuscule, majuscule, chiffre).
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, "Au moins 10 caractères.")
      .regex(/[a-z]/, "Au moins une minuscule.")
      .regex(/[A-Z]/, "Au moins une majuscule.")
      .regex(/[0-9]/, "Au moins un chiffre."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Les deux mots de passe ne correspondent pas.", path: ["confirm"] });

// Évite les redirections ouvertes après connexion : chemin interne uniquement.
// Les caractères de contrôle et l'antislash sont refusés (les navigateurs suppriment
// tabulations et retours à la ligne, ce qui transformerait "/\t/site.com" en "//site.com").
export function safeNextPath(value, fallback = "/tableau-de-bord") {
  if (typeof value !== "string" || !value.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(value)) {
    return fallback;
  }
  const base = "http://interne.invalid";
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  return url.origin === base ? url.pathname + url.search : fallback;
}

export const mfaCodeSchema = z.object({
  code: z
    .string()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Saisissez les 6 chiffres affichés dans votre application.")),
});
