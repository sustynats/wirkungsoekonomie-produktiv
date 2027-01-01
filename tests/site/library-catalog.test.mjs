import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { findPublications, prepareCatalog } from "../../assets/js/library-catalog.js";

const catalog = prepareCatalog(JSON.parse(fs.readFileSync(new URL("../../assets/data/library-catalog.json", import.meta.url), "utf8")));

test("every internal catalog destination exists in the source or a generated page", () => {
  const root = new URL("../../", import.meta.url);
  for (const { url } of catalog) {
    if (!url.startsWith("/")) continue;
    const relative = url.slice(1) + (url.endsWith("/") ? "index.html" : "");
    assert.ok(fs.existsSync(new URL(relative, root)), `Missing catalog destination: ${url}`);
  }
});

test("the full dossier catalog includes the recently published discussion version", () => {
  const result = findPublications(catalog, { q: "nordisches modell", typ: "Dossier" });
  assert.ok(result.some(({ url }) => url === "/bibliothek/sexarbeit-und-nordisches-modell/"));
});

test("topic and type filters find the canonical housing paper and health dossier", () => {
  assert.ok(findPublications(catalog, { q: "mieten", typ: "Arbeitspapiere-und-Konzepte" })
    .some(({ url }) => url === "/bibliothek/wp-wohnungsmarkt/"));
  assert.ok(findPublications(catalog, { q: "gesundheit pflege", typ: "Dossier" })
    .some(({ url }) => url === "/wirkungsfelder/gesundheit-pflege/dossier/"));
});

test("book editions and satire stay in the catalog without a featured slot", () => {
  assert.ok(findPublications(catalog, { q: "wohlstands band II", typ: "Buch" })
    .some(({ url }) => url === "https://www.amazon.de/dp/B0HF6RMYTR"));
  assert.ok(findPublications(catalog, { q: "grundlagen wohlstands", typ: "Buch" })
    .some(({ url }) => url === "https://www.amazon.de/dp/B0FV325NJQ"));
  assert.ok(findPublications(catalog, { q: "mehr faschismus wagen", typ: "Buch" })
    .some(({ url }) => url === "/mehr-faschismus-wagen/"));
  assert.ok(!findPublications(catalog, { q: "mehr faschismus wagen", typ: "Dossier" })
    .some(({ url }) => url === "/mehr-faschismus-wagen/"));
});
