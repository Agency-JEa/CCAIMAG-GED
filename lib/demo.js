// Mode démonstration : plateforme publiée avec de fausses données, pour une présentation.
// Activé seulement par MODE_DEMO=oui (variable serveur). Jamais en recette ni en production :
// son contenu est effacé et rechargé chaque nuit.

export function isDemoMode(env = process.env) {
  return env.MODE_DEMO === "oui";
}

// En-tête « Authorization: Bearer … » de la tâche de nuit. Comparaison sans arrêt au premier écart.
export function bearerMatches(header, secret) {
  if (!secret || secret.length < 16) return false;
  const given = String(header ?? "");
  const expected = `Bearer ${secret}`;
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export const DEMO_REFUSAL = "Indisponible dans la démonstration.";

// Compte ouvert à la présentation, avec le mot de passe DEMO_MOT_DE_PASSE (variable serveur).
// Les autres comptes ne servent qu'à peupler les données : leur mot de passe est aléatoire.
// Identifiants fictifs : l'adresse n'existe pas et ne reçoit aucun e-mail.
export const DEMO_LOGIN = "marie.ovangue@ccaimag.test";

// Même règle que Supabase (config.jsonc) : 10 caractères, minuscule, majuscule et chiffre.
export function demoPasswordProblem(value) {
  const v = value?.trim() ?? "";
  if (v.length >= 10 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v)) return null;
  return "DEMO_MOT_DE_PASSE doit compter 10 caractères au moins, avec une minuscule, une majuscule et un chiffre.";
}
