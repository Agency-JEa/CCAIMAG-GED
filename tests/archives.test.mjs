import assert from "node:assert/strict";
// Règles de saisie de la conservation (fonctions pures). Lancer : npm test
import { test } from "node:test";
const { disposalLabel, postponeSchema, reasonSchema, ruleSchema } = await import(new URL("../lib/validation/archives.js", import.meta.url).href);

const base = {
  target: "category",
  target_id: "f91795c1-38e9-4c6b-a454-83a2938e045f",
  duration_years: "10",
  start_event: "closure",
  disposition: "review",
  legal_basis: "",
  notes: "",
  is_provisional: true,
};

test("règle : durée entière de 0 à 100 ans, cible exigée", () => {
  assert.equal(ruleSchema.safeParse(base).data.duration_years, 10);
  assert.equal(ruleSchema.safeParse(base).data.legal_basis, null);
  assert.equal(ruleSchema.safeParse({ ...base, duration_years: "101" }).success, false);
  assert.equal(ruleSchema.safeParse({ ...base, duration_years: "2.5" }).success, false);
  assert.equal(ruleSchema.safeParse({ ...base, target_id: "" }).success, false);
  assert.equal(ruleSchema.safeParse({ ...base, disposition: "brule" }).success, false);
});

test("motif et report", () => {
  assert.equal(reasonSchema.safeParse("ok").success, false);
  assert.equal(reasonSchema.safeParse("Litige prud'homal").success, true);
  const schema = postponeSchema("2026-12-19");
  assert.equal(schema.safeParse({ reason: "Audit en cours", until: "2026-12-19" }).success, false);
  assert.equal(schema.safeParse({ reason: "Audit en cours", until: "2027-06-30" }).success, true);
});

test("libellé du sort final", () => {
  assert.equal(disposalLabel({ disposition: "review", duration_years: 10 }), "10 ans puis tri à l'échéance");
  assert.equal(disposalLabel({ disposition: "destroy", duration_years: 1 }), "1 an puis élimination");
  assert.equal(disposalLabel({ disposition: "keep", duration_years: 0 }), "Conservation définitive");
  assert.equal(disposalLabel({ disposition: "destroy", duration_years: 0 }), "Élimination dès le point de départ");
  assert.equal(disposalLabel(null), "Aucune règle");
});
