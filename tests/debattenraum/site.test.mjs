import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const read = (file) => readFileSync(file, 'utf8');
const readPage = (route = '') => read('debattenraum/' + route + 'index.html');
const origin = 'https://wirkungsoekonomie.de';
const routes = ['', 'regeln/', 'wissen/', 'mitmachen/', 'hosts/', 'material/', 'kontakt/', 'datenschutz/', 'nutzungsbedingungen/'];

test('Public routes, search metadata, share image and staging visibility', () => {
  const sitemap = read('sitemap.xml');
  for (const route of routes) {
    const url = origin + '/debattenraum/' + route;
    const html = readPage(route);
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    for (const tag of ['property="og:image"', 'name="twitter:image"']) {
      assert.ok(html.includes(tag + ' content="' + origin + '/debattenraum/assets/vorschau-graffiti.jpg"'));
    }
    assert.match(html, /debattenraum\.css\?v=[0-9a-f]+"[^>]*>\s*<link rel="stylesheet" href="\/debattenraum\/assets\/debattenraum-graffiti\.css\?v=[0-9a-f]+"/);
    assert.ok(sitemap.includes('<loc>' + url + '</loc>'));
    assert.match(html, /<meta name="robots" content="index, follow">/);
    assert.equal(html.match(/<h1(?:\s|>)/g)?.length, 1);
    assert.doesNotMatch(html, /igel-pop-|#143b43|#226b61/i);
    assert.match(html, /rel="icon" href="\/debattenraum\/assets\/igel-was_rund\.svg"/);
    for (const [, asset] of html.matchAll(/(?:href|src)="(\/debattenraum\/[^"#?]+)(?:\?[^"#]*)?"/g)) {
      if (asset.endsWith('/')) assert.ok(existsSync(asset.slice(1) + 'index.html'), asset);
      else assert.ok(existsSync(asset.slice(1)), asset);
    }
  }
  for (const route of ['auth/tiktok/callback/','verwaltung/']) {
    assert.match(readPage(route), /noindex, nofollow/);
    assert.ok(!sitemap.includes(origin + '/debattenraum/' + route));
  }
  assert.match(read('debattenraum/assets/konfiguration.js'), /export const endpoint = '';/);
  assert.match(readPage('mitmachen/'), /Die Anmeldung ist geschlossen\. Wir warten auf TikToks Freigabe\./);
  assert.match(readPage('mitmachen/'), /data-login hidden/);
  assert.match(readPage('mitmachen/'), /data-tiktok disabled>Mit TikTok bestätigen/);
  assert.match(readPage('mitmachen/'), /id="tiktok-test" data-membership/);
  const callback = readPage('auth/tiktok/callback/');
  assert.match(callback, /data-oauth-retry href="\/debattenraum\/mitmachen\/"/);
  assert.doesNotMatch(callback, /Die Bestätigung wird geprüft/);
  assert.doesNotMatch(readPage('mitmachen/'), /type="email"|Anmeldelink|Profilcode anfordern/);
  assert.match(readPage('mitmachen/'), /bleibt jede Teilnahme privat\./);
  assert.doesNotMatch(readPage('mitmachen/'), /Dem Bündnis beitreten/);
  for (const route of ['', 'mitmachen/', 'material/']) {
    assert.doesNotMatch(readPage(route), /data-directory|data-public-choice|name="public"|Diese Hosts machen mit|Abzeichen zur Charta|badge\.png/);
  }
  assert.ok(!existsSync('debattenraum/assets/badge.png'));
  const homepage = readPage();
  assert.match(homepage, /<title>Bündnis für demokratische Debattenräume<\/title>/);
  assert.match(homepage, /<h2>Denk an die drei Igel!<\/h2>/);
  assert.match(homepage, /class="nav-cta" href="\/debattenraum\/mitmachen\/">Charta<\/a>/);
  assert.doesNotMatch(homepage, /Schließe dich dem Bündnis an|>Mitmachen</);
  assert.match(homepage, /class="graffiti-wand"><picture>\s*<source[^>]+graffiti-wand-640\.webp[^>]*>\s*<img[^>]+graffiti-wand-1280\.webp[^>]+fetchpriority="high"/);
  assert.match(homepage, /id="beitritt"[^>]*>[^]*?<img class="plaque"[^>]+logo-debattenraeume\.svg/);
  assert.match(readPage('hosts/'), /Hey, denk an die Igelz!/);
  const searchEntrypoints = JSON.parse(read('assets/search/search-curated-entrypoints.json'));
  const debate = searchEntrypoints.find(entry => entry.url === '/debattenraum/');
  assert.ok(debate.match.includes('demokratische debattenräume'));
  assert.ok(searchEntrypoints.some(entry => entry.url === '/debattenraum/regeln/'));
  assert.match(homepage, /href="\/debattenraum\/datenschutz\/">Datenschutz</);
  assert.match(homepage, /href="\/debattenraum\/nutzungsbedingungen\/">Nutzungsbedingungen</);
});

test('Debattenraum copy uses short hyphens and avoids the reported formula', () => {
  const sources = readdirSync('content/debattenraum').map(file => 'content/debattenraum/' + file);
  const pages = [...routes, 'auth/tiktok/callback/', 'verwaltung/'].map(route => 'debattenraum/' + route + 'index.html');
  const assets = ['debattenraum.js', 'einfuehrung.txt', 'einfuehrung.vtt', 'live-regeln.txt', 'charta-v1.0.txt'];
  for (const file of [...sources, ...pages, ...assets.map(name => 'debattenraum/assets/' + name)]) {
    const text = read(file);
    assert.doesNotMatch(text, /[\u2010-\u2015\u2212]|&(?:ndash|mdash);/u, file);
    assert.doesNotMatch(text, /\b(?:trägt|tragen|tragfähig\p{L}*)\b/iu, file);
  }
});

test('All compass situations and the charter render directly into HTML', () => {
  const scenarios = JSON.parse(read('content/debattenraum/kompass.json')).situations;
  const html = readPage('hosts/');
  const homepage = readPage();
  const groups = JSON.parse(read('content/debattenraum/praxis.json')).schutzbereiche;
  assert.equal(scenarios.length, 26);
  assert.equal(new Set(scenarios.map(({ id }) => id)).size, 26);
  assert.equal(scenarios.filter(({ rules }) => rules?.length).length, 10);
  for (const { id, label, topic, claim } of groups) {
    assert.ok(homepage.includes('href="#' + id + '"'));
    assert.ok(homepage.includes(label + ' - ' + topic));
    assert.ok(homepage.includes(id === 'wer' ? 'Ich schütze die Bühne.' : claim));
    assert.ok(readPage('wissen/').includes('id="schutz-' + id + '"'));
  }
  for (const row of scenarios) {
    const section = html.split('id="kompass-' + row.id + '"')[1]?.split('</details>')[0];
    assert.ok(homepage.includes('href="/debattenraum/hosts/#kompass-' + row.id + '"'), row.id);
    assert.ok(section?.includes(row.example), row.id);
    assert.ok(section.includes(row.action[0].toUpperCase() + row.action.slice(1)), row.id);
    for (const id of row.rules ?? []) {
      assert.ok(section.includes('/debattenraum/regeln/#' + id), row.id);
      assert.ok(readPage('regeln/').includes('id="' + id + '"'));
    }
  }
  const charter = read('content/debattenraum/charta.txt');
  assert.equal(charter, read('debattenraum/assets/charta-v1.0.txt'));
  const hash = createHash('sha256').update(charter).digest('hex');
  const membership = readPage('mitmachen/');
  assert.ok(membership.includes(hash));
  assert.match(membership, /Selbstverpflichtung · Version 2\.0/);
  assert.equal(membership.match(/data-charter-hash=/g)?.length, 1);
  assert.match(membership, /Ich stimme der Charta \(Version 1\.0\)/);
  assert.equal(read('debattenraum/assets/charta-v2.0.txt'), read('content/debattenraum/selbstverpflichtung-v2.0.md'));
  const clauses = charter.trim().split('\n').slice(2);
  assert.equal(groups.flatMap(group => group.charter).sort((a, b) => a - b).join(), '1,2,3,4,5,6,7');
  for (const [index, clause] of clauses.entries()) {
    const group = groups.find(({ charter }) => charter.includes(index + 1));
    assert.ok(membership.includes(group.label + ' - ' + group.topic + '</span> ' + clause.replace(/^\d+\. /, '')));
  }
  assert.ok(read('ops/debattenraum/supabase/migrations/20261203000100_debate_membership.sql').includes(hash));
});

test('Rulebook has 25 stable, collapsed rules, printable examples and matching Markdown', () => {
  const html = readPage('regeln/');
  const ids = [...html.matchAll(/<details class="rule-detail" id="((?:wer|was|wie)-\d+)">/g)].map(([, id]) => id);
  const expected = Object.entries({wer:8, was:7, wie:10}).flatMap(([area, count]) => Array.from({length:count}, (_, index) => {
    const id = area + '-' + (index + 1);
    assert.ok(read('debattenraum/assets/regelwerk-' + area + '-v1.0.txt').includes('### ' + area.toUpperCase() + '.' + (index + 1) + ' - '));
    return id;
  }));
  assert.deepEqual(ids, expected);
  assert.equal(readPage().match(/<details id="praxis-\d+">/g)?.length, 8);
  for (const criterion of ['Diskriminierung, Hass und Gewalt', 'Leugnung und Rechtfertigung von Völkermord', 'Ungleichwertigkeit von Menschen und ungleiche Grundrechte', 'Angriff auf demokratische Rechte und Freiheiten']) assert.ok(html.includes(criterion));
  assert.match(readPage('wissen/'), /gallilex\.cfwb\.be.*#page=6/);
  assert.match(readPage('wissen/'), /Deutscher Pressekodex/);
  const homepage = readPage();
  const knowledge = readPage('wissen/');
  assert.doesNotMatch(homepage, /gallilex|Pressekodex/);
  assert.match(homepage, /Was wir von Wallonien lernen können/);
  const matrix = knowledge.split('<table class="rule-table">')[1].split('</table>')[0];
  assert.deepEqual([...matrix.matchAll(/regeln\/#((?:wer|was|wie)-\d+)/g)].map(([, id]) => id), expected);
  for (const [, id] of matrix.matchAll(/href="#([^"]+)"/g)) assert.ok(knowledge.includes('id="' + id + '"'), id);
  assert.equal(knowledge.match(/<details id="ndm-\d{4}" data-linked-detail>/g)?.length, 4);
  const checklist = JSON.parse(read('content/debattenraum/host-checkliste.json'));
  assert.deepEqual(checklist.map(([, items]) => items.length), [6, 7, 6]);
  const download = read('debattenraum/assets/host-checkliste.txt');
  for (const item of checklist.flatMap(([, items]) => items)) {
    assert.ok(readPage('hosts/').includes(item), item);
    assert.ok(download.includes('[ ] ' + item), item);
  }
  assert.match(readPage('material/'), /host-checkliste\.txt/);
});

test('The home story connects all three graffiti badges to their scenes and retained references', () => {
  const homepage = readPage();
  const readingOrder = ['warum', 'vertiefen', 'nachpruefen'];
  let previous = -1;
  for (const id of readingOrder) {
    assert.ok(homepage.includes('href="#' + id + '"'));
    const position = homepage.indexOf('<section id="' + id + '"');
    assert.ok(position > previous);
    previous = position;
  }
  assert.ok(homepage.indexOf('<section id="belgien"') < homepage.indexOf('<section id="warum"'));
  assert.match(homepage, /<img src="\/debattenraum\/assets\/belgien-wallonien\.webp"[^>]+alt="[^"]*Wallonien/);
  assert.ok(homepage.includes('href="#wallonien-hintergrund"'));
  assert.match(readPage('wissen/'), /Artikel 19 und 25/);
  const scenes = [...homepage.matchAll(/<li class="wall wall-\d story-scene" id="(wer|was|wie)">([\s\S]*?)<\/li>\s*(?=<li class="wall|<\/ol>)/g)];
  assert.deepEqual(scenes.map(([, id]) => id), ['wer', 'was', 'wie']);
  const rulesPage = readPage('regeln/');
  const cues = {wer:'Mikrofon', was:'Kompass', wie:'Regelbuch'};
  for (const [, id, scene] of scenes) {
    assert.ok(scene.includes('/assets/igel-graffiti-' + id + '_rund.webp'));
    assert.ok(scene.includes('alt="Igel mit ' + cues[id] + '"'));
    assert.match(scene, /<blockquote>„.+“<\/blockquote>/);
    const references = [...scene.matchAll(/href="\/debattenraum\/regeln\/#([^"]+)"/g)];
    assert.ok(references.some(([, rule]) => rule.startsWith(id + '-')));
    for (const [, rule] of references) assert.ok(rulesPage.includes('id="' + rule + '"'));
  }
  for (const id of ['regeln', 'respekt', 'dialog', 'situationen', 'belgien', 'loesungen', 'praxis', 'beitritt', 'faq']) {
    assert.equal(homepage.split('id="' + id + '"').length, 2, id);
  }
  assert.match(homepage, /<summary>Die drei Antworten ansehen<\/summary>/);
});

test('Social artwork matches platform dimensions, including transparent overlay', () => {
  const sizes = {'vorschau.png':[1200,630],'info-karte.png':[1080,1080],'story-teaser.png':[1080,1920],'live-overlay.png':[1080,1920],'apple-touch-icon.png':[180,180]};
  for (const [file, [w, h]] of Object.entries(sizes)) {
    const png = readFileSync('debattenraum/assets/' + file);
    assert.equal(png.readUInt32BE(16), w);
    assert.equal(png.readUInt32BE(20), h);
    if (file === 'live-overlay.png') assert.equal(png[25], 6);
  }
});

test('Production shell normalizers preserve the Debattenraum pages and update regular pages', () => {
  const temp = mkdtempSync(join(tmpdir(), 'debattenraum-shell-'));
  try {
    mkdirSync(join(temp, 'assets/data'), { recursive: true });
    cpSync('assets/data/navigation.json', join(temp, 'assets/data/navigation.json'));
    const paths = [...routes, 'auth/tiktok/callback/', 'verwaltung/'].map(path => 'debattenraum/' + path);
    for (const path of paths) {
      mkdirSync(join(temp, path), { recursive: true });
      cpSync(path + 'index.html', join(temp, path, 'index.html'));
    }
    writeFileSync(join(temp, 'index.html'), '<html><head></head><body><main>Normal site page</main></body></html>');
    for (const normalizer of ['header','footer']) {
      execFileSync(process.execPath, [resolve('scripts/site/normalize-site-' + normalizer + '.mjs')], { cwd: temp });
    }
    for (const path of paths) assert.equal(read(join(temp, path, 'index.html')), read(path + 'index.html'), path);
    execFileSync(process.execPath, [resolve('scripts/quality/sanitize-public-library-formats.mjs'), '--check'], { cwd: temp });
    const regular = read(join(temp, 'index.html'));
    assert.match(regular, /class="site-header"/);
    assert.ok(regular.includes('<footer class="footer"'));
  } finally {
    rmSync(temp, { force: true, recursive: true });
  }
});
