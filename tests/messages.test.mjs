import assert from "node:assert/strict";
import { test } from "node:test";
const { companyWhatsapp, fillMessage, whatsappNumber } = await import(new URL("../lib/messages/model.js", import.meta.url).href);
const { applicationSchema, registrationErrors } = await import(new URL("../lib/validation/memberships.js", import.meta.url).href);
const { feeAmount, initialForm, missingPieces, suggestedYear } = await import(new URL("../lib/memberships/form.js", import.meta.url).href);

test("numéro WhatsApp : Gabon, étranger, ancien format refusé", () => {
  for (const v of ["077 12 34 56", "+241 077 12 34 56", "+241 77 12 34 56", "00241 77123456", "77123456"]) assert.equal(whatsappNumber(v), "24177123456", v);
  assert.equal(whatsappNumber("+33 6 12 34 56 78"), "33612345678");
  for (const v of ["07 12 34 56", "011 72 00 00", "", null, "abc"]) assert.equal(whatsappNumber(v), null, String(v));
  assert.equal(companyWhatsapp({ whatsapp: "", phone: "011 72 00 00 / 066 11 22 33" }), "24166112233");
});

test("message : variables remplacées, mandataire absent", () => {
  assert.equal(fillMessage("Bonjour {mandataire}, {entreprise} {annee}", { legal_name: "X", representative: null, year: 2026 }), "Bonjour, X 2026");
});

test("formulaire : brouillon accepté, enregistrement exigeant", () => {
  const base = { kind: "new", entity_type: "company", year: 2026, company_id: null, fee_code: "", fee_regime: "", payment_method: "", paid_on: "", receipt_reference: "", signed_on: "", pieces: [], form: { ...initialForm(), legal_name: "Essai" } };
  const ok = applicationSchema.safeParse(base);
  assert.equal(ok.success, true, JSON.stringify(ok.error?.issues));
  assert.deepEqual(Object.keys(registrationErrors(ok.data)), ["form.sector_code", "form.category_code", "fee_code", "fee_regime"]);
  assert.equal("amount" in applicationSchema.parse({ ...base, amount: 1 }), false); // le montant du navigateur est ignoré
  assert.equal(applicationSchema.safeParse({ ...base, paid_on: "2026-01-02" }).success, false);
  assert.equal(applicationSchema.safeParse({ ...base, kind: "renewal" }).success, false);
  const branch = applicationSchema.parse({ ...base, form: { ...base.form, capital: "15 000 000", branches: { ...base.form.branches, regional: { city: "Douala", district: "Akwa" } } } });
  assert.equal(branch.form.branch_regional, "Douala, Akwa");
  assert.equal(branch.form.capital, 15000000);
});

test("barème, pièces et année proposée", () => {
  const fees = [{ code: "SARL", national_amount: "50000", foreign_amount: "70000" }];
  assert.equal(feeAmount(fees, "SARL", "foreign"), 70000);
  assert.equal(feeAmount(fees, "SARL", ""), null);
  assert.equal(missingPieces("cooperative", ["statuts"]).length, 2);
  assert.equal(suggestedYear(2026, [{ year: 2026, status: "paid" }]), 2027);
  assert.equal(suggestedYear(2026, [{ year: 2026, status: "due" }]), 2026);
});

const { pieceRows, scanProblem } = await import(new URL("../lib/memberships/form.js", import.meta.url).href);

test("scan : PDF et images seulement, ni vide ni trop lourd", () => {
  assert.equal(scanProblem({ name: "Statuts.PDF", size: 1000 }), null);
  assert.equal(scanProblem({ name: "photo.jpeg", size: 1000 }), null);
  assert.match(scanProblem({ name: "statuts.docx", size: 1000 }), /PDF ou une image/);
  assert.match(scanProblem({ name: "vide.pdf", size: 0 }), /vide/);
  assert.match(scanProblem({ name: "gros.pdf", size: 21 * 1024 * 1024 }), /20 Mo/);
});

test("pièces : formulaire signé en tête, scans d'un autre type jamais perdus", () => {
  assert.deepEqual(pieceRows("cooperative").map((r) => r.code), ["formulaire", "agrement_agricole", "identite_responsable", "statuts"]);
  assert.equal(pieceRows("cooperative", [{ piece: "fiche_circuit" }]).at(-1).label, "Fiche circuit");
});
