"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { searchCompaniesForLink } from "@/lib/services/documents";
import { parseKeywords } from "@/lib/validation/documents";

// Métadonnées d'un document. Le formulaire anticipe : la catégorie propose le service
// responsable et filtre les types ; le type propose le niveau de confidentialité et signale
// ses champs obligatoires. Rien n'est imposé en silence : l'agent voit et peut corriger.

function typesFor(types, tree, categoryId) {
  const parent = tree.find((r) => r.id === categoryId || r.children.some((c) => c.id === categoryId));
  const parentId = parent && parent.id !== categoryId ? parent.id : null;
  return types.filter((t) => t.is_active && (!t.category_id || t.category_id === categoryId || t.category_id === parentId));
}

function findCategory(tree, id) {
  for (const root of tree) {
    if (root.id === id) return root;
    const child = root.children.find((c) => c.id === id);
    if (child) return child;
  }
  return null;
}

export function CompanyPicker({ initial, error, required, disabled, onChange, label = "Entreprise associée", hint = "Pour un document consulaire : nom ou numéro consulaire." }) {
  const [selected, setSelected] = useState(initial ?? null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Field id="company_search" label={`${label}${required ? " *" : ""}`} error={error} hint={hint}>
      {(a) => (
        <div className="relative">
          <input type="hidden" name="company_id" value={selected?.id ?? ""} />
          {selected ? (
            <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-sm">
              <span className="truncate text-ink">
                {selected.label}
                {selected.number && <span className="ml-2 tabular-nums text-muted">{selected.number}</span>}
              </span>
              {!disabled && (
                <button type="button" onClick={() => { setSelected(null); onChange?.(null); }} className="rounded p-1 text-muted hover:text-ink" title="Retirer l'entreprise" aria-label="Retirer l'entreprise">
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <>
              <input
                {...a}
                type="search"
                value={q}
                disabled={disabled}
                autoComplete="off"
                placeholder="Rechercher une entreprise…"
                className={inputClasses}
                onChange={(e) => {
                  const value = e.target.value;
                  setQ(value);
                  clearTimeout(timer.current);
                  timer.current = setTimeout(async () => setResults(value.trim().length >= 2 ? await searchCompaniesForLink(value) : []), 250);
                }}
              />
              {results.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-panel py-1 shadow-[var(--shadow-panel)]">
                  {results.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(c);
                          onChange?.(c);
                          setResults([]);
                          setQ("");
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-surface"
                      >
                        <span className="truncate text-ink">{c.label}</span>
                        <span className="shrink-0 tabular-nums text-xs text-muted">{c.number}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </Field>
  );
}

export function MetadataFields({
  tree,
  types,
  levels,
  departments,
  clearance,
  values = {},
  errors = {},
  company = null,
  canLinkCompany = true,
  hideTitle = false,
  primaryDepartmentId = null,
}) {
  const [categoryId, setCategoryId] = useState(values.category_id ?? "");
  const [typeId, setTypeId] = useState(values.type_id ?? "");
  const [departmentId, setDepartmentId] = useState(values.department_id ?? "");
  const [rank, setRank] = useState(String(values.confidentiality_rank ?? "1"));
  const [keywords, setKeywords] = useState(values.keywords ?? "");

  const availableTypes = useMemo(() => typesFor(types, tree, categoryId), [types, tree, categoryId]);
  const type = types.find((t) => t.id === typeId);
  const required = new Set(type?.required_fields ?? []);
  const star = (field) => (required.has(field) ? " *" : "");
  const rankTooHigh = type && type.default_confidentiality_rank > clearance;

  function chooseCategory(id) {
    setCategoryId(id);
    const category = findCategory(tree, id);
    const allowed = new Set(departments.map((d) => d.id));
    if (category?.default_department_id && allowed.has(category.default_department_id)) {
      setDepartmentId(category.default_department_id);
    } else if (!departmentId) {
      setDepartmentId(allowed.has(primaryDepartmentId) ? primaryDepartmentId : departments.length === 1 ? departments[0].id : "");
    }
    const next = typesFor(types, tree, id);
    if (!next.some((t) => t.id === typeId)) {
      // Un type propre à la catégorie est le choix le plus probable.
      const specific = next.filter((t) => t.category_id);
      chooseType(specific.length === 1 ? specific[0].id : "");
    }
  }

  function chooseType(id) {
    setTypeId(id);
    const t = types.find((x) => x.id === id);
    if (t) setRank(String(Math.min(t.default_confidentiality_rank, clearance)));
  }

  return (
    <div className="space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-ink">Classement</legend>
        <Field id="category_id" label="Catégorie *" error={errors.category_id}>
          {(a) => (
            <select {...a} name="category_id" value={categoryId} onChange={(e) => chooseCategory(e.target.value)} className={selectClasses}>
              <option value="">Choisir dans le plan de classement</option>
              {tree.map((root) =>
                root.children.length ? (
                  <optgroup key={root.id} label={`${root.code} · ${root.label}`}>
                    {root.is_active && (
                      <option value={root.id}>
                        {root.code} · {root.label} (général)
                      </option>
                    )}
                    {root.children.filter((c) => c.is_active).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} · {c.label}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  <option key={root.id} value={root.id}>
                    {root.code} · {root.label}
                  </option>
                ),
              )}
            </select>
          )}
        </Field>
        <Field id="type_id" label="Type de document *" error={errors.type_id} hint={categoryId ? null : "Choisissez d'abord la catégorie."}>
          {(a) => (
            <select {...a} name="type_id" value={typeId} disabled={!categoryId} onChange={(e) => chooseType(e.target.value)} className={selectClasses}>
              <option value="">Choisir un type</option>
              {availableTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="department_id" label="Service responsable *" error={errors.department_id}>
          {(a) => (
            <select {...a} name="department_id" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={selectClasses}>
              <option value="">Choisir le service</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="confidentiality_rank"
          label="Confidentialité *"
          error={errors.confidentiality_rank}
          hint={
            rankTooHigh
              ? `Ce type est proposé au niveau « ${levels.find((l) => l.rank === type.default_confidentiality_rank)?.label} », au-dessus de votre habilitation : vérifiez le niveau avant d'enregistrer.`
              : "Seuls les agents habilités à ce niveau verront le document."
          }
        >
          {(a) => (
            <select {...a} name="confidentiality_rank" value={rank} onChange={(e) => setRank(e.target.value)} className={selectClasses}>
              {levels.map((l) => (
                <option key={l.rank} value={l.rank} disabled={l.rank > clearance}>
                  {l.label}
                  {l.rank > clearance ? " (au-dessus de votre habilitation)" : ""}
                </option>
              ))}
            </select>
          )}
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-ink">Description</legend>
        {!hideTitle && (
          <div className="sm:col-span-2">
            <Field id="title" label="Intitulé *" error={errors.title}>
              {(a) => <input {...a} name="title" defaultValue={values.title ?? ""} maxLength={300} className={inputClasses} />}
            </Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <Field id="subject" label={`Objet${star("subject")}`} error={errors.subject}>
            {(a) => <input {...a} name="subject" defaultValue={values.subject ?? ""} maxLength={500} className={inputClasses} />}
          </Field>
        </div>
        <Field id="document_date" label={`Date du document${star("document_date")}`} error={errors.document_date}>
          {(a) => (
            <input {...a} type="date" name="document_date" defaultValue={values.document_date ?? ""} max={new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Libreville" }).format(new Date())} className={inputClasses} />
          )}
        </Field>
        <div className="hidden sm:block" />
        <Field id="sender_label" label={`Émetteur${star("sender_label")}`} error={errors.sender_label}>
          {(a) => <input {...a} name="sender_label" defaultValue={values.sender_label ?? ""} maxLength={300} className={inputClasses} />}
        </Field>
        <Field id="recipient_label" label={`Destinataire${star("recipient_label")}`} error={errors.recipient_label}>
          {(a) => <input {...a} name="recipient_label" defaultValue={values.recipient_label ?? ""} maxLength={300} className={inputClasses} />}
        </Field>
        {canLinkCompany ? (
          <div className="sm:col-span-2">
            <CompanyPicker initial={company} error={errors.company_id} required={required.has("company_id")} />
          </div>
        ) : (
          <input type="hidden" name="company_id" value={company?.id ?? ""} />
        )}
        <div className="sm:col-span-2">
          <Field id="keywords" label={`Mots-clés${star("keywords")}`} error={errors.keywords} hint="Séparés par des virgules.">
            {(a) => (
              <>
                <input {...a} name="keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClasses} />
                {parseKeywords(keywords).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {parseKeywords(keywords).map((k) => (
                      <span key={k} className="rounded-md bg-surface px-2 py-0.5 text-xs text-muted">
                        {k}
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field id="description" label={`Description${star("description")}`} error={errors.description}>
            {(a) => <textarea {...a} name="description" defaultValue={values.description ?? ""} maxLength={5000} rows={3} className={textareaClasses} />}
          </Field>
        </div>
      </fieldset>
      {type?.required_fields?.length > 0 && <p className="text-xs text-muted">* obligatoire pour le type « {type.label} ».</p>}
    </div>
  );
}
