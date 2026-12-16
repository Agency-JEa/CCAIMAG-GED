import assert from "node:assert/strict";
// Tests du moteur d'import consulaire (fonctions pures). Lancer : npm test
import { test } from "node:test";
const root = new URL("../lib/companies/", import.meta.url).href;
const { parseCsv, decodeText, csvCell, toCsv, looksLikeSpreadsheet } = await import(root + "csv.js");
const { autoMapping, parseDate, matchReference, matchStatus, simulateImport, sanitizeMapping } = await import(root + "importer.js");

// CSV
const t = '﻿N° consulaire;Raison sociale;Adresse\r\nC1;"Société ""A"" ; SARL";"Ligne 1\nLigne 2"\r\n;;\r\nC2;B;x\r\n';
const p = parseCsv(t);
assert.equal(p.delimiter, ";");
assert.equal(p.rows.length, 3);
assert.deepEqual(p.rows[1].cells, ["C1", 'Société "A" ; SARL', "Ligne 1\nLigne 2"]);
assert.equal(p.rows[2].line, 5); // ligne vide ignorée, numérotation conservée
assert.equal(parseCsv("a,b\n1,2").delimiter, ",");
assert.throws(() => parseCsv('a;"b\n1;2'));
// cp1252
assert.equal(decodeText(new Uint8Array([0x45, 0x73, 0x74, 0x75, 0x61, 0x69, 0x72, 0x65, 0xe9])), "Estuaireé");
assert.equal(decodeText(new TextEncoder().encode("Ogooué")), "Ogooué");
assert.equal(csvCell("=CMD()"), `"'=CMD()"`);
assert.equal(csvCell('a"b'), '"a""b"');
assert.ok(toCsv(["a"], [["1"]]).startsWith("﻿"));
assert.ok(looksLikeSpreadsheet(new Uint8Array([0x50, 0x4b, 3, 4])));

// Dates
assert.equal(parseDate("14/03/2005"), "2005-03-14");
assert.equal(parseDate("2005-3-4"), "2005-03-04");
assert.equal(parseDate("31/02/2005"), null);
assert.equal(parseDate("1/2/98"), "1998-02-01");
assert.equal(parseDate("1/2/05"), "2005-02-01");
assert.equal(parseDate("44197"), "2021-01-01");
assert.equal(parseDate("hier"), null);

// Référentiels
const refs = {
  provinces: [{ code: "EST", label: "Estuaire" }, { code: "HOG", label: "Haut-Ogooué" }, { code: "OGM", label: "Ogooué-Maritime" }, { code: "OGL", label: "Ogooué-Lolo" }, { code: "OGI", label: "Ogooué-Ivindo" }],
  legalForms: [{ code: "SARL", label: "Société à responsabilité limitée" }, { code: "SA", label: "Société anonyme" }],
  sectors: [{ code: "COM", label: "Commerce" }],
};
assert.equal(matchReference("ESTUAIRE", refs.provinces), "EST");
assert.equal(matchReference("haut ogooue", refs.provinces), "HOG");
assert.equal(matchReference("Ogooué", refs.provinces), null); // ambigu : jamais deviné
assert.equal(matchReference("sarl", refs.legalForms), "SARL");
assert.equal(matchStatus("Radiée"), "struck_off");
assert.equal(matchStatus("??"), null);

// Correspondance
const headers = ["N° consulaire", "Raison sociale", "Sigle", "Province", "NIF", "Date de création", "E-mail", "Téléphone du responsable", "Statut"];
const map = autoMapping(headers);
assert.equal(map.consular_number, 0);
assert.equal(map.legal_name, 1);
assert.equal(map.trade_name, 2);
assert.equal(map.province_code, 3);
assert.equal(map.tax_id, 4);
assert.equal(map.founded_on, 5);
assert.equal(map.email, 6);
assert.equal(map.manager_phone, 7);
assert.equal(map.phone, undefined);
assert.equal(map.status, 8);
assert.deepEqual(sanitizeMapping({ legal_name: "1", city: "1", tax_id: "99", phone: "x" }, 9), { legal_name: 1 });

// Simulation
const existing = [
  { id: "a", consular_number: "C-1", legal_name: "Alpha SARL", tax_id: "NIF1", city: "Libreville", status: "active" },
  { id: "b", consular_number: "C-2", legal_name: "Beta SA", tax_id: "NIF2", city: "Oyem", status: "struck_off" },
  { id: "c", consular_number: "C-3", legal_name: "Kappa", tax_id: "NIF3", city: null, status: "active" },
];
const m = { consular_number: 0, legal_name: 1, tax_id: 2, city: 3, province_code: 4, founded_on: 5, status: 6 };
const rows = [
  ["C-1", "Alpha SARL", "nif1", "Libreville", "", "", ""],         // inchangée
  ["C-2", "Beta SA", "", "Franceville", "Haut-Ogooué", "", "active"], // mise à jour + statut signalé
  ["", "Gamma", "", "", "Nulle part", "12/13/2001", ""],             // création avec avertissements
  ["", "gamma", "", "", "", "", ""],                                  // doublon dans le fichier
  ["", "Alpha SARL", "", "", "", "", ""],                             // homonyme sans numéro
  ["C-9", "Delta", "NIF2", "", "", "", ""],                           // NIF déjà pris
  ["", "", "", "", "", "", ""].map((x, i) => (i === 3 ? "Ville" : x)), // sans raison sociale
  ["", "Epsilon", "nif3", "Port-Gentil", "", "", ""],                 // rapprochée par NIF
  ["c-1", "Alpha", "", "", "", "", ""],                               // doublon de numéro dans le fichier
  ["", "Zeta", "", "", "", "01/01/2099", ""],                         // date future ignorée
].map((cells, i) => ({ row_number: i + 2, cells }));
const { results, stats } = simulateImport(rows, m, refs, existing);
const o = results.map((r) => r.outcome);
assert.deepEqual(o, ["unchanged", "update", "create", "duplicate", "duplicate", "duplicate", "error", "update", "duplicate", "create"]);
assert.deepEqual(results[1].changes, { city: { from: "Oyem", to: "Franceville" }, province_code: { from: null, to: "HOG" } });
assert.ok(results[1].messages.some((x) => x.includes("Statut différent")));
assert.ok(results[2].messages.some((x) => x.includes("Province")) && results[2].messages.some((x) => x.includes("illisible")));
assert.equal(results[7].company_id, "c");
assert.ok(results[7].messages[0].includes("Rapprochée par le NIF"));
assert.ok(!("founded_on" in results[9].data));
assert.equal(stats.total, 10);
assert.equal(stats.duplicate, 4);
assert.deepEqual(results[6].messages, ["Raison sociale : La raison sociale est obligatoire."]);
test("moteur d'import : toutes les assertions passent", () => {});

// Excel (.xlsx) : date en numéro de série, NIF saisi comme nombre, ligne vide au milieu.
test("lecture d'un classeur Excel", async () => {
  const { readFileSync } = await import("node:fs");
  const { parseXlsx } = await import(root + "xlsx.js");
  const bytes = readFileSync(new URL("./fixtures/classeur-consulaire.xlsx", import.meta.url));
  const { rows } = await parseXlsx(bytes);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[2].cells, ["", "Scierie Excel Démo", "123456789012345", "Lambaréné", "Moyen-Ogooué", "2011-03-18", "77123456"]);
  assert.equal(rows[3].line, 5);
  await assert.rejects(parseXlsx(bytes, { maxRows: 3 }), /Plus de 2 lignes/);
  await assert.rejects(parseXlsx(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 1, 2])), /\.xlsx/);
});
