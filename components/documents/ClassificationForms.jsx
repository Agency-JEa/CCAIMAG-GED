"use client";

import { useActionState, useEffect, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { ALL_EXTENSIONS } from "@/lib/documents/formats";
import { saveCategory, saveType } from "@/lib/services/classification";
import { REQUIRED_FIELD_LABELS } from "@/lib/validation/documents";

function useSaved(state, close) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}

function Check({ name, label, defaultChecked, value }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="h-4 w-4 rounded border-line accent-[var(--color-accent)]" />
      {label}
    </label>
  );
}

function CategoryForm({ category, parent, departments, nextOrder, onDone }) {
  const [state, action, pending] = useActionState(saveCategory.bind(null, category?.id ?? null, parent?.id ?? null), null);
  useSaved(state, onDone);
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Field id="cat_code" label="Code" error={errors.code} hint={category ? "Ne change plus." : parent ? `Ex. ${parent.code.slice(0, 1)}50` : "Ex. 950"}>
          {(a) => <input {...a} name="code" defaultValue={category?.code ?? ""} disabled={Boolean(category)} maxLength={10} className={inputClasses} />}
        </Field>
        <Field id="cat_label" label="Libellé" error={errors.label}>
          {(a) => <input {...a} name="label" defaultValue={category?.label ?? ""} maxLength={150} className={inputClasses} />}
        </Field>
      </div>
      <Field id="cat_desc" label="Description" error={errors.description}>
        {(a) => <textarea {...a} name="description" rows={2} defaultValue={category?.description ?? ""} maxLength={500} className={textareaClasses} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field id="cat_dept" label="Service proposé par défaut" error={errors.default_department_id}>
          {(a) => (
            <select {...a} name="default_department_id" defaultValue={category?.default_department_id ?? parent?.default_department_id ?? ""} className={selectClasses}>
              <option value="">Aucun</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="cat_order" label="Ordre" error={errors.sort_order}>
          {(a) => <input {...a} type="number" name="sort_order" min={0} max={9999} defaultValue={category?.sort_order ?? nextOrder ?? 0} className={inputClasses} />}
        </Field>
      </div>
      <Check name="is_active" label="Active (proposée au classement)" defaultChecked={category?.is_active ?? true} />
      {state?.message && <Alert tone="danger">{state.message}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

export function CategoryButton({ category, parent, departments, label, nextOrder }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      {category ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded p-1 text-muted hover:bg-surface hover:text-ink" title={`Modifier ${category.label}`} aria-label={`Modifier ${category.label}`}>
          <Icon name="edit" className="h-4 w-4" />
        </button>
      ) : (
        <Button variant={parent ? "ghost" : "secondary"} size="sm" onClick={() => setOpen(true)}>
          <Icon name="plus" className="h-4 w-4" />
          {label}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        title={category ? `Catégorie ${category.code}` : parent ? `Nouvelle sous-catégorie de ${parent.code}` : "Nouvelle catégorie"}
        description="Désactiver une catégorie la retire des choix sans toucher aux documents déjà classés."
      >
        <CategoryForm category={category} parent={parent} departments={departments} nextOrder={nextOrder} onDone={close} />
      </Dialog>
    </>
  );
}

function TypeForm({ type, tree, levels, onDone }) {
  const [state, action, pending] = useActionState(saveType.bind(null, type?.id ?? null), null);
  useSaved(state, onDone);
  const errors = state?.errors ?? {};
  const required = new Set(type?.required_fields ?? []);
  const allowed = new Set(type?.allowed_extensions ?? []);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field id="type_code" label="Code" error={errors.code} hint={type ? "Ne change plus." : "Ex. lettre_mission"}>
          {(a) => <input {...a} name="code" defaultValue={type?.code ?? ""} disabled={Boolean(type)} maxLength={40} className={inputClasses} />}
        </Field>
        <Field id="type_label" label="Libellé" error={errors.label}>
          {(a) => <input {...a} name="label" defaultValue={type?.label ?? ""} maxLength={150} className={inputClasses} />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="type_cat" label="Réservé à la catégorie" error={errors.category_id} hint="Vide : utilisable partout.">
          {(a) => (
            <select {...a} name="category_id" defaultValue={type?.category_id ?? ""} className={selectClasses}>
              <option value="">Toutes les catégories</option>
              {tree.map((root) => (
                <optgroup key={root.id} label={`${root.code} · ${root.label}`}>
                  <option value={root.id}>
                    {root.code} · {root.label} (et sous-catégories)
                  </option>
                  {root.children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}
        </Field>
        <Field id="type_rank" label="Confidentialité proposée" error={errors.default_confidentiality_rank}>
          {(a) => (
            <select {...a} name="default_confidentiality_rank" defaultValue={type?.default_confidentiality_rank ?? 1} className={selectClasses}>
              {levels.map((l) => (
                <option key={l.rank} value={l.rank}>
                  {l.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Métadonnées obligatoires</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {Object.entries(REQUIRED_FIELD_LABELS).map(([k, l]) => (
            <Check key={k} name="required_fields" value={k} label={l} defaultChecked={required.has(k)} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Formats acceptés</legend>
        <p className="mb-2 text-xs text-muted">Aucun coché : tous les formats admis par la GED.</p>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {ALL_EXTENSIONS.filter((e) => !["jpeg", "tiff"].includes(e)).map((e) => (
            <Check key={e} name="allowed_extensions" value={e} label={e} defaultChecked={allowed.has(e)} />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-end">
        <Field id="type_size" label="Taille maximale (Mo)" error={errors.max_size_mb}>
          {(a) => <input {...a} type="number" name="max_size_mb" min={1} max={50} defaultValue={type?.max_size_mb ?? 20} className={inputClasses} />}
        </Field>
        <div className="space-y-1.5 pb-2">
          <Check name="is_active" label="Actif (proposé au dépôt)" defaultChecked={type?.is_active ?? true} />
          <Check name="is_provisional" label="Provisoire (à valider par la Chambre)" defaultChecked={type?.is_provisional ?? true} />
        </div>
      </div>
      <Field id="type_desc" label="Description" error={errors.description}>
        {(a) => <textarea {...a} name="description" rows={2} defaultValue={type?.description ?? ""} maxLength={500} className={textareaClasses} />}
      </Field>
      {state?.message && <Alert tone="danger">{state.message}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

export function TypeButton({ type, tree, levels }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      {type ? (
        <button type="button" onClick={() => setOpen(true)} className="rounded p-1 text-muted hover:bg-surface hover:text-ink" title={`Modifier ${type.label}`} aria-label={`Modifier ${type.label}`}>
          <Icon name="edit" className="h-4 w-4" />
        </button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Icon name="plus" className="h-4 w-4" />
          Nouveau type
        </Button>
      )}
      <Dialog open={open} onClose={close} title={type ? type.label : "Nouveau type de document"} description="Les règles s'appliquent aux prochains dépôts et modifications.">
        <TypeForm type={type} tree={tree} levels={levels} onDone={close} />
      </Dialog>
    </>
  );
}
