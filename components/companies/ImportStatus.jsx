import { Badge } from "@/components/ui/Badge";

export const IMPORT_STATUSES = {
  uploaded: { label: "Colonnes à vérifier", tone: "neutral" },
  simulated: { label: "Simulé, à importer", tone: "warning" },
  applied: { label: "Importé", tone: "success" },
  rolled_back: { label: "Annulé", tone: "neutral" },
  cancelled: { label: "Abandonné", tone: "neutral" },
};

export const OUTCOME_LABELS = {
  create: { label: "À créer", tone: "success" },
  update: { label: "À mettre à jour", tone: "brand" },
  unchanged: { label: "Inchangée", tone: "neutral" },
  duplicate: { label: "Doublon", tone: "warning" },
  error: { label: "Erreur", tone: "danger" },
};

export const APPLIED_LABELS = {
  created: { label: "Créée", tone: "success" },
  updated: { label: "Mise à jour", tone: "brand" },
  skipped: { label: "Non importée", tone: "neutral" },
  conflict: { label: "Refusée", tone: "danger" },
  rolled_back: { label: "Annulée", tone: "neutral" },
  kept: { label: "Conservée", tone: "warning" },
};

export function ImportStatusBadge({ status }) {
  const s = IMPORT_STATUSES[status];
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : null;
}
