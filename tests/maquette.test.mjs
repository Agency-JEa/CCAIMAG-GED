import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// Mêmes alias que maquette/jsconfig.json : la maquette d'abord, puis l'application.
const root = new URL("../", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    let url;
    if (specifier.startsWith("@/")) {
      const path = specifier.slice(2);
      url = new URL(path === "maquette/identifiants" ? "maquette/identifiants" : path.startsWith("maquette/") ? `maquette/${path}` : path, root);
    } else if (specifier.startsWith(".") && context.parentURL?.includes("/maquette/")) url = new URL(specifier, context.parentURL);
    else return next(specifier, context);
    return next(/\.\w+$/.test(url.pathname) ? url.href : `${url.href}.js`, context);
  },
  load(url, context, next) {
    if (!url.endsWith("donnees.json")) return next(url, context);
    return { format: "json", shortCircuit: true, source: readFileSync(new URL(url)) };
  },
});
const { aujourdhui, donneesDepart, etat, USER_ID } = await import("@/maquette/base/etat");
const { rpc } = await import("@/maquette/base/regles");
const { from } = await import("@/maquette/base/moteur");

const year = Number(aujourdhui().slice(0, 4));
beforeEach(() => Object.assign(etat, donneesDepart()));

async function dossier(changes = {}) {
  const category = etat.tables.ref_categories.find((c) => c.sector_code === "ART");
  const { data, error } = await from("membership_applications")
    .insert({ year, entity_type: "societe", form: { legal_name: "Essai Maquette SARL", sector_code: "ART", category_code: category.code, tax_id: "NIF-ESSAI-MAQUETTE", contacts: [] }, pieces: [], fee_code: etat.tables.ref_membership_fees[0].code, fee_regime: "national", ...changes })
    .select("id, reference, status")
    .single();
  assert.equal(error, null);
  return data;
}

test("maquette : les dates de départ suivent le jour, jamais dans le futur", () => {
  for (const day of ["2027-01-05", "2027-09-30", "2028-02-29"]) {
    const { tables } = donneesDepart(day);
    const years = tables.company_memberships.map((m) => m.year);
    assert.equal(Math.max(...years), Number(day.slice(0, 4)));
    assert.ok(tables.company_memberships.every((m) => !m.paid_on || m.paid_on <= day));
    assert.ok(tables.membership_applications.every((a) => a.created_at.slice(0, 10) <= day));
    assert.ok(tables.membership_applications.every((a) => a.reference.includes(String(a.year))));
  }
});

test("maquette : enregistrer un dossier crée la fiche, la cotisation, et le paiement suit", async () => {
  const a = await dossier();
  assert.equal(a.status, "draft");
  assert.equal((await rpc("register_membership_application", { p_id: a.id })).error, null);
  const { data: saved } = await from("membership_applications").select("status, company_id").eq("id", a.id).single();
  assert.equal(saved.status, "registered");
  const { data: company } = await from("companies").select("legal_name, consular_number, status").eq("id", saved.company_id).single();
  assert.equal(company.status, "active");
  assert.match(company.consular_number, new RegExp(`^CONS-${year}-\\d{6}$`));
  await from("membership_applications").update({ payment_method: "cash", paid_on: aujourdhui() }).eq("id", a.id);
  const { data: due } = await from("company_memberships").select("year, paid_on").eq("company_id", saved.company_id).eq("year", year).single();
  assert.equal(due.paid_on, aujourdhui());
  // Deuxième adhésion la même année : refusée.
  const again = await dossier({ company_id: saved.company_id, form: { legal_name: "Essai Maquette SARL", sector_code: "ART", category_code: etat.tables.ref_categories.find((c) => c.sector_code === "ART").code, contacts: [] } }).catch((e) => e);
  const second = again.id ? await rpc("register_membership_application", { p_id: again.id }) : { error: again };
  assert.ok(second.error);
});

test("maquette : un NIF déjà pris est refusé sans rien laisser derrière", async () => {
  await rpc("register_membership_application", { p_id: (await dossier()).id });
  const count = etat.tables.companies.length;
  const { error } = await rpc("register_membership_application", { p_id: (await dossier()).id });
  assert.equal(error.code, "23505");
  assert.equal(etat.tables.companies.length, count);
});

test("maquette : l'envoi groupé ne compte que les entreprises joignables, une fois par adresse", async () => {
  const { data } = await rpc("mailing_audience", { p_filters: { dues: "all" } });
  const audience = Array.isArray(data) ? data[0] : data;
  const { data: id, error } = await rpc("create_mailing", { p_subject: "Essai", p_body: "Bonjour {entreprise}", p_filters: { dues: "all" }, p_simulated: true });
  assert.equal(error, null);
  const sent = etat.tables.mailing_recipients.filter((r) => r.mailing_id === id);
  assert.equal(sent.length, Number(audience.recipients ?? audience.reachable));
  assert.equal(new Set(sent.map((r) => r.email)).size, sent.length);
});

test("maquette : aucun vrai compte, un seul profil", () => {
  assert.deepEqual(etat.tables.profiles.map((p) => [p.id, p.email]), [[USER_ID, "marie.ovangue@ccaimag.test"]]);
  for (const c of etat.tables.companies) if (c.email) assert.match(c.email, /\.(demo|test|example)$/, c.email);
});
