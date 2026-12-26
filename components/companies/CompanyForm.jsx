"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { StatusBadge } from "./StatusBadge";
import { checkSimilarCompanies } from "@/lib/services/companies";

// Formulaire de création et de modification d'une fiche.
// `action` est l'action serveur (déjà liée à l'identifiant en modification).
export function CompanyForm({ action, company, refs, cancelHref }) {
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? company ?? {};
  const errors = state.errors ?? {};
  const editing = Boolean(company?.id);

  const input = (name, label, { type = "text", hint, required, autoComplete = "off", ...rest } = {}) => (
    <Field id={name} label={required ? `${label} *` : label} error={errors[name]} hint={hint}>
      {(a11y) => (
        <input
          {...a11y}
          {...rest}
          name={name}
          type={type}
          defaultValue={values[name] ?? ""}
          autoComplete={autoComplete}
          required={required}
          className={inputClasses}
        />
      )}
    </Field>
  );

  const select = (name, label, options) => (
    <Field id={name} label={label} error={errors[name]}>
      {(a11y) => (
        <select {...a11y} name={name} defaultValue={values[name] ?? ""} className={selectClasses}>
          <option value="">Non renseigné</option>
          {options.map((o) => (
            <option key={o.code} value={o.code}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  return (
    // Clé liée aux valeurs renvoyées : après une erreur, le formulaire est remonté avec les
    // valeurs saisies (sinon React rétablirait les listes déroulantes à leur valeur initiale).
    <form key={state.values ? JSON.stringify(state.values) : "initial"} action={formAction} className="space-y-6" noValidate>
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      {Object.keys(errors).length > 0 && !state.message && (
        <Alert tone="danger">Certains champs sont à corriger. Ils sont signalés ci-dessous.</Alert>
      )}

      <Card title="Identité">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <NameField defaultValue={values.legal_name ?? ""} error={errors.legal_name} excludeId={company?.id} />
          </div>
          {editing ? (
            <Field id="consular_number" label="Numéro consulaire" hint="Identifiant permanent : il ne se modifie pas.">
              {(a11y) => <input {...a11y} value={company.consular_number} readOnly disabled className={`${inputClasses} bg-surface text-muted`} />}
            </Field>
          ) : (
            input("consular_number", "Numéro consulaire", {
              hint: "Laissez vide pour en attribuer un automatiquement.",
              style: { textTransform: "uppercase" },
            })
          )}
          {input("trade_name", "Nom commercial ou sigle")}
          {select("legal_form_code", "Forme juridique", refs.legalForms)}
          <CategoryFields refs={refs} sector={values.sector_code ?? ""} category={values.category_code ?? ""} error={errors.category_code} />
          {input("activity_label", "Activité")}
          {input("tax_id", "NIF", { hint: "Numéro d'identification fiscale, s'il est connu." })}
          {input("founded_on", "Date de création", { type: "date" })}
          {input("registered_on", "Date d'inscription à la Chambre", { type: "date" })}
          {input("cnss_number", "N° CNSS")}
          {input("rccm_number", "N° RCCM")}
          {input("statistical_number", "N° statistique")}
        </div>
      </Card>

      <Card title="Coordonnées">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">{input("address", "Adresse", { autoComplete: "street-address" })}</div>
          {input("city", "Ville")}
          {select("province_code", "Province", refs.provinces)}
          {input("phone", "Téléphone", { type: "tel", inputMode: "tel" })}
          {input("email", "E-mail", { type: "email", inputMode: "email" })}
          {input("whatsapp", "WhatsApp", { type: "tel", inputMode: "tel", hint: "À remplir seulement s'il diffère du téléphone." })}
          {input("website", "Site web")}
          <Field id="mailing_opt_out" label="E-mails groupés de la Chambre">
            {(a11y) => (
              <select {...a11y} name="mailing_opt_out" defaultValue={String(values.mailing_opt_out ?? false)} className={selectClasses}>
                <option value="false">Accepte de les recevoir</option>
                <option value="true">Ne souhaite plus en recevoir</option>
              </select>
            )}
          </Field>
        </div>
      </Card>

      <Card title="Représentant et responsable">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">{input("legal_representative", "Mandataire (représentant légal)")}</div>
          {select("representative_gender", "Genre du mandataire", [
            { code: "F", label: "Femme" },
            { code: "M", label: "Homme" },
          ])}
          {input("nationality", "Nationalité")}
          {input("manager_name", "Responsable à contacter")}
          {input("manager_phone", "Téléphone du responsable", { type: "tel", inputMode: "tel" })}
          {input("manager_email", "E-mail du responsable", { type: "email", inputMode: "email" })}
        </div>
      </Card>

      <Card title="Effectifs, chiffre d'affaires et filiales">
        <div className="grid gap-4 md:grid-cols-2">
          {input("employees_men", "Employés hommes", { inputMode: "numeric" })}
          {input("employees_women", "Employées femmes", { inputMode: "numeric" })}
          {input("revenue_national", "Chiffre d'affaires national (FCFA)", { inputMode: "numeric" })}
          {input("revenue_international", "Chiffre d'affaires international (FCFA)", { inputMode: "numeric" })}
          {input("branch_international", "Entreprise mère ou filiale internationale")}
          {input("branch_regional", "Entreprise mère ou filiale régionale")}
        </div>
      </Card>

      <Card title="Observations">
        <Field id="notes" label="Observations" error={errors.notes}>
          {(a11y) => <textarea {...a11y} name="notes" rows={4} defaultValue={values.notes ?? ""} className={textareaClasses} />}
        </Field>
      </Card>

      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t border-line bg-panel/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Link href={cancelHref} className={buttonClasses({ variant: "ghost" })}>
          Annuler
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Créer la fiche"}
        </Button>
      </div>
    </form>
  );
}

// La catégorie dépend de la section : changer de section vide la catégorie.
function CategoryFields({ refs, sector: initialSector, category: initialCategory, error }) {
  const [sector, setSector] = useState(initialSector);
  const [category, setCategory] = useState(initialCategory);
  return (
    <>
      <Field id="sector_code" label="Section">
        {(a11y) => (
          <select {...a11y} name="sector_code" value={sector} onChange={(e) => { setSector(e.target.value); setCategory(""); }} className={selectClasses}>
            <option value="">Non renseignée</option>
            {refs.sectors.map((s) => (
              <option key={s.code} value={s.code}>{s.label}</option>
            ))}
          </select>
        )}
      </Field>
      <Field id="category_code" label="Catégorie" error={error}>
        {(a11y) => (
          <select {...a11y} name="category_code" value={category} onChange={(e) => setCategory(e.target.value)} className={selectClasses}>
            <option value="">{sector ? "Non renseignée" : "Choisir d'abord la section"}</option>
            {refs.categories.filter((c) => c.sector_code === sector).map((c) => (
              <option key={c.code} value={c.code}>{c.number}. {c.label}</option>
            ))}
          </select>
        )}
      </Field>
    </>
  );
}

// Raison sociale : signale pendant la saisie les fiches au nom proche (évite les doublons).
function NameField({ defaultValue, error, excludeId }) {
  const [similar, setSimilar] = useState([]);
  const timer = useRef(null);
  const last = useRef("");

  useEffect(() => () => clearTimeout(timer.current), []);

  function onChange(e) {
    const value = e.target.value;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      last.current = value;
      const found = await checkSimilarCompanies(value, excludeId ?? null);
      if (last.current === value) setSimilar(found);
    }, 400);
  }

  return (
    <div className="space-y-2">
      <Field id="legal_name" label="Raison sociale *" error={error}>
        {(a11y) => (
          <input {...a11y} name="legal_name" defaultValue={defaultValue} onChange={onChange} required autoComplete="off" className={inputClasses} />
        )}
      </Field>
      {similar.length > 0 && (
        <div className="rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-sm" role="status">
          <p className="font-medium text-warning">Fiches au nom proche déjà enregistrées. Vérifiez qu&apos;il ne s&apos;agit pas de la même entreprise.</p>
          <ul className="mt-2 space-y-1">
            {similar.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 text-ink">
                <Link href={`/entreprises/${c.id}`} target="_blank" className="font-medium underline underline-offset-2 hover:text-brand-700">
                  {c.legal_name}
                </Link>
                <span className="text-muted tabular-nums">{c.consular_number}</span>
                {c.city && <span className="text-muted">{c.city}</span>}
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
