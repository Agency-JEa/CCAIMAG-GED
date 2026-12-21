"use client";

import { uploadReserved } from "@/lib/documents/upload";
import { abandonDraft, createDraft, finishUpload } from "@/lib/services/documents";

// Dépôt complet d'un fichier en document de la GED : brouillon, envoi, contrôle. En cas
// d'échec, le brouillon est abandonné (annulé, jamais supprimé).
export async function depositDocument(meta, file, extra = null, { finish = true } = {}) {
  const draft = await createDraft(meta, { name: file.name, size: file.size }, extra);
  if (draft.errors) return { errors: draft.errors };
  if (!draft.documentId || draft.message) {
    if (draft.documentId) await abandonDraft(draft.documentId);
    return { message: draft.message ?? "L'enregistrement a échoué." };
  }
  const sent = await uploadReserved(draft.path, file, draft.mime);
  if (!sent.ok) {
    await abandonDraft(draft.documentId);
    return { message: sent.message };
  }
  const finishIt = async () => {
    const done = await finishUpload(draft.versionId);
    if (done.message) {
      await abandonDraft(draft.documentId);
      return { message: done.message };
    }
    return { documentId: done.documentId, registrationNumber: done.registrationNumber };
  };
  if (!finish) return { documentId: draft.documentId, finish: finishIt };
  return finishIt();
}
