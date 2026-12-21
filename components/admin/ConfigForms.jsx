"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { ActionButton } from "@/components/admin/ActionButton";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { addHoliday, createRole, removeHoliday, saveDepartment, saveSetting, saveStep, setRolePermission } from "@/lib/services/admin";
import { SCOPES } from "@/lib/validation/admin";

function useClose(state, close) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}

function Actions({ pending, onCancel, label = "Enregistrer" }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onClick={onCancel}>
        Annuler
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Enregistrement…" : label}
      </Button>
    </div>
  );
}

function EditIcon({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="rounded p-1 text-muted hover:bg-surface hover:text-ink" title={label} aria-label={label}>
      <Icon name="edit" className="h-4 w-4" />
    </button>
  );
}

// ------------------------------------------------------------------ services

function DepartmentForm({ department, departments, agents, onDone }) {
  const [state, action, pending] = useActionState(saveDepartment.bind(null, department?.id ?? null), null);
  useClose(state, onDone);
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Field id="dep_code" label="Code" error={errors.code} hint={department ? "Ne change plus." : "Ex. JUR"}>
          {(a) => <input {...a} name="code" defaultValue={department?.code ?? ""} disabled={Boolean(department)} maxLength={16} className={`${inputClasses} uppercase`} />}
        </Field>
        <Field id="dep_name" label="Nom" error={errors.name}>
          {(a) => <input {...a} name="name" defaultValue={department?.name ?? ""} maxLength={160} className={inputClasses} />}
        </Field>
      </div>
      <Field id="dep_desc" label="Description" error={errors.description}>
        {(a) => <textarea {...a} name="description" rows={2} defaultValue={department?.description ?? ""} maxLength={500} className={textareaClasses} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="dep_parent" label="Rattaché à" error={errors.parent_id}>
          {(a) => (
            <select {...a} name="parent_id" defaultValue={department?.parent_id ?? ""} className={selectClasses}>
              <option value="">Aucun (premier niveau)</option>
              {departments
                .filter((d) => d.id !== department?.id)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          )}
        </Field>
        <Field id="dep_head" label="Chef de service" error={errors.head_user_id} hint="Affichage seulement : les droits viennent des rôles.">
          {(a) => (
            <select {...a} name="head_user_id" defaultValue={department?.head_user_id ?? ""} className={selectClasses}>
              <option value="">Non renseigné</option>
              {agents.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="is_active" defaultChecked={department?.is_active ?? true} className="h-4 w-4 rounded border-line accent-[var(--color-accent)]" />
        Actif (proposé pour les rattachements et le classement)
      </label>
      {state?.message && <Alert tone="danger">{state.message}</Alert>}
      <Actions pending={pending} onCancel={onDone} />
    </form>
  );
}

export function DepartmentButton({ department, departments, agents }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      {department ? (
        <EditIcon label={`Modifier ${department.name}`} onClick={() => setOpen(true)} />
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Icon name="plus" className="h-4 w-4" />
          Nouveau service
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        title={department ? department.name : "Nouveau service"}
        description="Un service désactivé n'est plus proposé, mais ses documents, ses agents et son historique restent en place."
      >
        <DepartmentForm department={department} departments={departments} agents={agents} onDone={close} />
      </Dialog>
    </>
  );
}

// ------------------------------------------------------------------ rôles

export function CreateRoleButton() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const [state, action, pending] = useActionState(createRole, null);
  useClose(state, close);
  const errors = state?.errors ?? {};
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Icon name="plus" className="h-4 w-4" />
        Nouveau rôle
      </Button>
      <Dialog open={open} onClose={close} title="Nouveau rôle" description="Le rôle est créé sans droit : cochez ensuite ce qu'il permet.">
        <form action={action} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <Field id="role_code" label="Code" error={errors.code} hint="Ex. assistant_dg">
              {(a) => <input {...a} name="code" maxLength={40} className={inputClasses} />}
            </Field>
            <Field id="role_name" label="Nom" error={errors.name}>
              {(a) => <input {...a} name="name" maxLength={120} className={inputClasses} />}
            </Field>
          </div>
          <Field id="role_desc" label="Description" error={errors.description}>
            {(a) => <textarea {...a} name="description" rows={2} maxLength={500} className={textareaClasses} />}
          </Field>
          {state?.message && <Alert tone="danger">{state.message}</Alert>}
          <Actions pending={pending} onCancel={close} label="Créer le rôle" />
        </form>
      </Dialog>
    </>
  );
}

export function ScopeSelect({ roleId, permission, scope, disabled, roleName }) {
  const [value, setValue] = useState(scope ?? "");
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-end">
      <select
        aria-label={`${permission.description} pour ${roleName}`}
        title={disabled ? "Rôle système : ses droits sont fixés par la plateforme." : permission.description}
        value={value}
        disabled={disabled || pending}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          start(async () => {
            setError(null);
            const res = await setRolePermission(roleId, permission.id, next);
            if (!res?.ok) {
              setError(res?.message ?? "Refusé.");
              setValue(scope ?? "");
            }
          });
        }}
        className={`${selectClasses} h-8 w-40 text-xs disabled:opacity-100 ${value ? "" : "text-muted"}`}
      >
        <option value="">Non</option>
        {Object.entries(SCOPES).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {error && <span className="mt-1 max-w-40 text-right text-[11px] text-danger">{error}</span>}
    </span>
  );
}

// ------------------------------------------------------------------ circuits

export function StepButton({ step }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const [state, action, pending] = useActionState(saveStep.bind(null, step.id), null);
  useClose(state, close);
  const errors = state?.errors ?? {};
  return (
    <>
      <EditIcon label={`Modifier l'étape ${step.label}`} onClick={() => setOpen(true)} />
      <Dialog open={open} onClose={close} title={step.label} description="Le délai compte en jours ouvrés (hors week-ends et jours fériés). Il s'applique aux tâches créées après la modification.">
        <form action={action} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <Field id="step_label" label="Libellé" error={errors.label}>
              {(a) => <input {...a} name="label" defaultValue={step.label} maxLength={120} className={inputClasses} />}
            </Field>
            <Field id="step_sla" label="Délai (jours)" error={errors.sla_days}>
              {(a) => <input {...a} name="sla_days" type="number" min={0} max={60} defaultValue={step.sla_days} className={inputClasses} />}
            </Field>
          </div>
          {state?.message && <Alert tone="danger">{state.message}</Alert>}
          <Actions pending={pending} onCancel={close} />
        </form>
      </Dialog>
    </>
  );
}

// ------------------------------------------------------------------ paramètres

export function SettingForm({ settingKey, def, value }) {
  const [dirty, setDirty] = useState(false);
  const [state, action, pending] = useActionState(async (prev, formData) => {
    const res = await saveSetting(settingKey, prev, formData);
    if (res?.ok) setDirty(false);
    return res;
  }, null);
  const error = state?.errors?.value ?? (state?.ok ? null : state?.message);
  return (
    <form action={action} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <input
          name="value"
          aria-label={def.label}
          defaultValue={value}
          type={def.kind === "int" ? "number" : "text"}
          min={def.min}
          max={def.max}
          onChange={() => setDirty(true)}
          className={`${inputClasses} ${def.kind === "int" ? "!w-24" : ""}`}
        />
        {def.suffix && <span className="shrink-0 text-sm text-muted">{def.suffix}</span>}
        {dirty && (
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "…" : "Enregistrer"}
          </Button>
        )}
        {state?.ok && !dirty && (
          <span className="flex items-center gap-1 text-xs text-success">
            <Icon name="check" className="h-3.5 w-3.5" />
            Enregistré
          </span>
        )}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </form>
  );
}

export function HolidayForm() {
  const [key, setKey] = useState(0);
  const [state, action, pending] = useActionState(async (prev, formData) => {
    const res = await addHoliday(prev, formData);
    if (res?.ok) setKey((k) => k + 1);
    return res;
  }, null);
  const errors = state?.errors ?? {};
  return (
    <form key={key} action={action} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
        <input name="day" type="date" required aria-label="Date du jour férié" title="Date du jour férié" className={inputClasses} />
        <input name="label" required maxLength={120} placeholder="Ex. Aïd el-Fitr" aria-label="Libellé du jour férié" className={inputClasses} />
        <Button type="submit" variant="secondary" disabled={pending}>
          Ajouter
        </Button>
      </div>
      {(errors.day || errors.label || state?.message) && <p className="text-xs text-danger">{errors.day ?? errors.label ?? state.message}</p>}
    </form>
  );
}

export function RemoveHolidayButton({ day, label, dateText }) {
  return (
    <ActionButton
      action={() => removeHoliday(day)}
      variant="ghost"
      tone="danger"
      title={`Retirer ${label}`}
      confirmLabel="Retirer"
      confirm={{ title: `Retirer ${label} (${dateText}) ?`, text: "Ce jour redevient ouvré pour le calcul des échéances. Les échéances déjà fixées ne bougent pas." }}
      className="!h-7 !px-1.5 text-muted hover:text-danger"
    >
      <Icon name="close" className="h-4 w-4" />
    </ActionButton>
  );
}
