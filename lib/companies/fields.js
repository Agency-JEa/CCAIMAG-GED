// Champs de la fiche entreprise : libellés, utilisés par la fiche, l'historique, l'import et l'export.
// Liste du cahier des charges (5.1), à ajuster quand la Chambre fournira son fichier consulaire réel.

export const COMPANY_FIELDS = [
  { key: "consular_number", label: "Numéro consulaire", aliases: ["numero consulaire", "n consulaire", "no consulaire", "num consulaire", "numero", "n°", "matricule", "immatriculation"] },
  { key: "legal_name", label: "Raison sociale", required: true, aliases: ["raison sociale", "denomination", "denomination sociale", "nom de l entreprise", "entreprise", "societe", "nom"] },
  { key: "trade_name", label: "Nom commercial", aliases: ["nom commercial", "enseigne", "sigle"] },
  { key: "legal_form_code", label: "Forme juridique", ref: "legalForms", aliases: ["forme juridique", "forme", "statut juridique"] },
  { key: "sector_code", label: "Secteur d'activité", ref: "sectors", aliases: ["secteur", "secteur d activite", "branche"] },
  { key: "founded_on", label: "Date de création", type: "date", aliases: ["date de creation", "creation", "date creation"] },
  { key: "registered_on", label: "Date d'inscription à la Chambre", type: "date", aliases: ["date d inscription", "inscription", "date inscription", "date d adhesion"] },
  { key: "tax_id", label: "NIF", aliases: ["nif", "numero d identification fiscale", "identifiant fiscal", "n fiscal"] },
  { key: "address", label: "Adresse", aliases: ["adresse", "siege", "siege social", "localisation"] },
  { key: "city", label: "Ville", aliases: ["ville", "localite", "commune"] },
  { key: "province_code", label: "Province", ref: "provinces", aliases: ["province", "region"] },
  { key: "phone", label: "Téléphone", aliases: ["telephone", "tel", "contact", "portable", "mobile"] },
  { key: "email", label: "E-mail", type: "email", aliases: ["email", "e mail", "courriel", "adresse email", "mail"] },
  { key: "legal_representative", label: "Représentant légal", aliases: ["representant legal", "representant", "gerant", "dirigeant", "promoteur", "pdg", "directeur general"] },
  { key: "manager_name", label: "Responsable", aliases: ["responsable", "personne a contacter", "interlocuteur"] },
  { key: "manager_phone", label: "Téléphone du responsable", aliases: ["telephone responsable", "tel responsable"] },
  { key: "manager_email", label: "E-mail du responsable", type: "email", aliases: ["email responsable", "e mail responsable"] },
  { key: "status", label: "Statut", aliases: ["statut", "etat", "situation"] },
  { key: "notes", label: "Observations", aliases: ["observations", "remarques", "commentaires", "notes"] },
];

export const FIELD_LABELS = Object.fromEntries(COMPANY_FIELDS.map((f) => [f.key, f.label]));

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
