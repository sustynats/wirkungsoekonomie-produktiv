import fs from 'node:fs';
import path from 'node:path';
import { escape } from '../news/editorial-markdown.mjs';
import { PERSONAL_FILE, validatePersonalEdition } from '../news/personal-editorial.mjs';

// The product names in this episode are the subject of the approved text and
// its sources. Bind their use to the exact approved revision and projection.
const slug = 'ki-kann-viel-aber-wer-tragt-die-folgen-20a165';
const analysisId = 'woek-personal-20a165c154900783';
const contentHash = '4e2f5a2cf7a579be49836803b2cb362d276398772f07aa83b0dba6973b44ae7a';
const route = `/wirkungsticker/analyse/${slug}/`;
const url = `https://wirkungsoekonomie.de${route}`;
const detail = `_site${route}index.html`;
const overview = '_site/wirkungsticker/analysen/index.html';
const rss = '_site/wirkungsticker/analyse/feed.xml';
const feeds = new Set(['_site/news/feed.json', '_site/wirkungsticker/feed.json']);
const stories = '_site/wirkungsticker/data/stories.json';
const fullSearch = 'assets/search/search-index.json';
const browserCore = /^_site\/assets\/search\/search-core-[a-f0-9]{16}\.json$/;
const productName = /\b(?:Claude|ChatGPT)\b/gi;
const passages = [
  'So erzählt Sascha Lobo in der Folge vom 2. Dezember 2026 die Geschichte von ChatGPT',
  'Lobo beschreibt ChatGPT zugleich als persönliches Werkzeug, das ihm organisatorische Aufgaben im Alltag abnimmt',
  'Behauptung von Levent Alpöge, gemeinsam mit Claude einen Beweis der Riemann-Hypothese gefunden zu haben',
];

function maskNames(text) {
  return text.replace(productName, 'reviewed-public-product');
}

function maskOnce(text, fragment) {
  return text.replace(fragment, () => maskNames(fragment));
}

function maskApprovedFields(record, keys, value) {
  for (const key of keys) {
    if (record[key] === value) record[key] = maskNames(value);
  }
}

function approvedEdition(root) {
  const { editions } = JSON.parse(fs.readFileSync(path.join(root, PERSONAL_FILE), 'utf8'));
  const matches = editions.filter(edition => edition.analysis_id === analysisId);
  if (matches.length !== 1) return null;
  const [edition] = matches;
  if (edition.slug !== slug || edition.content_hash !== contentHash || edition.subtype !== 'listened') return null;
  validatePersonalEdition(edition);
  return passages.every(passage => edition.body_markdown.includes(passage)) ? edition : null;
}

function maskDetail(text, edition) {
  if (!text.includes(`data-editorial-content-hash="${contentHash}"`)) return text;
  const subtitle = escape(edition.subtitle);
  let checked = text;
  for (const attribute of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    checked = maskOnce(checked, `<meta ${attribute} content="${subtitle}"`);
  }
  checked = maskOnce(checked, `<p class="hero-subtitle">${subtitle}</p>`);
  const share = `data-share-text="Nachgehört: ${subtitle}"`;
  checked = maskOnce(maskOnce(checked, share), share);
  checked = maskOnce(checked, `<p class="news-show-identity__episode">${escape(edition.source_media.episode_title)}</p>`);
  for (const passage of passages) checked = maskOnce(checked, escape(passage));
  for (const source of edition.sources) {
    checked = maskOnce(checked, `>${escape(source.publisher)}: ${escape(source.title)}</a>`);
  }
  const original = edition.source_media.original_url;
  checked = maskOnce(maskOnce(checked, `href="${escape(original)}"`), `href="${escape(original)}"`);
  return maskOnce(checked, JSON.stringify(original));
}

function maskOverview(text, edition) {
  const cards = [...text.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)]
    .filter(([card]) => card.startsWith('<article class="news-editorial-card')
      && card.includes(`data-news-story-id="analysis-${analysisId}"`)
      && card.includes(`/analyse/${slug}/`));
  if (cards.length !== 1) return text;
  const [[card]] = cards;
  const subtitle = escape(edition.subtitle);
  const search = escape([edition.title, edition.subtitle, edition.subtitle, undefined].join(' ').toLowerCase());
  let checked = maskOnce(card, `data-news-search="${search}"`);
  checked = maskOnce(checked, `<p class="news-editorial-card__subtitle">${subtitle}</p>`);
  checked = maskOnce(checked, `<p class="news-show-identity__episode">${escape(edition.source_media.episode_title)}</p>`);
  checked = maskOnce(checked, `data-share-text="Nachgehört: ${subtitle}"`);
  return text.replace(card, () => checked);
}

function maskRss(text, edition) {
  const items = [...text.matchAll(/<item>[\s\S]*?<\/item>/g)]
    .filter(([item]) => item.includes(`<link>${url}</link>`) && item.includes(`<guid isPermaLink="true">${url}</guid>`));
  if (items.length !== 1) return text;
  const [[item]] = items;
  return text.replace(item, () => maskOnce(item, `<description>${escape(edition.subtitle)}</description>`));
}

function maskJson(relative, text, edition) {
  const data = JSON.parse(text);
  if (relative === stories) {
    const rows = data.editorial_analyses.filter(row => row.analysis_id === analysisId && row.slug === slug);
    if (rows.length !== 1) return text;
    maskApprovedFields(rows[0], ['subtitle', 'teaser'], edition.subtitle);
  } else if (feeds.has(relative)) {
    const rows = data.items.filter(row => row.id === url && row.url === url);
    if (rows.length !== 1) return text;
    maskApprovedFields(rows[0], ['summary'], edition.subtitle);
  } else {
    const rows = data.filter(row => row.url === route);
    if (rows.length !== 1) return text;
    const [row] = rows;
    maskApprovedFields(row, ['description'], edition.subtitle);
    if (typeof row.body === 'string') {
      for (const passage of passages) row.body = maskOnce(row.body, passage);
    }
  }
  return JSON.stringify(data);
}

export function maskReviewedEpisodeReferences(root, relative, text) {
  const supported = relative === detail || relative === overview || relative === rss || relative === stories
    || relative === fullSearch || feeds.has(relative) || browserCore.test(relative);
  if (!supported || !text.includes(slug)) return text;
  try {
    const edition = approvedEdition(root);
    if (!edition) return text;
    if (relative === detail) return maskDetail(text, edition);
    if (relative === overview) return maskOverview(text, edition);
    if (relative === rss) return maskRss(text, edition);
    return maskJson(relative, text, edition);
  } catch {
    // Invalid provenance or a changed projection goes through the normal gate.
    return text;
  }
}
