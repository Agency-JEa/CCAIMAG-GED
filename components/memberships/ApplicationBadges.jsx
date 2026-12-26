import { Badge } from "@/components/ui/Badge";
import { APPLICATION_STATUSES, missingPieces } from "@/lib/memberships/form";

/** Ce qu'il reste à faire sur un dossier, en un coup d'œil. */
export function ApplicationState({ application: a }) {
  if (a.status !== "registered") {
    const s = APPLICATION_STATUSES[a.status];
    return <Badge tone={s.tone}>{s.label}</Badge>;
  }
  const missing = missingPieces(a.entity_type, a.pieces).length;
  return (
    <span className="flex flex-wrap gap-1.5">
      {a.paid_on ? <Badge tone="success">Payé</Badge> : <Badge tone="danger">À payer</Badge>}
      {missing > 0 && <Badge tone="warning">{missing > 1 ? `${missing} pièces manquantes` : "1 pièce manquante"}</Badge>}
    </span>
  );
}
