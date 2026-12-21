// Mode démonstration : plateforme publiée avec de fausses données, pour une présentation.
// Activé seulement par MODE_DEMO=oui (variable serveur). Jamais en recette ni en production :
// on s'y connecte en un clic à n'importe quel compte de démonstration.

export function isDemoMode(env = process.env) {
  return env.MODE_DEMO === "oui";
}

// Comptes proposés en un clic (ceux de supabase/seed.sql, sauf le compte désactivé).
// `montre` dit en une ligne ce que le profil permet de présenter.
export const DEMO_ACCOUNTS = [
  { email: "dg@ccaimag.test", nom: "Brigitte Ondo", profil: "Direction générale", montre: "Imputation du courrier, signatures, tableau de bord de la Chambre" },
  { email: "chef.formalites@ccaimag.test", nom: "Christian Mba", profil: "Chef du service Formalités", montre: "Répartition dans le service, visas" },
  { email: "agent.formalites@ccaimag.test", nom: "Éric Nguema", profil: "Agent Formalités", montre: "Traitement des courriers, certificats d'origine" },
  { email: "courrier@ccaimag.test", nom: "Diane Moussavou", profil: "Bureau du courrier", montre: "Enregistrement du courrier entrant, envoi" },
  { email: "consulaire@ccaimag.test", nom: "Hervé Mintsa", profil: "Agent du fichier consulaire", montre: "Entreprises ressortissantes" },
  { email: "resp.consulaire@ccaimag.test", nom: "Irène Koumba", profil: "Responsable du fichier consulaire", montre: "Import du fichier, statuts, exports" },
  { email: "referent@ccaimag.test", nom: "Fanny Obame", profil: "Référente documentaire", montre: "Archives, conservation, éliminations" },
  { email: "admin@ccaimag.test", nom: "Aimé Nzé", profil: "Administrateur", montre: "Agents, rôles et droits, circuits, journal" },
];

export function isDemoAccount(email) {
  return DEMO_ACCOUNTS.some((a) => a.email === String(email ?? "").toLowerCase());
}
