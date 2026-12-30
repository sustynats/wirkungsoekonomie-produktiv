import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {renderSiteFooter,renderFooterNewsletter,renderFormerFooterLinks,loadNavigation} from '../../scripts/lib/site-shell.mjs';
import {normalizeSiteFooter} from '../../scripts/site/normalize-site-footer.mjs';
import {assertPollScriptPolicy} from '../../scripts/polls/privacy.mjs';

test('footer uses navigation data once per destination',()=>{
  const navigation=loadNavigation();navigation.footerGroups[0].items[0].label='changed label';
  const footer=renderSiteFooter('../',navigation);
  assert.match(footer,/changed label/);
  const hrefs=[...footer.matchAll(/\bhref="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(hrefs.length,new Set(hrefs).size);
  assert.doesNotMatch(footer,/<form|<script|data-woek-newsletter/);
});
test('artifact normalization omits the deferred English link from the compact footer', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'public-footer-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const file = path.join(directory, '_site', 'beispiel', 'index.html');
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const before = '<body><main>Existing public content</main></body>';
  fs.writeFileSync(file, before);
  const englishLink = 'href="../en/"';
  assert.ok(normalizeSiteFooter(before, '../').includes(englishLink));
  const script = fileURLToPath(new URL('../../scripts/site/normalize-site-footer.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--artifact'], {cwd:directory});
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /Existing public content/);
  assert.match(html, /Impressum/);
  assert.doesNotMatch(html, /href="(?:\.\.\/|\/)en\/"/);
  const origin='https://wirkungsoekonomie.de/beispiel/';
  const destinations=page=>[...page.matchAll(/\bhref="([^"]+)"/g)].map(([,href])=>new URL(href,origin).href);
  const expected=destinations(renderSiteFooter('../')).filter(href=>href!=='https://wirkungsoekonomie.de/en/');
  assert.deepEqual(destinations(html),expected);
  assert.match(html, /href="\/impressum\.html"/);
  execFileSync(process.execPath, [script, '--artifact'], {cwd:directory});
  assert.equal(fs.readFileSync(file,'utf8'),html);
});
test('missing and old global footers become the same footer; article footer remains',()=>{
  const article='<main><article>Unchanged text<footer class="article-footer">Article source</footer></article></main>';
  const missing=normalizeSiteFooter('<body>'+article+'</body>','../');
  const old=normalizeSiteFooter('<body>'+article+'<footer class="site-footer">Old navigation</footer></body>','../');
  assert.equal(missing,old);assert.ok(missing.includes(article));
  assert.equal(normalizeSiteFooter(missing,'../'),missing);
});
test('unclassified article footer is retained byte for byte',()=>{
  const article='<main><article><p>Evidence and attribution</p><footer><a href="source.html">Source</a></footer></article></main>';
  const result=normalizeSiteFooter('<body>'+article+'</body>');
  assert.ok(result.includes(article));
  assert.equal((result.match(/<footer/g)||[]).length,2);
  assert.equal(normalizeSiteFooter(result),result);
});
test('existing release link survives both source-package and committed-page builds',()=>{
  const local=renderFormerFooterLinks('portale/index.html','../');
  assert.match(local,/href="\.\.\/website-1-0-release\/">Releasebericht/);
  const before='<body><main>Unchanged portal text</main>'+local+renderSiteFooter('../')+'</body>';
  const result=normalizeSiteFooter(before,'../',local);
  assert.equal((result.match(/data-footer-links-migration/g)||[]).length,1);
  assert.equal(normalizeSiteFooter(result,'../',local),result);
  assert.equal(renderFormerFooterLinks('umfragen/private/index.html','../../'),'');
});
test('private poll keeps shared footer without cross-page newsletter identity',()=>{
  const before='<head><meta name="woek-private-interaction" content="true"><meta name="referrer" content="no-referrer"></head><body><main>Private question</main>'+renderSiteFooter('/')+renderFooterNewsletter('/')+'<script type="module" src="/assets/js/poll-visual.js"></script></body>';
  const result=normalizeSiteFooter(before,'/');
  assertPollScriptPolicy(result,{sensitive:true});
  assert.ok(result.includes(renderSiteFooter('/')));
  assert.doesNotMatch(result,/footer-newsletter-form|data-woek-newsletter-welcome/);
  assert.match(result,/Zum Wirkungsbrief anmelden/);
  assert.equal(normalizeSiteFooter(result,'/'),result);
});

for (const [action, file] of [['confirm', 'bestaetigen.html'], ['unsubscribe', 'abmelden.html']]) {
  test(`newsletter ${action} retains one runtime through source and artifact footer normalization`, () => {
    const before = fs.readFileSync(new URL(`../../newsletter/${file}`, import.meta.url), 'utf8');
    const result = normalizeSiteFooter(before, '../');
    assert.match(result, new RegExp(`data-woek-newsletter-landing="${action}"`));
    assert.equal((result.match(/<script\b[^>]*assets\/js\/newsletter\.js[^>]*><\/script>/g) || []).length, 1);
    assert.doesNotMatch(result, /data-woek-newsletter(?:\s|>)|footer-newsletter-form/);
    assert.match(result, /assets\/js\/newsletter\.js\?v=20261119-smtp-repair/);
    assert.equal(normalizeSiteFooter(result, '../'), result);
  });
}

test('canonical newsletter template loads the repaired client from a fresh cache key', () => {
  const newsletter = renderFooterNewsletter('../');
  assert.match(newsletter, /data-api-origin="https:\/\/130\.162\.217\.58\.sslip\.io"/);
  assert.match(newsletter, /src="\.\.\/assets\/js\/newsletter\.js\?v=20261119-smtp-repair"/);
  const before = '<body><main>Existing public content</main>' + renderSiteFooter('../') + newsletter + '</body>';
  const result = normalizeSiteFooter(before, '../');
  assert.equal((result.match(/assets\/js\/newsletter\.js/g) || []).length, 1);
  assert.equal(normalizeSiteFooter(result, '../'), result);
});
