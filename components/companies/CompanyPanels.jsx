"use client";

import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { MembershipBadge } from "./StatusBadge";
import { MEMBERSHIP_STATUSES } from "@/lib/companies/fields";
import {
  addActivity,
  deleteContact,
  removeActivity,
  saveContact,
  saveMembership,
  setMainActivity,
} from "@/lib/services/companies";
import { formatAmount, formatDate } from "@/lib/utils/format";

function TextInput({ name, label, values, errors, type = "text", required, ...rest }) {
  return (
    <Field id={name} label={required ? `${label} *` : label} error={errors?.[name]}>
      {(a11y) => <input {...a11y} {...rest} name={name} type={type} defaultValue={values?.[name] ?? ""} required={required} className={inputClasses} />}
    </Field>
  );
}

// ------------------------------------------------------------------ contacts

// Après une erreur, chaque formulaire est remonté avec les valeurs renvoyées (clé liée à ces
// valeurs) : React 19 réinitialise sinon les champs, cases et listes à leur valeur initiale.
function ContactForm({ companyId, contact, onCancel }) {
  const [state, action, pending] = useActionState(saveContact.bind(null, companyId, contact?.id ?? null), {});
  const values = state.values ?? contact ?? {};
  return (
    <form key={state.values ? JSON.stringify(state.values) : "initial"} action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput name="full_name" label="Nom et prénom" values={values} errors={state.errors} required />
        <TextInput name="role" label="Fonction" values={values} errors={state.errors} />
        <TextInput name="phone" label="Téléphone" type="tel" inputMode="tel" values={values} errors={state.errors} />
        <TextInput name="email" label="E-mail" type="email" inputMode="email" values={values} errors={state.errors} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_primary" defaultChecked={Boolean(values.is_primary)} className="h-4 w-4 accent-[var(--color-brand-600)]" />
        Contact principal de l&apos;entreprise
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer le contact"}
        </Button>
      </div>
    </form>
  );
}

export function ContactsPanel({ companyId, contacts, canWrite }) {
  const [editing, setEditing] = useState(null); // null | "new" | contact
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {canWrite && (
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setEditing("new")}>
            <Icon name="plus" className="h-4 w-4" />
            Ajouter un contact
          </Button>
        </div>
      )}
      {contacts.length === 0 ? (
        <EmptyState icon="users" title="Aucun contact enregistré">
          Ajoutez les personnes à joindre dans l&apos;entreprise, en plus du représentant légal.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {contacts.map((c) => (
            <li key={c.id} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-ink">
                    {c.full_name} {c.is_primary && <Badge tone="brand">Principal</Badge>}
                  </p>
                  {c.role && <p className="text-sm text-muted">{c.role}</p>}
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => setEditing(c)} className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-ink" title={`Modifier ${c.full_name}`} aria-label={`Modifier ${c.full_name}`}>
                      <Icon name="edit" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (!window.confirm(`Retirer ${c.full_name} des contacts ?`)) return;
                        startTransition(async () => {
                          const res = await deleteContact(companyId, c.id);
                          if (res?.message) setError(res.message);
                        });
                      }}
                      className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                      title={`Retirer ${c.full_name}`} aria-label={`Retirer ${c.full_name}`}
                    >
                      <Icon name="close" className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
              <div className="mt-3 space-y-1 text-sm">
                {c.phone && (
                  <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="flex items-center gap-2 text-ink hover:text-brand-700">
                    <Icon name="phone" className="h-4 w-4 text-muted" />
                    {c.phone}
                  </a>
                )}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="flex items-center gap-2 break-all text-ink hover:text-brand-700">
                    <Icon name="mail" className="h-4 w-4 shrink-0 text-muted" />
                    {c.email}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Nouveau contact" : "Modifier le contact"}>
        {editing !== null && (
          <ContactForm key={editing === "new" ? "new" : editing.id} companyId={companyId} contact={editing === "new" ? null : editing} onCancel={() => setEditing(null)} />
        )}
      </Dialog>
    </div>
  );
}

// ------------------------------------------------------------------ activités

export function ActivitiesPanel({ companyId, activities, options, labels, canWrite }) {
  const [state, action, adding] = useActionState(addActivity.bind(null, companyId), {});
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const taken = new Set(activities.map((a) => a.activity_code));
  const available = options.filter((o) => !taken.has(o.code));

  const run = (fn) =>
    startTransition(async () => {
      const res = await fn();
      if (res?.message) setError(res.message);
    });

  return (
    <div className="space-y-4">
      {(error || state.message) && <Alert tone="danger">{error || state.message}</Alert>}
      {activities.length === 0 ? (
        <EmptyState icon="tag" title="Aucune activité enregistrée">
          Les activités permettent de retrouver les entreprises par métier. La première ajoutée devient l&apos;activité principale.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
          {activities.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm text-ink">
                {labels[a.activity_code] ?? a.activity_code} {a.is_main && <Badge tone="brand">Principale</Badge>}
              </span>
              {canWrite && (
                <span className="flex shrink-0 gap-1">
                  {!a.is_main && (
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setMainActivity(companyId, a.id))}>
                      Définir comme principale
                    </Button>
                  )}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => removeActivity(companyId, a.id))}
                    className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"
                    title={`Retirer ${labels[a.activity_code] ?? a.activity_code}`} aria-label={`Retirer ${labels[a.activity_code] ?? a.activity_code}`}
                  >
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && available.length > 0 && (
        <form action={action} className="flex flex-col gap-2 sm:flex-row">
          <select name="activity_code" aria-label="Activité à ajouter" defaultValue="" className={`${selectClasses} sm:max-w-sm`} required>
            <option value="" disabled>
              Choisir une activité…
            </option>
            {available.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>
          <Button type="submit" variant="secondary" disabled={adding}>
            <Icon name="plus" className="h-4 w-4" />
            Ajouter
          </Button>
        </form>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ adhésions

function MembershipForm({ companyId, membership, defaultYear, onCancel }) {
  const [state, action, pending] = useActionState(saveMembership.bind(null, companyId, membership?.id ?? null), {});
  const values = state.values ?? membership ?? { year: defaultYear, status: "due" };
  const [status, setStatus] = useState(values.status ?? "due");
  const errors = state.errors ?? {};
  return (
    <form key={state.values ? JSON.stringify(state.values) : "initial"} action={action} className="space-y-4" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="year" label="Année *" error={errors.year}>
          {(a11y) => (
            <input {...a11y} name="year" type="number" inputMode="numeric" min={1950} max={2200} defaultValue={values.year ?? ""} readOnly={Boolean(membership)} className={inputClasses} />
          )}
        </Field>
        <Field id="status" label="Situation" error={errors.status}>
          {(a11y) => (
            <select {...a11y} name="status" defaultValue={status} onChange={(e) => setStatus(e.target.value)} className={selectClasses}>
              {Object.entries(MEMBERSHIP_STATUSES).map(([code, s]) => (
                <option key={code} value={code}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextInput name="amount" label="Montant (FCFA)" inputMode="numeric" values={values} errors={errors} />
        {status === "paid" && <TextInput name="paid_on" label="Date de règlement *" type="date" values={values} errors={errors} />}
        {status === "paid" && <TextInput name="receipt_reference" label="Référence du reçu" values={values} errors={errors} />}
      </div>
      <Field id="notes" label="Observations" error={errors.notes}>
        {(a11y) => <textarea {...a11y} name="notes" rows={2} defaultValue={values.notes ?? ""} className={textareaClasses} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

export function MembershipsPanel({ companyId, memberships, canWrite, currentYear }) {
  const [editing, setEditing] = useState(null);
  const hasCurrent = memberships.some((m) => m.year === currentYear);
  const nextYear = hasCurrent ? Math.max(...memberships.map((m) => m.year)) + 1 : currentYear;

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setEditing("new")}>
            <Icon name="plus" className="h-4 w-4" />
            Adhésion {nextYear}
          </Button>
        </div>
      )}
      {memberships.length === 0 ? (
        <EmptyState icon="certificate" title="Aucune adhésion enregistrée">
          Suivez ici, année par année, la situation de l&apos;entreprise vis-à-vis de la Chambre.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
          {memberships.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 text-sm">
              <span className="w-12 font-semibold tabular-nums text-ink">{m.year}</span>
              <MembershipBadge status={m.status} />
              <span className="text-muted">
                {[m.amount != null && formatAmount(m.amount), m.paid_on && `réglée le ${formatDate(m.paid_on)}`, m.receipt_reference && `reçu ${m.receipt_reference}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {canWrite && (
                <button type="button" onClick={() => setEditing(m)} className="ml-auto rounded-md p-1.5 text-muted hover:bg-surface hover:text-ink" title={`Modifier l'adhésion ${m.year}`} aria-label={`Modifier l'adhésion ${m.year}`}>
                  <Icon name="edit" className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? `Adhésion ${nextYear}` : `Adhésion ${editing?.year ?? ""}`}>
        {editing !== null && (
          <MembershipForm
            key={editing === "new" ? "new" : editing.id}
            companyId={companyId}
            membership={editing === "new" ? null : editing}
            defaultYear={nextYear}
            onCancel={() => setEditing(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
