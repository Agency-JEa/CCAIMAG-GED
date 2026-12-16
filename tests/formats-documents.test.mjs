import assert from "node:assert/strict";
// Contrôle des formats de la GED (fonctions pures). Lancer : npm test
import { test } from "node:test";
import { readFileSync } from "node:fs";
const { contentMatches, formatFor, extensionOf, formatSize } = await import(new URL("../lib/documents/formats.js", import.meta.url).href);

const bytes = (s) => new Uint8Array(Buffer.from(s, "latin1"));
const xlsx = new Uint8Array(readFileSync(new URL("./fixtures/classeur-consulaire.xlsx", import.meta.url)));

test("extension et format admis", () => {
  assert.equal(extensionOf("Statuts.PDF"), "pdf");
  assert.equal(extensionOf("sans-extension"), "");
  assert.equal(formatFor("scan.jpeg").ext, "jpg");
  assert.equal(formatFor("scan.tiff").mime, "image/tiff");
  assert.equal(formatFor("macro.exe"), null);
  assert.equal(formatFor("note.docx", ["pdf"]), null, "liste du type respectée");
  assert.equal(formatFor("note.pdf", ["pdf"]).mime, "application/pdf");
});

test("le contenu doit correspondre à l'extension", () => {
  assert.ok(contentMatches("pdf", bytes("%PDF-1.7\n...")));
  assert.ok(!contentMatches("pdf", bytes("MZ\x90\x00 exécutable")), "un exécutable renommé en .pdf est refusé");
  assert.ok(contentMatches("png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])));
  assert.ok(contentMatches("jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])));
  assert.ok(!contentMatches("jpg", bytes("%PDF-1.4")));
  assert.ok(contentMatches("xlsx", xlsx), "vrai classeur Excel");
  assert.ok(!contentMatches("docx", xlsx), "un classeur renommé en .docx est refusé");
  assert.ok(contentMatches("txt", bytes("Bonjour, compte rendu.")));
  assert.ok(!contentMatches("txt", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0])), "une archive renommée en .txt est refusée");
  assert.ok(!contentMatches("exe", bytes("MZ")));
});

test("taille lisible", () => {
  assert.equal(formatSize(605), "605 o");
  assert.equal(formatSize(2048), "2 Ko");
  assert.match(formatSize(1.5 * 1024 * 1024), /^1,5\sMo$/);
});
