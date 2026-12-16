import { Icon } from "@/components/layout/Icon";
import { Badge } from "@/components/ui/Badge";
import { DOCUMENT_STATUSES } from "@/lib/validation/documents";

export function DocumentStatusBadge({ status }) {
  const s = DOCUMENT_STATUSES[status] ?? { label: status, tone: "neutral" };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const RANK_TONES = { 1: "neutral", 2: "brand", 3: "warning", 4: "danger" };

/** Niveau de confidentialité ; « Interne » reste discret, les niveaux élevés se voient. */
export function ConfidentialityBadge({ rank, label }) {
  return (
    <Badge tone={RANK_TONES[rank] ?? "danger"}>
      {rank > 1 && <Icon name="shield" className="mr-1 h-3 w-3" />}
      {label ?? `Niveau ${rank}`}
    </Badge>
  );
}
