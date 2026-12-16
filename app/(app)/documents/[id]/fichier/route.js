import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

// Accès à un fichier de la GED (aperçu ou téléchargement).
// 1. La base vérifie le droit (habilitation, service, statut) et journalise l'accès.
// 2. Une adresse signée de 60 secondes est créée avec la session de l'agent : la règle du
//    stockage s'applique encore. 3. Le fichier est relayé depuis l'application : l'adresse
//    du stockage n'est jamais montrée au navigateur.

const INLINE = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function disposition(kind, filename) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(request, { params }) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.inactive) return new Response("Accès refusé.", { status: 403 });

  const { id } = await params;
  const url = new URL(request.url);
  const versionId = url.searchParams.get("version") ?? "";
  const preview = url.searchParams.get("mode") === "apercu";
  if (!UUID_RE.test(id) || !UUID_RE.test(versionId)) return new Response("Fichier introuvable.", { status: 404 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("document_file_access", {
    p_version_id: versionId,
    p_kind: preview ? "preview" : "download",
  });
  const file = data?.[0];
  if (error || !file) return new Response("Fichier introuvable ou non autorisé.", { status: 403 });

  const { data: signed, error: signError } = await supabase.storage.from("documents").createSignedUrl(file.storage_path, 60);
  if (signError || !signed?.signedUrl) return new Response("Fichier indisponible.", { status: 403 });

  const upstream = await fetch(signed.signedUrl, { cache: "no-store" });
  if (!upstream.ok || !upstream.body) return new Response("Fichier indisponible.", { status: 502 });

  const inline = preview && INLINE.has(file.mime_type);
  const headers = {
    "Content-Type": file.mime_type || "application/octet-stream",
    "Content-Disposition": disposition(inline ? "inline" : "attachment", file.original_filename || "document"),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  const length = upstream.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  return new Response(upstream.body, { headers });
}
