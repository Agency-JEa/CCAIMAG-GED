"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, inputClasses, selectClasses, textareaClasses } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ACCEPT_ATTRIBUTE, formatSize } from "@/lib/documents/formats";
import { uploadReserved } from "@/lib/documents/upload";
import { abandonDraft, createDraft, finishUpload } from "@/lib/services/documents";
import { CHANNELS, PRIORITIES } from "@/lib/validation/mail";

// Enregistrement d'un courrier : un fichier (la lettre numérisée ou le projet de réponse),
// les informations du courrier, et c'est tout. Le type « courrier », le destinataire ou
// l'émetteur « CCAIMAG » sont déduits ; le numéro CE ou CS et le circuit démarrent quand
// le fichier est contrôlé.

const STEPS = { sending: "Envoi du fichier…", checking: "Contrôle du fichier…" };

function CategorySelect({ tree, value, onChange, error }) {
  return (
    <Field id="category_id" label="Classement *" error={error}>
      {(a) => (
        <select {...a} name="category_id" value={value} onChange={(e) => onChange(e.target.value)} className={selectClasses}>
          <option value="">Choisir…</option>
          {tree.map((root) => (
            <optgroup key={root.id} label={`${root.code} ${root.label}`}>
              <option value={root.id}>
                {root.code} {root.label}
              </option>
              {root.children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} {c.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </Field>
  );
}

export function MailForm({ kind, tree, typeId, levels, departments, defaults, today, reply }) {
  const router = useRouter();
  const formRef = useRef(null);
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [step, setStep] = useState(null);
  const [priority, setPriority] = useState(defaults.priority ?? "normal");
  const [categoryId, setCategoryId] = useState(defaults.category_id ?? "");
  const incoming = kind === "incoming";
  const running = Boolean(step);

  async function submit(event) {
    event.preventDefault();
    if (running) return;
    if (!file) {
      setMessage(incoming ? "Ajoutez la lettre numérisée." : "Ajoutez le projet de courrier.");
      return;
    }
    setErrors({});
    setMessage(null);
    const f = Object.fromEntries(new FormData(formRef.current));
    const correspondent = String(incoming ? f.sender_name : f.recipient_name).trim();
    const meta = {
      title: f.title,
      subject: "",
      description: f.description ?? "",
      category_id: categoryId,
      type_id: typeId,
      department_id: f.department_id,
      confidentiality_rank: f.confidentiality_rank,
      document_date: f.document_date,
      sender_label: incoming ? correspondent : "CCAIMAG",
      recipient_label: incoming ? "CCAIMAG" : correspondent,
      company_id: "",
      keywords: "",
    };
    const mail = incoming
      ? { kind, ...f, priority }
      : { kind, ...f, in_reply_to: reply?.id ?? "" };

    setStep("sending");
    const draft = await createDraft(meta, { name: file.name, size: file.size }, mail);
    if (draft.errors) {
      // Les champs du document se signalent sous les champs du courrier qui les alimentent.
      const e = { ...draft.errors };
      if (e.sender_label && incoming) e.sender_name ??= e.sender_label;
      if (e.recipient_label && !incoming) e.recipient_name ??= e.recipient_label;
      setErrors(e);
      setMessage("Vérifiez les champs signalés.");
      setStep(null);
      return;
    }
    if (!draft.documentId || draft.message) {
      if (draft.documentId) await abandonDraft(draft.documentId);
      setMessage(draft.message ?? "L'enregistrement a échoué.");
      setStep(null);
      return;
    }
    const sent = await uploadReserved(draft.path, file, draft.mime);
    if (!sent.ok) {
      await abandonDraft(draft.documentId);
      setMessage(sent.message);
      setStep(null);
      return;
    }
    setStep("checking");
    const done = await finishUpload(draft.versionId);
    if (done.message) {
      await abandonDraft(draft.documentId);
      setMessage(done.message);
      setStep(null);
      return;
    }
    router.push(`/documents/${done.documentId}?enregistre=courrier`);
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)] lg:items-start" noValidate>
      <section className="space-y-3 lg:sticky lg:top-20">
        {reply && (
          <div className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800">
            <p className="font-medium">En réponse à {reply.reference ?? reply.registration_number}</p>
            <p className="mt-0.5 truncate opacity-90">{reply.title}</p>
          </div>
        )}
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
          className={`flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand-500 bg-brand-50" : "border-line bg-surface/60"
          }`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-panel text-brand-600 shadow-[var(--shadow-pill)]">
            <Icon name={incoming ? "inbox" : "send"} className="h-5 w-5" />
          </span>
          {file ? (
            <>
              <p className="mt-3 max-w-full truncate text-[15px] font-medium text-ink">{file.name}</p>
              <p className="mt-1 text-sm text-muted">{formatSize(file.size)}</p>
            </>
          ) : (
            <>
              <p className="mt-3 text-[15px] font-medium text-ink">{incoming ? "Déposez la lettre numérisée" : "Déposez le projet de courrier"}</p>
              <p className="mt-1 text-sm text-muted">PDF de préférence, ou image, Word.</p>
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
        <p className="text-xs text-muted">
          {incoming
            ? "À l'enregistrement, le courrier reçoit son numéro CE et part à la Direction générale pour annotation."
            : "À l'enregistrement, le courrier reçoit son numéro CS et reste chez vous en rédaction jusqu'à ce que vous le soumettiez au visa."}
        </p>
      </section>

      <section className="rounded-xl border border-line bg-panel p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {incoming ? (
            <>
              <div className="sm:col-span-2">
                <Field id="sender_name" label="Expéditeur *" error={errors.sender_name}>
                  {(a) => <input {...a} name="sender_name" maxLength={300} autoFocus className={inputClasses} placeholder="Société, administration ou personne" />}
                </Field>
              </div>
              <Field id="sender_reference" label="Référence de la lettre" error={errors.sender_reference}>
                {(a) => <input {...a} name="sender_reference" maxLength={100} className={inputClasses} placeholder="Ex. DG/2026/145" />}
              </Field>
              <Field id="document_date" label="Date de la lettre *" error={errors.document_date}>
                {(a) => <input {...a} type="date" name="document_date" max={today} className={inputClasses} />}
              </Field>
            </>
          ) : (
            <>
              <div className="sm:col-span-2">
                <Field id="recipient_name" label="Destinataire *" error={errors.recipient_name}>
                  {(a) => (
                    <input {...a} name="recipient_name" maxLength={300} defaultValue={defaults.recipient_name ?? ""} autoFocus={!defaults.recipient_name} className={inputClasses} />
                  )}
                </Field>
              </div>
              <Field id="recipient_address" label="Adresse postale" error={errors.recipient_address}>
                {(a) => <input {...a} name="recipient_address" maxLength={500} className={inputClasses} />}
              </Field>
              <Field id="recipient_email" label="Adresse électronique" error={errors.recipient_email}>
                {(a) => <input {...a} type="email" name="recipient_email" maxLength={254} className={inputClasses} />}
              </Field>
            </>
          )}

          <div className="sm:col-span-2">
            <Field id="title" label="Objet *" error={errors.title}>
              {(a) => <input {...a} name="title" maxLength={300} defaultValue={defaults.title ?? ""} autoFocus={Boolean(defaults.recipient_name)} className={inputClasses} />}
            </Field>
          </div>

          {incoming ? (
            <>
              <Field id="received_on" label="Reçu le *" error={errors.received_on}>
                {(a) => <input {...a} type="date" name="received_on" defaultValue={today} max={today} className={inputClasses} />}
              </Field>
              <Field id="channel" label="Mode de réception" error={errors.channel}>
                {(a) => (
                  <select {...a} name="channel" defaultValue="post" className={selectClasses}>
                    {Object.entries(CHANNELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">Priorité</p>
                <SegmentedControl
                  label="Priorité"
                  value={priority}
                  onChange={setPriority}
                  options={Object.entries(PRIORITIES).map(([value, label]) => ({ value, label, hint: value === "urgent" ? "Signalé en tête des boîtes de tâches" : "Traitement dans les délais habituels" }))}
                />
              </div>
              <Field id="response_due_on" label="Réponse attendue avant" error={errors.response_due_on} hint="Raccourcit l'échéance du traitement.">
                {(a) => <input {...a} type="date" name="response_due_on" min={today} className={inputClasses} />}
              </Field>
            </>
          ) : (
            <Field id="document_date" label="Date du courrier *" error={errors.document_date}>
              {(a) => <input {...a} type="date" name="document_date" defaultValue={today} max={today} className={inputClasses} />}
            </Field>
          )}

          <CategorySelect tree={tree} value={categoryId} onChange={setCategoryId} error={errors.category_id} />

          <Field
            id="department_id"
            label={incoming ? "Service concerné *" : "Service émetteur *"}
            error={errors.department_id}
            hint={incoming ? "La Direction générale confirme ou réaffecte." : undefined}
          >
            {(a) => (
              <select {...a} name="department_id" defaultValue={defaults.department_id ?? ""} className={selectClasses}>
                <option value="">Choisir…</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field id="confidentiality_rank" label="Confidentialité" error={errors.confidentiality_rank}>
            {(a) => (
              <select {...a} name="confidentiality_rank" defaultValue={defaults.confidentiality_rank ?? 1} className={selectClasses}>
                {levels.map((l) => (
                  <option key={l.rank} value={l.rank}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <div className="sm:col-span-2">
            <Field id="description" label="Note interne" error={errors.description}>
              {(a) => <textarea {...a} name="description" maxLength={5000} rows={2} className={textareaClasses} />}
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
            {running ? "Enregistrement…" : incoming ? "Enregistrer le courrier" : "Enregistrer et commencer la rédaction"}
          </Button>
        </div>
      </section>
    </form>
  );
}
