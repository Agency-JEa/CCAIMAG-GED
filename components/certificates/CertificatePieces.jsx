"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { selectClasses } from "@/components/ui/Field";
import { depositDocument } from "@/lib/documents/deposit";
import { ACCEPT_ATTRIBUTE } from "@/lib/documents/formats";
import { attachCertificatePiece, detachCertificatePiece, getPieceDepositContext } from "@/lib/services/documents";

// Pièces de la demande : chacune est un document de la GED. Elles se complètent tant que la
// demande est en instruction ; ensuite la liste est figée.

export function CertificatePieces({ requestId, pieces, kinds, canComplete }) {
  const router = useRouter();
  const inputRef = useRef(null);
  const [kind, setKind] = useState(kinds[0]?.code ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [pending, startTransition] = useTransition();
  const label = (code) => kinds.find((k) => k.code === code)?.label ?? "Pièce";

  async function add(file) {
    setError(null);
    setBusy(true);
    const ctx = await getPieceDepositContext(requestId);
    if (ctx.message) {
      setError(ctx.message);
      setBusy(false);
      return;
    }
    const piece = await depositDocument({ ...ctx.meta, title: `${label(kind)} : ${file.name}`.slice(0, 300) }, file);
    const res = piece.documentId ? await attachCertificatePiece(requestId, piece.documentId, kind) : piece;
    setBusy(false);
    if (res.message || res.errors) {
      setError(res.message ?? "La pièce n'a pas pu être ajoutée.");
      return;
    }
    router.refresh();
  }

  function remove(id) {
    setError(null);
    startTransition(async () => {
      const res = await detachCertificatePiece(requestId, id);
      if (res.message) setError(res.message);
      else router.refresh();
    });
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="mb-2 text-sm font-medium text-ink">Pièces ({pieces.length})</p>
      {pieces.length === 0 ? (
        <p className="text-sm text-muted">Aucune pièce jointe à la demande.</p>
      ) : (
        <ul className="divide-y divide-line">
          {pieces.map((p) => (
            <li key={p.document?.id ?? p.created_at} className="flex items-center gap-2 py-2">
              <Icon name="documents" className="h-4 w-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                {p.document ? (
                  <Link href={`/documents/${p.document.id}`} className="block truncate text-sm text-ink hover:text-brand-700">
                    {p.document.current_version?.original_filename ?? p.document.title}
                  </Link>
                ) : (
                  <span className="text-sm text-muted">Pièce non consultable avec vos droits</span>
                )}
                <span className="text-xs text-muted">
                  {label(p.kind)}
                  {p.document?.registration_number ? ` · ${p.document.registration_number}` : ""}
                </span>
              </div>
              {canComplete && p.document && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(p.document.id)}
                  className="rounded p-1.5 text-muted hover:bg-surface hover:text-danger disabled:opacity-50"
                  title="Retirer cette pièce de la demande (le document reste dans la GED)"
                  aria-label={`Retirer la pièce ${p.document.title}`}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canComplete && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label="Nature de la pièce à ajouter" value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy} className={`${selectClasses} w-56`}>
            {kinds.map((k) => (
              <option key={k.code} value={k.code}>
                {k.label}
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Icon name="plus" className="h-4 w-4" />
            {busy ? "Envoi…" : "Ajouter une pièce"}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) add(f);
            }}
          />
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
    </div>
  );
}
