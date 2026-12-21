import assert from "node:assert/strict";
// Archive ZIP du versement SAE : lisible par l'outil unzip du système. Lancer : npm test
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
const { buildZip } = await import(new URL("../lib/utils/zip.js", import.meta.url).href);

test("zip stocké : intégrité et noms accentués", () => {
  const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
  try {
    const file = join(dir, "paquet.zip");
    writeFileSync(file, buildZip([
      { name: "versement/bagit.txt", data: "BagIt-Version: 1.0\n" },
      { name: "versement/data/Rapport année.pdf", data: Buffer.from([0x25, 0x50, 0x44, 0x46, 0, 1, 2, 255]) },
    ]));
    const names = execFileSync("python3", ["-c", "import json,sys,zipfile; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))", file], { encoding: "utf8" });
    assert.deepEqual(JSON.parse(names), ["versement/bagit.txt", "versement/data/Rapport année.pdf"]);
    execFileSync("unzip", ["-tq", file]);
    assert.equal(execFileSync("unzip", ["-p", file, "versement/bagit.txt"], { encoding: "utf8" }), "BagIt-Version: 1.0\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
