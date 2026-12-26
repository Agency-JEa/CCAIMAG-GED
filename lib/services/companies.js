"use server";

import { redirect } from "next/navigation";
import { can, requireUser } from "@/lib/auth/session";
import { findSimilarCompanies } from "@/lib/data/companies";
import { createClient } from "@/lib/supabase/server";
import {
  companySchema,
  contactSchema,
  membershipSchema,
  statusChangeSchema,
  UUID_RE,
} from "@/lib/validation/companies";

// Actions du référentiel consulaire. Chaque action revérifie le droit, puis écrit avec le client
// de l'agent : la base (RLS, droits par colonne, déclencheurs) reste seule juge.
// Les modifications sont journalisées par les déclencheurs SQL (audit_row).

function fieldErrors(issues) {
  const errors = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Champs présents dans le formulaire seulement : un champ absent de l'écran n'est jamais effacé. */
function companyValues(formData) {
  return formValues(formData, COMPANY_KEYS.filter((k) => formData.has(k)));
}

function formValues(formData, keys) {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}

const COMPANY_KEYS = Object.keys(companySchema.shape);

function dbMessage(error) {
  if (error?.code === "23505") {
    if (/tax_id/.test(error.message)) return { errors: { tax_id: "Ce NIF est déjà attribué à une autre entreprise." } };
    if (/consular_number/.test(error.message)) return { errors: { consular_number: "Ce numéro consulaire existe déjà." } };
    return { message: "Cette entrée existe déjà." };
  }
  if (error?.code === "42501") return { message: "Vous n'avez pas le droit d'effectuer cette action." };
  if (error?.code === "23514") return { message: /statut|catégorie|cotisation/i.test(error.message) && !/violates/.test(error.message) ? error.message : "Une valeur ne respecte pas le format attendu." };
  return { message: "L'enregistrement a échoué. Réessayez." };
}

export async function createCompany(_prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Vous n'avez pas le droit de créer une entreprise." };

  const values = companyValues(formData);
  const parsed = companySchema.safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };

  const supabase = await createClient();
  const { data, error } = await supabase.from("companies").insert(parsed.data).select("id").single();
  if (error) return { values, ...dbMessage(error) };
  redirect(`/entreprises/${data.id}?enregistre=cree`);
}

export async function updateCompany(id, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Vous n'avez pas le droit de modifier cette fiche." };
  if (!UUID_RE.test(id)) return { message: "Fiche introuvable." };

  const values = companyValues(formData);
  const parsed = companySchema.safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };

  // Le numéro consulaire est permanent : jamais envoyé en modification.
  const changes = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k !== "consular_number" && k in values));
  const supabase = await createClient();
  const { data, error } = await supabase.from("companies").update(changes).eq("id", id).select("id");
  if (error) return { values, ...dbMessage(error) };
  if (!data?.length) return { values, message: "Fiche introuvable ou non modifiable." };
  redirect(`/entreprises/${id}?enregistre=modifie`);
}

/** Avertissement en cours de saisie : des fiches au nom proche existent-elles déjà ? */
export async function checkSimilarCompanies(name, excludeId = null) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.read")) return [];
  if (typeof name !== "string" || name.trim().length < 3) return [];
  return findSimilarCompanies(name.slice(0, 300), UUID_RE.test(String(excludeId)) ? excludeId : null);
}

export async function changeCompanyStatus(id, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.status")) return { message: "Vous n'avez pas le droit de changer le statut." };
  if (!UUID_RE.test(id)) return { message: "Fiche introuvable." };

  const values = formValues(formData, ["status", "reason", "decided_on"]);
  const parsed = statusChangeSchema.safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("change_company_status", {
    p_company_id: id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
    p_decided_on: parsed.data.decided_on,
  });
  if (error) {
    if (error.code === "P0002") return { values, message: "Cette entreprise est déjà dans ce statut." };
    return { values, ...dbMessage(error) };
  }
  redirect(`/entreprises/${id}?enregistre=statut`);
}

// ------------------------------------------------------------------ contacts

export async function saveContact(companyId, contactId, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Vous n'avez pas le droit de modifier cette fiche." };
  if (!UUID_RE.test(companyId) || (contactId && !UUID_RE.test(contactId))) return { message: "Fiche introuvable." };

  const values = { ...formValues(formData, ["full_name", "role", "phone", "email"]), is_primary: formData.get("is_primary") === "on" };
  const parsed = contactSchema.safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };

  const supabase = await createClient();
  // Un seul contact principal : l'ancien cède sa place.
  if (parsed.data.is_primary) {
    let reset = supabase.from("company_contacts").update({ is_primary: false }).eq("company_id", companyId).eq("is_primary", true);
    if (contactId) reset = reset.neq("id", contactId);
    const { error } = await reset;
    if (error) return { values, ...dbMessage(error) };
  }
  const { error } = contactId
    ? await supabase.from("company_contacts").update(parsed.data).eq("id", contactId).eq("company_id", companyId)
    : await supabase.from("company_contacts").insert({ ...parsed.data, company_id: companyId });
  if (error) return { values, ...dbMessage(error) };
  redirect(`/entreprises/${companyId}?onglet=contacts&enregistre=contact`);
}

export async function deleteContact(companyId, contactId) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Action non autorisée." };
  if (!UUID_RE.test(companyId) || !UUID_RE.test(contactId)) return { message: "Contact introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.from("company_contacts").delete().eq("id", contactId).eq("company_id", companyId);
  if (error) return dbMessage(error);
  redirect(`/entreprises/${companyId}?onglet=contacts&enregistre=contact-retire`);
}

// ------------------------------------------------------------------ activités

export async function addActivity(companyId, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Action non autorisée." };
  if (!UUID_RE.test(companyId)) return { message: "Fiche introuvable." };
  const code = String(formData.get("activity_code") ?? "");
  if (!/^[A-Z0-9_]{2,16}$/.test(code)) return { message: "Choisissez une activité." };

  const supabase = await createClient();
  const { count } = await supabase.from("company_activities").select("id", { count: "exact", head: true }).eq("company_id", companyId);
  // La première activité saisie devient l'activité principale : une étape de moins.
  const { error } = await supabase.from("company_activities").insert({ company_id: companyId, activity_code: code, is_main: !count });
  if (error) return error.code === "23505" ? { message: "Cette activité est déjà enregistrée." } : dbMessage(error);
  redirect(`/entreprises/${companyId}?onglet=activites`);
}

export async function setMainActivity(companyId, activityId) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Action non autorisée." };
  if (!UUID_RE.test(companyId) || !UUID_RE.test(activityId)) return { message: "Activité introuvable." };
  const supabase = await createClient();
  const { error: e1 } = await supabase.from("company_activities").update({ is_main: false }).eq("company_id", companyId).eq("is_main", true);
  if (e1) return dbMessage(e1);
  const { error } = await supabase.from("company_activities").update({ is_main: true }).eq("id", activityId).eq("company_id", companyId);
  if (error) return dbMessage(error);
  redirect(`/entreprises/${companyId}?onglet=activites`);
}

export async function removeActivity(companyId, activityId) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Action non autorisée." };
  if (!UUID_RE.test(companyId) || !UUID_RE.test(activityId)) return { message: "Activité introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.from("company_activities").delete().eq("id", activityId).eq("company_id", companyId);
  if (error) return dbMessage(error);
  redirect(`/entreprises/${companyId}?onglet=activites`);
}

// ------------------------------------------------------------------ adhésions

export async function saveMembership(companyId, membershipId, _prev, formData) {
  const ctx = await requireUser();
  if (!can(ctx, "companies.write")) return { message: "Action non autorisée." };
  if (!UUID_RE.test(companyId) || (membershipId && !UUID_RE.test(membershipId))) return { message: "Fiche introuvable." };

  const values = formValues(formData, ["year", "status", "amount", "paid_on", "receipt_reference", "notes"]);
  const parsed = membershipSchema.safeParse(values);
  if (!parsed.success) return { values, errors: fieldErrors(parsed.error.issues) };

  const supabase = await createClient();
  const { year, ...rest } = parsed.data;
  const { error } = membershipId
    ? await supabase.from("company_memberships").update(rest).eq("id", membershipId).eq("company_id", companyId)
    : await supabase.from("company_memberships").insert({ ...parsed.data, company_id: companyId });
  if (error) {
    if (error.code === "23505") return { values, errors: { year: `L'adhésion ${year} est déjà enregistrée : modifiez-la.` } };
    return { values, ...dbMessage(error) };
  }
  redirect(`/entreprises/${companyId}?onglet=adhesions&enregistre=adhesion`);
}
