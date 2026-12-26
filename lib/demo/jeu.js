// Jeu de données fictif de la démonstration. Tous les noms, numéros et montants sont inventés :
// aucune entreprise, aucune personne réelle. Les dates sont relatives au jour du chargement
// (j = nombre de jours avant aujourd'hui), pour que la démonstration reste toujours fraîche.

// --- Entreprises ressortissantes (40) -------------------------------------------------------
// [raison sociale, sigle, forme, secteur, activité, ville, province, année de création,
//  représentant, statut]
export const ENTREPRISES = [
  ["Okoumé Transformation Gabon SA", "OTG", "SA", "IND", "IND_BOI", "Owendo", "EST", 2009, "Paul Ndong Essono", "active"],
  ["Comptoir de l'Ogooué SARL", "Comptoir Ogooué", "SARL", "COM", "COM_GEN", "Port-Gentil", "OGM", 2014, "Marie-Claire Ella", "active"],
  ["Ferme Avicole du Woleu", null, "EI", "AGR", "AGR_PEC", "Oyem", "WNT", 2018, "Jean-Baptiste Obiang", "active"],
  ["Manganèse de l'Est SAS", "MDE", "SAS", "IND", "MIN_EXT", "Moanda", "HOG", 2007, "Claire Mboumba", "active"],
  ["Atelier Bois Sculpté de Nzeng-Ayong", null, "EI", "ART", "ART_MET", "Libreville", "EST", 2020, "Rose Nzamba", "struck_off"],
  ["Lambaréné Logistique SARL", "L2S", "SARL", "SER", "SER_TRA", "Lambaréné", "MOG", 2016, "Alain Moussavou", "active"],
  ["Société Gabonaise de Conserverie", "SOGACO", "SA", "IND", "IND_AGRO", "Owendo", "EST", 2011, "Hervé Mabika", "active"],
  ["Cacao Ntem Coopérative", null, "COOP", "AGR", "AGR_VIV", "Bitam", "WNT", 2015, "Sylvie Nkoghe", "active"],
  ["Numérique Équateur SARLU", "NumEq", "SARLU", "SER", "SER_NUM", "Libreville", "EST", 2021, "Kevin Mba Obame", "active"],
  ["Transports Rapides de la Nyanga", "TRN", "SARL", "SER", "SER_TRA", "Tchibanga", "NYA", 2012, "Odette Moukagni", "active"],
  ["Scierie de la Lolo SA", "SCILO", "SA", "IND", "IND_BOI", "Koulamoutou", "OGL", 2006, "Pierre Mounguengui", "active"],
  ["Import-Export Akanda SARL", "IEA", "SARL", "COM", "COM_IMP", "Akanda", "EST", 2017, "Fatou Diallo Ngoma", "active"],
  ["Huilerie de Lambaréné", null, "SAS", "IND", "IND_AGRO", "Lambaréné", "MOG", 2013, "Rodrigue Ondo", "active"],
  ["Bâtir Franceville SARL", "BFV", "SARL", "ART", "ART_BTP", "Franceville", "HOG", 2010, "Léonie Bivigou", "active"],
  ["Pêcherie de Mayumba", null, "EI", "AGR", "AGR_PEC", "Mayumba", "NYA", 2019, "Joseph Koumba", "active"],
  ["Conseil et Audit Estuaire", "CAE", "SARLU", "SER", "SER_CON", "Libreville", "EST", 2018, "Nadège Minko", "active"],
  ["Or Vert de Makokou SAS", "OVM", "SAS", "IND", "MIN_EXT", "Makokou", "OGI", 2015, "Félix Nguema", "suspended"],
  ["Boulangerie Moderne d'Oyem", null, "EI", "COM", "COM_GEN", "Oyem", "WNT", 2016, "Aline Ndong", "active"],
  ["Gabon Fret Maritime SA", "GFM", "SA", "SER", "SER_TRA", "Port-Gentil", "OGM", 2005, "Gilles Rapontchombo", "active"],
  ["Plantations du Ngounié", null, "SARL", "AGR", "AGR_VIV", "Mouila", "NGO", 2012, "Edwige Mbadinga", "active"],
  ["Menuiserie Ébène du Haut-Ogooué", null, "EI", "ART", "ART_MET", "Franceville", "HOG", 2017, "Serge Ekomi", "active"],
  ["Laboratoire Bio-Ogooué SARL", "LBO", "SARL", "IND", "IND_AGRO", "Port-Gentil", "OGM", 2019, "Dr Annie Moussounda", "active"],
  ["Gabon Bois Export SA", "GBE", "SA", "COM", "COM_IMP", "Owendo", "EST", 2008, "Daniel Ollomo", "active"],
  ["Ciments de l'Estuaire SAS", "CIMES", "SAS", "IND", "IND_AGRO", "Ntoum", "EST", 2010, "Martine Akue", "active"],
  ["Agence Digitale Mbolo", null, "SARLU", "SER", "SER_NUM", "Libreville", "EST", 2022, "Ivan Nzue", "active"],
  ["Coopérative des Pêcheurs de Cocobeach", null, "COOP", "AGR", "AGR_PEC", "Cocobeach", "EST", 2014, "Albert Mintsa", "active"],
  ["Société Minière de la Ngounié", "SMN", "SA", "IND", "MIN_EXT", "Mouila", "NGO", 2011, "Hortense Mayila", "active"],
  ["Quincaillerie Centrale de Port-Gentil", "QCPG", "SARL", "COM", "COM_GEN", "Port-Gentil", "OGM", 2009, "Bruno Ogandaga", "active"],
  ["Hévéa du Woleu-Ntem SA", "HWN", "SA", "AGR", "AGR_VIV", "Mitzic", "WNT", 2013, "Thérèse Obiang", "active"],
  ["Imprimerie Nationale Privée", "INP", "SAS", "IND", "IND_AGRO", "Libreville", "EST", 2004, "Marc Engone", "active"],
  ["Transit Express Owendo", "TEO", "SARL", "SER", "SER_TRA", "Owendo", "EST", 2015, "Clarisse Biyoghe", "active"],
  ["Ateliers Textiles de Bitam", null, "GIE", "ART", "ART_MET", "Bitam", "WNT", 2020, "Mireille Ella Mba", "active"],
  ["Gabon Agro-Équipements SARL", "GAE", "SARL", "COM", "COM_IMP", "Libreville", "EST", 2016, "Patrick Nzengue", "active"],
  ["Société Forestière de l'Ivindo", "SFI", "SA", "IND", "IND_BOI", "Booué", "OGI", 2003, "Roger Mvé", "active"],
  ["Restaurant La Pirogue", null, "EI", "COM", "COM_GEN", "Libreville", "EST", 2019, "Estelle Mouélé", "struck_off"],
  ["Énergies Solaires du Gabon SAS", "ESG", "SAS", "SER", "SER_CON", "Libreville", "EST", 2021, "Yannick Moubamba", "active"],
  ["Café Torréfaction de Koulamoutou", null, "SARLU", "IND", "IND_AGRO", "Koulamoutou", "OGL", 2018, "Pascaline Ngoyi", "active"],
  ["BTP Ogooué-Ivindo SARL", "BTPOI", "SARL", "ART", "ART_BTP", "Makokou", "OGI", 2014, "Guy-Roger Assele", "suspended"],
  ["Société Sucrière de Franceville", "SSF", "SA", "IND", "IND_AGRO", "Franceville", "HOG", 2002, "Ghislaine Okouyi", "active"],
  ["Gabon Services Portuaires SA", "GSP", "SA", "SER", "SER_TRA", "Owendo", "EST", 2006, "Lionel Mapangou", "active"],
];

// Pays de destination des certificats d'origine (exemples).
const DESTINATIONS = ["Cameroun", "Congo", "Guinée équatoriale", "France", "Chine", "Inde", "Belgique", "Tchad", "Sénégal", "Viêt Nam"];

// --- Courrier entrant ----------------------------------------------------------------------
// etape : où en est le courrier dans le circuit.
//   direction : attend l'imputation de la Direction générale
//   service   : imputé au service, attend la répartition par le chef
//   traitement: confié à l'agent
//   visa      : traité, attend le visa du chef
//   termine   : visé, terminé
//   classe    : classé sans suite par la Direction générale
// j = réception (jours avant aujourd'hui) ; e = entreprise expéditrice (index) ou null.
export const COURRIERS_ENTRANTS = [
  { j: 1, etape: "direction", priorite: "urgent", e: 3, objet: "Demande d'audience du Directeur général de Manganèse de l'Est", expediteur: "Manganèse de l'Est SAS", ref: "MDE/DG/2026-118" },
  { j: 2, etape: "direction", e: null, objet: "Invitation au forum régional des chambres consulaires d'Afrique centrale", expediteur: "Conférence permanente des chambres consulaires africaines", ref: "CPCCA/2026/441" },
  { j: 3, etape: "direction", e: 18, objet: "Réclamation sur la facturation des frais de certificat", expediteur: "Gabon Fret Maritime SA", ref: "GFM-2026-77" },
  { j: 9, etape: "direction", e: null, objet: "Transmission du calendrier budgétaire de l'exercice à venir", expediteur: "Ministère du Commerce et des PME", ref: "MC/SG/2026-1032", reponse: -2 },
  { j: 4, etape: "service", e: 11, objet: "Demande d'attestation de ressortissant pour appel d'offres", expediteur: "Import-Export Akanda SARL", ref: "IEA/ADM/054" },
  { j: 6, etape: "service", e: 7, objet: "Demande d'information sur les formalités d'exportation du cacao", expediteur: "Cacao Ntem Coopérative", ref: null },
  { j: 12, etape: "service", e: 23, objet: "Demande de duplicata de certificat d'origine égaré", expediteur: "Ciments de l'Estuaire SAS", ref: "CIMES/EXP/2026-19", reponse: -3 },
  { j: 5, etape: "traitement", e: 0, objet: "Demande de visa de facture commerciale à l'export", expediteur: "Okoumé Transformation Gabon SA", ref: "OTG/EXP/2026-302" },
  { j: 7, etape: "traitement", e: 21, objet: "Demande de liste des exportateurs agréés de produits agricoles", expediteur: "Laboratoire Bio-Ogooué SARL", ref: "LBO/2026/88" },
  { j: 15, etape: "traitement", priorite: "urgent", e: 26, objet: "Contestation de la date de radiation au fichier consulaire", expediteur: "Société Minière de la Ngounié", ref: "SMN/JUR/2026-07", reponse: -5 },
  { j: 3, etape: "traitement", e: 9, objet: "Demande de rendez-vous pour la légalisation de documents", expediteur: "Transports Rapides de la Nyanga", ref: null },
  { j: 8, etape: "visa", e: 15, objet: "Demande d'attestation de bonne exécution", expediteur: "Conseil et Audit Estuaire", ref: "CAE/2026/015" },
  { j: 10, etape: "visa", e: 32, objet: "Demande de renseignements sur les foires internationales", expediteur: "Gabon Agro-Équipements SARL", ref: "GAE/COM/2026-31" },
  { j: 34, etape: "termine", e: 2, objet: "Demande d'inscription au fichier consulaire", expediteur: "Ferme Avicole du Woleu", ref: null },
  { j: 41, etape: "termine", e: 6, objet: "Demande de certificat de ressortissant", expediteur: "Société Gabonaise de Conserverie", ref: "SOGACO/DG/2026-12" },
  { j: 27, etape: "termine", e: 13, objet: "Demande de mise à jour de l'adresse du siège", expediteur: "Bâtir Franceville SARL", ref: "BFV/2026/66" },
  { j: 52, etape: "termine", e: null, objet: "Note circulaire relative aux droits de douane à l'export", expediteur: "Direction générale des douanes et droits indirects", ref: "DGDDI/2026/2210" },
  { j: 63, etape: "termine", e: 33, objet: "Demande d'appui pour une mission économique en Chine", expediteur: "Société Forestière de l'Ivindo", ref: "SFI/DG/2026-04" },
  { j: 20, etape: "termine", e: 36, objet: "Demande d'agrément d'organisme de formation", expediteur: "Café Torréfaction de Koulamoutou", ref: null },
  { j: 18, etape: "classe", e: null, objet: "Offre commerciale de fournitures de bureau", expediteur: "Papeterie Moderne de Libreville", ref: "PML/2026/301" },
  { j: 45, etape: "classe", e: null, objet: "Proposition de partenariat publicitaire", expediteur: "Agence Horizon Communication", ref: null },
];

// --- Courrier sortant ----------------------------------------------------------------------
//   redaction : brouillon de l'agent, pas encore soumis
//   visa      : soumis, attend le visa du chef
//   signature : visé, attend la signature de la Direction générale
//   envoi     : signé, attend l'envoi par le bureau du courrier
//   envoye    : envoyé, terminé
//   refuse    : refusé à la signature
export const COURRIERS_SORTANTS = [
  { j: 1, etape: "redaction", objet: "Réponse à la demande d'information sur l'export du cacao", destinataire: "Cacao Ntem Coopérative", e: 7 },
  { j: 2, etape: "visa", objet: "Convocation à la réunion des exportateurs de bois", destinataire: "Gabon Bois Export SA", e: 22 },
  { j: 4, etape: "visa", objet: "Transmission de l'attestation de ressortissant", destinataire: "Import-Export Akanda SARL", e: 11 },
  { j: 3, etape: "signature", objet: "Réponse à la réclamation sur les frais de certificat", destinataire: "Gabon Fret Maritime SA", e: 18 },
  { j: 6, etape: "signature", objet: "Lettre d'invitation à l'assemblée générale consulaire", destinataire: "Société Sucrière de Franceville", e: 38 },
  { j: 5, etape: "envoi", objet: "Attestation de bonne exécution", destinataire: "Conseil et Audit Estuaire", e: 15 },
  { j: 22, etape: "envoye", objet: "Accusé de réception de la demande d'inscription", destinataire: "Ferme Avicole du Woleu", e: 2 },
  { j: 30, etape: "envoye", objet: "Transmission du certificat de ressortissant", destinataire: "Société Gabonaise de Conserverie", e: 6 },
  { j: 48, etape: "envoye", objet: "Réponse à la demande d'appui pour la mission en Chine", destinataire: "Société Forestière de l'Ivindo", e: 33 },
  { j: 14, etape: "refuse", objet: "Projet de convention de partenariat publicitaire", destinataire: "Agence Horizon Communication", e: null },
];

// --- Certificats d'origine -----------------------------------------------------------------
//   instruction : en cours d'instruction par l'agent
//   visa        : soumis, attend le visa du chef
//   signature   : visé, attend la signature de la Direction générale
//   remise      : signé (numéro attribué), attend la remise à l'exportateur
//   remis       : remis, terminé
//   refuse      : refusé
export const CERTIFICATS = [
  { j: 1, etape: "instruction", e: 0, produit: "Contreplaqué d'okoumé", sh: "4412.33", qte: "120", unite: "m3", poids: "78000", transport: "sea" },
  { j: 2, etape: "instruction", e: 7, produit: "Fèves de cacao séchées", sh: "1801.00", qte: "40", unite: "t", poids: "40800", transport: "road" },
  { j: 3, etape: "visa", e: 3, produit: "Minerai de manganèse", sh: "2602.00", qte: "25000", unite: "t", poids: "25000000", transport: "sea" },
  { j: 4, etape: "visa", e: 12, produit: "Huile de palme brute", sh: "1511.10", qte: "300", unite: "t", poids: "301500", transport: "sea" },
  { j: 3, etape: "signature", e: 22, produit: "Sciages d'okoumé", sh: "4407.29", qte: "850", unite: "m3", poids: "450000", transport: "sea" },
  { j: 5, etape: "signature", e: 28, produit: "Caoutchouc naturel", sh: "4001.22", qte: "60", unite: "t", poids: "61000", transport: "sea" },
  { j: 6, etape: "remise", e: 38, produit: "Sucre de canne", sh: "1701.14", qte: "500", unite: "t", poids: "505000", transport: "road" },
  { j: 9, etape: "remise", e: 33, produit: "Grumes de padouk", sh: "4403.49", qte: "1200", unite: "m3", poids: "980000", transport: "sea" },
  { j: 16, etape: "remis", e: 10, produit: "Placages d'okoumé", sh: "4408.39", qte: "90", unite: "m3", poids: "55000", transport: "sea" },
  { j: 25, etape: "remis", e: 6, produit: "Conserves de poisson", sh: "1604.14", qte: "18000", unite: "boîtes", poids: "9500", transport: "road" },
  { j: 38, etape: "remis", e: 26, produit: "Concentré de minerai", sh: "2617.90", qte: "4000", unite: "t", poids: "4000000", transport: "rail" },
  { j: 55, etape: "remis", e: 36, produit: "Café torréfié", sh: "0901.21", qte: "6", unite: "t", poids: "6200", transport: "air" },
  { j: 11, etape: "refuse", e: 16, produit: "Or brut", sh: "7108.12", qte: "3", unite: "kg", poids: "3", transport: "air" },
].map((c, i) => ({ ...c, destination: DESTINATIONS[i % DESTINATIONS.length] }));

// --- Autres documents de la GED --------------------------------------------------------------
// type, catégorie, service, confidentialité, auteur (profil), archive : rangé aux archives.
export const DOCUMENTS = [
  { j: 120, type: "pv_assemblee", cat: "110", dep: "DG", rang: 1, par: "dg", archive: "Magasin A, rayonnage 2", titre: "Procès-verbal de l'assemblée générale ordinaire", corps: "L'assemblée générale s'est réunie au siège de la Chambre. Le quorum étant atteint, les comptes de l'exercice écoulé ont été approuvés à l'unanimité. Le programme d'activités de l'année a été adopté, ainsi que le principe d'une mission économique en Asie." },
  { j: 95, type: "compte_rendu", cat: "120", dep: "DG", rang: 1, par: "dg", archive: "Magasin A, rayonnage 2", titre: "Compte rendu de la réunion du Bureau", corps: "Le Bureau a examiné l'avancement de la dématérialisation du courrier, le calendrier des élections consulaires et la préparation du salon de l'entreprise gabonaise." },
  { j: 30, type: "budget", cat: "810", dep: "DG", rang: 2, par: "dg", titre: "Budget primitif de la Chambre", corps: "Le budget primitif présente les recettes attendues (cotisations des ressortissants, droits de formalités, prestations de formation) et les dépenses de fonctionnement et d'investissement, dont le projet de gestion électronique des documents." },
  { j: 12, type: "note", cat: "130", dep: "DG", rang: 1, par: "dg", titre: "Note de service relative au circuit du courrier", corps: "À compter de ce jour, tout courrier entrant est numérisé et enregistré dans la GED dès sa réception. L'imputation est faite par la Direction générale dans la plateforme. Les réponses sont préparées par les services et soumises au visa puis à la signature." },
  { j: 70, type: "rapport", cat: "520", dep: "DG", rang: 1, par: "dg", archive: "Magasin B, rayonnage 1", titre: "Étude sur la filière bois et l'export de produits transformés", corps: "L'étude présente l'évolution des volumes de bois transformé exportés, les principaux marchés de destination et les besoins d'accompagnement des entreprises de la filière." },
  { j: 21, type: "convention", cat: "610", dep: "DG", rang: 2, par: "dg", titre: "Convention de partenariat avec l'Agence de promotion des investissements", corps: "La présente convention définit les engagements réciproques des parties pour l'accompagnement des investisseurs : guichet d'information, organisation de rencontres d'affaires et partage de statistiques." },
  { j: 8, type: "rapport", cat: "410", dep: "FORM", rang: 1, par: "chef", titre: "Rapport de la session de formation à l'exportation", corps: "Trente-deux participants issus de dix-neuf entreprises ont suivi la session de formation consacrée aux formalités d'exportation, aux règles d'origine et aux certificats." },
  { j: 14, type: "attestation", cat: "320", dep: "FORM", rang: 1, par: "agent", e: 15, titre: "Attestation de ressortissant, Conseil et Audit Estuaire", corps: "La Chambre atteste que l'entreprise désignée est régulièrement inscrite au fichier consulaire et à jour de ses obligations pour l'année en cours." },
  { j: 33, type: "attestation", cat: "320", dep: "FORM", rang: 1, par: "agent", e: 6, titre: "Attestation de ressortissant, Société Gabonaise de Conserverie", corps: "La Chambre atteste que l'entreprise désignée est régulièrement inscrite au fichier consulaire et à jour de ses obligations pour l'année en cours." },
  { j: 26, type: "rapport", cat: "530", dep: "DG", rang: 1, par: "dg", titre: "Bulletin de conjoncture économique du trimestre", corps: "Le bulletin présente l'activité des principaux secteurs : bois, mines, agro-industrie et services. Les exportations de bois transformé progressent, tandis que le commerce général reste stable." },
  { j: 40, type: "facture", cat: "830", dep: "DG", rang: 1, par: "dg", expediteur: "Informatique Services Gabon", titre: "Facture de maintenance du réseau informatique", corps: "Facture n° ISG-2026-0412 : maintenance préventive du réseau, remplacement de deux commutateurs et intervention sur le serveur de fichiers." },
  { j: 60, type: "piece_marche", cat: "840", dep: "DG", rang: 2, par: "dg", titre: "Cahier des charges, acquisition de scanners de production", corps: "Le marché porte sur la fourniture de trois scanners de production avec chargeur automatique, destinés à la numérisation du courrier et des archives." },
  { j: 17, type: "etat_paie", cat: "720", dep: "DG", rang: 3, par: "dg", titre: "État de paie du personnel, mois précédent", corps: "Document confidentiel : récapitulatif des salaires, cotisations sociales et retenues du personnel de la Chambre. Accès réservé aux agents habilités." },
  { j: 85, type: "decision", cat: "130", dep: "DG", rang: 1, par: "dg", archive: "Magasin A, rayonnage 3", titre: "Décision portant organisation des services", corps: "La présente décision fixe l'organisation provisoire des services de la Chambre en attendant l'adoption de l'organigramme définitif." },
  { j: 2, type: "compte_rendu", cat: "430", dep: "DG", rang: 1, par: "dg", titre: "Compte rendu de la mission économique au Cameroun", corps: "La délégation de la Chambre a rencontré les chambres consulaires de Douala et de Yaoundé. Des pistes de partenariat ont été identifiées dans la logistique et l'agro-industrie." },
];
