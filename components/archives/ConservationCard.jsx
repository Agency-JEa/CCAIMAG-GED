import Link from "next/link";
import { ArchiveOneButton, HoldButton, LocationButton, ReleaseHoldButton, ReviewActions } from "@/components/archives/ArchiveForms";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { canIn } from "@/lib/auth/session";
import { REVIEW_STATUSES, START_EVENTS, TEXT_STATUSES, disposalLabel } from "@/lib/validation/archives";
import { formatDate } from "@/lib/utils/format";

function Row({ label, children }) {
  return (
    <div className="py-2.5 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink sm:mt-0">{children}</dd>
    </div>
  );
}

// Carte « Conservation » de la fiche : règle, échéance, gel, versement, revue et texte extrait.
// Les boutons n'apparaissent qu'à qui en a le droit ; la base revérifie chaque geste.
export function ConservationCard({ ctx, doc, data, today }) {
  const { rule, hold, record, review, texts } = data;
  const dept = doc.department_id;
  const archivable = ["registered", "validated", "closed"].includes(doc.status);
  const destroyed = doc.status === "destroyed";
  const activeReview = review && ["open", "approved_once", "approved"].includes(review.status) ? review : null;
  const textStatus = texts.find((t) => t.version_id === doc.current_version_id)?.status;
  const canHold = canIn(ctx, "archives.hold", dept) && !destroyed && doc.status !== "draft";
  const canArchive = canIn(ctx, "archives.manage", dept) && archivable;

  return (
    <Card
      title="Conservation"
      actions={
        <div className="flex flex-wrap justify-end gap-2">
          {canArchive && <ArchiveOneButton documentId={doc.id} />}
          {canHold && (hold ? <ReleaseHoldButton holdId={hold.id} documentId={doc.id} /> : <HoldButton documentId={doc.id} />)}
        </div>
      }
    >
      <dl className="divide-y divide-line">
        <Row label="Règle">
          <span className="flex flex-wrap items-center gap-2">
            {disposalLabel(rule)}
            {rule?.is_provisional && <Badge tone="warning">Proposition non validée</Badge>}
          </span>
          {rule && rule.duration_years > 0 && <span className="block text-xs text-muted">À compter de : {START_EVENTS[rule.start_event]?.toLowerCase()}</span>}
        </Row>
        {rule?.due_on && !destroyed && (
          <Row label="Échéance">
            <span className={rule.due_on <= today ? "font-medium text-danger" : ""}>{formatDate(rule.due_on)}</span>
            {review?.status === "postponed" && review.postponed_until && <span className="ml-2 text-xs text-muted">reportée au {formatDate(review.postponed_until)}</span>}
            {review?.status === "kept" && <span className="ml-2 text-xs text-success">conservé définitivement</span>}
          </Row>
        )}
        {hold && (
          <Row label="Gel pour litige">
            <Badge tone="warning">Gelé</Badge>
            <span className="mt-1 block text-xs text-muted">
              {hold.reason} · {formatDate(hold.set_at)}
              {hold.setter?.full_name ? `, ${hold.setter.full_name}` : ""}
            </span>
          </Row>
        )}
        {record && (
          <Row label="Archives">
            <span className="flex items-center justify-between gap-2">
              <span>
                Versé le {formatDate(record.archived_at)}
                <span className="block text-xs text-muted">
                  {record.location || "Lieu non renseigné"}
                  {record.sae_reference ? ` · SAE : ${record.sae_reference}` : ""}
                </span>
              </span>
              {canIn(ctx, "archives.manage", dept) && doc.status === "archived" && (
                <LocationButton documentId={doc.id} location={record.location} saeReference={record.sae_reference} />
              )}
            </span>
          </Row>
        )}
        {(activeReview || review?.status === "destroyed") && (
          <Row label="Revue">
            <span className="flex flex-col gap-2">
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={REVIEW_STATUSES[review.status]?.tone}>{REVIEW_STATUSES[review.status]?.label}</Badge>
                <span className="text-xs text-muted">
                  {[review.first?.full_name, review.second?.full_name].filter(Boolean).join(" puis ")}
                </span>
              </span>
              {activeReview && canIn(ctx, "archives.destroy", dept) && (
                <ReviewActions review={activeReview} documentId={doc.id} userId={ctx.userId} today={today} onHold={Boolean(hold)} />
              )}
              {activeReview && !canIn(ctx, "archives.destroy", dept) && (
                <Link href="/archives?vue=revues" className="text-xs text-muted underline">
                  Voir les revues
                </Link>
              )}
            </span>
          </Row>
        )}
        {textStatus && !destroyed && (
          <Row label="Texte">
            <Badge tone={TEXT_STATUSES[textStatus]?.tone}>{TEXT_STATUSES[textStatus]?.label}</Badge>
          </Row>
        )}
      </dl>
    </Card>
  );
}
