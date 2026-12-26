import "server-only";
import { isDemoMode } from "@/lib/demo";
import { OPT_OUT_NOTE } from "./model";

export const BATCH_SIZE = 100;

/** « simulated » (démonstration), « ready » (service d'envoi configuré) ou « missing ». */
export function mailMode(env = process.env) {
  if (isDemoMode(env)) return "simulated";
  return env.RESEND_API_KEY && env.MAIL_FROM ? "ready" : "missing";
}

const escapeHtml = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Envoie un lot (100 au plus). Chaque destinataire reçoit son propre e-mail : les adresses ne
 * sont jamais visibles des autres. La clé d'idempotence évite un double envoi si le lot est rejoué.
 */
export async function sendBatch(messages, idempotencyKey) {
  const response = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(
      messages.map((m) => ({
        from: process.env.MAIL_FROM,
        to: [m.to],
        ...(process.env.MAIL_REPLY_TO && { reply_to: process.env.MAIL_REPLY_TO }),
        subject: m.subject,
        text: `${m.body}\n\n${OPT_OUT_NOTE}`,
        html: `<div style="font:15px/1.6 Arial,sans-serif;color:#111;white-space:pre-line">${escapeHtml(m.body)}</div><p style="font:12px/1.5 Arial,sans-serif;color:#666">${escapeHtml(OPT_OUT_NOTE)}</p>`,
      })),
    ),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return { ok: true };
  // Lot refusé pour son contenu (adresse invalide…) : inutile de le rejouer tel quel.
  return { ok: false, retry: response.status === 429 || response.status >= 500 || [401, 403, 409].includes(response.status), status: response.status };
}
