import assert from "node:assert/strict";
import { test } from "node:test";
const load = (p) => import(new URL(p, import.meta.url).href);
const { checkEnv } = await load("../lib/env.js");
const { bearerMatches, isDemoMode } = await load("../lib/demo.js");
const { refuseRealDatabase, storyDates } = await load("../lib/demo/charger.js");
const { buildPdf } = await load("../lib/demo/pdf.js");

test("mode démonstration : seulement avec la valeur exacte", () => {
  for (const v of [undefined, "", "true", "1", "OUI"]) assert.equal(isDemoMode({ MODE_DEMO: v }), false);
  assert.equal(isDemoMode({ MODE_DEMO: "oui" }), true);
});

test("démonstration : la base effacée doit être celle du projet affiché", () => {
  const env = { MODE_DEMO: "oui", NEXT_PUBLIC_SUPABASE_URL: "https://demoref.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_a", SUPABASE_SECRET_KEY: "sb_secret_b", NEXT_PUBLIC_SITE_URL: "https://demo.example", DEMO_MOT_DE_PASSE: "Essai-jury-1", CRON_SECRET: "0123456789abcdef" };
  assert.match(checkEnv(env).join(), /DEMO_DB_URL est manquante/);
  assert.match(checkEnv({ ...env, DEMO_DB_URL: "postgres://postgres.prodref:x@h/postgres" }).join(), /même projet/);
  assert.deepEqual(checkEnv({ ...env, DEMO_DB_URL: "postgres://postgres.demoref:x@h/postgres" }), []);
});

test("démonstration en ligne : secret de nuit obligatoire, mot de passe toujours", () => {
  const env = { MODE_DEMO: "oui", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:56521", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_a", SUPABASE_SECRET_KEY: "sb_secret_b", DEMO_DB_URL: "postgres://x", DEMO_MOT_DE_PASSE: "Essai-jury-1" };
  assert.deepEqual(checkEnv({ ...env, NEXT_PUBLIC_SITE_URL: "http://localhost:3012" }), []);
  const online = checkEnv({ ...env, NEXT_PUBLIC_SITE_URL: "https://demo.example", DEMO_MOT_DE_PASSE: "sans-majuscule-1" }).join();
  assert.match(online, /DEMO_MOT_DE_PASSE/);
  assert.match(online, /CRON_SECRET/);
});

test("remise à zéro de nuit : seulement avec le bon secret, jamais avec un secret vide ou court", () => {
  const secret = "0123456789abcdef";
  assert.equal(bearerMatches(`Bearer ${secret}`, secret), true);
  for (const h of [null, "", secret, `Bearer ${secret}x`, "Bearer 0123456789abcdeF"]) assert.equal(bearerMatches(h, secret), false);
  assert.equal(bearerMatches("Bearer ", ""), false);
  assert.equal(bearerMatches("Bearer undefined", undefined), false);
  assert.equal(bearerMatches("Bearer court", "court"), false);
});

test("une base avec un vrai compte n'est jamais effacée", async () => {
  await assert.rejects(refuseRealDatabase(async () => [{ n: 1 }]), /Rien n'a été effacé/);
  await refuseRealDatabase(async () => [{ n: 0 }]);
});

test("dates d'un dossier : dans l'ordre, jamais dans le futur", () => {
  const now = new Date("2026-12-26T15:00:00Z");
  for (const j of [0, 1, 9, 80]) {
    const d = storyDates(now, j, 4, () => 0.99);
    assert.ok(d.every((x, i) => x <= now && (i === 0 || x > d[i - 1])), String(j));
  }
});

test("fichier PDF de démonstration : en-tête et fin valides", () => {
  const pdf = Buffer.from(buildPdf({ title: "Essai", blocks: [{ text: "Été (1)" }], footer: "x" }));
  assert.ok(pdf.subarray(0, 5).toString() === "%PDF-" && pdf.toString("latin1").trimEnd().endsWith("%%EOF"));
});
