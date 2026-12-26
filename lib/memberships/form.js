// Formulaire d'adhésion papier de la Chambre (3 pages), transposé à l'écran.
// Constantes et fonctions pures : partagées par le serveur, le navigateur et les tests.

export const KINDS = { new: "Inscription", renewal: "Réinscription" };
export const ENTITY_TYPES = { company: "Société ou entreprise", cooperative: "Coopérative (Scoop)" };
export const APPLICATION_STATUSES = {
  draft: { label: "En préparation", tone: "warning" },
  registered: { label: "Enregistré", tone: "success" },
  cancelled: { label: "Abandonné", tone: "neutral" },
};
export const PAYMENT_METHODS = { cheque: "Chèque certifié", cash: "Espèces", airtel: "Airtel Money" };
export const REGIMES = { national: "Nationaux", foreign: "Non nationaux" };

export const PIECES = {
  company: [
    ["fiche_circuit", "Fiche circuit"],
    ["cnss_cnamgs", "Attestation CNSS / CNAMGS"],
    ["identite_responsable", "Pièce d'identité du gérant ou responsable"],
    ["statuts", "Statuts"],
  ],
  cooperative: [
    ["agrement_agricole", "Agrément agricole"],
    ["identite_responsable", "Pièce d'identité du président ou responsable"],
    ["statuts", "Statuts"],
  ],
};

// Scans : formats produits par un scanner ou un téléphone.
const SCAN_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "webp", "tif", "tiff"];
const SCAN_MAX_MB = 20;
export const SCAN_ACCEPT = SCAN_EXTENSIONS.map((e) => `.${e}`).join(",");
export const PIECE_LABELS = { formulaire: "Formulaire signé", ...Object.fromEntries(Object.values(PIECES).flat()) };

/** Motif de refus d'un fichier avant l'envoi, ou null. Le serveur revérifie le vrai contenu. */
export function scanProblem(file) {
  const ext = String(file?.name ?? "").toLowerCase().split(".").pop();
  if (!SCAN_EXTENSIONS.includes(ext)) return "choisissez un PDF ou une image (JPG, PNG, WebP, TIFF).";
  if (!file.size) return "ce fichier est vide.";
  if (file.size > SCAN_MAX_MB * 1024 * 1024) return `ce fichier dépasse ${SCAN_MAX_MB} Mo.`;
  return null;
}

/** Lignes du bloc des pièces : le formulaire signé, les pièces attendues, puis celles déjà jointes à un autre titre. */
export function pieceRows(entityType, files = []) {
  const rows = [{ code: "formulaire", label: PIECE_LABELS.formulaire, tick: false }, ...PIECES[entityType].map(([code, label]) => ({ code, label, tick: true }))];
  for (const { piece } of files) {
    if (!rows.some((r) => r.code === piece)) rows.push({ code: piece, label: PIECE_LABELS[piece] ?? piece, tick: false });
  }
  return rows;
}

// Rubrique 2 du formulaire : trois contacts, toujours dans cet ordre.
export const CONTACT_ROLES = [
  "Directeur général, gérant ou président",
  "Directeur commercial, achat ou approvisionnement",
  "Directeur technique",
];

// Rubrique 3 : filiales. Les deux premières alimentent les colonnes du fichier Excel.
export const BRANCHES = [
  ["international", "Filiale internationale"],
  ["regional", "Filiale régionale"],
  ["local", "Filiale locale"],
];
export const BRANCH_FIELDS = [
  ["city", "Ville"],
  ["district", "Arrondissement"],
  ["neighborhood", "Quartier"],
  ["landmark", "Point de repère"],
  ["postal_code", "Code postal"],
];

// Tranches telles qu'imprimées sur le formulaire (rien n'y est prévu entre 1 et 1,5 milliard).
export const REVENUE_BRACKETS = {
  "0-500M": "De 0 à 500 millions",
  "500M-1Md": "De 500 millions à 1 milliard",
  "1,5Md-2Md": "De 1,5 à 2 milliards",
  "2Md+": "2 milliards et plus",
};

// Champs repris tels quels dans la fiche de l'entreprise.
export const COMPANY_KEYS = [
  "legal_name", "trade_name", "legal_form_code", "sector_code", "category_code", "activity_label", "founded_on",
  "tax_id", "tax_id_date", "cnss_number", "cnss_date", "rccm_number", "rccm_date", "statistical_number",
  "address", "city", "province_code", "phone", "email", "website", "whatsapp",
  "legal_representative", "representative_gender", "nationality",
  "employees_men", "employees_women", "revenue_national", "revenue_international",
];

// Champs du formulaire sans colonne dans la fiche : conservés dans le dossier.
export const EXTRA_KEYS = [
  "consular_number", "postal_code", "fax", "capital", "capital_split", "revenue_local", "revenue_bracket",
  "secondary_activities", "foreign_ceeac", "foreign_other", "foreign_other_detail", "expectation_1", "expectation_2", "expectation_3",
];

const text = (v) => (v == null ? "" : String(v));

/** Formulaire vide, ou prérempli depuis la fiche et le dernier dossier de l'entreprise. */
export function initialForm(company = null, previous = null) {
  const form = Object.fromEntries([...COMPANY_KEYS, ...EXTRA_KEYS].map((k) => [k, text(previous?.[k])]));
  // La fiche est plus récente que l'ancien dossier : elle l'emporte.
  if (company) for (const k of [...COMPANY_KEYS, "consular_number"]) form[k] = text(company[k]);
  form.contacts = CONTACT_ROLES.map((role) => {
    const known = company?.contacts?.find((c) => c.role === role) ?? previous?.contacts?.find((c) => c.role === role);
    return { role, full_name: text(known?.full_name), phone: text(known?.phone), email: text(known?.email) };
  });
  form.branches = Object.fromEntries(
    BRANCHES.map(([key]) => [key, Object.fromEntries(BRANCH_FIELDS.map(([f]) => [f, text(previous?.branches?.[key]?.[f])]))]),
  );
  for (const key of ["international", "regional"]) {
    const known = company?.[`branch_${key}`];
    if (known && known !== branchText(form.branches[key])) form.branches[key] = { ...form.branches[key], ...emptyBranch(), city: known };
  }
  return form;
}

const emptyBranch = () => Object.fromEntries(BRANCH_FIELDS.map(([f]) => [f, ""]));

/** Filiale en une ligne, pour la colonne du fichier Excel. */
export function branchText(branch) {
  return ["city", "district", "neighborhood"].map((k) => text(branch?.[k]).trim()).filter(Boolean).join(", ");
}

/** Tarif du barème qui correspond à la forme juridique, s'il n'y en a qu'un. */
export function feeForLegalForm(fees, legalForm) {
  return fees.find((f) => f.legal_forms.includes(legalForm)) ?? null;
}

export function feeAmount(fees, code, regime) {
  const fee = fees.find((f) => f.code === code);
  if (!fee || !REGIMES[regime]) return null;
  return Number(regime === "national" ? fee.national_amount : fee.foreign_amount);
}

/** Pièces attendues et pas encore remises. */
export function missingPieces(entityType, pieces) {
  return (PIECES[entityType] ?? []).filter(([code]) => !pieces?.includes(code)).map(([, label]) => label);
}

/** Année proposée : la première qui n'est pas encore réglée, à partir de l'année en cours. */
export function suggestedYear(currentYear, memberships = []) {
  const settled = new Set(memberships.filter((m) => m.status !== "due").map((m) => m.year));
  let year = currentYear;
  while (settled.has(year) && year < currentYear + 5) year++;
  return year;
}
