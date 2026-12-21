import "server-only";
import { cache } from "react";
import { canIn } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/validation/companies";
import { DOCUMENT_STATUSES, SORTS } from "@/lib/validation/documents";

// Lecture de la GED, toujours avec le client de l'agent : la RLS décide de ce qui est visible.

export const PAGE_SIZE = 25;

/** Plan de classement, types, niveaux, services (une fois par requête). */
export const getDocumentReferences = cache(async () => {
  const supabase = await createClient();
  const [categories, types, levels, departments] = await Promise.all([
    supabase
      .from("document_categories")
      .select("id, code, label, description, parent_id, default_department_id, sort_order, is_active")
      .order("sort_order")
      .order("code"),
    supabase
      .from("document_types")
      .select(
        "id, code, label, description, category_id, default_confidentiality_rank, required_fields, allowed_extensions, max_size_mb, is_active, is_provisional",
      )
      .order("label"),
    supabase.from("confidentiality_levels").select("rank, code, label, description, is_provisional").order("rank"),
    supabase.from("departments").select("id, code, name").eq("is_active", true).order("name"),
  ]);
  for (const r of [categories, types, levels, departments]) {
    if (r.error) throw new Error("Lecture du plan de classement impossible.");
  }
  const roots = categories.data.filter((c) => !c.parent_id);
  const tree = roots.map((root) => ({ ...root, children: categories.data.filter((c) => c.parent_id === root.id) }));
  return {
    categories: categories.data,
    tree,
    types: types.data,
    levels: levels.data,
    departments: departments.data,
    byId: {
      categories: Object.fromEntries(categories.data.map((c) => [c.id, c])),
      types: Object.fromEntries(types.data.map((t) => [t.id, t])),
      departments: Object.fromEntries(departments.data.map((d) => [d.id, d])),
      levels: Object.fromEntries(levels.data.map((l) => [l.rank, l])),
    },
  };
});

/** Types utilisables dans une catégorie : généraux, ou propres à la catégorie ou à sa parente. */
export function typesForCategory(refs, categoryId) {
  const category = refs.byId.categories[categoryId];
  return refs.types.filter(
    (t) => t.is_active && (!t.category_id || t.category_id === categoryId || (category && t.category_id === category.parent_id)),
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Filtres de la liste, nettoyés : seules des valeurs connues passent à la requête. */
export function parseDocumentFilters(params, refs) {
  const str = (v, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const category = refs.categories.find((c) => c.code === str(params?.categorie, 10));
  const type = refs.types.find((t) => t.code === str(params?.type, 40));
  const department = refs.departments.find((d) => d.code === str(params?.service, 20));
  const status = str(params?.statut, 30);
  const rank = Number.parseInt(params?.niveau, 10);
  const company = str(params?.entreprise, 36);
  const sort = str(params?.tri, 20);
  return {
    q: str(params?.q),
    category: category ?? null,
    type: type ?? null,
    department: department ?? null,
    status: DOCUMENT_STATUSES[status] && !["draft", "cancelled"].includes(status) ? status : "",
    rank: refs.byId.levels[rank] ? rank : null,
    companyId: UUID_RE.test(company) ? company : "",
    keyword: str(params?.motcle, 60).toLowerCase(),
    sender: str(params?.emetteur),
    recipient: str(params?.destinataire),
    from: DATE_RE.test(str(params?.du, 10)) ? str(params?.du, 10) : "",
    to: DATE_RE.test(str(params?.au, 10)) ? str(params?.au, 10) : "",
    sort: SORTS[sort] ? sort : "registered_desc",
    page: Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1)),
  };
}

export function isFiltered(f) {
  return Boolean(
    f.q || f.category || f.type || f.department || f.status || f.rank || f.companyId || f.keyword || f.sender || f.recipient || f.from || f.to,
  );
}

export async function searchDocuments(filters, { limit = PAGE_SIZE } = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_documents", {
    p_query: filters.q || null,
    p_category_id: filters.category?.id ?? null,
    p_type_id: filters.type?.id ?? null,
    p_department_id: filters.department?.id ?? null,
    p_status: filters.status || null,
    p_confidentiality_rank: filters.rank ?? null,
    p_company_id: filters.companyId || null,
    p_keyword: filters.keyword || null,
    p_sender: filters.sender || null,
    p_recipient: filters.recipient || null,
    p_date_from: filters.from || null,
    p_date_to: filters.to || null,
    p_sort: filters.sort,
    p_limit: limit,
    p_offset: ((filters.page ?? 1) - 1) * limit,
  });
  if (error) throw new Error("Recherche impossible.");
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
}

/** Documents visibles par catégorie (les catégories principales cumulent leurs sous-catégories). */
export async function getCategoryCounts(refs) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("document_category_counts");
  if (error) throw new Error("Lecture des compteurs impossible.");
  const counts = {};
  let total = 0;
  for (const row of data ?? []) {
    const n = Number(row.document_count);
    counts[row.category_id] = (counts[row.category_id] ?? 0) + n;
    const parent = refs.byId.categories[row.category_id]?.parent_id;
    if (parent) counts[parent] = (counts[parent] ?? 0) + n;
    total += n;
  }
  return { counts, total };
}

const DOCUMENT_COLUMNS = `
  id, registration_number, title, subject, description, type_id, category_id, document_date,
  registered_at, sender_label, recipient_label, department_id, company_id, confidentiality_rank,
  status, keywords, current_version_id, version_count, created_by, created_at, updated_at,
  creator:profiles!documents_created_by_fkey(full_name),
  editor:profiles!documents_updated_by_fkey(full_name),
  company:companies(id, legal_name, consular_number)
`;

export async function getDocument(id) {
  if (!UUID_RE.test(id ?? "")) return null;
  const supabase = await createClient();
  const [doc, versions, relations] = await Promise.all([
    supabase.from("documents").select(DOCUMENT_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("document_versions")
      .select(
        "id, version_number, status, original_filename, mime_type, size_bytes, sha256, comment, created_at, verified_at, rejection_reason, creator:profiles!document_versions_created_by_fkey(full_name)",
      )
      .eq("document_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("document_relations")
      .select(
        "id, relation, from_document_id, to_document_id, created_at, source:documents!document_relations_from_document_id_fkey(id, registration_number, title, status), target:documents!document_relations_to_document_id_fkey(id, registration_number, title, status)",
      )
      .or(`from_document_id.eq.${id},to_document_id.eq.${id}`)
      .order("created_at"),
  ]);
  if (doc.error || versions.error || relations.error) throw new Error("Lecture du document impossible.");
  if (!doc.data) return null;
  return {
    ...doc.data,
    versions: versions.data.filter((v) => v.status === "verified"),
    pendingVersions: versions.data.filter((v) => v.status !== "verified"),
    relations: relations.data.map((r) => {
      const outgoing = r.from_document_id === id;
      return { id: r.id, relation: r.relation, outgoing, other: outgoing ? r.target : r.source, createdAt: r.created_at };
    }),
  };
}

export async function getDocumentHistory(id) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("document_history", { p_document_id: id, p_limit: 200 });
  if (error) throw new Error("Lecture de l'historique impossible.");
  return data ?? [];
}

/** Mes dépôts restés inachevés (brouillons sans fichier contrôlé). */
export async function listMyDrafts(userId) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .select("id, title, created_at, category_id")
    .eq("status", "draft")
    .eq("created_by", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error("Lecture des dépôts impossible.");
  return data;
}

/**
 * Accès aux fichiers, calculé comme la base (private.can_read_document_file) pour préparer
 * l'affichage. La route de téléchargement et la RLS du stockage restent seules juges.
 */
export function canReadFile(ctx, doc, circuit = null) {
  if ((ctx.profile?.clearance_rank ?? 0) < doc.confidentiality_rank) return false;
  if (["cancelled", "destroyed"].includes(doc.status)) return false;
  if (doc.status === "archived" && canIn(ctx, "archives.read", doc.department_id)) return true;
  return doc.created_by === ctx.userId || canIn(ctx, "documents.read", doc.department_id) || Boolean(circuit?.involved);
}

/**
 * Comme private.can_edit_document / can_add_version (affichage uniquement).
 * Dans un circuit : titulaire de l'étape de rédaction ou de traitement, ou droit donné pour le service
 * (jamais la seule qualité d'auteur) ; un fichier ne change qu'à l'étape qui modifie.
 */
export function canEditDocument(ctx, doc, circuit = null, { forVersion = false } = {}) {
  if ((ctx.profile?.clearance_rank ?? 0) < doc.confidentiality_rank) return false;
  if (doc.status === "draft") return doc.created_by === ctx.userId;
  if (!["registered", "in_progress", "pending_validation"].includes(doc.status)) return false;
  if (circuit?.editTask) return true;
  if (circuit) return !(forVersion && circuit.status === "running") && canIn(ctx, "documents.update_metadata", doc.department_id);
  if (canIn(ctx, "documents.update_metadata", doc.department_id)) return true;
  const own = (ctx.permissions.get("documents.update_metadata") ?? []).some((p) => p.scope === "own");
  return own && doc.created_by === ctx.userId;
}

/** Services pour lesquels l'agent peut enregistrer (null = tous, portée « own »). */
export function creatableDepartments(ctx, refs) {
  const grants = ctx.permissions.get("documents.create") ?? [];
  if (grants.some((g) => g.scope === "own" || (g.scope === "all" && !g.departmentId))) return refs.departments;
  return refs.departments.filter((d) => canIn(ctx, "documents.create", d.id));
}

/** Documents liés à une entreprise (onglet de la fiche entreprise). */
export async function listCompanyDocuments(companyId) {
  return searchDocuments(
    { companyId, sort: "date_desc", page: 1 },
    { limit: 100 },
  );
}

/** Recherche rapide pour lier deux documents. */
export async function quickSearchDocuments(q, excludeId) {
  const { rows } = await searchDocuments({ q, sort: "registered_desc", page: 1 }, { limit: 8 });
  return rows.filter((r) => r.id !== excludeId);
}

/** Même fichier (empreinte) déjà enregistré dans un document visible ? */
export async function findDocumentsBySha(hashes) {
  const list = (hashes ?? []).filter((h) => /^[0-9a-f]{64}$/.test(h)).slice(0, 50);
  if (list.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_versions")
    .select("sha256, version_number, document:documents!document_versions_document_id_fkey(id, registration_number, title)")
    .in("sha256", list)
    .eq("status", "verified");
  if (error) return [];
  return data.filter((v) => v.document);
}
