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
    label: "Entreprises",
    items: [
      { href: "/adhesions", label: "Adhésions", icon: "list", anyOf: ["memberships.manage", "memberships.fees"] },
      { href: "/entreprises", label: "Base des entreprises", icon: "building", anyOf: ["companies.read"] },
      { href: "/messages", label: "Messages", icon: "mail", anyOf: ["companies.message"] },
    ],
  },
  {
    label: "Fonds documentaire",
    items: [
      { href: "/documents", label: "Gestion documentaire", icon: "documents", anyOf: ["documents.read", "documents.create", "documents.read_metadata"] },
      { href: "/certificats", label: "Certificats d'origine", icon: "certificate", anyOf: ["certificates.read", "certificates.instruct"] },
      { href: "/archives", label: "Archives", icon: "archive", anyOf: ["archives.read", "archives.manage", "archives.hold", "archives.destroy", "retention.manage"] },
    ],
  },
  {
    label: "Pilotage",
    items: [{ href: "/administration", label: "Administration", icon: "settings", anyOf: ["admin.access", "admin.clearances", "audit.read"] }],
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
  { href: "/administration/agents", label: "Agents", group: "Administration", icon: "users" },
  { href: "/administration/services", label: "Services", group: "Administration", icon: "building" },
  { href: "/administration/roles", label: "Rôles et droits", group: "Administration", icon: "shield" },
  { href: "/administration/circuits", label: "Circuits", group: "Administration", icon: "workflow" },
  { href: "/administration/parametres", label: "Paramètres", group: "Administration", icon: "settings" },
  { href: "/administration/journal", label: "Journal", group: "Administration", icon: "history" },
  { href: "/messages/nouveau", label: "Nouvel envoi", group: "Messages", icon: "mail" },
  { href: "/adhesions/nouvelle", label: "Nouvelle adhésion", group: "Adhésions", icon: "list" },
  { href: "/adhesions/bareme", label: "Barème", group: "Adhésions", icon: "list" },
  { href: "/certificats/nouvelle", label: "Nouvelle demande", group: "Certificats d'origine", icon: "certificate" },
  { href: "/courriers/entrants/nouveau", label: "Enregistrer un courrier entrant", group: "Courriers entrants", icon: "inbox" },
  { href: "/courriers/sortants/nouveau", label: "Préparer un courrier sortant", group: "Courriers sortants", icon: "send" },
  { href: "/documents/nouveau", label: "Enregistrer des documents", group: "Gestion documentaire", icon: "upload" },
  { href: "/documents/classement", label: "Plan de classement", group: "Gestion documentaire", icon: "list" },
  { href: "/entreprises/import", label: "Import du fichier consulaire", group: "Base des entreprises", icon: "upload" },
  { href: "/entreprises/nouvelle", label: "Nouvelle entreprise", group: "Base des entreprises", icon: "building" },
  { href: "/archives/regles", label: "Règles de conservation", group: "Archives", icon: "clock" },
  { href: "/mon-compte/double-authentification", label: "Double authentification", group: "Mon compte", icon: "shield" },
  { href: "/mon-compte", label: "Mon compte", group: "Compte", icon: "user" },
];

// Phase prévue pour chaque module (affichée honnêtement tant qu'il n'est pas livré).
export const MODULE_PHASES = {
};
