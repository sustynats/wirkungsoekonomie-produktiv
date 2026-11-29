import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const json = (path) => JSON.parse(fs.readFileSync(path, "utf8"));
const published = json("api/v1/innovationsdividende.json");
const originals = json("content/publications/innovationsdividende/begriffe.json");
const terms = new Map(published.begriffe.map((term) => [term.begriffsschluessel, term]));

test("Das öffentliche Begriffsaddendum folgt seiner versionierten Quelle", () => {
  assert.deepEqual(published, originals);
  assert.equal(terms.size, 12);
  assert.equal(published.quellen.AUFTRAG, undefined);
  assert.doesNotMatch(JSON.stringify(published), /file:\/\/|\/Users\//);
  const index = json("api/v1/index.json");
  assert.ok(index.endpoints.some(({ id, url, lifecycle }) =>
    id === "innovationsdividende" && url === "/api/v1/innovationsdividende.json" &&
    lifecycle === "discussion"
  ));
});

test("Theorieerweiterung und bestehende Finanzierung haben eigene Rollen", () => {
  const automation = terms.get("automatisierungsdividende");
  assert.equal(automation.fachstatus, "BESTEHENDER_WOEK_MODELLBEGRIFF");
  assert.ok(["B57", "B59"].every((source) => automation.quellen_ids.includes(source)));
  assert.equal(terms.get("innovationspotenzial").fachstatus, "ARBEITSDEFINITION");
  for (const key of ["innovationsdividende", "gesellschaftliche-innovationsdividende"]) {
    const term = terms.get(key);
    assert.equal(term.fachstatus, "BEAUFTRAGTE_THEORIEERWEITERUNG");
    assert.equal(term.woek_id, null);
    assert.notEqual(term.rolle, automation.rolle);
  }
});

test("Lesefassung verlinkt exakt die ergänzten Buchabschnitte", () => {
  const { chapters } = json("content/publications/innovationsdividende/buch-kapiteldelta.json");
  assert.equal(chapters.length, 13);
  assert.equal(new Set(chapters.map(({ route }) => route)).size, 10);
  for (const { route, anchor } of chapters) {
    const page = fs.readFileSync(`.${route}index.html`, "utf8");
    assert.equal(page.split(`id="${anchor}"`).length - 1, 1, anchor);
  }
});

test("Der aktuelle Journaltext verwendet den eindeutigen Namen des WÖk-Indexes", () => {
  const html = fs.readFileSync("blog/gesellschaftliche-innovationsdividende.html", "utf8");
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  assert.match(main, /WÖk-Netto-Wirkungsindex/);
  assert.doesNotMatch(main, /\bNWI\b/);
});

test("Fachliche Standhinweise erscheinen an den hinterlegten Lesepfaden", () => {
  const notes = json("content/publications/innovationsdividende/lesehinweise.json");
  for (const { path } of notes) {
    const html = fs.readFileSync(path, "utf8");
    assert.equal(html.split("<!-- innovation-reference-v1:start -->").length - 1, 1, path);
    assert.match(html, /Fachliche Ergänzung vom 29\.11\.2026/);
  }
});
