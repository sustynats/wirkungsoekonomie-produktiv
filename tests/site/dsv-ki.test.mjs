import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {copyPrompt} from '../../assets/js/dsv-ki.js';

const read = file => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const packageData = JSON.parse(read('content/ki-brandmauer/systeme.json'));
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
    for (const label of ['Einrichten','Testen','Pausieren','Vollständig entfernen']) assert.ok(panel.includes(label), id);
    for (const url of docs) assert.ok(panel.includes(url.replaceAll('&','&amp;')), id);
  }
  assert.match(html, /rel="canonical" href="https:\/\/wirkungsoekonomie\.de\/ki-brandmauer\//);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.match(html, /search_section" content="Praxis &amp; Tools"/);
  assert.doesNotMatch(html, /ki-brandmauer\/<\/loc>/);
  assert.doesNotMatch(html, /<script[^>]+src="(?:https?:|[^"]*main\.js)|data-woek-newsletter/);
  assert.match(html, /connect-src 'none'/);
});

test('each displayed prompt exactly matches its download and versions stay aligned', () => {
  const pattern = /<textarea[^>]*>\n([\s\S]*?)<\/textarea>[\s\S]*?<a[^>]*href="dateien\/([^"]+)" download>Datei speichern/g;
  const pairs = [...html.matchAll(pattern)];
  assert.equal(pairs.length, 12);
  for (const [,text, file] of pairs) {
    assert.ok(file.includes(`v${packageData.version}`));
    assert.equal(decode(text), read(`ki-brandmauer/dateien/${file}`), file);
    if (file.endsWith('.txt')) assert.ok(decode(text).length <= 1500);
  }
  const sources = [...html.matchAll(/class="dsv-cite" href="#(q\d+)"/g)];
  assert.ok(sources.length >= 11);
  for (const [,id] of sources) assert.ok(html.includes(`<li id="${id}">`));
  const tests = JSON.parse(read(`ki-brandmauer/dateien/dsv-ki-testfaelle-v${packageData.version}.json`));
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
