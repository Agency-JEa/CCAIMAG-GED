import { connection } from "next/server";

// Contrôle de santé pour l'hébergeur et la supervision : public, sans aucune donnée.
// 200 si l'application et Supabase (authentification et API) répondent, 503 sinon.
export async function GET() {
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const check = async (path) => {
    try {
      const res = await fetch(`${url}${path}`, {
        headers: { apikey: key },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  };
  const [auth, api] = await Promise.all([check("/auth/v1/health"), check("/rest/v1/")]);
  const ok = auth && api;
  return Response.json(
    { statut: ok ? "ok" : "degrade", authentification: auth, base: api },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
