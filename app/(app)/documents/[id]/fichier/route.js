import { getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";

// Accès à un fichier de la GED (aperçu ou téléchargement).
// 1. La base vérifie le droit (habilitation, service, statut) et journalise l'accès.
// 2. Seulement ensuite, le serveur crée une adresse signée de 60 secondes : les agents n'ont
//    aucune lecture directe du stockage, donc aucun accès sans vérification ni journal.
// 3. Le fichier est relayé depuis l'application : l'adresse du stockage n'est jamais montrée.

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
  // La version demandée doit appartenir au document de l'adresse.
  if (file.document_id !== id) return new Response("Fichier introuvable.", { status: 404 });

  const { data: signed, error: signError } = await createAdminClient().storage.from("documents").createSignedUrl(file.storage_path, 60);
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
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  // Défense en profondeur : rien d'exécutable dans un fichier ouvert dans le navigateur. Le PDF
  // en est exclu, car le lecteur PDF de Chrome refuse de s'afficher dans un document « sandbox ».
  // Cette route fixe elle-même sa politique (exclue de celle de next.config.mjs) ; cadre de l'application seulement.
  headers["Content-Security-Policy"] =
    file.mime_type === "application/pdf"
      ? "frame-ancestors 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"
      : "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'";
  const length = upstream.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  return new Response(upstream.body, { headers });
}
