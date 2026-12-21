"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClasses, selectClasses } from "@/components/ui/Field";
import { formatSize } from "@/lib/documents/formats";
import { sha256Hex, uploadReserved } from "@/lib/documents/upload";
import { abandonDraft, addRelation, checkDuplicates, finishUpload, removeRelation, reserveVersion, searchForLink } from "@/lib/services/documents";
import { RELATIONS } from "@/lib/validation/documents";

/** Nouvelle version (ou premier fichier d'un dépôt inachevé). L'ancienne version reste intacte. */
export function VersionUpload({ documentId, accept, firstFile = false }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [comment, setComment] = useState("");
  const [duplicate, setDuplicate] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function choose(f) {
    setFile(f);
    setDuplicate(null);
    setMessage(null);
    if (!f) return;
    const hash = await sha256Hex(f).catch(() => null);
    if (hash) setDuplicate((await checkDuplicates([hash]))[0] ?? null);
  }

  async function send() {
    if (!file || busy) return;
    setBusy(true);
    setMessage(null);
    const reserved = await reserveVersion(documentId, { name: file.name, size: file.size }, comment);
    if (reserved.message) {
      setMessage(reserved.message);
      setBusy(false);
      return;
    }
    const sent = await uploadReserved(reserved.path, file, reserved.mime);
    if (!sent.ok) {
      setMessage(sent.message);
      setBusy(false);
      return;
    }
    const done = await finishUpload(reserved.versionId);
    setBusy(false);
    if (done.message) {
      setMessage(done.message);
      return;
    }
    setOpen(false);
    setFile(null);
    setComment("");
    router.replace(`/documents/${documentId}?enregistre=${firstFile ? "depose" : "version"}`);
    router.refresh();
  }

  return (
    <>
      <Button variant={firstFile ? "primary" : "secondary"} onClick={() => setOpen(true)}>
        <Icon name="upload" className="h-4 w-4" />
        {firstFile ? "Déposer le fichier" : "Nouvelle version"}
      </Button>
      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={firstFile ? "Déposer le fichier" : "Nouvelle version"}
        description={firstFile ? "Le numéro d'enregistrement sera attribué après le contrôle du fichier." : "La version actuelle est conservée dans l'historique des versions."}
      >
        <div className="space-y-4">
          <Field id="version_file" label="Fichier">
            {(a) => (
              <input
                {...a}
                type="file"
                accept={accept}
                disabled={busy}
                onChange={(e) => choose(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-ink file:mr-3 file:h-9 file:rounded-lg file:border file:border-line file:bg-panel file:px-3 file:text-sm file:text-ink"
              />
            )}
          </Field>
          {file && <p className="text-xs text-muted">{formatSize(file.size)}</p>}
          {duplicate && (
            <Alert tone="warning">
              Ce fichier est déjà enregistré :{" "}
              <Link href={`/documents/${duplicate.documentId}`} className="underline">
                {duplicate.registrationNumber ?? duplicate.title}
              </Link>
              .
            </Alert>
          )}
          {!firstFile && (
            <Field id="version_comment" label="Ce qui change" hint="Facultatif : visible dans la liste des versions.">
              {(a) => <input {...a} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} className={inputClasses} />}
            </Field>
          )}
          {message && <Alert tone="danger">{message}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Annuler
            </Button>
            <Button onClick={send} disabled={!file || busy}>
              {busy ? "Envoi et contrôle…" : "Envoyer"}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

export function AbandonDraftButton({ documentId }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Abandonner ce dépôt
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Abandonner ce dépôt ?" description="Le brouillon est conservé dans l'historique, marqué abandonné. Aucun numéro n'a été attribué.">
        {message && <Alert tone="danger">{message}</Alert>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Garder
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const res = await abandonDraft(documentId);
                if (res.message) setMessage(res.message);
                else router.push("/documents/nouveau");
              })
            }
          >
            Abandonner
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** Documents liés : réponse, pièce jointe, remplacement, lien simple. */
export function RelationsPanel({ documentId, relations, canEdit }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [relation, setRelation] = useState("related");
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const act = (fn) =>
    startTransition(async () => {
      const res = await fn();
      if (res.message) setMessage(res.message);
      else {
        setMessage(null);
        setAdding(false);
        setQ("");
        setResults([]);
        router.refresh();
      }
    });

  return (
    <div className="space-y-3">
      {relations.length === 0 && !adding && <p className="text-sm text-muted">Aucun document lié.</p>}
      {relations.length > 0 && (
        <ul className="divide-y divide-line">
          {relations.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-xs text-muted">{r.outgoing ? RELATIONS[r.relation].label : RELATIONS[r.relation].inverse}</p>
                <Link href={`/documents/${r.other.id}`} className="block truncate text-sm text-ink hover:text-brand-700">
                  <span className="tabular-nums text-muted">{r.other.registration_number}</span> {r.other.title}
                </Link>
              </div>
              {canEdit && r.outgoing && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => act(() => removeRelation(r.id))}
                  className="shrink-0 rounded p-1 text-muted hover:bg-surface hover:text-ink"
                  title="Retirer ce lien" aria-label="Retirer ce lien"
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit &&
        (adding ? (
          <div className="space-y-2 rounded-lg border border-line bg-surface/60 p-3">
            <select aria-label="Nature du lien" value={relation} onChange={(e) => setRelation(e.target.value)} className={selectClasses}>
              {Object.entries(RELATIONS).map(([k, v]) => (
                <option key={k} value={k}>
                  Ce document {v.label.toLowerCase()}…
                </option>
              ))}
            </select>
            <input
              type="search"
              value={q}
              autoFocus
              placeholder="Numéro ou intitulé du document"
              aria-label="Rechercher le document à lier"
              onChange={(e) => {
                const value = e.target.value;
                setQ(value);
                clearTimeout(timer.current);
                timer.current = setTimeout(async () => setResults(await searchForLink(value, documentId)), 250);
              }}
              className={inputClasses}
            />
            {results.length > 0 && (
              <ul className="max-h-56 overflow-y-auto rounded-lg border border-line bg-panel">
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => act(() => addRelation(documentId, r.id, relation))}
                      className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-surface"
                    >
                      <span className="tabular-nums text-muted">{r.registrationNumber}</span> {r.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {q.trim().length >= 2 && results.length === 0 && <p className="text-xs text-muted">Aucun document visible ne correspond.</p>}
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Fermer
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <Icon name="plus" className="h-4 w-4" />
            Lier un document
          </Button>
        ))}
      {message && <Alert tone="danger">{message}</Alert>}
    </div>
  );
}
