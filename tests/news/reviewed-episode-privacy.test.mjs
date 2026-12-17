import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { textForProductionNameCheck } from '../../scripts/quality/reviewed-public-references.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const catalogFile = 'data/news/personal-editorials.json';
const analysisId = 'woek-personal-20a165c154900783';
const edition = JSON.parse(fs.readFileSync(path.join(root, catalogFile), 'utf8'))
  .editions.find(item => item.analysis_id === analysisId);
const route = `/wirkungsticker/analyse/${edition.slug}/`;
const url = `https://wirkungsoekonomie.de${route}`;
const tagline = edition.subtitle;
const blocked = /\b(?:Claude|ChatGPT)\b/i;
const feedPath = '_site/wirkungsticker/feed.json';
const detailPath = `_site${route}index.html`;
const corePath = '_site/assets/search/search-core-0123456789abcdef.json';
const article = fs.readFileSync(path.join(root, `${route.slice(1)}index.html`), 'utf8');

function projection(relative) {
  return fs.readFileSync(path.join(root, relative.replace(/^_site\//, '')), 'utf8');
}

test('allows only reviewed name references in generated routes, feeds and the source index', () => {
  // The permanent article keeps the approved references. Recent listings and
  // feeds may rotate the article out as new editions are published.
  assert.equal(blocked.test(article), true, detailPath);
  const files = [detailPath, '_site/wirkungsticker/analysen/index.html', '_site/news/feed.json', feedPath,
    '_site/wirkungsticker/analyse/feed.xml', '_site/wirkungsticker/data/stories.json', 'assets/search/search-index.json'];
  for (const file of files) {
    const checked = textForProductionNameCheck(root, file, projection(file));
    assert.equal(blocked.test(checked), false, file);
  }
  const entries = [{ url: route, description: tagline }];
  assert.doesNotMatch(textForProductionNameCheck(root, corePath, JSON.stringify(entries)), blocked);
});

test('projections leave additional or unrelated production references visible to the gate', () => {
  const detail = article + '<p>Drafted with Claude.</p>';
  assert.match(textForProductionNameCheck(root, detailPath, detail), /Drafted with Claude/);
  const edited = article.replace(edition.content_hash, '0'.repeat(64));
  assert.equal(textForProductionNameCheck(root, detailPath, edited), edited);
  const sameTitleElsewhere = { url: '/anderer-beitrag/', description: tagline };
  const duplicated = [{ url: route, description: tagline }, { url: route, description: tagline }];
  const unrelated = [{ url: route, description: tagline }, sameTitleElsewhere];
  assert.match(textForProductionNameCheck(root, corePath, JSON.stringify(unrelated)), blocked);
  assert.match(textForProductionNameCheck(root, corePath, JSON.stringify(duplicated)), blocked);
  const overridden = { id: url, url, summary: tagline + ' Erstellt mit ChatGPT.' };
  assert.match(textForProductionNameCheck(root, feedPath, JSON.stringify({ items: [overridden] })), /Erstellt mit ChatGPT/);
  const unrelatedItem = { url: 'https://wirkungsoekonomie.de/anderer-beitrag/', summary: 'Erstellt mit ChatGPT.' };
  const rotatedFeed = JSON.stringify({ items: [unrelatedItem] });
  assert.equal(textForProductionNameCheck(root, feedPath, rotatedFeed), rotatedFeed);
});

test('a stale approved hash or any unrelated privacy finding still blocks publication', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewed-episode-privacy-'));
  try {
    fs.mkdirSync(path.join(temp, path.dirname(catalogFile)), { recursive: true });
    const sourceFile = path.join(temp, catalogFile);
    const touched = { ...edition, body_markdown: edition.body_markdown + '\nChanged text.' };
    fs.writeFileSync(sourceFile, JSON.stringify({ editions: [touched] }));
    assert.equal(textForProductionNameCheck(temp, detailPath, article), article);

    fs.writeFileSync(sourceFile, JSON.stringify({ editions: [edition] }));
    const page = path.join(temp, detailPath);
    fs.mkdirSync(path.dirname(page), { recursive: true });
    fs.writeFileSync(page, article + `<p>${['', 'home', 'example', 'private.txt'].join('/')}</p>`);
    const run = spawnSync(process.execPath, [path.join(root, 'scripts/quality/check-public-artifact-privacy.mjs')], {
      cwd: temp, encoding: 'utf8',
    });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /local (?:home or temporary directory|Linux home path)/);
    assert.doesNotMatch(run.stderr, /unreviewed production name/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
