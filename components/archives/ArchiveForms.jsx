"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { ActionButton } from "@/components/admin/ActionButton";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { Table } from "@/components/ui/Table";
import {
  archiveDocuments,
  decideReview,
  destroyDocumentFiles,
  openDueReviews,
  releaseHold,
  removeRule,
  saveArchiveRecord,
  saveRule,
  setHold,
} from "@/lib/services/archives";
import { DISPOSITIONS, START_EVENTS } from "@/lib/validation/archives";

// Fenêtre avec formulaire : se ferme et rafraîchit la page quand l'action réussit.
function FormDialog({
  label,
  icon,
  title,
  description,
  action,
  submitLabel = "Enregistrer",
  tone = "primary",
  variant = "secondary",
  size = "sm",
  buttonTitle,
  children,
}) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        title={buttonTitle ?? (label ? undefined : title)}
        aria-label={label ? undefined : (buttonTitle ?? title)}
        onClick={() => {
          setRound((r) => r + 1);
          setOpen(true);
        }}
      >
        {icon && <Icon name={icon} className="h-4 w-4" />}
        {label}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} description={description}>
        <DialogBody key={round} action={action} submitLabel={submitLabel} tone={tone} onDone={() => setOpen(false)} onCancel={() => setOpen(false)}>
          {children}
        </DialogBody>
      </Dialog>
    </>
  );
}

function DialogBody({ action, submitLabel, tone, onDone, onCancel, children }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(async (prev, formData) => {
    const res = await action(prev, formData);
    if (res?.ok) {
      onDone();
      router.refresh();
    }
    return res;
  }, null);
  return (
    <form action={formAction} className="space-y-4">
      {state?.message && <Alert tone="danger">{state.message}</Alert>}
      {children}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} disabled={pending}>
          {pending ? "Un instant…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function ReasonField({ label = "Motif", hint, required = true, placeholder }) {
  return (
    <Field id="reason" label={label} hint={hint}>
      {(a) => (
        <textarea
          {...a}
          name="reason"
          rows={3}
          required={required}
          minLength={required ? 5 : undefined}
          maxLength={500}
          placeholder={placeholder}
          className={textareaClasses}
        />
      )}
    </Field>
  );
}

// ------------------------------------------------------------------ sélection et actions groupées

function useSelection(rows) {
  const [selected, setSelected] = useState(() => new Set());
  const ids = rows.map((r) => r.id);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  return {
    selected,
    all,
    toggle: (id) =>
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    toggleAll: () => setSelected(all ? new Set() : new Set(ids)),
    clear: () => setSelected(new Set()),
  };
}

function checkboxColumn(sel, label) {
  return {
    key: "select",
    header: (
      <input
        type="checkbox"
        checked={sel.all}
        onChange={sel.toggleAll}
        aria-label="Tout sélectionner sur cette page"
        title="Tout sélectionner sur cette page"
      />
    ),
    className: "w-10",
    render: (r) => (
      <input type="checkbox" checked={sel.selected.has(r.id)} onChange={() => sel.toggle(r.id)} aria-label={`${label} ${r.registration_number}`} />
    ),
  };
}

// Les cellules arrivent déjà rendues par le serveur (une fonction ne passe pas au navigateur).
// columns : [{ key, header, className }] ; rows : [{ id, registration_number, cells: { [key]: nœud } }]
const cellColumns = (columns) => columns.map((c) => ({ ...c, render: (r) => r.cells[c.key] }));

// Documents à verser : cocher, indiquer le lieu du dossier papier, verser.
export function ToArchiveTable({ rows, columns, empty }) {
  const router = useRouter();
  const sel = useSelection(rows);
  const [location, setLocation] = useState("");
  const [message, setMessage] = useState(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      setMessage(null);
      const res = await archiveDocuments([...sel.selected], location);
      if (res?.ok) {
        setMessage({ tone: "success", text: `${res.count} document${res.count > 1 ? "s versés" : " versé"} aux archives.` });
        sel.clear();
        setLocation("");
        router.refresh();
      } else setMessage({ tone: "danger", text: res?.message });
    });
  return (
    <>
      {message && (
        <div className="mb-4">
          <Alert tone={message.tone}>{message.text}</Alert>
        </div>
      )}
      <Table caption="Documents à verser" rowKey={(r) => r.id} empty={empty} rows={rows} columns={[checkboxColumn(sel, "Choisir"), ...cellColumns(columns)]} />
      {sel.selected.size > 0 && (
        <div className="sticky bottom-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3 shadow-[var(--shadow-panel)]">
          <span className="text-sm font-medium text-ink">
            {sel.selected.size} choisi{sel.selected.size > 1 ? "s" : ""}
          </span>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={200}
            placeholder="Lieu du dossier papier (facultatif) : salle, rayon, boîte"
            aria-label="Lieu du dossier papier"
            className={`${inputClasses} min-w-64 flex-1`}
          />
          <Button variant="ghost" onClick={sel.clear}>
            Annuler
          </Button>
          <Button onClick={run} disabled={pending}>
            <Icon name="archive" className="h-4 w-4" />
            {pending ? "Versement…" : "Verser aux archives"}
          </Button>
        </div>
      )}
    </>
  );
}

// Documents archivés : cocher puis exporter un paquet de versement (BagIt) vers un SAE.
export function ArchivedTable({ rows, columns, empty, canExport }) {
  const router = useRouter();
  const sel = useSelection(rows);
  return (
    <>
      <Table
        caption="Documents archivés"
        rowKey={(r) => r.id}
        empty={empty}
        rows={rows}
        columns={canExport ? [checkboxColumn(sel, "Choisir"), ...cellColumns(columns)] : cellColumns(columns)}
      />
      {canExport && sel.selected.size > 0 && (
        <div className="sticky bottom-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3 shadow-[var(--shadow-panel)]">
          <span className="text-sm font-medium text-ink">
            {sel.selected.size} choisi{sel.selected.size > 1 ? "s" : ""}
          </span>
          <span className="flex-1 text-xs text-muted">
            Paquet ZIP au format BagIt : fichiers, fiches, inventaire et empreintes SHA-256. L&apos;export est inscrit au registre.
          </span>
          <Button variant="ghost" onClick={sel.clear}>
            Annuler
          </Button>
          <form method="post" action="/archives/export" onSubmit={() => setTimeout(() => router.refresh(), 1500)}>
            <input type="hidden" name="ids" value={[...sel.selected].join(",")} />
            <button type="submit" className={buttonClasses()}>
              <Icon name="download" className="h-4 w-4" />
              Exporter vers un SAE
            </button>
          </form>
        </div>
      )}
    </>
  );
}

export function LocationButton({ documentId, location, saeReference, size = "sm" }) {
  return (
    <FormDialog
      icon="pin"
      size={size}
      variant="ghost"
      title="Lieu et référence d'archivage"
      description="Lieu du dossier papier et référence donnée par le système d'archivage après transfert."
      action={saveArchiveRecord.bind(null, documentId)}
    >
      <Field id="location" label="Lieu du dossier papier">
        {(a) => (
          <input {...a} name="location" defaultValue={location ?? ""} maxLength={200} placeholder="Salle 2, rayon B, boîte 14" className={inputClasses} />
        )}
      </Field>
      <Field id="sae_reference" label="Référence SAE" hint="Laissez vide tant que le transfert n'est pas accepté.">
        {(a) => <input {...a} name="sae_reference" defaultValue={saeReference ?? ""} maxLength={120} className={inputClasses} />}
      </Field>
    </FormDialog>
  );
}

// ------------------------------------------------------------------ gel pour litige

export function HoldButton({ documentId, label = "Geler" }) {
  return (
    <FormDialog
      label={label}
      icon="shield"
      title="Geler pour litige"
      description="Un document gelé ne peut être ni proposé à l'élimination ni éliminé, quelle que soit son échéance."
      action={setHold.bind(null, documentId)}
      submitLabel="Geler"
    >
      <ReasonField label="Motif du gel" placeholder="Contentieux, contrôle, réclamation…" />
    </FormDialog>
  );
}

export function ReleaseHoldButton({ holdId, documentId }) {
  return (
    <FormDialog
      label="Lever le gel"
      title="Lever le gel"
      description="Le document reprend son cycle de conservation normal."
      action={releaseHold.bind(null, holdId, documentId)}
      submitLabel="Lever le gel"
    >
      <ReasonField label="Pourquoi le gel est levé" placeholder="Affaire classée, jugement rendu…" />
    </FormDialog>
  );
}

// ------------------------------------------------------------------ revues à l'échéance

export function OpenReviewsButton() {
  const router = useRouter();
  const [note, setNote] = useState(null);
  return (
    <span className="inline-flex items-center gap-2">
      {note && <span className="text-xs text-muted">{note}</span>}
      <ActionButton
        title="Ouvrir les revues des documents arrivés à échéance (la base le fait aussi chaque matin)"
        action={async () => {
          const res = await openDueReviews();
          if (res?.ok) {
            setNote(res.count ? `${res.count} revue${res.count > 1 ? "s ouvertes" : " ouverte"}` : "Aucune nouvelle échéance");
            router.refresh();
          }
          return res;
        }}
      >
        <Icon name="clock" className="h-4 w-4" />
        Examiner les échéances
      </ActionButton>
    </span>
  );
}

export function ReviewActions({ review, documentId, userId, today, onHold }) {
  const router = useRouter();
  const decide = (decision) => decideReview.bind(null, review.id, documentId, decision);
  if (review.status === "approved") {
    return (
      <ActionButton
        tone="danger"
        variant="danger"
        confirmLabel="Éliminer définitivement"
        confirm={{
          title: "Éliminer les fichiers",
          text: "Les fichiers de toutes les versions seront effacés du stockage, sans retour possible. La fiche reste au registre des éliminations, avec les deux validations.",
        }}
        action={async () => {
          const res = await destroyDocumentFiles(review.id, documentId);
          if (res?.ok) router.refresh();
          return res;
        }}
      >
        Éliminer
      </ActionButton>
    );
  }
  if (!["open", "approved_once"].includes(review.status)) return null;
  const waitingOther = review.status === "approved_once" && review.first_approver === userId;
  return (
    <span className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
      {waitingOther ? (
        <span className="text-xs text-muted">Seconde validation par une autre personne</span>
      ) : (
        !onHold && (
          <FormDialog
            label={review.status === "open" ? "Valider l'élimination" : "Seconde validation"}
            title={review.status === "open" ? "Première validation de l'élimination" : "Seconde validation de l'élimination"}
            description={
              review.status === "open"
                ? "Une seconde personne devra aussi valider. Rien n'est effacé à ce stade."
                : "Après cette validation, l'élimination des fichiers devient possible. Elle reste un geste distinct."
            }
            action={decide("approve")}
            submitLabel="Valider"
          >
            <ReasonField label="Observation" required={false} placeholder="Facultatif" />
          </FormDialog>
        )
      )}
      <FormDialog
        label="Conserver"
        title="Conserver définitivement"
        description="Le document ne sera plus proposé à l'élimination."
        action={decide("keep")}
        submitLabel="Conserver"
      >
        <ReasonField label="Pourquoi le conserver" placeholder="Valeur historique, dossier de référence…" />
      </FormDialog>
      <FormDialog
        label="Reporter"
        title="Reporter l'échéance"
        description="La revue sera rouverte à la date choisie."
        action={decide("postpone")}
        submitLabel="Reporter"
      >
        <Field id="until" label="Nouvelle échéance">
          {(a) => <input {...a} name="until" type="date" min={today} required className={`${inputClasses} w-44`} />}
        </Field>
        <ReasonField label="Pourquoi reporter" placeholder="Audit en cours, dossier encore utile…" />
      </FormDialog>
    </span>
  );
}

// ------------------------------------------------------------------ règles de conservation

export function RuleButton({ rule, target, targetId, targetLabel, inherited }) {
  return (
    <FormDialog
      icon={rule ? "edit" : "plus"}
      variant="ghost"
      buttonTitle={rule ? `Modifier la règle de ${targetLabel}` : `Fixer une règle propre à ${targetLabel}`}
      title={rule ? `Règle : ${targetLabel}` : `Nouvelle règle : ${targetLabel}`}
      description={inherited ? `Remplace la règle héritée (${inherited}).` : "Durée comptée à partir du point de départ, puis sort final."}
      action={saveRule.bind(null, rule?.id ?? null)}
    >
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="target_id" value={targetId} />
      <div className="grid grid-cols-[8rem_1fr] gap-3">
        <Field id="duration_years" label="Durée (ans)">
          {(a) => (
            <input {...a} name="duration_years" type="number" min={0} max={100} required defaultValue={rule?.duration_years ?? 10} className={inputClasses} />
          )}
        </Field>
        <Field id="start_event" label="À compter de">
          {(a) => (
            <select {...a} name="start_event" defaultValue={rule?.start_event ?? "closure"} className={selectClasses}>
              {Object.entries(START_EVENTS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field id="disposition" label="Sort final" hint="Élimination et tri passent toujours par deux validations humaines.">
        {(a) => (
          <select {...a} name="disposition" defaultValue={rule?.disposition ?? "review"} className={selectClasses}>
            {Object.entries(DISPOSITIONS).map(([v, d]) => (
              <option key={v} value={v} title={d.hint}>
                {d.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="legal_basis" label="Fondement" hint="Texte réglementaire ou décision de la Direction, s'il existe.">
        {(a) => <input {...a} name="legal_basis" defaultValue={rule?.legal_basis ?? ""} maxLength={500} className={inputClasses} />}
      </Field>
      <Field id="notes" label="Notes">
        {(a) => <textarea {...a} name="notes" rows={2} defaultValue={rule?.notes ?? ""} maxLength={1000} className={textareaClasses} />}
      </Field>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="is_provisional" defaultChecked={rule?.is_provisional ?? true} />
        Proposition non validée par la Direction
      </label>
    </FormDialog>
  );
}

export function RemoveRuleButton({ ruleId, label }) {
  const router = useRouter();
  return (
    <ActionButton
      variant="ghost"
      title={`Retirer la règle propre à ${label}`}
      confirmLabel="Retirer"
      confirm={{ title: "Retirer cette règle", text: "La règle de la catégorie parente s'appliquera de nouveau. L'historique reste au journal." }}
      action={async () => {
        const res = await removeRule(ruleId);
        if (res?.ok) router.refresh();
        return res;
      }}
    >
      <Icon name="close" className="h-4 w-4" />
    </ActionButton>
  );
}

// Fiche document : verser ce seul document.
export function ArchiveOneButton({ documentId }) {
  const router = useRouter();
  return (
    <FormDialog
      label="Verser aux archives"
      icon="archive"
      title="Verser aux archives"
      description="Le document ne se modifiera plus et ne recevra plus de nouvelle version."
      action={async (_prev, formData) => {
        const res = await archiveDocuments([documentId], formData.get("location") ?? "");
        if (res?.ok) router.refresh();
        return res;
      }}
      submitLabel="Verser"
    >
      <Field id="location" label="Lieu du dossier papier" hint="Facultatif : salle, rayon, boîte.">
        {(a) => <input {...a} name="location" maxLength={200} className={inputClasses} />}
      </Field>
    </FormDialog>
  );
}
