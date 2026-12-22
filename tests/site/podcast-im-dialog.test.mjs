import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  catalogPath, dialogPath, episodeIdentity, feedPath, loadDialog, rssCover, site, validateEpisode, webCover, writeDialog,
} from "../../scripts/podcast/im-dialog.mjs";

test("the dialog catalog only emits confirmed episodes and keeps their routes and GUIDs stable", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "podcast-dialog-"));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const write = (route, content) => {
    const file = path.join(root, route);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  const read = (route) => fs.readFileSync(path.join(root, route), "utf8");
  const save = (episodes) => write(catalogPath, JSON.stringify({
    ownerEmail: "podcast@example.org",
    episodes,
  }));
  const layout = () => ({ header: "", footer: "" });
  save([]);
  writeDialog(root, loadDialog(root), layout);
  assert.equal(fs.existsSync(path.join(root, feedPath)), false);
  assert.equal(fs.existsSync(path.join(root, dialogPath)), false);

  const first = {
    id: "S01E01", seasonTitle: "Wirtschaft und Wohlstand", title: "Testfolge & Quellen",
    subtitle: "Untertitel", description: "Erster Absatz\n\nZweiter Absatz", duration: 123,
    publishedAt: "2020-06-11T12:00:00+02:00", bytes: 846123, sha256: "a".repeat(64), explicit: false,
    sources: [{ label: "Quelle mit A & B", url: "https://example.org/?a=1&b=2" }],
  };
  const later = { ...first, id: "S03E02", seasonTitle: "Spätere Staffel", sha256: "b".repeat(64) };
  const candidate = validateEpisode({
    ...first, publishedAt: undefined, previewOnly: true,
    description: "Erster Absatz\n\n**Merkpunkte**\n- Erster Punkt\n- Zweiter Punkt",
    additionalNotes: "Musik: Freigegebener Credit.",
    disclosure: "Die Stimmen in diesem Dialog wurden digital erzeugt.",
  });
  const previewDir = path.join(root, "preview");
  writeDialog(previewDir, loadDialog(root), layout, { preview: true, candidate });
  const previewEpisode = read(`preview${dialogPath}s01e01/index.html`);
  assert.match(previewEpisode, /<strong>Merkpunkte<\/strong><\/p><ul><li>Erster Punkt<\/li>/);
  assert.match(previewEpisode, /Musik: Freigegebener Credit/);
  assert.match(previewEpisode, /src="\/audio\/Der_neue_Kompass_Im_Dialog_S01E01\.mp3"/);
  assert.doesNotMatch(read(`preview${feedPath}`), /<pubDate>/);
  assert.match(previewEpisode, /digital erzeugt\.[\s\S]*<audio controls/);
  assert.match(read(`preview${feedPath}`), /<description>Die Stimmen in diesem Dialog wurden digital erzeugt\.\n\nErster Absatz/);
  assert.match(read(`preview${dialogPath}index.html`), /href="\/podcast\/im-dialog\/s01e01\/"/);
  save([{ ...first, previewOnly: true }]);
  assert.throws(() => loadDialog(root), /freigabefähige Episodendatei/);
  write(rssCover, "fixture");
  write(webCover, "fixture");
  save([later, first]);
  writeDialog(root, loadDialog(root), layout);
  const feed = read(feedPath);
  const identity = episodeIdentity(first.id);
  assert.ok(feed.includes(`<guid isPermaLink="true">${identity.url}</guid>`));
  assert.ok(feed.includes(`<enclosure url="${identity.audio}" length="846123" type="audio/mpeg" />`));
  assert.ok(feed.includes(`<itunes:image href="${site + rssCover}"`));
  assert.ok(feed.includes("<itunes:duration>123</itunes:duration>"));
  assert.ok(feed.includes("<itunes:season>3</itunes:season>"));
  assert.equal((feed.match(/<item>/g) || []).length, 2);
  const seriesPage = read(`${dialogPath}index.html`);
  assert.match(seriesPage, /Wirtschaft und Wohlstand[\s\S]+Spätere Staffel/);
  assert.doesNotMatch(seriesPage, /Staffel 2/);
  const page = read(`${dialogPath}s01e01/index.html`);
  assert.ok(page.includes(site + webCover));
  assert.ok(page.includes("<p>Erster Absatz</p>\n<p>Zweiter Absatz</p>"));
  assert.ok(page.includes("https://example.org/?a=1&amp;b=2"));
  assert.ok(page.includes("<audio controls"));
  assert.doesNotMatch(page, /Folge auf Spotify/);
  writeDialog(root, loadDialog(root), layout);
  assert.equal(read(feedPath), feed);

  save([first, { ...later, id: first.id }]);
  assert.throws(() => loadDialog(root), /eindeutige Folgenkennung/);
  save([first, { ...later, sha256: first.sha256 }]);
  assert.throws(() => loadDialog(root), /eindeutige Veröffentlichungsdatei/);
  save([{ ...first, publishedAt: "2200-01-01T10:00:00Z" }]);
  assert.throws(() => loadDialog(root), /Veröffentlichungszeitpunkt/);
  save([{ ...first, description: "Redaktionell gestalteter Dialog mit digital erzeugten Stimmen." }]);
  assert.throws(() => loadDialog(root), /description/);
  save([first]);
  assert.throws(() => writeDialog(root, loadDialog(root), layout), /Übereinstimmung von Katalog/);
});
