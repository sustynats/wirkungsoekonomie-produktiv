import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { textForProductionNameCheck } from '../../scripts/quality/reviewed-public-references.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const catalogFile = 'data/news/personal-editorials.json';
const slug = 'wenn-der-chatbot-zum-gegenuber-wird-was-ki-mit-uns-macht-da6493';
const route = `wirkungsticker/analyse/${slug}/index.html`;
const artifactRoute = `_site/${route}`;
const article = fs.readFileSync(path.join(root, route), 'utf8');
const { editions } = JSON.parse(fs.readFileSync(path.join(root, catalogFile), 'utf8'));
const edition = editions.find(item => item.slug === slug);
const blockedName = /\bChatGPT\b/;

test('checks the reviewed subject reference only for the matching release page', () => {
  assert.match(article, blockedName);
  assert.doesNotMatch(textForProductionNameCheck(root, artifactRoute, article), blockedName);
  assert.equal(textForProductionNameCheck(root, '_site/other/index.html', article), article);

  const changedHash = article.replace(edition.content_hash, '0'.repeat(64));
  assert.equal(textForProductionNameCheck(root, artifactRoute, changedHash), changedHash);
  const addedName = article + '<p>Erstellt mit ChatGPT.</p>';
  assert.match(textForProductionNameCheck(root, artifactRoute, addedName), /Erstellt mit ChatGPT/);
  const duplicatedArticle = article + article;
  assert.match(textForProductionNameCheck(root, artifactRoute, duplicatedArticle), blockedName);
});

test('requires a unique matching source edition with valid content bytes', (context) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatbot-episode-privacy-'));
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  assert.equal(textForProductionNameCheck(temp, artifactRoute, article), article);

  const source = path.join(temp, catalogFile);
  fs.mkdirSync(path.dirname(source), { recursive: true });
  const tampered = { ...edition, body_markdown: edition.body_markdown + '\nChanged text.' };
  fs.writeFileSync(source, JSON.stringify({ editions: [tampered] }));
  assert.equal(textForProductionNameCheck(temp, artifactRoute, article), article);
  fs.writeFileSync(source, JSON.stringify({ editions: [edition, edition] }));
  assert.equal(textForProductionNameCheck(temp, artifactRoute, article), article);
});
