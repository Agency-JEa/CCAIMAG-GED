"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { performAction } from "@/lib/services/workflow";
import { CHANNELS } from "@/lib/validation/mail";

// Actions de la tâche ouverte. Une action sans motif ni choix part en un clic ; les autres
// ouvrent juste ce qu'il faut sous les boutons (motif, service, agent, envoi).

const VARIANT = { primary: "primary", secondary: "secondary", danger: "danger" };

export function CircuitActions({ taskId, documentId, actions, choices, today, defaultChannel, defaultRecipient }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const needsForm = (a) => a.requires_comment || a.payload_kind;
  const main = actions.filter((a) => !["take", "release", "instruct", "comment"].includes(a.action));
  const extra = actions.filter((a) => ["take", "release", "instruct", "comment"].includes(a.action));

  function run(action, form = {}) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await performAction({ taskId, documentId, action: action.action, ...form });
      if (res.message) {
        setError(res.message);
        return;
      }
      setOpen(null);
      if (["instruct", "comment", "take", "release"].includes(action.action)) {
        setNotice(action.action === "take" ? "Dossier pris en charge." : action.action === "release" ? "Dossier rendu au service." : "Annotation enregistrée.");
      }
      // Recharge la fiche sans le message d'arrivée (« courrier enregistré ») devenu périmé.
      if (window.location.search) router.replace(`/documents/${documentId}`, { scroll: false });
      else router.refresh();
    });
  }

  function click(a) {
    if (needsForm(a)) {
      setOpen(open?.action === a.action ? null : a);
      setError(null);
      return;
    }
    run(a);
  }

  function submit(event) {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(event.currentTarget));
    run(open, { comment: f.comment, departmentId: f.department_id, userId: f.user_id, sentOn: f.sent_on, channel: f.channel, deliveredOn: f.delivered_on, deliveredTo: f.delivered_to });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {main.map((a) => (
          <Button
            key={a.action}
            variant={VARIANT[a.tone] ?? "secondary"}
            size="sm"
            disabled={pending}
            aria-expanded={needsForm(a) ? open?.action === a.action : undefined}
            onClick={() => click(a)}
          >
            {a.label}
          </Button>
        ))}
      </div>
      {extra.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {extra.map((a) => (
            <button key={a.action} type="button" disabled={pending} onClick={() => click(a)} className="text-muted underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
              {a.label}
            </button>
          ))}
        </div>
      )}

      {open && (
        <form onSubmit={submit} className="space-y-3 rounded-lg border border-line bg-surface/60 p-3">
          {open.payload_kind === "department" && (
            <Field id="department_id" label="Service *">
              {(a) => (
                <select {...a} name="department_id" required className={selectClasses} defaultValue="">
                  <option value="" disabled>
                    Choisir le service…
                  </option>
                  {(choices?.departments ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {open.payload_kind === "user" && (
            <Field id="user_id" label="Agent *" hint="Seuls les agents du service habilités au niveau de ce courrier sont proposés.">
              {(a) => (
                <select {...a} name="user_id" required className={selectClasses} defaultValue="">
                  <option value="" disabled>
                    Choisir l&apos;agent…
                  </option>
                  {(choices?.agents ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {open.payload_kind === "sending" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="sent_on" label="Envoyé le *">
                {(a) => <input {...a} type="date" name="sent_on" required defaultValue={today} max={today} className={inputClasses} />}
              </Field>
              <Field id="channel" label="Mode d'envoi *">
                {(a) => (
                  <select {...a} name="channel" defaultValue={defaultChannel} className={selectClasses}>
                    {Object.entries(CHANNELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          )}
          {open.payload_kind === "delivery" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="delivered_on" label="Remis le *">
                {(a) => <input {...a} type="date" name="delivered_on" required defaultValue={today} max={today} className={inputClasses} />}
              </Field>
              <Field id="delivered_to" label="Remis à *" hint="Nom de la personne venue retirer le certificat.">
                {(a) => <input {...a} name="delivered_to" required maxLength={200} defaultValue={defaultRecipient ?? ""} autoFocus className={inputClasses} />}
              </Field>
            </div>
          )}
          <Field id="comment" label={open.requires_comment ? (["instruct", "comment"].includes(open.action) ? "Texte *" : "Motif *") : "Commentaire"}>
            {(a) => <textarea {...a} name="comment" required={open.requires_comment} maxLength={4000} rows={3} autoFocus={open.payload_kind !== "delivery"} className={textareaClasses} />}
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(null)} disabled={pending}>
              Annuler
            </Button>
            <Button type="submit" size="sm" variant={open.tone === "danger" ? "danger" : "primary"} disabled={pending}>
              {pending ? "Envoi…" : open.label}
            </Button>
          </div>
        </form>
      )}

      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
    </div>
  );
}
