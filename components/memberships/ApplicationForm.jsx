"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, inputClasses, selectClasses } from "@/components/ui/Field";
import { StatusBadge } from "@/components/companies/StatusBadge";
import {
  BRANCHES, BRANCH_FIELDS, ENTITY_TYPES, feeAmount, feeForLegalForm, KINDS, missingPieces, PAYMENT_METHODS, PIECES, REGIMES, REVENUE_BRACKETS,
} from "@/lib/memberships/form";
import { sendScan } from "@/lib/memberships/scans";
import { checkSimilarCompanies } from "@/lib/services/companies";
import { detachScan, saveApplication } from "@/lib/services/memberships";
import { formatAmount } from "@/lib/utils/format";
import { PiecesField, sortScans } from "./PiecesField";

const grid = "grid gap-4 md:grid-cols-2 xl:grid-cols-3";

/** Next garde une page quittée telle quelle : après un enregistrement, la suivante doit repartir
 *  d'un formulaire vide. Une saisie quittée sans l'enregistrer, elle, est conservée. */
export function ApplicationForm(props) {
  const [round, setRound] = useState(0);
  const saved = useRef(false);
  useLayoutEffect(() => {
    if (!saved.current) return;
    saved.current = false;
    setRound((n) => n + 1);
  }, []);
  return <Form key={round} {...props} saved={saved} />;
}

// Le formulaire papier, dans le même ordre : l'agent recopie de haut en bas.
function Form({ saved, id: initialId, initial, company, refs, fees, today, files = [], canScan }) {
  const [id, setId] = useState(initialId);
  const [data, setData] = useState(initial);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [scans, setScans] = useState([]); // choisis, envoyés à l'enregistrement
  const [scanErrors, setScanErrors] = useState({});
  const [progress, setProgress] = useState(null);
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const top = useRef(null);
  const form = data.form;

  // Quitter la page avec une saisie non enregistrée : le navigateur demande confirmation.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update(changes) {
    setDirty(true);
    setData((d) => ({ ...d, ...changes }));
  }
  function updateForm(changes) {
    setDirty(true);
    setData((d) => ({ ...d, form: { ...d.form, ...changes } }));
  }
  function clearError(key) {
    if (errors[key]) setErrors(({ [key]: _gone, ...rest }) => rest);
  }

  const amount = feeAmount(fees, data.fee_code, data.fee_regime);
  const categories = useMemo(() => refs.categories.filter((c) => c.sector_code === form.sector_code), [refs.categories, form.sector_code]);
  const missing = missingPieces(data.entity_type, data.pieces);

  function addScans(piece, list) {
    const { accepted, message } = sortScans(list);
    setScanErrors((e) => ({ ...e, [piece]: message }));
    if (!accepted.length) return;
    setScans((s) => [...s, ...accepted.map((file) => ({ key: crypto.randomUUID(), piece, file }))]);
    // Un scan joint vaut pièce remise.
    if (piece !== "formulaire" && !data.pieces.includes(piece)) update({ pieces: [...data.pieces, piece] });
    else setDirty(true);
  }

  // Le dossier est enregistré : les scans le rejoignent un par un, puis on l'ouvre.
  async function sendScans(savedId, register) {
    let failed = 0;
    for (const [i, scan] of scans.entries()) {
      setProgress(`Envoi des scans ${i + 1} sur ${scans.length}…`);
      const sent = await sendScan(savedId, scan.piece, scan.file);
      if (!sent.ok) failed += 1;
    }
    setScans([]);
    setDirty(false);
    router.push(`/adhesions/${savedId}?enregistre=${register ? "adhesion" : "brouillon"}${failed ? `&scans=${failed}` : ""}`);
    router.refresh();
  }

  function submit(register) {
    setNotice(null);
    startTransition(async () => {
      saved.current = true;
      const result = await saveApplication(id, data, { register, stay: scans.length > 0 });
      if (!result) return; // redirection en cours
      if (result.saved) return sendScans(result.saved, register);
      saved.current = false;
      if (result.id && !id) {
        setId(result.id);
        window.history.replaceState(null, "", `/adhesions/${result.id}`);
      }
      setErrors(result.errors ?? {});
      setNotice(result.message ? result : null);
      const first = Object.keys(result.errors ?? {})[0];
      const el = first && document.getElementById(first);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
      } else top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  const field = (key, label, { type = "text", hint, required, wide, ...rest } = {}) => (
    <div className={wide ? "md:col-span-2 xl:col-span-3" : ""}>
      <Field id={`form.${key}`} label={required ? `${label} *` : label} error={errors[`form.${key}`]} hint={hint}>
        {(a11y) => (
          <input
            {...a11y}
            {...rest}
            type={type}
            max={type === "date" ? today : undefined}
            value={form[key]}
            autoComplete="off"
            onChange={(e) => {
              clearError(`form.${key}`);
              updateForm({ [key]: e.target.value });
            }}
            className={inputClasses}
          />
        )}
      </Field>
    </div>
  );
  const number = (key, label, options) => field(key, label, { inputMode: "numeric", ...options });

  const select = (key, label, options, { required, placeholder = "Non renseigné", onChange, disabled } = {}) => (
    <Field id={`form.${key}`} label={required ? `${label} *` : label} error={errors[`form.${key}`]}>
      {(a11y) => (
        <select
          {...a11y}
          value={form[key]}
          disabled={disabled}
          onChange={(e) => {
            clearError(`form.${key}`);
            if (onChange) onChange(e.target.value);
            else updateForm({ [key]: e.target.value });
          }}
          className={selectClasses}
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.code} value={o.code}>
              {o.number ? `${o.number}. ${o.label}` : o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  const choices = (name, legend, options, value, onChange, error) => (
    <fieldset id={name} tabIndex={-1} className="outline-none">
      <legend className="mb-1.5 text-sm font-medium text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([code, label]) => (
          <label
            key={code}
            className={`flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 ${
              value === code ? "border-brand-500 bg-brand-50 font-medium text-brand-800" : "border-line bg-panel text-ink hover:bg-surface"
            }`}
          >
            <input type="radio" name={name} value={code} checked={value === code} onChange={() => onChange(code)} className="sr-only" />
            {value === code && <Icon name="check" className="h-4 w-4" />}
            {label}
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </fieldset>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(true);
      }}
      className="space-y-6"
      noValidate
    >
      <div ref={top} className="scroll-mt-24 empty:hidden">
        {notice && (
          <Alert tone="danger">
            {notice.message}{" "}
            {notice.open && (
              <Link href={`/adhesions/${notice.open.id}`} className="font-medium underline underline-offset-2">
                Ouvrir le dossier {notice.open.reference}
              </Link>
            )}
          </Alert>
        )}
        {!notice && Object.keys(errors).length > 0 && <Alert tone="danger">Certains champs sont à corriger. Ils sont signalés ci-dessous.</Alert>}
      </div>

      <Card>
        <div className="grid gap-5 pt-5 lg:grid-cols-[1fr_auto_auto]">
          {company ? (
            <div>
              <p className="text-sm font-medium text-ink">{KINDS[data.kind]}</p>
              <p className="mt-1.5 text-sm text-muted">
                <Link href={`/entreprises/${company.id}`} target="_blank" className="font-medium text-ink underline underline-offset-2 hover:text-brand-700">
                  {company.legal_name}
                </Link>{" "}
                <span className="tabular-nums">{company.consular_number}</span>
              </p>
            </div>
          ) : (
            <NameField
              value={form.legal_name}
              error={errors["form.legal_name"]}
              onChange={(v) => {
                clearError("form.legal_name");
                updateForm({ legal_name: v });
              }}
            />
          )}
          {choices("entity_type", "Type", ENTITY_TYPES, data.entity_type, (v) => {
            const coop = v === "cooperative" ? feeForLegalForm(fees, "COOP") : null;
            setErrors({});
            setDirty(true);
            setScans((s) => s.filter((x) => x.piece === "formulaire" || PIECES[v].some(([code]) => code === x.piece)));
            setData((d) => ({
              ...d,
              entity_type: v,
              pieces: d.pieces.filter((p) => PIECES[v].some(([code]) => code === p)),
              fee_code: coop?.code ?? (d.form.legal_form_code === "COOP" ? "" : d.fee_code),
              form: { ...d.form, legal_form_code: coop ? "COOP" : d.form.legal_form_code === "COOP" ? "" : d.form.legal_form_code },
            }));
          })}
          <Field id="year" label="Année" error={errors.year}>
            {(a11y) => (
              <input
                {...a11y}
                type="number"
                min="1950"
                max="2200"
                value={data.year}
                onChange={(e) => update({ year: e.target.value })}
                className={`${inputClasses} lg:w-28`}
              />
            )}
          </Field>
        </div>
      </Card>

      <Card title="1. Informations générales">
        <div className={grid}>
          {company && field("legal_name", "Raison sociale", { required: true, wide: true })}
          {field("trade_name", "Sigle")}
          {select("legal_form_code", "Statut juridique", refs.legalForms, {
            onChange: (v) => {
              const fee = feeForLegalForm(fees, v);
              setDirty(true);
              clearError("fee_code");
              setData((d) => ({ ...d, fee_code: fee?.code ?? "", form: { ...d.form, legal_form_code: v } }));
            },
          })}
          {field("founded_on", "Date de création", { type: "date" })}
          {select("sector_code", "Section", refs.sectors, {
            required: true,
            placeholder: "Choisir la section",
            onChange: (v) => updateForm({ sector_code: v, category_code: "" }),
          })}
          {select("category_code", "Catégorie", categories, {
            required: true,
            disabled: !form.sector_code,
            placeholder: form.sector_code ? "Choisir la catégorie" : "Choisir d'abord la section",
          })}
          {!company && field("consular_number", "N° d'identification consulaire", { hint: "Laissez vide pour en attribuer un." })}
        </div>
        <SubTitle>Adresse et contacts</SubTitle>
        <div className={grid}>
          {field("address", "Adresse", { wide: true })}
          {field("city", "Ville")}
          {select("province_code", "Province", refs.provinces)}
          {field("postal_code", "Code postal")}
          {field("phone", "Téléphone", { type: "tel" })}
          {field("whatsapp", "WhatsApp", { type: "tel" })}
          {field("fax", "Fax", { type: "tel" })}
          {field("email", "E-mail", { type: "email" })}
          {field("website", "Site web")}
        </div>
        <SubTitle>Numéros officiels</SubTitle>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {field("cnss_number", "N° CNSS")}
          {field("cnss_date", "Délivré le", { type: "date" })}
          {field("rccm_number", "N° RCCM")}
          {field("rccm_date", "Délivré le", { type: "date" })}
          {field("tax_id", "N° NIF")}
          {field("tax_id_date", "Délivré le", { type: "date" })}
          {field("statistical_number", "N° statistique")}
        </div>
        <SubTitle>Capital et chiffre d&apos;affaires de l&apos;année passée (FCFA)</SubTitle>
        <div className={grid}>
          {number("capital", "Capital social")}
          {field("capital_split", "Répartition du capital (%)")}
          {select("revenue_bracket", "Tranche de chiffre d'affaires", Object.entries(REVENUE_BRACKETS).map(([code, label]) => ({ code, label })))}
          {number("revenue_local", "Local")}
          {number("revenue_national", "National")}
          {number("revenue_international", "Export")}
        </div>
      </Card>

      <Card title="2. Mandataire et contacts">
        <div className={grid}>
          {field("legal_representative", "Nom du mandataire")}
          {select("representative_gender", "Genre", [{ code: "F", label: "Femme" }, { code: "M", label: "Homme" }])}
          {field("nationality", "Nationalité")}
        </div>
        <div className="mt-6 space-y-5">
          {form.contacts.map((contact, i) => (
            <fieldset key={contact.role}>
              <legend className="mb-2 text-sm font-medium text-ink">{contact.role}</legend>
              <div className="grid gap-3 md:grid-cols-3">
                {[
                  ["full_name", "Nom", "text"],
                  ["phone", "Téléphone", "tel"],
                  ["email", "E-mail", "email"],
                ].map(([key, label, type]) => {
                  const path = `form.contacts.${i}.${key}`;
                  return (
                    <div key={key}>
                      <input
                        id={path}
                        type={type}
                        value={contact[key]}
                        placeholder={label}
                        aria-label={`${label}, ${contact.role}`}
                        aria-invalid={errors[path] ? true : undefined}
                        autoComplete="off"
                        onChange={(e) => {
                          clearError(path);
                          updateForm({ contacts: form.contacts.map((c, j) => (j === i ? { ...c, [key]: e.target.value } : c)) });
                        }}
                        className={inputClasses}
                      />
                      {errors[path] && <p className="mt-1.5 text-xs text-danger">{errors[path]}</p>}
                    </div>
                  );
                })}
              </div>
              {i === 0 && form.legal_representative && !contact.full_name && (
                <button
                  type="button"
                  onClick={() =>
                    updateForm({
                      contacts: form.contacts.map((c, j) => (j === 0 ? { ...c, full_name: form.legal_representative, phone: c.phone || form.phone, email: c.email || form.email } : c)),
                    })
                  }
                  className="mt-2 text-sm text-brand-700 hover:underline"
                >
                  Reprendre le mandataire
                </button>
              )}
            </fieldset>
          ))}
        </div>
      </Card>

      <Card title="3. Filiales" description="Seulement si l'entreprise en a.">
        <div className="space-y-5">
          {BRANCHES.map(([branch, title]) => (
            <fieldset key={branch}>
              <legend className="mb-2 text-sm font-medium text-ink">{title}</legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {BRANCH_FIELDS.map(([key, label]) => (
                  <input
                    key={key}
                    value={form.branches[branch][key]}
                    maxLength={60}
                    placeholder={label}
                    aria-label={`${label}, ${title}`}
                    autoComplete="off"
                    onChange={(e) => updateForm({ branches: { ...form.branches, [branch]: { ...form.branches[branch], [key]: e.target.value } } })}
                    className={inputClasses}
                  />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="4. Activités">
          <div className="space-y-4">
            {field("activity_label", "Activités principales", { maxLength: 300 })}
            {field("secondary_activities", "Activités secondaires", { maxLength: 500 })}
          </div>
        </Card>
        <Card title="5. Personnel">
          <div className="grid gap-4 sm:grid-cols-2">
            {number("employees_women", "Nationaux, femmes")}
            {number("employees_men", "Nationaux, hommes")}
            {number("foreign_ceeac", "Étrangers, CEEAC")}
            {number("foreign_other", "Étrangers, autres")}
            {Number(form.foreign_other) > 0 && <div className="sm:col-span-2">{field("foreign_other_detail", "Autres nationalités, à préciser")}</div>}
          </div>
        </Card>
      </div>

      <Card title="6. Pièces et paiement">
        <div className="grid gap-8 xl:grid-cols-2">
          <PiecesField
            entityType={data.entity_type}
            value={data.pieces}
            files={files}
            staged={scans}
            errors={scanErrors}
            onAdd={canScan ? addScans : undefined}
            onDrop={(key) => setScans((s) => s.filter((x) => x.key !== key))}
            onRemove={(f) =>
              startTransition(async () => {
                const done = await detachScan(id, f.id);
                setScanErrors((e) => ({ ...e, [f.piece]: done.message }));
              })
            }
            onToggle={(code) => update({ pieces: data.pieces.includes(code) ? data.pieces.filter((p) => p !== code) : [...data.pieces, code] })}
          />
          <div className="space-y-5">
            <Field id="fee_code" label="Tarif *" error={errors.fee_code}>
              {(a11y) => (
                <select
                  {...a11y}
                  value={data.fee_code}
                  onChange={(e) => {
                    clearError("fee_code");
                    update({ fee_code: e.target.value });
                  }}
                  className={selectClasses}
                >
                  <option value="">Choisir le tarif</option>
                  {fees.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {choices("fee_regime", "Barème appliqué *", REGIMES, data.fee_regime, (v) => {
              clearError("fee_regime");
              update({ fee_regime: v });
            }, errors.fee_regime)}
            <p className="flex items-baseline justify-between rounded-lg bg-surface px-4 py-3" aria-live="polite">
              <span className="text-sm text-muted">À payer pour {data.year}</span>
              <span className="text-xl font-semibold tabular-nums text-ink">{amount == null ? "…" : formatAmount(amount)}</span>
            </p>
            {choices("payment_method", "Mode de paiement", PAYMENT_METHODS, data.payment_method, (v) => {
              clearError("payment_method");
              update({ payment_method: v, paid_on: data.paid_on || today });
            }, errors.payment_method)}
            {data.payment_method && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="paid_on" label="Payé le" error={errors.paid_on} hint="Videz la date si le paiement est attendu.">
                  {(a11y) => <input {...a11y} type="date" max={today} value={data.paid_on} onChange={(e) => update({ paid_on: e.target.value })} className={inputClasses} />}
                </Field>
                <Field id="receipt_reference" label="N° de reçu ou de transaction" error={errors.receipt_reference}>
                  {(a11y) => <input {...a11y} value={data.receipt_reference} autoComplete="off" onChange={(e) => update({ receipt_reference: e.target.value })} className={inputClasses} />}
                </Field>
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card title="Attentes et signature">
        <div className={grid}>
          {field("expectation_1", "Première attente")}
          {field("expectation_2", "Deuxième attente")}
          {field("expectation_3", "Troisième attente")}
          <Field id="signed_on" label="Formulaire signé le" error={errors.signed_on}>
            {(a11y) => <input {...a11y} type="date" max={today} value={data.signed_on} onChange={(e) => update({ signed_on: e.target.value })} className={inputClasses} />}
          </Field>
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-line bg-panel/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <p className="mr-auto text-sm text-muted">{missing.length > 0 ? `Pièces à recevoir : ${missing.length}` : "Pièces complètes"}</p>
        <Link href="/adhesions" className={buttonClasses({ variant: "ghost" })}>
          Fermer
        </Link>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Button variant="secondary" className="px-3 sm:px-4" onClick={() => submit(false)} disabled={pending || !form.legal_name.trim()} title="Garder la saisie et la terminer plus tard">
            Mettre en attente
          </Button>
          <Button type="submit" className="px-3 sm:px-4" disabled={pending}>
            {pending ? (progress ?? "Enregistrement…") : (
              <>
                Enregistrer<span className="hidden sm:inline">&nbsp;l&apos;adhésion</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}

function SubTitle({ children }) {
  return <h3 className="mb-3 mt-7 text-sm font-medium text-muted">{children}</h3>;
}

// Nom de l'entreprise : cherche pendant la saisie si elle est déjà dans la base.
function NameField({ value, error, onChange }) {
  const [similar, setSimilar] = useState([]);
  const timer = useRef(null);
  const last = useRef("");
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="space-y-2">
      <Field id="form.legal_name" label="Nom de l'entreprise *" error={error}>
        {(a11y) => (
          <input
            {...a11y}
            value={value}
            autoFocus
            autoComplete="off"
            onChange={(e) => {
              const v = e.target.value;
              onChange(v);
              last.current = v;
              clearTimeout(timer.current);
              timer.current = setTimeout(async () => {
                const found = await checkSimilarCompanies(v);
                if (last.current === v) setSimilar(found);
              }, 350);
            }}
            className={inputClasses}
          />
        )}
      </Field>
      {similar.length > 0 && (
        <div className="rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-sm" role="status">
          <p className="font-medium text-warning">Déjà dans la base ? Choisissez-la pour faire une réinscription.</p>
          <ul className="mt-2 space-y-2">
            {similar.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink">
                <Link href={`/adhesions/nouvelle?entreprise=${c.id}`} className="font-medium underline underline-offset-2 hover:text-brand-700">
                  {c.legal_name}
                </Link>
                <span className="tabular-nums text-muted">{c.consular_number}</span>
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
