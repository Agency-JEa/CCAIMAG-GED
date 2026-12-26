// Classeur « BASE DE DONNEE CCAIMAG » : export au format de la Chambre, puis relecture à l'identique.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const lib = new URL("../lib/companies/", import.meta.url).href;
const { buildClasseur } = await import(lib + "classeur.js");
const { parseXlsx } = await import(lib + "xlsx.js");
const { autoMapping, readRow } = await import(lib + "importer.js");

const sql = readFileSync(new URL("../supabase/migrations/20261226000100_adhesions.sql", import.meta.url), "utf8");
const categories = [...sql.matchAll(/\('([A-Z]{3}_\d)', '([A-Z]{3})', (\d), '((?:[^']|'')+)'\)/g)].map((m) => ({ code: m[1], sector_code: m[2], number: Number(m[3]), label: m[4].replaceAll("''", "'") }));
const refs = {
  categories,
  sectors: [["IND", "Industrie et Mines"], ["ART", "Artisanat et Métiers"], ["COM", "Commerce"], ["AGR", "Agriculture, Pêche, Élevage et Environnement"], ["SER", "Services"]].map(([code, label]) => ({ code, label })),
  provinces: [{ code: "EST", label: "Estuaire" }],
  legalForms: [{ code: "SARL", label: "Société à responsabilité limitée (SARL)" }, { code: "SARLU", label: "SARL unipersonnelle" }],
};

test("export puis import : les 29 catégories reviennent à leur place", async () => {
  assert.equal(categories.length, 29);
  const companies = categories.map((c, i) => ({
    legal_name: `=Société ${i} & Fils <Démo>`, sector_code: c.sector_code, category_code: c.code, legal_representative: "Ada Test", phone: "077 00 00 00",
    email: "a@b.ga", registered_on: "2026-02-03", consular_number: `NIC-${i}`, representative_gender: "F", nationality: "Gabonaise", activity_label: "Essai",
    cnss_number: "0012", rccm_number: "GA-LBV-1", tax_id: `N${i}`, statistical_number: "09", founded_on: "2001-12-31", legal_form_code: "SARL",
    employees_men: 3, employees_women: 0, revenue_national: 15000000, revenue_international: null, branch_international: null, branch_regional: "Douala",
  }));
  const { rows } = await parseXlsx(buildClasseur(companies, refs, { province: "Estuaire" }));
  const [head, ...body] = rows;
  assert.equal(body.length, 29);
  const mapping = autoMapping(head.cells);
  body.forEach((row, i) => {
    const { data, messages, error } = readRow(row.cells, mapping, refs);
    assert.equal(error, false, messages.join());
    assert.deepEqual(messages, []);
    const expected = Object.fromEntries(Object.entries({ ...companies.find((c) => c.consular_number === `NIC-${data.consular_number.slice(4)}`), province_code: "EST" }).filter(([, v]) => v != null));
    assert.deepEqual(data, expected, `ligne ${i}`);
  });
});

test("fiche sans catégorie ou sans section : gardée dans l'export", async () => {
  const { rows } = await parseXlsx(buildClasseur([{ legal_name: "A", sector_code: "COM" }, { legal_name: "B", sector_code: null }], refs));
  assert.equal(rows.length, 2); // la feuille « à classer » n'a pas de section : signalée à l'écran, pas réimportée
});

test("synonymes et valeurs douteuses", () => {
  const mapping = autoMapping(["Raison sociale", "Statut juridique", "Hommes", "Genre", "Section", "Catégorie"]);
  const ok = readRow(["X", "EURL", "1 200", "Madame", "SER", "INFORMATIQUE"], mapping, refs);
  assert.deepEqual([ok.data.legal_form_code, ok.data.employees_men, ok.data.representative_gender, ok.data.category_code], ["SARLU", 1200, "F", "SER_5"]);
  const bad = readRow(["X", "?", "beaucoup", "x", "COM", "Informatique"], mapping, refs);
  assert.equal(bad.messages.length, 4);
  assert.equal(bad.data.category_code, undefined);
});
