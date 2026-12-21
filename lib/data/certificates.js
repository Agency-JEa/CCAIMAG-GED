import "server-only";
import { createClient } from "@/lib/supabase/server";
import { CERTIFICATE_STATES } from "@/lib/validation/certificates";
import { UUID_RE } from "@/lib/validation/companies";

// Lecture des demandes de certificat, toujours avec le client de l'agent : la RLS des
// documents décide de ce qui est visible.

export const CERTIFICATE_PAGE_SIZE = 25;

export function parseCertificateFilters(params) {
  const q = typeof params?.q === "string" ? params.q.trim().slice(0, 200) : "";
  return {
    q: q || null,
    state: CERTIFICATE_STATES[params?.etat] ? params.etat : null,
    companyId: UUID_RE.test(params?.entreprise ?? "") ? params.entreprise : null,
    page: Math.max(1, Math.min(10_000, Number.parseInt(params?.page, 10) || 1)),
  };
}

export async function searchCertificates(filters, { limit = CERTIFICATE_PAGE_SIZE } = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_certificates", {
    p_query: filters.q,
    p_state: filters.state,
    p_company_id: filters.companyId,
    p_limit: limit,
    p_offset: (filters.page - 1) * limit,
  });
  if (error) throw new Error("Lecture des certificats impossible.");
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
}

export async function listPieceKinds() {
  const supabase = await createClient();
  const { data } = await supabase.from("certificate_piece_kinds").select("code, label, is_required").eq("is_active", true).order("position");
  return data ?? [];
}

/** Demande de certificat rattachée à un document, avec ses pièces, ou null. */
export async function getCertificate(documentId) {
  if (!UUID_RE.test(documentId ?? "")) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("origin_certificate_requests")
    .select(
      "document_id, certificate_number, company_id, company_snapshot, exporter_name, exporter_address, consignee_name, consignee_address, origin_country, destination_country, transport_mode, transport_details, invoice_reference, invoice_date, goods, remarks, signed_at, issued_on, delivered_on, delivered_to, signer:profiles!origin_certificate_requests_signed_by_fkey(full_name), company:companies(id, legal_name, status)",
    )
    .eq("document_id", documentId)
    .maybeSingle();
  if (!data) return null;
  const [{ data: attachments }, kinds] = await Promise.all([
    supabase
      .from("origin_certificate_attachments")
      .select("kind, created_at, document:documents!origin_certificate_attachments_document_id_fkey(id, title, registration_number, status, current_version:document_versions!documents_current_version_fkey(original_filename))")
      .eq("request_document_id", documentId)
      .order("created_at"),
    listPieceKinds(),
  ]);
  return { ...data, attachments: attachments ?? [], kinds };
}
