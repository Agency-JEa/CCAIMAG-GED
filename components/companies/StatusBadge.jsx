import { Badge } from "@/components/ui/Badge";
import { COMPANY_STATUSES, MEMBERSHIP_STATUSES } from "@/lib/companies/fields";

export function StatusBadge({ status }) {
  const s = COMPANY_STATUSES[status];
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : null;
}

export function MembershipBadge({ status }) {
  const s = MEMBERSHIP_STATUSES[status];
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : null;
}
