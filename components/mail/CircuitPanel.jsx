import Link from "next/link";
import { Icon } from "@/components/layout/Icon";
import { CircuitActions } from "@/components/mail/CircuitActions";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatDate, formatDateTime, formatShortDateTime } from "@/lib/utils/format";
import { CHANNELS, INSTANCE_STATUSES, PRIORITIES } from "@/lib/validation/mail";

// Fiche du courrier et de son circuit, sur la page du document.

const ACTION_TEXT = {
  start: () => "Circuit démarré",
  take: () => "Pris en charge",
  release: () => "Rendu au service",
  instruct: () => "Annotation",
  comment: () => "Observation",
  assign_department: (a) => `Affecté au service ${a.payload?.department ?? ""}`.trim(),
  assign_user: (a) => `Confié à ${a.payload?.user ?? "un agent"}`,
  process_self: () => "Pris en charge pour traitement",
  return: (a) => `Retourné : ${a.to_step?.label ?? ""}`,
  submit: () => "Soumis au visa",
  approve: (a) =>
    a.payload?.certificate_number
      ? `Signé, certificat ${a.payload.certificate_number}`
      : a.to_step
        ? a.to_step.label.startsWith("Envoi")
          ? "Signé"
          : "Visé"
        : "Visé et clos",
  request_changes: () => "Correction demandée",
  reject: () => "Refusé",
  close: () => "Classé sans suite",
  record_delivery: (a) => `Certificat remis à ${a.payload?.delivered_to ?? "son destinataire"}, le ${formatDate(a.payload?.delivered_on)}`,
  record_sending: (a) => `Envoi enregistré (${CHANNELS[a.payload?.channel]?.toLowerCase() ?? "mode non précisé"}, le ${formatDate(a.payload?.sent_on)})`,
};

function Meta({ label, children }) {
  if (children == null || children === "") return null;
  return (
    <div className="py-2 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink sm:mt-0">{children}</dd>
    </div>
  );
}

function holderOf(task) {
  return task.assignee?.full_name ?? task.taker?.full_name ?? task.team?.name ?? "";
}

function Progress({ circuit }) {
  const currentPos = circuit.steps.find((s) => s.id === circuit.current_step_id)?.position ?? (circuit.status === "running" ? 0 : Infinity);
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      {circuit.steps.map((s, i) => {
        const done = s.position < currentPos;
        const current = s.id === circuit.current_step_id;
        return (
          <li key={s.id} className="flex items-center gap-1.5">
            {i > 0 && <span className="h-px w-3 bg-line" aria-hidden="true" />}
            <span
              className={`rounded-md px-2 py-0.5 ${
                current ? "bg-brand-50 font-medium text-brand-800" : done ? "text-ink" : "text-muted"
              }`}
              aria-current={current ? "step" : undefined}
            >
              {done && <Icon name="check" className="-mt-0.5 mr-1 inline h-3 w-3 text-success" />}
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function MailCard({ mail }) {
  const incoming = mail.kind === "incoming";
  return (
    <Card title={incoming ? "Courrier entrant" : "Courrier sortant"}>
      <dl className="divide-y divide-line">
        <Meta label="Numéro">
          <span className="font-medium tabular-nums">{mail.reference ?? "Attribué à l'enregistrement"}</span>
          {incoming && mail.priority === "urgent" && (
            <span className="ml-2">
              <Badge tone="danger">{PRIORITIES.urgent}</Badge>
            </span>
          )}
        </Meta>
        {incoming ? (
          <>
            <Meta label="Expéditeur">{mail.sender_name}</Meta>
            <Meta label="Sa référence">{mail.sender_reference}</Meta>
            <Meta label="Reçu le">{`${formatDate(mail.received_on)} · ${CHANNELS[mail.channel]?.toLowerCase() ?? ""}`}</Meta>
            <Meta label="Réponse attendue">{mail.response_due_on ? `Avant le ${formatDate(mail.response_due_on)}` : null}</Meta>
          </>
        ) : (
          <>
            <Meta label="Destinataire">{mail.recipient_name}</Meta>
            <Meta label="Adresse">{mail.recipient_address}</Meta>
            <Meta label="Courriel">{mail.recipient_email}</Meta>
            <Meta label="En réponse à">
              {mail.reply ? (
                <Link href={`/documents/${mail.reply.id}`} className="hover:text-brand-700">
                  {mail.reply.registration_number} · {mail.reply.title}
                </Link>
              ) : mail.in_reply_to ? (
                <span className="text-muted">Courrier non accessible avec votre rôle</span>
              ) : null}
            </Meta>
            <Meta label="Signé">{mail.signed_at ? `${formatDateTime(mail.signed_at)}${mail.signer?.full_name ? ` · ${mail.signer.full_name}` : ""}` : null}</Meta>
            <Meta label="Envoyé">{mail.sent_on ? `${formatDate(mail.sent_on)} · ${CHANNELS[mail.sent_channel]?.toLowerCase() ?? ""}` : null}</Meta>
          </>
        )}
      </dl>
    </Card>
  );
}

export function CircuitPanel({ circuit, documentId, mail, canReply, today, deliveryRecipient }) {
  const status = INSTANCE_STATUSES[circuit.status];
  const task = circuit.openTask;
  const overdue = task?.due_at && new Date(task.due_at) < new Date();
  const replyHref = `/courriers/sortants/nouveau?reponse=${documentId}`;
  return (
    <Card
      title={circuit.workflow?.label ? `Circuit · ${circuit.workflow.label}` : "Circuit"}
      actions={<Badge tone={status?.tone ?? "neutral"}>{status?.label ?? circuit.status}</Badge>}
    >
      <div className="space-y-4">
        <Progress circuit={circuit} />

        {task ? (
          <div className={`rounded-lg border px-3 py-2.5 ${overdue ? "border-danger-line bg-danger-soft" : "border-line bg-surface/60"}`}>
            <p className="text-sm text-ink">
              <span className="font-medium">{task.step?.label}</span>
              {holderOf(task) ? ` · ${holderOf(task)}` : ""}
            </p>
            {task.due_at && (
              <p className={`text-xs ${overdue ? "text-danger" : "text-muted"}`}>
                {overdue ? "En retard depuis le " : "À traiter avant le "}
                {formatShortDateTime(task.due_at)}
              </p>
            )}
          </div>
        ) : (
          circuit.completed_at && <p className="text-sm text-muted">Terminé le {formatDateTime(circuit.completed_at)}.</p>
        )}

        {circuit.mine && (
          <CircuitActions
            taskId={task.id}
            documentId={documentId}
            actions={circuit.available}
            choices={circuit.choices}
            today={today}
            defaultChannel={mail?.recipient_email ? "email" : "post"}
            defaultRecipient={deliveryRecipient}
          />
        )}

        {canReply && (
          <Link href={replyHref} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <Icon name="send" className="h-4 w-4" />
            Préparer la réponse
          </Link>
        )}

        <ol className="max-h-[26rem] space-y-3 overflow-y-auto border-t border-line pr-1 pt-4">
          {circuit.actions.map((a) => (
            <li key={a.id} className={`border-l-2 pl-3 ${a.action === "instruct" ? "border-brand-500" : "border-line"}`}>
              <p className="text-sm text-ink">{(ACTION_TEXT[a.action] ?? (() => a.action))(a)}</p>
              {a.comment && <p className="mt-0.5 whitespace-pre-line text-sm text-ink/90">« {a.comment} »</p>}
              <p className="text-xs text-muted">
                {formatDateTime(a.created_at)}
                {a.actor?.full_name ? ` · ${a.actor.full_name}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}
