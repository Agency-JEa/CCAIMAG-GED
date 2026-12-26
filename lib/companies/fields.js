// Champs de la fiche entreprise : libellés, utilisés par la fiche, l'historique, l'import et l'export.
// Cahier des charges (5.1) et colonnes du fichier Excel de la Chambre (« BASE DE DONNEE CCAIMAG »).

export const COMPANY_FIELDS = [
  { key: "consular_number", label: "Numéro consulaire", aliases: ["numero consulaire", "n consulaire", "no consulaire", "num consulaire", "numero", "n°", "matricule", "immatriculation", "nic", "numero d identification consulaire"] },
  { key: "legal_name", label: "Raison sociale", required: true, aliases: ["raison sociale", "denomination", "denomination sociale", "nom de l entreprise", "entreprise", "societe", "nom", "noms de l entreprise"] },
  { key: "trade_name", label: "Nom commercial", aliases: ["nom commercial", "enseigne", "sigle"] },
  { key: "legal_form_code", label: "Forme juridique", ref: "legalForms", aliases: ["forme juridique", "forme", "statut juridique"] },
  { key: "sector_code", label: "Section", ref: "sectors", aliases: ["section", "secteur", "secteur d activite", "branche"] },
  { key: "category_code", label: "Catégorie", ref: "categories", aliases: ["categorie"] },
  { key: "activity_label", label: "Activité", aliases: ["activite", "activite principale"] },
  { key: "founded_on", label: "Date de création", type: "date", aliases: ["date de creation de l entreprise", "date de creation", "creation", "date creation"] },
  { key: "registered_on", label: "Date d'inscription à la Chambre", type: "date", aliases: ["date d inscription", "inscription", "date inscription", "date d adhesion"] },
  { key: "tax_id", label: "NIF", aliases: ["nif", "numero d identification fiscale", "identifiant fiscal", "n fiscal"] },
  { key: "cnss_number", label: "N° CNSS", aliases: ["cnss"] },
  { key: "rccm_number", label: "N° RCCM", aliases: ["rccm", "n rcmm", "rcmm"] },
  { key: "statistical_number", label: "N° statistique", aliases: ["statistique", "numero statistique"] },
  { key: "address", label: "Adresse", aliases: ["adresse", "siege", "siege social", "localisation"] },
  { key: "city", label: "Ville", aliases: ["ville", "localite", "commune"] },
  { key: "province_code", label: "Province", ref: "provinces", aliases: ["province", "region"] },
  { key: "phone", label: "Téléphone", aliases: ["telephone", "tel", "contact", "portable", "mobile"] },
  { key: "email", label: "E-mail", type: "email", aliases: ["email", "e mail", "courriel", "adresse email", "mail"] },
  { key: "legal_representative", label: "Représentant légal", aliases: ["representant legal", "representant", "gerant", "dirigeant", "nom du mandataire", "mandataire", "promoteur", "pdg", "directeur general"] },
  { key: "representative_gender", label: "Genre du mandataire", type: "gender", aliases: ["genre", "sexe"] },
  { key: "nationality", label: "Nationalité", aliases: ["nationalite"] },
  { key: "employees_men", label: "Employés hommes", type: "integer", aliases: ["hommes", "nombre d hommes"] },
  { key: "employees_women", label: "Employées femmes", type: "integer", aliases: ["femmes", "nombre de femmes"] },
  { key: "revenue_national", label: "Chiffre d'affaires national", type: "integer", aliases: ["ca national"] },
  { key: "revenue_international", label: "Chiffre d'affaires international", type: "integer", aliases: ["ca international"] },
  { key: "branch_international", label: "Entreprise mère ou filiale internationale", aliases: ["filiale internationale"] },
  { key: "branch_regional", label: "Entreprise mère ou filiale régionale", aliases: ["filiale regionale"] },
  { key: "manager_name", label: "Responsable", aliases: ["responsable", "personne a contacter", "interlocuteur"] },
  { key: "manager_phone", label: "Téléphone du responsable", aliases: ["telephone responsable", "tel responsable"] },
  { key: "manager_email", label: "E-mail du responsable", type: "email", aliases: ["email responsable", "e mail responsable"] },
  { key: "status", label: "Statut", aliases: ["statut", "etat", "situation"] },
  { key: "notes", label: "Observations", aliases: ["observations", "remarques", "commentaires", "notes"] },
];

export const FIELD_LABELS = {
  ...Object.fromEntries(COMPANY_FIELDS.map((f) => [f.key, f.label])),
  tax_id_date: "NIF délivré le",
  cnss_date: "CNSS délivré le",
  rccm_date: "RCCM délivré le",
  website: "Site web",
  whatsapp: "WhatsApp",
  mailing_opt_out: "Ne plus recevoir les envois groupés",
};

export const COMPANY_STATUSES = {
  active: { label: "Active", tone: "success" },
  suspended: { label: "Suspendue", tone: "warning" },
  struck_off: { label: "Radiée", tone: "danger" },
};

export const MEMBERSHIP_STATUSES = {
  due: { label: "À régler", tone: "warning" },
  paid: { label: "Réglée", tone: "success" },
  exempt: { label: "Exonérée", tone: "neutral" },
};

// Minuscules, sans accents, ponctuation réduite à des espaces : pour comparer des libellés.
export function normalizeLabel(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
