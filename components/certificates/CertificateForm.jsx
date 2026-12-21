"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CompanyPicker } from "@/components/documents/MetadataFields";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { depositDocument } from "@/lib/documents/deposit";
import { ACCEPT_ATTRIBUTE, formatSize } from "@/lib/documents/formats";
import { abandonDraft, attachCertificatePiece } from "@/lib/services/documents";
import { GOODS_MAX, TRANSPORT_MODES } from "@/lib/validation/certificates";

// Demande de certificat d'origine : la demande signée de l'entreprise, ses pièces et ce que
// le certificat doit porter. L'entreprise choisie remplit l'exportateur ; le classement (310),
// le service (Formalités) et le type sont déduits. Le numéro CO n'est attribué qu'à la
// signature de la Direction générale.

const EMPTY_LINE = { description: "", hs_code: "", quantity: "", unit: "", gross_weight: "", marks: "" };
const STEPS = { sending: "Envoi de la demande…", pieces: "Envoi des pièces…", checking: "Contrôle et enregistrement…" };

function GoodsLines({ lines, setLines, error }) {
  const update = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <fieldset className="sm:col-span-2">
      <legend className="text-sm font-medium text-ink">Marchandises *</legend>
      <p className="mt-0.5 text-xs text-muted">Une ligne par marchandise, telle qu&apos;elle figurera sur le certificat.</p>
      <div className="mt-2 space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="rounded-lg border border-line bg-surface/50 p-3">
            <div className="flex items-start gap-2">
              <span className="mt-2.5 w-5 shrink-0 text-xs tabular-nums text-muted">{i + 1}.</span>
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-6">
                <input
                  aria-label={`Désignation de la marchandise ${i + 1}`}
                  placeholder="Désignation (ex. bois d'okoumé débité)"
                  value={l.description}
                  maxLength={500}
                  onChange={(e) => update(i, "description", e.target.value)}
                  className={`${inputClasses} sm:col-span-6`}
                />
                <input aria-label="Code SH" title="Code du Système harmonisé, 4 à 10 chiffres" placeholder="Code SH" value={l.hs_code} maxLength={13} onChange={(e) => update(i, "hs_code", e.target.value)} className={`${inputClasses} sm:col-span-2`} />
                <input aria-label="Quantité" placeholder="Quantité" inputMode="decimal" value={l.quantity} maxLength={16} onChange={(e) => update(i, "quantity", e.target.value)} className={inputClasses} />
                <input aria-label="Unité" placeholder="Unité" value={l.unit} maxLength={20} onChange={(e) => update(i, "unit", e.target.value)} className={inputClasses} />
                <input aria-label="Poids brut en kg" placeholder="Poids brut (kg)" inputMode="decimal" value={l.gross_weight} maxLength={16} onChange={(e) => update(i, "gross_weight", e.target.value)} className={`${inputClasses} sm:col-span-2`} />
                <input aria-label="Marques et numéros des colis" placeholder="Marques et numéros des colis" value={l.marks} maxLength={200} onChange={(e) => update(i, "marks", e.target.value)} className={`${inputClasses} sm:col-span-6`} />
              </div>
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                  className="mt-1.5 rounded p-1.5 text-muted hover:bg-panel hover:text-danger"
                  title={`Retirer la ligne ${i + 1}`}
                  aria-label={`Retirer la ligne ${i + 1}`}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {error && <p className="mt-1.5 text-sm text-danger">{error}</p>}
      {lines.length < GOODS_MAX && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLines([...lines, { ...EMPTY_LINE }])}>
          <Icon name="plus" className="h-4 w-4" />
          Ajouter une marchandise
        </Button>
      )}
    </fieldset>
  );
}

function Pieces({ pieces, setPieces, kinds, disabled }) {
  const inputRef = useRef(null);
  const guess = (name) => {
    const n = name.toLowerCase();
    if (/factur|invoice/.test(n)) return "facture";
    if (/colis|packing/.test(n)) return "colisage";
    if (/connaissement|lading|lta|awb|transport|bl[-_ ]/.test(n)) return "transport";
    return kinds.some((k) => k.code === "autre") ? "autre" : (kinds[0]?.code ?? "");
  };
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">Pièces jointes</p>
          <p className="text-xs text-muted">Facture, liste de colisage, document de transport…</p>
        </div>
        <Button variant="secondary" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
          <Icon name="plus" className="h-4 w-4" />
          Ajouter
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const added = Array.from(e.target.files ?? []).map((file) => ({ file, kind: guess(file.name) }));
            setPieces([...pieces, ...added].slice(0, 20));
            e.target.value = "";
          }}
        />
      </div>
      {pieces.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {pieces.map((p, i) => (
            <li key={`${p.file.name}-${i}`} className="py-2.5">
              <div className="flex items-center gap-2">
                <Icon name="documents" className="h-4 w-4 shrink-0 text-muted" />
                <p className="min-w-0 flex-1 truncate text-sm text-ink" title={p.file.name}>
                  {p.file.name}
                </p>
                <span className="shrink-0 text-xs tabular-nums text-muted">{formatSize(p.file.size)}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setPieces(pieces.filter((_, j) => j !== i))}
                  className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                  title={`Retirer ${p.file.name}`}
                  aria-label={`Retirer ${p.file.name}`}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </div>
              <select
                aria-label={`Nature de la pièce ${p.file.name}`}
                value={p.kind}
                disabled={disabled}
                onChange={(e) => setPieces(pieces.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}
                className={`${selectClasses} mt-1.5`}
              >
                {kinds.map((k) => (
                  <option key={k.code} value={k.code}>
                    {k.label}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CertificateForm({ ids, kinds, levels, today, company: initialCompany }) {
  const router = useRouter();
  const formRef = useRef(null);
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [company, setCompany] = useState(initialCompany ?? null);
  const [exporter, setExporter] = useState(initialCompany?.label ?? "");
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [pieces, setPieces] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [step, setStep] = useState(null);
  const running = Boolean(step);

  function pickCompany(c) {
    setCompany(c);
    // L'exportateur suit l'entreprise tant que l'agent ne l'a pas écrit lui-même.
    if (!exporter || exporter === company?.label) setExporter(c?.label ?? "");
  }

  async function submit(event) {
    event.preventDefault();
    if (running) return;
    if (!file) {
      setMessage("Ajoutez la demande signée de l'entreprise.");
      return;
    }
    setErrors({});
    setMessage(null);
    const f = Object.fromEntries(new FormData(formRef.current));
    const destination = String(f.destination_country ?? "").trim();
    const meta = {
      title: `Certificat d'origine${company ? `, ${company.label}` : ""}${destination ? ` vers ${destination}` : ""}`.slice(0, 300),
      subject: "",
      description: "",
      category_id: ids.categoryId,
      type_id: ids.typeId,
      department_id: ids.departmentId,
      confidentiality_rank: f.confidentiality_rank,
      document_date: f.document_date,
      sender_label: company?.label ?? "",
      recipient_label: "CCAIMAG",
      company_id: company?.id ?? "",
      keywords: "",
    };
    const request = { kind: "certificate", ...f, company_id: company?.id ?? "", exporter_name: exporter, goods: lines };

    setStep("sending");
    const main = await depositDocument(meta, file, request, { finish: false });
    if (main.errors) {
      const e = { ...main.errors };
      if (e.company_id) e.company_search = e.company_id;
      setErrors(e);
      setMessage("Vérifiez les champs signalés.");
      setStep(null);
      return;
    }
    if (main.message) {
      setMessage(main.message);
      setStep(null);
      return;
    }

    // Les pièces se rattachent tant que la demande est encore un brouillon.
    if (pieces.length) setStep("pieces");
    const failed = [];
    for (const p of pieces) {
      const piece = await depositDocument(
        {
          ...meta,
          title: `${kinds.find((k) => k.code === p.kind)?.label ?? "Pièce"} : ${p.file.name}`.slice(0, 300),
          type_id: ids.pieceTypeId,
        },
        p.file,
      );
      const attached = piece.documentId ? await attachCertificatePiece(main.documentId, piece.documentId, p.kind) : piece;
      if (attached.message || attached.errors) failed.push(p.file.name);
    }
    if (failed.length) {
      await abandonDraft(main.documentId);
      setMessage(`Pièce refusée : ${failed.join(", ")}. La demande n'a pas été enregistrée ; retirez ou remplacez la pièce et réessayez.`);
      setStep(null);
      return;
    }

    setStep("checking");
    const done = await main.finish();
    if (done.message) {
      setMessage(done.message);
      setStep(null);
      return;
    }
    router.push(`/documents/${done.documentId}?enregistre=certificat`);
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)] lg:items-start" noValidate>
      <section className="space-y-3 lg:sticky lg:top-20">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.[0]) setFile(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            dragging ? "border-brand-500 bg-brand-50" : "border-line bg-surface/60"
          }`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-panel text-brand-600 shadow-[var(--shadow-pill)]">
            <Icon name="certificate" className="h-5 w-5" />
          </span>
          {file ? (
            <>
              <p className="mt-3 max-w-full truncate text-[15px] font-medium text-ink">{file.name}</p>
              <p className="mt-1 text-sm text-muted">{formatSize(file.size)}</p>
            </>
          ) : (
            <>
              <p className="mt-3 text-[15px] font-medium text-ink">Déposez la demande signée</p>
              <p className="mt-1 text-sm text-muted">La lettre ou le formulaire de l&apos;entreprise, numérisé.</p>
            </>
          )}
          <Button variant="secondary" className="mt-4" onClick={() => inputRef.current?.click()} disabled={running}>
            {file ? "Changer de fichier" : "Choisir le fichier"}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              if (e.target.files?.[0]) setFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </div>
        <Pieces pieces={pieces} setPieces={setPieces} kinds={kinds} disabled={running} />
        <p className="text-xs text-muted">
          À l&apos;enregistrement, la demande part en instruction au service des formalités. Le numéro de certificat est attribué à la signature de la Direction générale.
        </p>
      </section>

      <section className="rounded-xl border border-line bg-panel p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <CompanyPicker
              initial={initialCompany}
              required
              disabled={running}
              error={errors.company_search}
              onChange={pickCompany}
              label="Entreprise demandeuse"
              hint="L'entreprise qui demande le certificat : nom ou numéro consulaire."
            />
            {company?.status && company.status !== "active" && (
              <p className="mt-1.5 text-sm text-warning">Cette entreprise n&apos;est pas active au répertoire : à vérifier pendant l&apos;instruction.</p>
            )}
          </div>

          <Field id="exporter_name" label="Exportateur *" error={errors.exporter_name} hint="Repris de l'entreprise, modifiable.">
            {(a) => <input {...a} name="exporter_name" value={exporter} onChange={(e) => setExporter(e.target.value)} maxLength={300} className={inputClasses} />}
          </Field>
          <Field id="exporter_address" label="Adresse de l'exportateur" error={errors.exporter_address}>
            {(a) => <input {...a} name="exporter_address" maxLength={500} className={inputClasses} />}
          </Field>
          <Field id="consignee_name" label="Destinataire des marchandises *" error={errors.consignee_name}>
            {(a) => <input {...a} name="consignee_name" maxLength={300} className={inputClasses} />}
          </Field>
          <Field id="consignee_address" label="Adresse du destinataire" error={errors.consignee_address}>
            {(a) => <input {...a} name="consignee_address" maxLength={500} className={inputClasses} />}
          </Field>
          <Field id="origin_country" label="Pays d'origine *" error={errors.origin_country}>
            {(a) => <input {...a} name="origin_country" defaultValue="Gabon" maxLength={100} className={inputClasses} />}
          </Field>
          <Field id="destination_country" label="Pays de destination *" error={errors.destination_country}>
            {(a) => <input {...a} name="destination_country" maxLength={100} className={inputClasses} />}
          </Field>
          <Field id="transport_mode" label="Transport" error={errors.transport_mode}>
            {(a) => (
              <select {...a} name="transport_mode" defaultValue="" className={selectClasses}>
                <option value="">Non précisé</option>
                {Object.entries(TRANSPORT_MODES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id="transport_details" label="Navire, vol ou véhicule" error={errors.transport_details}>
            {(a) => <input {...a} name="transport_details" maxLength={300} className={inputClasses} placeholder="Ex. MV Ogooué, port d'Owendo" />}
          </Field>
          <Field id="invoice_reference" label="Facture n°" error={errors.invoice_reference}>
            {(a) => <input {...a} name="invoice_reference" maxLength={100} className={inputClasses} />}
          </Field>
          <Field id="invoice_date" label="Date de la facture" error={errors.invoice_date}>
            {(a) => <input {...a} type="date" name="invoice_date" max={today} className={inputClasses} />}
          </Field>

          <GoodsLines lines={lines} setLines={setLines} error={errors.goods} />

          <Field id="document_date" label="Date de la demande *" error={errors.document_date}>
            {(a) => <input {...a} type="date" name="document_date" defaultValue={today} max={today} className={inputClasses} />}
          </Field>
          <Field id="confidentiality_rank" label="Confidentialité" error={errors.confidentiality_rank}>
            {(a) => (
              <select {...a} name="confidentiality_rank" defaultValue={1} className={selectClasses}>
                {levels.map((l) => (
                  <option key={l.rank} value={l.rank}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="sm:col-span-2">
            <Field id="remarks" label="Observations" error={errors.remarks} hint="Mentions particulières à porter ou à vérifier.">
              {(a) => <textarea {...a} name="remarks" maxLength={2000} rows={2} className={textareaClasses} />}
            </Field>
          </div>
        </div>

        {message && (
          <div className="mt-5">
            <Alert tone="danger">{message}</Alert>
          </div>
        )}
        <div className="mt-6 flex items-center justify-end gap-3 border-t border-line pt-5">
          {step && <span className="text-sm text-muted">{STEPS[step]}</span>}
          <Button type="submit" disabled={running}>
            {running ? "Enregistrement…" : "Enregistrer la demande"}
          </Button>
        </div>
      </section>
    </form>
  );
}
