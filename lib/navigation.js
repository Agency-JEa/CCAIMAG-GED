// Menu principal (cahier des charges, section 10), regroupé par sections.
// Une entrée n'apparaît que si l'agent détient au moins une des permissions listées
// (anyOf null = tout agent connecté). Masquer un lien n'est pas une sécurité :
// chaque page revérifie côté serveur.
export const NAVIGATION_GROUPS = [
  {
    label: "Espace de travail",
    items: [
      { href: "/tableau-de-bord", label: "Tableau de bord", icon: "dashboard", anyOf: ["dashboard.view"] },
      { href: "/taches", label: "Circuits de validation", icon: "workflow", anyOf: ["workflow.tasks"] },
      { href: "/notifications", label: "Notifications", icon: "bell", anyOf: null },
    ],
  },
  {
    label: "Courrier",
    items: [
      { href: "/courriers/entrants", label: "Courriers entrants", icon: "inbox", anyOf: ["mail.incoming.read", "mail.incoming.register"] },
      { href: "/courriers/sortants", label: "Courriers sortants", icon: "send", anyOf: ["mail.outgoing.read", "mail.outgoing.create"] },
    ],
  },
  {
    label: "Fonds documentaire",
    items: [
      { href: "/documents", label: "Gestion documentaire", icon: "documents", anyOf: ["documents.read", "documents.create", "documents.read_metadata"] },
      { href: "/entreprises", label: "Entreprises ressortissantes", icon: "building", anyOf: ["companies.read"] },
      { href: "/certificats", label: "Certificats d'origine", icon: "certificate", anyOf: ["certificates.read", "certificates.instruct"] },
      { href: "/archives", label: "Archives", icon: "archive", anyOf: ["archives.read", "retention.manage"] },
    ],
  },
  {
    label: "Pilotage",
    items: [{ href: "/administration", label: "Administration", icon: "settings", anyOf: ["admin.access"] }],
  },
];

export const NAVIGATION = NAVIGATION_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, group: g.label })));

export function visibleNavigation(permissionCodes) {
  return NAVIGATION_GROUPS.map((g) => ({
    label: g.label,
    items: g.items.filter((item) => !item.anyOf || item.anyOf.some((code) => permissionCodes.has(code))),
  })).filter((g) => g.items.length > 0);
}

// Pages hors menu, pour le fil d'Ariane.
export const EXTRA_PAGES = [
  { href: "/documents/nouveau", label: "Enregistrer des documents", group: "Gestion documentaire", icon: "upload" },
  { href: "/documents/classement", label: "Plan de classement", group: "Gestion documentaire", icon: "list" },
  { href: "/entreprises/import", label: "Import du fichier consulaire", group: "Entreprises ressortissantes", icon: "upload" },
  { href: "/entreprises/nouvelle", label: "Nouvelle entreprise", group: "Entreprises ressortissantes", icon: "building" },
  { href: "/mon-compte/double-authentification", label: "Double authentification", group: "Mon compte", icon: "shield" },
  { href: "/mon-compte", label: "Mon compte", group: "Compte", icon: "user" },
];

// Phase prévue pour chaque module (affichée honnêtement tant qu'il n'est pas livré).
export const MODULE_PHASES = {
  "/courriers/entrants": { phase: 5, label: "Courriers entrants" },
  "/courriers/sortants": { phase: 5, label: "Courriers sortants" },
  "/taches": { phase: 5, label: "Circuits de validation" },
  "/certificats": { phase: 6, label: "Certificats d'origine" },
  "/archives": { phase: 8, label: "Archives" },
  "/notifications": { phase: 5, label: "Notifications" },
  "/administration": { phase: 7, label: "Administration" },
};
