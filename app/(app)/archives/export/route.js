import { createHash } from "node:crypto";
import { can, getSessionContext } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { buildZip } from "@/lib/utils/zip";

// Paquet de versement vers un système d'archivage électronique (SAE), au format BagIt (RFC 8493) :
//   bagit.txt, bag-info.txt, manifest-sha256.txt, tagmanifest-sha256.txt
//   data/inventaire.csv                       une ligne par document
//   data/<numéro>/metadonnees.json             fiche complète, versions et empreintes
//   data/<numéro>/v<n>-<nom du fichier>        chaque version contrôlée
// 1. La base vérifie le droit de gestion et de lecture sur chaque document (record_sae_export, inscrit au registre).
// 2. Le serveur lit les fichiers et vérifie leur empreinte SHA-256 : un fichier altéré arrête l'export.

const MAX_DOCS = 100;
const MAX_BYTES = 500 * 1024 * 1024;

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const safe = (s) => s.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
const csv = (v) => {
  const s = v == null ? "" : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

// POST depuis l'application seulement : un lien venu d'ailleurs ne peut pas inscrire de faux exports.
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return origin != null && origin === new URL(request.url).origin;
}

export async function POST(request) {
  if (!sameOrigin(request)) return new Response("Requête refusée.", { status: 403 });
  const ctx = await getSessionContext();
  if (!ctx || ctx.inactive || !can(ctx, "archives.manage")) return new Response("Accès refusé.", { status: 403 });

  const form = await request.formData().catch(() => null);
  const ids = [...new Set(String(form?.get("ids") ?? "").split(",").filter((id) => UUID_RE.test(id)))];
  if (!ids.length) return new Response("Aucun document choisi.", { status: 400 });
  if (ids.length > MAX_DOCS) return new Response(`Exportez ${MAX_DOCS} documents au plus à la fois.`, { status: 400 });

  const supabase = await createClient();
  const { data: docs, error } = await supabase
    .from("documents")
    .select(
      `id, registration_number, title, subject, description, document_date, registered_at, status, confidentiality_rank, keywords,
       sender_label, recipient_label,
       category:document_categories(code, label), type:document_types(code, label), department:departments(code, name),
       archive:archive_records(archived_at, location, sae_reference),
       versions:document_versions!document_versions_document_id_fkey(id, version_number, original_filename, mime_type, size_bytes, sha256, storage_path, status, verified_at, destroyed_at)`,
    )
    .in("id", ids)
    .eq("status", "archived");
  if (error) console.error("Export SAE : lecture des documents", error.message);
  if (error || docs?.length !== ids.length) return new Response("Seuls des documents archivés que vous pouvez lire s'exportent.", { status: 403 });

  // Droit de gestion sur chaque document, revérifié par la base, et inscription au registre.
  const recorded = await supabase.rpc("record_sae_export", { p_document_ids: ids });
  if (recorded.error) return new Response(recorded.error.message || "Export non autorisé.", { status: 403 });

  const storage = createAdminClient().storage.from("documents");
  const now = new Date();
  const root = `ccaimag-versement-${now.toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const payload = [];
  const inventory = [["numero", "intitule", "type", "classement", "service", "date_document", "enregistre_le", "verse_le", "lieu", "versions"].join(";")];
  let bytes = 0;

  for (const doc of docs.sort((a, b) => a.registration_number.localeCompare(b.registration_number))) {
    const folder = `data/${safe(doc.registration_number)}`;
    const versions = doc.versions.filter((v) => v.status === "verified" && !v.destroyed_at).sort((a, b) => a.version_number - b.version_number);
    const files = [];
    for (const v of versions) {
      const { data: blob, error: dlError } = await storage.download(v.storage_path);
      if (dlError || !blob) return new Response(`Fichier introuvable pour ${doc.registration_number}.`, { status: 502 });
      const buf = Buffer.from(await blob.arrayBuffer());
      const digest = sha256(buf);
      if (v.sha256 && digest !== v.sha256) {
        return new Response(`Empreinte différente pour ${doc.registration_number} version ${v.version_number} : export arrêté.`, { status: 409 });
      }
      bytes += buf.length;
      if (bytes > MAX_BYTES) return new Response("Paquet trop volumineux (500 Mo au plus) : exportez moins de documents.", { status: 413 });
      const name = `${folder}/v${v.version_number}-${safe(v.original_filename)}`;
      payload.push({ name, data: buf, sha: digest });
      files.push({ fichier: name.slice(folder.length + 1), version: v.version_number, nom_origine: v.original_filename, type_mime: v.mime_type, octets: v.size_bytes, sha256: digest, controle_le: v.verified_at });
    }
    const meta = {
      numero: doc.registration_number,
      intitule: doc.title,
      objet: doc.subject,
      description: doc.description,
      type: doc.type,
      classement: doc.category,
      service: doc.department,
      niveau_confidentialite: doc.confidentiality_rank,
      mots_cles: doc.keywords,
      expediteur: doc.sender_label,
      destinataire: doc.recipient_label,
      date_document: doc.document_date,
      enregistre_le: doc.registered_at,
      archive: doc.archive,
      fichiers: files,
    };
    const metaBuf = Buffer.from(JSON.stringify(meta, null, 2), "utf8");
    payload.push({ name: `${folder}/metadonnees.json`, data: metaBuf, sha: sha256(metaBuf) });
    inventory.push(
      [doc.registration_number, doc.title, doc.type?.label, doc.category ? `${doc.category.code} ${doc.category.label}` : "", doc.department?.name, doc.document_date, doc.registered_at, doc.archive?.archived_at, doc.archive?.location, files.length]
        .map(csv)
        .join(";"),
    );
  }
  const invBuf = Buffer.from(`\uFEFF${inventory.join("\r\n")}\r\n`, "utf8");
  payload.unshift({ name: "data/inventaire.csv", data: invBuf, sha: sha256(invBuf) });

  const manifest = payload.map((p) => `${p.sha}  ${p.name}`).join("\n") + "\n";
  const bagit = "BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n";
  const total = payload.reduce((s, p) => s + p.data.length, 0);
  const info =
    [
      "Source-Organization: CCAIMAG",
      `Bagging-Date: ${now.toISOString().slice(0, 10)}`,
      `Payload-Oxum: ${total}.${payload.length}`,
      `External-Description: Versement de ${docs.length} document(s) archivé(s) depuis la GED de la CCAIMAG`,
      `External-Identifier: ${root}`,
    ].join("\n") + "\n";
  const tags = [
    ["bagit.txt", bagit],
    ["bag-info.txt", info],
    ["manifest-sha256.txt", manifest],
  ];
  const tagmanifest = tags.map(([n, c]) => `${sha256(Buffer.from(c, "utf8"))}  ${n}`).join("\n") + "\n";

  const zip = buildZip(
    [...tags, ["tagmanifest-sha256.txt", tagmanifest]].map(([n, c]) => ({ name: `${root}/${n}`, data: c })).concat(payload.map((p) => ({ name: `${root}/${p.name}`, data: p.data }))),
    now,
  );
  return new Response(zip, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${root}.zip"`,
      "Content-Length": String(zip.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
