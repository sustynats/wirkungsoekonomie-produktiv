import fs from 'node:fs';
import path from 'node:path';
import { safeUrl } from '../bridge/contract.mjs';
import { MAGNITUDE } from '../impact-assessment.mjs';
import { LAGEN, lageWindow } from '../lage.mjs';
import { berlinParts } from '../lib.mjs';
import { formatReferenceFramework } from '../reference-frameworks.mjs';
import { readSdgReleaseCatalog, SDG_HASH } from './release-catalog.mjs';
import { SDG_TRACKER_EVIDENCE, SDG_TRACKER_TITLE } from './presentation.mjs';
import { renderRssFeed, RSS_SITE, SDG_JSON_FEED_PATH, SDG_RSS_CHANNEL } from '../rss-channels.mjs';
import { loadSdgImpactDetails, sdgImpactWithDetails } from './impact-details.mjs';
import { renderSdgImpact } from './impact-visuals.mjs';

const ROUTE = 'wirkungsticker/sdg/';
const MEASURE_ROUTE = `${ROUTE}massnahme/`;
const slotTitles = { morgenlage: 'SDG-Morgenupdate', mittagslage: 'SDG-Mittagsupdate', abendlage: 'SDG-Abendupdate' };
const dimensions = { human: 'Mensch', planet: 'Planet', democracy: 'Demokratie' };
const observedDirections = { positive: 'Verbesserung', negative: 'Verschlechterung', mixed: 'Gegenläufig', neutral: 'Neutral', open: 'Richtung offen' };
const formatDate = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
const formatCalendarDate = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium' });
const domains = {
  legal: ['Rechtsstand', { proposed: 'vorgeschlagen', adopted: 'beschlossen', in_force: 'in Kraft', repealed: 'aufgehoben' }],
  implementation: ['Umsetzung', { announced: 'angekündigt', started: 'begonnen', implemented: 'umgesetzt', suspended: 'ausgesetzt' }],
  finance: ['Finanzierung', { pledged: 'zugesagt', approved: 'bewilligt', committed: 'gebunden', disbursed: 'ausgezahlt', spent: 'verausgabt' }],
  observations: ['Beobachtung', { reported: 'gemeldet', observed: 'beobachtet' }],
};
const dateLabel = value => value && Number.isFinite(Date.parse(value)) ? formatCalendarDate.format(new Date(value)) : null;
const calendarDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const sentences = new Intl.Segmenter('de', { granularity: 'sentence' });
const sourceRegistry = JSON.parse(fs.readFileSync(new URL('../../../content/news/sdg-source-registry.json', import.meta.url)));
const worldBank = sourceRegistry.sources.find(source => source.source_id === 'world-bank-projects');

function lateEventDate(eventAt, previousSlotAt) {
  const timestamp = Date.parse(eventAt ?? '');
  if (!previousSlotAt || !Number.isFinite(timestamp)) return null;
  const calendarOnly = calendarDatePattern.test(eventAt);
  if (new Date(timestamp).toISOString() !== (calendarOnly ? `${eventAt}T00:00:00.000Z` : eventAt)) return null;
  // Compare to the prior scheduled Berlin slot even if it never ran. A civil
  // date on the cutoff day gives no hour, and the slot gives no delivery time.
  const earlier = calendarOnly
    ? eventAt < berlinParts(new Date(previousSlotAt)).isoDate
    : timestamp < Date.parse(previousSlotAt);
  return earlier ? dateLabel(eventAt) : null;
}

function loadCatalog({ releases }) {
  return releases.map(({ manifest, sha256 }) => {
    if (!SDG_HASH.test(sha256 ?? '')) throw Error('SDG_RELEASE_PACKAGE_MISMATCH');
    const rows = new Set();
    for (const item of manifest.items) {
      if (!SDG_HASH.test(item.revision_id ?? '') || rows.has(item.revision_id) ||
          typeof item.title !== 'string' || typeof item.summary !== 'string' || !item.title.trim() || !item.summary.trim() ||
          !Array.isArray(item.sources) || !item.sources.length ||
          !Object.hasOwn(domains, item.domain) || !Object.hasOwn(domains[item.domain][1], item.stage) ||
          !Object.keys(dimensions).every(key => typeof item.impact?.[key]?.label === 'string')) {
        throw Error('SDG_RELEASE_ITEM_INVALID');
      }
      rows.add(item.revision_id);
      item.sources.forEach(source => safeUrl(source.url));
    }
    return { ...manifest, sha256 };
  }).sort((left, right) => right.scheduled_at.localeCompare(left.scheduled_at));
}

export function sdgEditionTitle(edition) {
  const slot = LAGEN.find(item => edition.edition_id.endsWith(item.slot));
  return `${slotTitles[slot.slot]} · ${formatDate.format(new Date(edition.scheduled_at))}`;
}

function writeEditionFeeds(root, editions, write) {
  const items = editions.map(edition => {
    const count = edition.items.length;
    return {
      url: `${RSS_SITE}/${ROUTE}ausgabe/${edition.edition_id}/`,
      title: sdgEditionTitle(edition),
      summary: count === 0 ? 'Für diese Ausgabe liegen keine geprüften Einträge vor.'
        : count === 1 ? '1 geprüfter Eintrag in dieser Ausgabe.' : `${count} geprüfte Einträge in dieser Ausgabe.`,
      _woek_edition: { scheduled_at: edition.scheduled_at, cutoff_at: edition.cutoff_at, sealed_at: edition.sealed_at,
        checked_items: count },
    };
  });
  write(path.join(root, SDG_RSS_CHANNEL.path.slice(1)), renderRssFeed(items, SDG_RSS_CHANNEL, { withBuildDate: false }));
  write(path.join(root, SDG_JSON_FEED_PATH.slice(1)), JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: SDG_RSS_CHANNEL.title,
    description: SDG_RSS_CHANNEL.description,
    home_page_url: `${RSS_SITE}${SDG_RSS_CHANNEL.home}`,
    feed_url: `${RSS_SITE}${SDG_JSON_FEED_PATH}`,
    language: 'de-DE',
    items: items.map(({ url, title, summary, _woek_edition }) =>
      ({ id: url, url, title, content_text: summary, _woek_edition })),
  }, null, 2));
}

function renderSource(source, esc) {
  const url = safeUrl(source.url);
  const originalDate = dateLabel(source.source_published_at);
  const project = worldBank.sdg_intake;
  const webId = url.startsWith(project.undated_project_record_prefix) && url.slice(project.undated_project_record_prefix.length);
  const apiId = url.startsWith(worldBank.api_url + '?') && new URL(url).searchParams.get('id');
  const credit = /^P\d{6}$/.test(webId || apiId || '') ? [
    `<a href="${esc(safeUrl(project.catalog_url))}">${esc(project.attribution)}</a>`,
    `<a href="${esc(safeUrl(project.license_url))}">${esc(project.license)}</a>`,
    `<a href="${esc(safeUrl(worldBank.terms_url))}">Nutzungsbedingungen</a>`,
    'Metadaten auf Deutsch redaktionell zusammengefasst',
  ].join(' · ') : '';
  return `<li><a href="${esc(url)}">${esc(source.title || source.publisher || new URL(url).hostname)}</a>${originalDate ? ` · Original vom ${esc(originalDate)}` : ''}${credit ? `<br>${credit}` : ''}</li>`;
}

function caseLink(item, editionId) {
  const anchor = `#sdg-${item.revision_id}`;
  return SDG_HASH.test(item.case_id ?? '') ? `/${MEASURE_ROUTE}${item.case_id}/${anchor}` : `/${ROUTE}ausgabe/${editionId}/${anchor}`;
}

function teaser(summary) {
  const opening = summary.trim().split(/\n\s*\n/u, 1)[0].replace(/\s+/gu, ' ');
  const [first, second] = sentences.segment(opening);
  if (!second || first.segment.length + second.segment.length > 290) return first.segment.trim();
  return (first.segment + second.segment).trim();
}

function renderItemMeta(item, lateDate, esc) {
  const [domain, stages] = domains[item.domain];
  const date = dateLabel(item.event_at);
  return `<div class="sdg-meta"><span>${esc(domain)} · ${esc(stages[item.stage])}</span>
    ${lateDate ? `<span>Nachgereicht - Ereignis vom ${esc(lateDate)}</span>` : date ? `<span>${esc(date)}</span>` : ''}</div>`;
}

export function renderSdgMeasurePreview(item, editionId, lateDate, esc, { withAnchor = false } = {}) {
  const href = esc(caseLink(item, editionId));
  const discovery = dateLabel(item.discovered_at);
  const sourceDetails = withAnchor ? `<details class="sdg-preview-details"><summary>Datum und Quellen</summary><dl><dt>Ereignisdatum</dt><dd>${esc(dateLabel(item.event_at) || 'Offen')}</dd>${discovery ? `<dt>Erfasst am</dt><dd>${esc(discovery)}</dd>` : ''}</dl><ul>${item.sources.map(source => renderSource(source, esc)).join('')}</ul></details>` : '';
  return `<article${withAnchor ? ` id="sdg-${esc(item.revision_id)}"` : ''} class="sdg-measure-card">
    ${renderItemMeta(item, lateDate, esc)}
    <h3 class="sdg-card-title"><a href="${href}">${esc(item.title)}</a></h3>
    <p class="sdg-brief">${esc(teaser(item.summary))}</p>
    <p class="sdg-impact-label">Wirkungspotenzial <span>Tragweite von 0 bis 5</span></p>
    ${renderSdgImpact(item.impact, { esc })}
    <a class="sdg-measure-link" href="${href}">Wirkungsprofil und Quellen <span aria-hidden="true">→</span></a>
    ${sourceDetails}
  </article>`;
}

export function renderRecentSdgMeasures(catalog, esc) {
  const seen = new Set();
  const cards = [];
  const populated = catalog.releases.filter(entry => entry.manifest.items.length > 0);
  for (const edition of loadCatalog({ releases: populated })) {
    const previousSlot = lageWindow(edition.edition_id.slice(11), edition.scheduled_at)?.from;
    for (const item of [...edition.items].reverse()) {
      const id = item.case_id || item.revision_id;
      if (seen.has(id)) continue;
      seen.add(id);
      cards.push(renderSdgMeasurePreview(item, edition.edition_id, lateEventDate(item.event_at, previousSlot), esc));
      if (cards.length === 3) break;
    }
    if (cards.length === 3) break;
  }
  return cards.length ? `<section class="section sdg-measures" aria-labelledby="sdg-recent-title">
    <div class="ticker-section-heading"><h2 id="sdg-recent-title">Jüngste geprüfte Maßnahmen</h2><a href="/${ROUTE}">Alle Ausgaben</a></div>
    <div class="sdg-measure-grid">${cards.join('')}</div></section>` : '';
}

function renderObserved(impact, esc) {
  const recorded = Object.values(impact).some(part => Array.isArray(part.observations));
  const rows = Object.entries(dimensions).flatMap(([key, label]) => (impact[key].observations ?? []).map(observation => {
    const date = dateLabel(observation.observed_at);
    const strength = MAGNITUDE[observation.magnitude];
    const context = [observedDirections[observation.direction], date, strength && `Tragweite ${strength}`, observation.evidence_label && `Evidenz ${observation.evidence_label}`].filter(Boolean).join(' · ');
    const attribution = observation.attribution === 'established' ? 'Zurechnung belegt' : 'Zurechnung offen';
    return `<li><strong>${label}</strong><p>${esc(observation.change)}</p><p>${esc(context)} · ${attribution}</p></li>`;
  }));
  const empty = recorded
    ? 'Für diese Fassung ist noch keine eingetretene Wirkung belegt.'
    : 'Zu dieser Fassung liegen hier keine einzeln ausgewiesenen Beobachtungen vor.';
  return `<section class="sdg-section sdg-observed"><h3>Beobachtete Wirkung</h3>${rows.length
    ? `<ul>${rows.join('')}</ul>` : `<p>${empty}</p>`}</section>`;
}

function renderItem(item, impact, link, lateDate, esc, mainHeading = false) {
  const [domain, statuses] = domains[item.domain];
  const eventDate = dateLabel(item.event_at);
  const discoveryDate = dateLabel(item.discovered_at);
  const sources = item.sources.map(source => renderSource(source, esc)).join('');
  const references = (item.reference_frameworks ?? []).map(reference => `<li>${esc(formatReferenceFramework(reference))}</li>`).join('');
  const summary = item.summary.trim().split(/\n\s*\n/u).map(paragraph => `<p>${esc(paragraph)}</p>`).join('');
  const hasPaths = Object.values(impact).some(part => part.paths?.length);
  const heading = mainHeading
    ? `<a class="sdg-kicker" href="/wirkungsticker/">Maßnahmenakte</a><h1>${esc(item.title)}</h1>`
    : `<h2>${esc(item.title)}</h2>`;
  return `
<article id="sdg-${esc(item.revision_id)}" class="sdg-measure-card sdg-measure-card--detail">
  <header class="sdg-article-heading">
    ${renderItemMeta(item, lateDate, esc)}
    ${heading}
  </header>
  <section class="sdg-section">
    <h3>Wirkungsökonomische Analyse (MPD)</h3>
    <p class="sdg-impact-label">Wirkungspotenzial <span>Tragweite möglicher Folgen von 0 bis 5</span></p>
    ${renderSdgImpact(impact, { detail: !hasPaths, esc })}
  </section>
  ${renderObserved(impact, esc)}
  ${hasPaths ? `<section class="sdg-section sdg-measure-paths"><h3>Wirkpfade nach Dimension</h3>${renderSdgImpact(impact, { detail: true, esc })}</section>` : ''}
  <div class="sdg-detail-layout">
    <section class="sdg-section"><h3>Was ist passiert?</h3>${summary}</section>
    <aside class="sdg-section">
      <h3>Daten zur Maßnahme</h3>
      <dl><dt>${domain}</dt><dd>${statuses[item.stage]}</dd><dt>Ereignisdatum</dt><dd>${eventDate ? esc(eventDate) : 'Offen'}</dd>${discoveryDate ? `<dt>Erfasst am</dt><dd>${esc(discoveryDate)}</dd>` : ''}</dl>
      ${references ? `<h3>Referenzrahmen</h3><ul>${references}</ul>` : ''}
      <h3>Quellen</h3><ul class="sdg-sources">${sources}</ul>
      ${link}
    </aside>
  </div>
</article>`;
}

function eventTime(value) {
  const time = Date.parse(value ?? '');
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

export function buildSdgEditionPages({ root, site, pageShell, write, escapeHtml: esc, catalog, includeFeeds = false }) {
  const editions = loadCatalog(catalog ?? readSdgReleaseCatalog(root));
  if (editions.length === 0) return [];
  const details = loadSdgImpactDetails(root);
  const routes = [];
  const tracker = SDG_TRACKER_TITLE;
  const page = (route, title, heading, description, body, base, editionHash) => {
    const canonical = `${site}/${route}`;
    const editionBinding = editionHash ? ` data-sdg-edition-sha256="${esc(editionHash)}"` : '';
    write(path.join(root, route, 'index.html'), pageShell({
      title, description, canonical, base,
      body: `<main id="main-content" data-search-content class="ticker-app-main sdg-content"${editionBinding}>${heading ? `<header class="sdg-measure-hero"><a class="sdg-kicker" href="/wirkungsticker/">Global SDG Impact Tracker</a><h1>${esc(heading)}</h1></header>` : ''}${body}</main>`,
      jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: canonical },
    }));
    routes.push(route);
  };
  const cases = new Map();
  for (const edition of editions) {
    const editionRoute = `${ROUTE}ausgabe/${edition.edition_id}/`;
    const previousSlotAt = lageWindow(edition.edition_id.slice(11), edition.scheduled_at)?.from;
    const items = edition.items.map(item => {
      const lateDate = lateEventDate(item.event_at, previousSlotAt);
      if (typeof item.case_id !== 'string' || !SDG_HASH.test(item.case_id)) {
        return renderItem(item, sdgImpactWithDetails(item, edition.sha256, details), '', lateDate, esc);
      }
      if (!cases.has(item.case_id)) cases.set(item.case_id, []);
      cases.get(item.case_id).push({ item, edition, editionRoute, lateDate });
      return renderSdgMeasurePreview(item, edition.edition_id, lateDate, esc, { withAnchor: true });
    }).join('\n');
    const cutoff = formatDate.format(new Date(edition.cutoff_at));
    const title = sdgEditionTitle(edition);
    page(editionRoute, `${title} | ${tracker}`, title,
      'Geprüfte Beschlüsse, Programme und Umsetzungsstände zu den UN-Nachhaltigkeitszielen mit Quellen und Wirkungseinordnung.',
      `<div class="sdg-edition-toolbar"><a href="/${ROUTE}">Alle SDG-Ausgaben</a><span>Prüfschluss ${esc(cutoff)} Uhr (Berlin)</span></div>
      ${items ? `<section class="sdg-measures" aria-labelledby="sdg-edition-measures"><h2 id="sdg-edition-measures">Geprüfte Maßnahmen</h2><div class="sdg-measure-grid">${items}</div></section>` : '<div class="sdg-section"><p>Für diese Ausgabe liegen keine geprüften Einträge vor.</p></div>'}`,
      '../../../../', edition.sha256);
  }
  for (const [caseId, versions] of cases) {
    const byRevision = new Map(versions.map(version => [version.item.revision_id, version.item]));
    if (byRevision.size !== versions.length) throw Error('SDG_RELEASE_DUPLICATE_CASE_REVISION');
    const previousVersion = item => {
      const previous = byRevision.get(item.supersedes);
      return previous && item.event_id && previous.revision_id !== item.revision_id && previous.event_id === item.event_id
        ? previous : null;
    };
    const superseded = new Set(versions.map(({ item }) => previousVersion(item)?.revision_id));
    const [latest] = versions.filter(({ item }) => !superseded.has(item.revision_id))
      .toSorted((left, right) => right.edition.scheduled_at.localeCompare(left.edition.scheduled_at)
        || String(right.item.discovered_at ?? '').localeCompare(String(left.item.discovered_at ?? '')));
    if (!latest) throw Error('SDG_RELEASE_CASE_HEAD_MISSING');
    const chronological = versions.toSorted((left, right) =>
      eventTime(left.item.event_at) - eventTime(right.item.event_at)
      || left.edition.scheduled_at.localeCompare(right.edition.scheduled_at));
    const history = chronological.map(({ item, edition, editionRoute, lateDate }) => {
      const previous = previousVersion(item);
      const correction = previous ? ` · <a href="#sdg-${previous.revision_id}">Frühere Fassung</a>` : '';
      const link = `<p>In Ausgabe <a href="/${editionRoute}#sdg-${item.revision_id}">${esc(sdgEditionTitle(edition))}</a>${correction}</p>`;
      return renderItem(item, sdgImpactWithDetails(item, edition.sha256, details), link, lateDate, esc, versions.length === 1);
    }).join('\n');
    const { title, summary } = latest.item;
    page(`${MEASURE_ROUTE}${caseId}/`, `${title} – Maßnahmenakte | ${tracker}`, versions.length === 1 ? '' : title,
      teaser(summary), `<div class="sdg-edition-toolbar"><a href="/${ROUTE}">Alle SDG-Ausgaben</a>${versions.length > 1 ? `<a href="#sdg-${latest.item.revision_id}">Zur aktuellen Einordnung</a>` : ''}</div>
      <section class="sdg-chronology" aria-label="Chronologie der Maßnahme">${history}</section>`, '../../../../');
  }
  page(ROUTE, `SDG-Ausgaben | ${tracker}`, 'SDG-Ausgaben des Global SDG Impact Trackers',
    'Die Ausgaben des Wirkungstickers verfolgen Maßnahmen und belegte Veränderungen zu den UN-Nachhaltigkeitszielen.',
    `<p>${esc(SDG_TRACKER_EVIDENCE)}</p><p><a href="/wirkungsticker/">Zum Wirkungsticker</a> · <a href="/wirkungsticker/methodik/">Zur Methodik</a></p>${includeFeeds ? `<p><a href="${SDG_RSS_CHANNEL.path}">${esc(SDG_RSS_CHANNEL.label)}</a> · <a href="${SDG_JSON_FEED_PATH}">JSON-Feed für SDG-Ausgaben</a></p>` : ''}<ol class="ticker-lagen-liste">${editions.map(edition =>
      `<li><a href="/${ROUTE}ausgabe/${edition.edition_id}/">${esc(sdgEditionTitle(edition))}</a> · ${edition.items.length} geprüft</li>`).join('')}</ol>`, '../../');
  if (includeFeeds) writeEditionFeeds(root, editions, write);
  return routes;
}
