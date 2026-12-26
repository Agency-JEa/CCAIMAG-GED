import { connection } from "next/server";
import { bearerMatches } from "@/lib/demo";
import { resetDemo } from "@/lib/demo-reset";

// Remise à zéro de la démonstration, appelée chaque nuit par Vercel (vercel.json).
// Vercel envoie CRON_SECRET dans l'en-tête Authorization ; sans lui, ou hors démonstration, rien ne répond.
export async function GET(request) {
  await connection();
  if (process.env.MODE_DEMO !== "oui") return new Response("Introuvable.", { status: 404 });
  if (!bearerMatches(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Accès refusé.", { status: 401 });
  }
  const result = await resetDemo();
  return Response.json(result, { status: result.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
