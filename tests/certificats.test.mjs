import assert from "node:assert/strict";
// Validation d'une demande de certificat d'origine (fonctions pures). Lancer : npm test
import { test } from "node:test";
const { certificateRequestSchema, cleanGoods, GOODS_MAX } = await import(new URL("../lib/validation/certificates.js", import.meta.url).href);

const base = {
  company_id: "f91795c1-38e9-4c6b-a454-83a2938e045f",
  exporter_name: "Comptoir Ogooué",
  exporter_address: "",
  consignee_name: "Bois de France SA",
  consignee_address: "",
  origin_country: "Gabon",
  destination_country: "France",
  transport_mode: "sea",
  transport_details: "",
  invoice_reference: "",
  invoice_date: "",
  remarks: "",
  goods: [{ description: "Okoumé débité", hs_code: "4407.29", quantity: "120,5", unit: "m3", gross_weight: "84000", marks: "" }],
};

test("une demande complète passe, champs vides ramenés à null", () => {
  const r = certificateRequestSchema.safeParse(base);
  assert.equal(r.success, true);
  assert.equal(r.data.invoice_date, null);
  assert.equal(r.data.goods[0].quantity, "120.5");
});

test("entreprise, destinataire et marchandises sont exigés", () => {
  const r = certificateRequestSchema.safeParse({ ...base, company_id: "", consignee_name: " ", goods: [] });
  assert.equal(r.success, false);
  const paths = r.error.issues.map((i) => i.path[0]);
  assert.ok(paths.includes("company_id") && paths.includes("consignee_name") && paths.includes("goods"));
});

test("code SH, quantité et mode de transport contrôlés", () => {
  assert.equal(certificateRequestSchema.safeParse({ ...base, goods: [{ ...base.goods[0], hs_code: "44AB" }] }).success, false);
  assert.equal(certificateRequestSchema.safeParse({ ...base, goods: [{ ...base.goods[0], quantity: "beaucoup" }] }).success, false);
  assert.equal(certificateRequestSchema.safeParse({ ...base, transport_mode: "teleport" }).success, false);
  assert.equal(certificateRequestSchema.safeParse({ ...base, goods: [{ ...base.goods[0], hs_code: "440729" }] }).success, true);
});

test("lignes vides ignorées, nombre de lignes plafonné", () => {
  const lines = [{ description: "Manganèse" }, { description: "", hs_code: "" }, { description: " " }];
  assert.equal(cleanGoods(lines).length, 1);
  const many = Array.from({ length: GOODS_MAX + 5 }, (_, i) => ({ description: `Article ${i}` }));
  assert.equal(certificateRequestSchema.safeParse({ ...base, goods: cleanGoods(many) }).success, false);
});
