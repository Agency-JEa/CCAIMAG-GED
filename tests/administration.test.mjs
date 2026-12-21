import assert from "node:assert/strict";
// Règles de saisie de l'administration (fonctions pures). Lancer : npm test
import { test } from "node:test";
const { actionLabel, departmentSchema, holidaySchema, inviteSchema, roleSchema, stepSchema } = await import(
  new URL("../lib/validation/admin.js", import.meta.url).href
);

const uuid = "f91795c1-38e9-4c6b-a454-83a2938e045f";

test("invitation : adresse normalisée, service et rôle exigés", () => {
  const ok = inviteSchema.safeParse({ full_name: "Paul Essai", email: " Paul@CCAIMAG.test ", job_title: "", department_id: uuid, role_id: uuid });
  assert.equal(ok.success, true);
  assert.equal(ok.data.email, "paul@ccaimag.test");
  assert.equal(ok.data.job_title, null);
  assert.equal(inviteSchema.safeParse({ full_name: "Paul", email: "pas-une-adresse", job_title: "", department_id: uuid, role_id: uuid }).success, false);
  assert.equal(inviteSchema.safeParse({ full_name: "Paul Essai", email: "p@x.ga", job_title: "", department_id: "x", role_id: uuid }).success, false);
});

test("service : code en majuscules, nom requis", () => {
  const r = departmentSchema.safeParse({ code: "jur", name: "Juridique", description: "", parent_id: "", head_user_id: "", is_active: true });
  assert.equal(r.data.code, "JUR");
  assert.equal(r.data.parent_id, null);
  assert.equal(departmentSchema.safeParse({ code: "J", name: "Juridique", description: "", parent_id: "", head_user_id: "", is_active: true }).success, false);
});

test("rôle, étape, jour férié : bornes", () => {
  assert.equal(roleSchema.safeParse({ code: "Assistant DG", name: "Assistant", description: "" }).success, false);
  assert.equal(roleSchema.safeParse({ code: "assistant_dg", name: "Assistant", description: "" }).success, true);
  assert.equal(stepSchema.safeParse({ label: "Visa", sla_days: "61" }).success, false);
  assert.equal(stepSchema.safeParse({ label: "Visa", sla_days: "2" }).data.sla_days, 2);
  assert.equal(holidaySchema.safeParse({ day: "2027-03-28", label: "Lundi de Pâques" }).success, true);
  assert.equal(holidaySchema.safeParse({ day: "28/03/2027", label: "Pâques" }).success, false);
});

test("journal : libellés lisibles", () => {
  assert.equal(actionLabel("profiles.update"), "Compte : modification");
  assert.equal(actionLabel("auth.sign_in"), "Connexion");
  assert.equal(actionLabel("inconnu.chose"), "inconnu : chose");
});
