"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/layout/Icon";
import { MetadataFields } from "@/components/documents/MetadataFields";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { inputClasses } from "@/components/ui/Field";
import { ACCEPT_ATTRIBUTE, formatSize } from "@/lib/documents/formats";
import { sha256Hex, uploadReserved } from "@/lib/documents/upload";
import { abandonDraft, checkDuplicates, createDraft, finishUpload } from "@/lib/services/documents";

// Dépôt d'un ou plusieurs fichiers. Chaque fichier devient un document, avec les métadonnées
// communes saisies une fois. Les doublons exacts (même empreinte) sont signalés avant l'envoi.

const MAX_FILES = 20;

// « statuts-comptoir_2026.pdf » devient « Statuts comptoir 2026 » : un intitulé proposé, modifiable.
function titleFromName(name) {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  const text = (base.includes(" ") ? base.replace(/_+/g, " ") : base.replace(/[_-]+/g, " ")).replace(/\s+/g, " ").trim();
  return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 300);
}

const STATE_LABELS = {
  waiting: "En attente",
  sending: "Envoi…",
  checking: "Contrôle…",
  done: "Enregistré",
  error: "Refusé",
};

export function DepositForm({ refs, clearance, departments, primaryDepartmentId, initial, company, canLinkCompany }) {
  const router = useRouter();
  const formRef = useRef(null);
  const inputRef = useRef(null);
  const [items, setItems] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [running, setRunning] = useState(false);

  const update = (key, patch) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  async function addFiles(fileList) {
    const files = Array.from(fileList ?? []).slice(0, MAX_FILES - items.length);
    if (files.length === 0) return;
    const added = files.map((file, i) => ({
      key: `${Date.now()}-${i}-${file.name}`,
      file,
      title: titleFromName(file.name),
      state: "waiting",
      hash: null,
      duplicate: null,
    }));
    setItems((list) => [...list, ...added]);
    setMessage(null);
    // Empreintes et doublons, sans bloquer la saisie.
    const hashes = await Promise.all(added.map((it) => sha256Hex(it.file).catch(() => null)));
    const found = await checkDuplicates(hashes.filter(Boolean));
    added.forEach((it, i) => {
      const duplicate = found.find((d) => d.sha256 === hashes[i]) ?? null;
      update(it.key, { hash: hashes[i], duplicate });
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (running) return;
    const pending = items.filter((it) => it.state !== "done");
    if (pending.length === 0) {
      setMessage({ tone: "warning", text: "Ajoutez au moins un fichier." });
      return;
    }
    if (pending.some((it) => it.title.trim().length < 2)) {
      setMessage({ tone: "warning", text: "Chaque fichier doit avoir un intitulé." });
      return;
    }
    setRunning(true);
    setErrors({});
    setMessage(null);
    const meta = Object.fromEntries(new FormData(formRef.current));
    const results = [];

    for (const it of pending) {
      update(it.key, { state: "sending", error: null });
      const draft = await createDraft({ ...meta, title: it.title }, { name: it.file.name, size: it.file.size });
      if (draft.errors) {
        // Les métadonnées communes sont à corriger : on s'arrête là.
        setErrors(draft.errors);
        update(it.key, { state: "waiting" });
        setMessage({ tone: "danger", text: "Vérifiez les champs signalés." });
        setRunning(false);
        return;
      }
      if (draft.message && !draft.documentId) {
        update(it.key, { state: "error", error: draft.message });
        continue;
      }
      if (draft.message) {
        await abandonDraft(draft.documentId);
        update(it.key, { state: "error", error: draft.message });
        continue;
      }
      const sent = await uploadReserved(draft.path, it.file, draft.mime);
      if (!sent.ok) {
        await abandonDraft(draft.documentId);
        update(it.key, { state: "error", error: sent.message });
        continue;
      }
      update(it.key, { state: "checking" });
      const done = await finishUpload(draft.versionId);
      if (done.message) {
        await abandonDraft(draft.documentId);
        update(it.key, { state: "error", error: done.message });
        continue;
      }
      update(it.key, { state: "done", documentId: done.documentId, registrationNumber: done.registrationNumber });
      results.push(done);
    }

    setRunning(false);
    if (results.length === 1 && pending.length === 1) {
      router.push(`/documents/${results[0].documentId}?enregistre=depose`);
      return;
    }
    const failed = pending.length - results.length;
    setMessage(
      failed === 0
        ? { tone: "success", text: `${results.length} documents enregistrés.` }
        : { tone: "warning", text: `${results.length} enregistré(s), ${failed} refusé(s) : voir le détail de chaque fichier.` },
    );
    router.refresh();
  }

  const done = items.filter((it) => it.state === "done");
  const remaining = items.filter((it) => it.state !== "done");

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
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
            addFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand-500 bg-brand-50" : "border-line bg-surface/60"
          }`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-panel text-brand-600 shadow-[var(--shadow-pill)]">
            <Icon name="upload" className="h-5 w-5" />
          </span>
          <p className="mt-3 text-[15px] font-medium text-ink">Déposez les fichiers ici</p>
          <p className="mt-1 text-sm text-muted">PDF, images, Word, Excel. Un document par fichier, {MAX_FILES} fichiers au plus.</p>
          <Button variant="secondary" className="mt-4" onClick={() => inputRef.current?.click()} disabled={running || items.length >= MAX_FILES}>
            Choisir des fichiers
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {items.length > 0 && (
          <ul className="space-y-2" aria-live="polite">
            {items.map((it) => (
              <li key={it.key} className="rounded-xl border border-line bg-panel p-3">
                <div className="flex items-start gap-3">
                  <Icon name="documents" className="mt-2 h-5 w-5 shrink-0 text-muted" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {it.state === "done" ? (
                      <Link href={`/documents/${it.documentId}`} className="block truncate pt-1.5 text-sm font-medium text-ink hover:text-brand-700">
                        {it.title}
                      </Link>
                    ) : (
                      <input
                        aria-label={`Intitulé de ${it.file.name}`}
                        value={it.title}
                        disabled={running}
                        maxLength={300}
                        onChange={(e) => update(it.key, { title: e.target.value })}
                        className={inputClasses}
                      />
                    )}
                    <p className="truncate text-xs text-muted">
                      {it.file.name} · {formatSize(it.file.size)}
                      {it.registrationNumber && <span className="ml-1 font-medium tabular-nums text-success">· {it.registrationNumber}</span>}
                    </p>
                    {it.duplicate && it.state !== "done" && (
                      <p className="text-xs text-warning">
                        Fichier identique déjà enregistré :{" "}
                        <Link href={`/documents/${it.duplicate.documentId}`} className="underline" target="_blank">
                          {it.duplicate.registrationNumber ?? it.duplicate.title}
                        </Link>
                        . Vous pouvez le retirer ou l&apos;enregistrer quand même.
                      </p>
                    )}
                    {it.error && <p className="text-xs text-danger">{it.error}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pt-1.5">
                    <span
                      className={`text-xs ${
                        it.state === "done" ? "text-success" : it.state === "error" ? "text-danger" : "text-muted"
                      }`}
                    >
                      {STATE_LABELS[it.state]}
                    </span>
                    {it.state !== "done" && !running && (
                      <button
                        type="button"
                        onClick={() => setItems((list) => list.filter((x) => x.key !== it.key))}
                        className="rounded p-1 text-muted hover:bg-surface hover:text-ink"
                        title={`Retirer ${it.file.name}`} aria-label={`Retirer ${it.file.name}`}
                      >
                        <Icon name="close" className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-line bg-panel p-5">
        <p className="mb-5 text-sm text-muted">
          {remaining.length > 1
            ? `Ces informations s'appliquent aux ${remaining.length} fichiers.`
            : "Le numéro d'enregistrement est attribué automatiquement après le contrôle du fichier."}
        </p>
        <MetadataFields
          tree={refs.tree}
          types={refs.types}
          levels={refs.levels}
          departments={departments}
          clearance={clearance}
          values={initial}
          errors={errors}
          company={company}
          canLinkCompany={canLinkCompany}
          hideTitle
          primaryDepartmentId={primaryDepartmentId}
        />
        {message && (
          <div className="mt-5">
            <Alert tone={message.tone}>{message.text}</Alert>
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-5">
          {done.length > 0 && !running && (
            <Link href="/documents" className="mr-auto text-sm text-muted hover:text-ink">
              Voir les documents
            </Link>
          )}
          <Button type="submit" disabled={running || remaining.length === 0}>
            {running ? "Enregistrement…" : remaining.length > 1 ? `Enregistrer les ${remaining.length} documents` : "Enregistrer le document"}
          </Button>
        </div>
      </section>
    </form>
  );
}
