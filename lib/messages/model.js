// Messages aux entreprises : modèles, variables et numéros WhatsApp. Fonctions pures.

export const DUES = { "": "Toutes les situations", late: "Cotisation de l'année non réglée", paid: "Cotisation de l'année réglée" };

const SIGNATURE = "\n\nLa Chambre de Commerce du Gabon";

// Modèles modifiables avant l'envoi. {entreprise}, {mandataire} et {annee} sont remplacés.
export const TEMPLATES = {
  relance: {
    label: "Relance de cotisation",
    subject: "Votre cotisation {annee} à la Chambre de Commerce",
    body: `Bonjour {mandataire},\n\nSauf erreur de notre part, la cotisation {annee} de l'entreprise {entreprise} n'est pas encore réglée. Vous pouvez la régler à la Chambre par chèque certifié, en espèces ou par Airtel Money.\n\nSi c'est déjà fait, merci de nous transmettre votre reçu.${SIGNATURE}`,
  },
  pieces: {
    label: "Pièces à fournir",
    subject: "Votre dossier d'adhésion : pièces à fournir",
    body: `Bonjour {mandataire},\n\nLe dossier d'adhésion de l'entreprise {entreprise} n'est pas encore complet. Merci de nous remettre les pièces manquantes, original et copie.${SIGNATURE}`,
  },
  coordonnees: {
    label: "Mise à jour de la fiche",
    subject: "Mise à jour de vos informations",
    body: `Bonjour {mandataire},\n\nNous mettons à jour la base des entreprises. Merci de nous confirmer le téléphone, l'e-mail, l'adresse, le NIF et le numéro RCCM de l'entreprise {entreprise}.${SIGNATURE}`,
  },
  invitation: {
    label: "Invitation",
    subject: "Invitation de la Chambre de Commerce",
    body: `Bonjour {mandataire},\n\nLa Chambre de Commerce a le plaisir d'inviter l'entreprise {entreprise} à :\n\nDate :\nLieu :\n\nMerci de confirmer votre présence.${SIGNATURE}`,
  },
};

export const OPT_OUT_NOTE =
  "Vous recevez ce message car votre entreprise figure dans la base de la Chambre de Commerce du Gabon. Pour ne plus recevoir ces envois, répondez STOP à cet e-mail.";

export function fillMessage(text, { legal_name, representative, year }) {
  return String(text)
    .replaceAll("{entreprise}", legal_name ?? "")
    .replaceAll("{annee}", String(year))
    .replaceAll("{mandataire}", representative ?? "")
    // Mandataire inconnu : « Bonjour , » devient « Bonjour, ».
    .replace(/ +,/g, ",");
}

/**
 * Numéro au format attendu par WhatsApp (chiffres, indicatif compris), ou null.
 * Gabon : 9 chiffres commençant par 0 (077 12 34 56), le 0 disparaît après l'indicatif 241.
 * Les anciens numéros à 8 chiffres sont refusés plutôt que devinés.
 */
export function whatsappNumber(value) {
  const raw = String(value ?? "").trim();
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  const international = raw.startsWith("+") || raw.startsWith("00") || digits.startsWith("241");
  if (digits.startsWith("241")) digits = digits.slice(3);
  else if (international) return digits.length >= 8 && digits.length <= 15 ? digits : null;
  if (/^0(6[0-9]|7[0-9])\d{6}$/.test(digits)) return `241${digits.slice(1)}`;
  if (/^(6[0-9]|7[0-9])\d{6}$/.test(digits)) return `241${digits}`;
  return null;
}

/** Premier numéro utilisable parmi WhatsApp et téléphone (plusieurs numéros séparés par / ou ;). */
export function companyWhatsapp(company) {
  for (const field of [company?.whatsapp, company?.phone]) {
    for (const part of String(field ?? "").split(/[/;,]| ou /)) {
      const n = whatsappNumber(part);
      if (n) return n;
    }
  }
  return null;
}
