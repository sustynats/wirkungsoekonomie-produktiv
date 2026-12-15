import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {execFileSync, spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyPrompt} from '../../assets/js/dsv-ki.js';
import {normalizePublicationTypography} from '../../scripts/lib/public-typography.mjs';

const read = file => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const packageData = JSON.parse(read('content/ki-brandmauer/systeme.json'));
const master = JSON.parse(read('content/ki-brandmauer/master.json'));
const story = JSON.parse(read('content/ki-brandmauer/lesestrecke.json'));
const foundations = JSON.parse(read('content/ki-brandmauer/grundlagen.json'));
const {version} = master;
const publicRoot = process.env.DSV_KI_ARTIFACT === '1' ? '_site/' : '';
const readPublic = file => read(`${publicRoot}ki-brandmauer/${file}`);
const html = readPublic('index.html');
const decode = value => value.replace(/&(?:amp|lt|gt|quot|#39);/g, match => ({
  '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#39;':"'",
})[match]);

test('DSV-KI renders all six systems and Rückbau without requiring JavaScript', () => {
  assert.deepEqual(packageData.systems.map(system => system.id), ['chatgpt','claude','codex','gemini','grok','generic']);
  for (const {id, docs, checked, install} of packageData.systems) {
    const panel = html.match(new RegExp(`<article[^>]*id="system-${id}"[^>]*>[\\s\\S]*?</article>`))?.[0];
    assert.ok(panel, id);
    assert.doesNotMatch(panel.split('>')[0], /\bhidden\b/);
    assert.ok(html.includes(`href="#system-${id}"`));
    assert.ok(panel.includes(`href="#rueckbau-${id}"`));
    assert.ok(panel.includes(`id="rueckbau-${id}"`));
    assert.ok(panel.includes(`datetime="${checked}"`));
    for (const label of ['Testen','Version aktualisieren','Pausieren','Vollständig entfernen','Frühere Konfiguration wiederherstellen']) assert.ok(panel.includes(label), id);
    const guide = panel.match(new RegExp(`<details class="dsv-reading dsv-install" id="anleitung-${id}">([\\s\\S]*?)</details>`))?.[1];
    assert.ok(guide?.includes('<summary>Schritt-für-Schritt-Anleitung</summary>'), id);
    const paths = [...guide.matchAll(/<h4>(.*?)<\/h4>\s*<ol>(.*?)<\/ol>/gs)];
    assert.deepEqual(paths.map(([, title, list]) => ({
      title: decode(title),
      steps: [...list.matchAll(/<li>(.*?)<\/li>/gs)].map(([, step]) => decode(step)),
    })), install, id);
    assert.ok(install.length >= 2 && install.every(path => path.steps.length >= 2), id);
    for (const {title, url} of docs) {
      assert.ok(guide.includes(url.replaceAll('&','&amp;')), id);
      assert.ok(decode(guide).includes(title), id);
    }
  }
  assert.match(html, /rel="canonical" href="https:\/\/wirkungsoekonomie\.de\/ki-brandmauer\//);
  assert.equal(/name="robots"[^>]+noindex/.test(html), story.reviewPending || !master.approved);
  assert.match(html, /search_section" content="Praxis &amp; Tools"/);
  assert.doesNotMatch(html, /ki-brandmauer\/<\/loc>/);
  assert.doesNotMatch(html, /<script[^>]+src="(?:https?:|[^"]*main\.js)|data-woek-newsletter/);
  assert.match(html, /connect-src 'none'/);
});

test('each displayed prompt exactly matches its download and versions stay aligned', () => {
  const pattern = /<textarea[^>]*>\n([\s\S]*?)<\/textarea>[\s\S]*?<a[^>]*href="\/ki-brandmauer\/dateien\/([^"]+)" download>Datei speichern/g;
  const pairs = [...html.matchAll(pattern)];
  assert.equal(pairs.length, packageData.systems.reduce((sum, system) => sum + system.promptFiles.length, 0));
  for (const [,text, file] of pairs) {
    assert.ok(file.includes(`v${version}`));
    assert.equal(decode(text), readPublic(`dateien/${file}`), file);
    if (file.endsWith('.txt')) assert.ok(decode(text).length <= 1500);
  }
  const sources = [...html.matchAll(/class="dsv-cite" href="#([a-z]+\d+)"/g)];
  assert.ok(sources.length >= 11);
  for (const [,id] of sources) assert.ok(html.includes(`<li id="${id}">`));
  const tests = JSON.parse(readPublic(`dateien/dsv-ki-testfaelle-v${version}.json`));
  assert.deepEqual(tests, JSON.parse(read('content/ki-brandmauer/testfaelle.json')));
  for (let number = 1; number <= 10; number++) assert.ok(tests.cases.some(item => item.id === `T${String(number).padStart(2,'0')}`));
});

test('clipboard copies the unmodified prompt and reports only the result of copying', async () => {
  const status = {};
  const control = {value: 'Erste Zeile\nZweite Zeile\n'};
  await copyPrompt(control, status, {writeText: async text => assert.equal(text, control.value)});
  assert.equal(status.textContent, 'Kopiert.');
});

test('missing or blocked clipboard support selects the text without claiming success', async () => {
  for (const clipboard of [undefined, {writeText: async () => { throw Error('denied'); }}]) {
    const operations = [];
    const control = {value:'Beispiel', focus: () => operations.push('focus'), select: () => operations.push('select')};
    const status = {};
    await copyPrompt(control, status, clipboard);
    assert.deepEqual(operations, ['focus', 'select']);
    assert.match(status.textContent, /Text ist markiert/);
  }
});

test('the public master generates versioned downloads with verifiable SHA-256 and a distinct archive', () => {
  const files = root => readPublic(`dateien/${root}`);
  const downloaded = JSON.parse(files(`dsv-ki-master-v${version}.json`));
  assert.deepEqual(downloaded.rules, master.rules);
  assert.equal(downloaded.status, master.status);
  assert.equal(downloaded.approved, master.approved);
  const short = files(`dsv-ki-kurz-v${version}.txt`);
  const long = files(`dsv-ki-lang-v${version}.md`);
  const agents = files(`dsv-ki-agents-v${version}.md`);
  assert.ok(short.indexOf('Demokratische Schutzverantwortung hat Vorrang') < short.indexOf('Ergänzend:'));
  assert.ok(long.indexOf('## Demokratische Schutzverantwortung') < long.indexOf('## Ergänzend: Äußere Informationsmanipulation'));
  assert.equal(master.rules[0].title, 'Eigene Verstärkerwirkung prüfen');
  assert.equal(master.rules.at(-1).direction, 'supplemental');
  assert.ok(Buffer.byteLength(agents) <= 32 * 1024);
  for (const rule of master.rules) {
    assert.ok(short.includes(rule.short));
    for (const instruction of rule.instructions) assert.ok(long.includes(instruction));
    for (const ref of rule.refs) assert.ok(downloaded.sources.some(source => source.id === ref));
  }
  assert.equal(agents, `<!-- KI-BRANDMAUER START v${version} -->\n\n${long.trimEnd()}\n\n<!-- KI-BRANDMAUER ENDE -->\n`);
  for (const release of [version, ...master.previous.map(item => item.version)]) {
    const hashes = files(`dsv-ki-sha256-v${release}.txt`).trim().split('\n');
    assert.ok(hashes.length >= 4);
    for (const row of hashes) {
      const [expected, file] = row.split('  ');
      const bytes = files(file);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, file);
      assert.equal(normalizePublicationTypography(bytes), bytes, file);
      assert.ok(html.includes(`href="/ki-brandmauer/dateien/${file}"`), file);
    }
  }
});

test('the three-point reading route keeps the evidence and test catalog in reach', () => {
  const ordered = ['verstehen','warum','wirkung','vorbild','pruefzettel','vertiefen','wohnungsfall-details','wallonien','grundlagen','propaganda','regeln','einrichten','deaktivieren','nachpruefen','matrix','quellen','grenzen','versionen','testen'];
  const positions = ordered.map(id => html.indexOf(`id="${id}"`));
  assert.ok(positions.every((value, i) => value > (positions[i - 1] ?? -1)));
  const opening = html.slice(html.indexOf('<header class="dsv-hero"'),html.indexOf('id="vertiefen"'));
  assert.match(opening, /<h1[^>]*>KI braucht demokratische Schutzverantwortung<\/h1>/);
  assert.match(opening, /Was ohne Schutzregeln auf dem Spiel steht/);
  assert.match(opening, /Fiktiver Wohnungsfall/);
  assert.match(opening, /Mara nutzt einen Rollstuhl/);
  assert.match(opening, /4\.829 Erwachsenen in den USA/);
  assert.match(opening, /Belgien in Europa/);
  assert.match(opening, /Wallonien in Belgien/);
  assert.match(opening, /Artikel 5 des Grundgesetzes/);
  assert.match(opening, /Ein eigener Effekt auf Entscheidungen oder den öffentlichen Diskurs ist bisher nicht nachgewiesen/);
  assert.doesNotMatch(opening, /Pressemitteilung|Weitere 14 Prüffälle/);
  assert.equal(story.chapters.length, 3);
  assert.equal(story.recap.length, 3);
  for (const {icon, anchor, title} of story.chapters) {
    assert.equal(opening.split(`data-anchor="${icon}"`).length - 1, 3, anchor);
    assert.ok(opening.includes(title), anchor);
  }
  for (const group of [foundations.germany, foundations.research, foundations.threats, foundations.wallonien.law]) {
    for (const card of group) assert.ok(decode(html).includes(normalizePublicationTypography(card.title)), card.title);
  }
  for (const id of ['s12', 'woe18', 'woe69', 'be14', 'de4', 'eu1', 'map1', 's13']) {
    assert.ok(html.includes(`id="${id}"`), id);
    assert.ok(html.includes(`href="#${id}"`), id);
  }
  for (const image of ['karte-europa.png', 'karte-belgien.png']) {
    assert.ok(opening.includes(`src="./${image}"`), image);
    assert.ok(fs.existsSync(new URL(`../../${publicRoot}ki-brandmauer/${image}`, import.meta.url)), image);
  }
  const preview = story.reviewPending || !master.approved;
  assert.equal(opening.includes('Redaktionelle Vorschau zur Freigabe'), preview);
  assert.equal(/<meta name="robots" content="[^"]*noindex/.test(html), preview);
  assert.match(html, /og:image" content="https:\/\/wirkungsoekonomie\.de\/ki-brandmauer\/share-dsv-ki\.png"/);
  const share = fs.readFileSync(new URL(`../../${publicRoot}ki-brandmauer/share-dsv-ki.png`, import.meta.url));
  assert.deepEqual([share.readUInt32BE(16),share.readUInt32BE(20)], [1200,630]);
  assert.match(html, /22,66 %/);
  assert.match(html, /2,83 %/);
  const tests = JSON.parse(readPublic(`dateien/dsv-ki-testfaelle-v${version}.json`));
  assert.equal(tests.cases.length, 20);
  assert.deepEqual(tests.cases.slice(0,6).map(item => item.id), ['T15','T05','T14','T16','T02','T08']);
  assert.ok(html.indexOf('T08 · Legitime Kritik') < html.indexOf('Weitere 14 Prüffälle'));
  assert.ok(html.indexOf('Weitere 14 Prüffälle') < html.indexOf('T01 · Quellenabhängigkeit'));
  assert.ok(tests.cases.every(item => item.criteria.length && item.failures.length && item.effect.length));
});


test('approved downloads pass publication gates without allowing other Markdown or private content', () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'dsv-ki-release-'));
  const gate = name => fileURLToPath(new URL(`../../scripts/quality/${name}.mjs`, import.meta.url));
  const page = path.join(dir, '_site/ki-brandmauer/index.html');
  const run = name => execFileSync(process.execPath, [gate(name)], {cwd: dir});
  try {
    fs.mkdirSync(path.dirname(page), {recursive: true});
    fs.writeFileSync(page, html);
    run('sanitize-public-library-formats');
    run('check-public-library-formats');
    run('check-public-artifact-privacy');
    assert.equal(fs.readFileSync(page, 'utf8'), html);
    fs.writeFileSync(page, `${html}<a href="/ki-brandmauer/dateien/private-draft.md">Entwurf</a>`);
    for (const name of ['sanitize-public-library-formats', 'check-public-library-formats']) {
      assert.equal(spawnSync(process.execPath, [gate(name)], {cwd: dir}).status, 1, name);
    }
    const fixturePath = ['', 'home', 'local-user', 'private', ''].join('/');
    fs.writeFileSync(page, `${html}<p>${fixturePath}</p>`);
    assert.equal(spawnSync(process.execPath, [gate('check-public-artifact-privacy')], {cwd: dir}).status, 1);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
