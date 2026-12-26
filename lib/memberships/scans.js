"use client";

import { depositDocument } from "@/lib/documents/deposit";
import { attachScan, scanContext } from "@/lib/services/memberships";

/** Dépose un scan dans la GED puis le rattache à sa pièce. Retourne { ok } ou { message }. */
export async function sendScan(applicationId, piece, file) {
  try {
    const context = await scanContext(applicationId, piece);
    if (!context.meta) return { message: context.message };
    const doc = await depositDocument(context.meta, file);
    if (!doc.documentId) return { message: doc.message ?? Object.values(doc.errors ?? {})[0] ?? "Le scan n'a pas pu être envoyé." };
    return await attachScan(applicationId, piece, doc.documentId);
  } catch {
    return { message: "Connexion interrompue pendant l'envoi. Réessayez." };
  }
}
