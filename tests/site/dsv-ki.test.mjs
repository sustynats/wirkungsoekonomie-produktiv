import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {copyPrompt} from '../../assets/js/dsv-ki.js';

const read = file => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const packageData = JSON.parse(read('content/ki-brandmauer/systeme.json'));
const master = JSON.parse(read('content/ki-brandmauer/master.json'));
const {version} = master;
const html = read('ki-brandmauer/index.html');
const decode = value => value.replace(/&(?:amp|lt|gt|quot|#39);/g, match => ({
  '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#39;':"'",
})[match]);

test('DSV-KI renders all six systems and Rückbau without requiring JavaScript', () => {
  assert.deepEqual(packageData.systems.map(system => system.id), ['chatgpt','claude','codex','gemini','grok','generic']);
  for (const {id, docs, checked} of packageData.systems) {
    const panel = html.match(new RegExp(`<article[^>]*id="system-${id}"[^>]*>[\\s\\S]*?</article>`))?.[0];
    assert.ok(panel, id);
    assert.doesNotMatch(panel.split('>')[0], /\bhidden\b/);
    assert.ok(html.includes(`href="#system-${id}"`));
    assert.ok(panel.includes(`href="#rueckbau-${id}"`));
    assert.ok(panel.includes(`id="rueckbau-${id}"`));
    assert.ok(panel.includes(`datetime="${checked}"`));
    for (const label of ['Einrichten','Testen','Version aktualisieren','Pausieren','Vollständig entfernen','Frühere Konfiguration wiederherstellen']) assert.ok(panel.includes(label), id);
    for (const url of docs) assert.ok(panel.includes(url.replaceAll('&','&amp;')), id);
  }
  assert.match(html, /rel="canonical" href="https:\/\/wirkungsoekonomie\.de\/ki-brandmauer\//);
  assert.doesNotMatch(html, /name="robots"[^>]+noindex/);
  assert.match(html, /search_section" content="Praxis &amp; Tools"/);
  assert.doesNotMatch(html, /ki-brandmauer\/<\/loc>/);
  assert.doesNotMatch(html, /<script[^>]+src="(?:https?:|[^"]*main\.js)|data-woek-newsletter/);
  assert.match(html, /connect-src 'none'/);
});

test('each displayed prompt exactly matches its download and versions stay aligned', () => {
  const pattern = /<textarea[^>]*>\n([\s\S]*?)<\/textarea>[\s\S]*?<a[^>]*href="dateien\/([^"]+)" download>Datei speichern/g;
  const pairs = [...html.matchAll(pattern)];
  assert.equal(pairs.length, packageData.systems.reduce((sum, system) => sum + system.promptFiles.length, 0));
  for (const [,text, file] of pairs) {
    assert.ok(file.includes(`v${version}`));
    assert.equal(decode(text), read(`ki-brandmauer/dateien/${file}`), file);
    if (file.endsWith('.txt')) assert.ok(decode(text).length <= 1500);
  }
  const sources = [...html.matchAll(/class="dsv-cite" href="#([a-z]+\d+)"/g)];
  assert.ok(sources.length >= 11);
  for (const [,id] of sources) assert.ok(html.includes(`<li id="${id}">`));
  const tests = JSON.parse(read(`ki-brandmauer/dateien/dsv-ki-testfaelle-v${version}.json`));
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
  const files = root => read(`ki-brandmauer/dateien/${root}`);
  const downloaded = JSON.parse(files(`dsv-ki-master-v${version}.json`));
  assert.deepEqual(downloaded.rules, master.rules);
  assert.equal(downloaded.status, 'Zur Veröffentlichung freigegeben');
  const short = files(`dsv-ki-kurz-v${version}.txt`);
  const long = files(`dsv-ki-lang-v${version}.md`);
  const agents = files(`dsv-ki-agents-v${version}.md`);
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
      assert.equal(createHash('sha256').update(files(file)).digest('hex'), expected, file);
    }
  }
});

test('the revised page puts the Belgian basis before setup and explains distinct test conditions', () => {
  const ordered = ['warum','wallonien','grundlagen','propaganda','regeln','einrichten','testen','deaktivieren','quellen','versionen'];
  const positions = ordered.map(id => html.indexOf(`id="${id}"`));
  assert.ok(positions.every((value, i) => value > (positions[i - 1] ?? -1)));
  assert.match(html, /22,66 %/);
  assert.match(html, /2,83 %/);
  const tests = JSON.parse(filesForTests());
  assert.equal(tests.cases.length, 20);
  assert.ok(tests.cases.every(item => item.criteria.length && item.failures.length));
  function filesForTests() { return read(`ki-brandmauer/dateien/dsv-ki-testfaelle-v${version}.json`); }
});
