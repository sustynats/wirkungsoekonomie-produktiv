import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {normalizePublicationTypography,hasNonstandardDash,isFrozenPublicationSource} from '../../scripts/lib/public-typography.mjs';
test('normalizes visible, encoded and typographic hyphens without changing numbers or markup',()=>{
  const input='<p title="Wirkung\u2014Beispiel">10\u201320 kg &ndash; A &mdash; B &#8212; C &#x2011; D: 50 \u2212 10 = 40</p>';
  const result='<p title="Wirkung-Beispiel">10-20 kg - A - B - C - D: 50 - 10 = 40</p>';
  assert.equal(normalizePublicationTypography(input),result);
  assert.equal(normalizePublicationTypography(result),result);
  assert.equal(hasNonstandardDash(result),false);
});

test('dialog podcast retains approved typography without changing the existing podcast rules', () => {
  const title = 'Der neue Kompass – Im Dialog';
  const markup = `<h1>${title}</h1><p>2026–2028</p>`;
  for (const route of ['podcast/im-dialog/index.html', 'podcast/im-dialog/s01e01/index.html', 'feeds/podcast-im-dialog.xml']) {
    assert.equal(normalizePublicationTypography(markup, route), markup);
  }
  assert.equal(normalizePublicationTypography(markup, 'podcast/index.html'), markup.replace('2026–2028', '2026-2028'));
  assert.equal(normalizePublicationTypography(markup, 'podcast/fruehere-folge/index.html'), markup.replaceAll('–', '-'));
  assert.equal(isFrozenPublicationSource('content/podcast/im-dialog.json'), true);
});

test('news source protection is bounded to its directory on both path formats',()=>{
  assert.equal(isFrozenPublicationSource('data/news/editorial-analyses.json'),true);
  assert.equal(isFrozenPublicationSource('data\\news\\snapshots\\source.json'),true);
  assert.equal(isFrozenPublicationSource('data/newsroom/index.html'),false);
  assert.equal(isFrozenPublicationSource('wirkungsticker/data/stories.json'),false);
});

test('both state projection passes preserve all operational news source roots',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'woek-state-news-scope-'));
  const workflow=fs.readFileSync(path.resolve(import.meta.dirname,'../../.github/workflows/state-sustainability-audit.yml'),'utf8');
  const commands=workflow.split('\n').map(line=>line.trim())
    .filter(line=>line.startsWith('node scripts/quality/normalize-publication-typography.mjs . --tracked '));
  const prefixes=['wirkungsticker/','news/','data/news/','content/news/','reports/'];
  assert.equal(commands.length,2);
  for(const command of commands)for(const prefix of prefixes)assert.ok(command.split(/\s+/).includes(`--exclude-source-prefix=${prefix}`));
  try{
    execFileSync('git',['init','--quiet',root]);
    const raw='{"summary":"Gepruefter Zeitraum 2026\u20132028"}\n';
    const sources=['wirkungsticker/item.json','news/item.json','data/news/item.json','content/news/reviews/item.json','reports/item.json'];
    for(const rel of [...sources,'begriffe/item.json']){
      const file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,raw);
    }
    execFileSync('git',['add','.'],{cwd:root});
    const script=path.resolve(import.meta.dirname,'../../scripts/quality/normalize-publication-typography.mjs');
    for(const command of commands){
      const flags=command.split(/\s+/).filter(value=>value.startsWith('--exclude-source-prefix='));
      execFileSync(process.execPath,[script,root,'--tracked',...flags],{cwd:root});
      for(const rel of sources)assert.equal(fs.readFileSync(path.join(root,rel),'utf8'),raw,rel);
    }
    assert.equal(fs.readFileSync(path.join(root,'begriffe/item.json'),'utf8'),raw.replace('\u2013','-'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('source normalizers preserve reviewed news bytes and hashes; public projections still normalize',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'woek-news-typography-'));
  const script=name=>path.resolve(import.meta.dirname,'../../scripts/quality',name);
  const put=(relative,text)=>{const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);return file;};
  const summary='Gepruefter Zeitraum 2026\u20132028 \u2014 unveraenderte Quelle.';
  const content_hash=crypto.createHash('sha256').update(summary).digest('hex');
  const source=JSON.stringify({source_snapshot:[{summary,editorial_review:{status:'approved',content_hash}}]},null,2)+'\n';
  const publicHtml='<main><h1>Zeitraum 2026\u20132028</h1><p>Pruefung \u2014 Einordnung &ndash; Quelle.</p></main>';
  try {
    execFileSync('git',['init','--quiet',root]);
    const sourceFile=put('data/news/editorial-analyses.json',source);
    const nestedSource=put('data/news/snapshots/source.md',summary+'\n');
    const page=put('wirkungsticker/index.html',publicHtml);
    const metadata=put('assets/data/article.json',JSON.stringify({title:'2026\u20132028'}));
    execFileSync('git',['add','.'],{cwd:root});
    execFileSync(process.execPath,[script('check-no-em-dash.mjs'),'--fix','data/news'],{cwd:root});
    execFileSync(process.execPath,[script('normalize-publication-typography.mjs'),root,'--tracked'],{cwd:root});
    execFileSync(process.execPath,[script('normalize-publication-typography.mjs'),root,'--tracked','--check'],{cwd:root});
    execFileSync(process.execPath,[script('check-no-em-dash.mjs'),'data/news'],{cwd:root});
    assert.equal(fs.readFileSync(sourceFile,'utf8'),source);
    assert.equal(fs.readFileSync(nestedSource,'utf8'),summary+'\n');
    const reviewed=JSON.parse(fs.readFileSync(sourceFile,'utf8')).source_snapshot[0];
    assert.equal(crypto.createHash('sha256').update(reviewed.summary).digest('hex'),reviewed.editorial_review.content_hash);
    assert.equal(fs.readFileSync(page,'utf8'),'<main><h1>Zeitraum 2026-2028</h1><p>Pruefung - Einordnung - Quelle.</p></main>');
    assert.deepEqual(JSON.parse(fs.readFileSync(metadata,'utf8')),{title:'2026-2028'});
    const artifact=path.join(root,'_site');
    const projection=put('_site/wirkungsticker/index.html',publicHtml);
    execFileSync(process.execPath,[script('normalize-publication-typography.mjs'),artifact],{cwd:root});
    execFileSync(process.execPath,[script('normalize-publication-typography.mjs'),artifact,'--check'],{cwd:root});
    assert.equal(fs.readFileSync(projection,'utf8'),fs.readFileSync(page,'utf8'));
    assert.equal(fs.readFileSync(sourceFile,'utf8'),source);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
