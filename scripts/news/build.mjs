import {matchesOutsideSiteHeader, renderSiteHeader} from '../lib/site-shell.mjs';
import { readRepositoryJson } from './newsroom-store.mjs';
import {renderShowIdentity} from './show-identity.mjs';
import {renderEditorialAuthorship} from './editorial-authorship.mjs';
import {appNavigation,buildAppPages} from './app-pages.mjs';
import {RSS_CHANNELS, rssDiscoveryLinks, sdgFeedDiscoveryLinks, renderRssFeed, tickerNewsRssChannel} from './rss-channels.mjs';
import { impactMethodology } from './impact-methodology.mjs';
import { impactCoverage, assertImpactCoverage } from './impact-coverage.mjs';
import {loerrachObservationCorrection} from './observation-context.mjs';
import {PERSONAL_FORMAT,loadPersonalEditorials,personalLabel,personalArticleBody,personalPortrait} from './personal-editorial.mjs';
import {offeneEinordnungen} from './einordnung.mjs';
import { deriveImpactPresentation, IMPACT_LEGEND } from './impact-assessment.mjs';
import { publicImpactAssessment, PUBLIC_IMPACT_PROFILE_VERSION, REVIEWED_IMPACT_PROFILE_VERSION, assertPublicImpactHtml, IMPACT_RELEASE } from './impact-release.mjs';
import { renderStoryVisual, renderEditorialClaimMap } from "./story-visual.mjs";
import { editorialLabel, isEditorialCommentary, isCommissionedAnalysis, renderSystemicVisual, renderSystemicDimensions, renderSystemicMonitoring, renderSectionAnchor, renderEditorialContents } from "./systemic-analysis.mjs";
import { renderEditorialFinding, renderAuthorPerspective, renderEditorialBalance } from "./editorial-judgment.mjs";
import { relatedEditorialAnalyses, renderRelatedEditorialAnalyses, renderEditorialParagraphs } from "./editorial-presentation.mjs";
import fs from "node:fs";
import { feedDate, episodeFeedDate, originalNewsDate, originalEpisodeDate, episodeDateLabel, isLateNewsDelivery, mixedFeedItems, assertChronologicalFeedHtml } from "./feed-order.mjs";
import { publicTitleImage } from "./title-image/pipeline.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANALYSIS_TYPES, sanitizeVisuals, renderIconSprite, renderIcon, topicIcon, renderStatusChip, renderAnalysisTypeChip,
  renderDimensionMeters, renderImpactSystem, renderImpactPath, renderAtAGlance, renderKeyFigures, renderAffectedGroups, renderTimeline,
  renderChart, publisherInitials,
} from "./visuals.mjs";
import { loadNewsRegistry } from "./registry.mjs";
import { buildSourcePages } from "./source-pages.mjs";
import { buildSdgEditionPages } from "./sdg/edition-pages.mjs";
import { loadSdgTickerPresentation } from "./sdg/release-catalog.mjs";
import { canonicalizeUrl } from "./lib.mjs";
import { relatedStories } from "./living-files.mjs";
import { formatReferenceFramework } from "./reference-frameworks.mjs";
import { buildCaseFiles } from "./case-files.mjs";
import { storyUpdateNotice, storyUpdateDetails } from "./publication-update.mjs";
import { articleShareCard } from "./share-image.mjs";
import { loadManualEditorials, renderManualArticle, renderBookCover, BOOK_FORMAT } from "./manual-editorial.mjs";
import {applyApprovedEditorialRevisions,approvedEditorialRevisions} from './editorial-approved-revisions.mjs';
import { projectObersontheimPublication } from './consolidate-obersontheim-duplicates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SITE = "https://wirkungsoekonomie.de";
const PUBLIC_RELEASE = "20260912-news-freshness";
const STORIES_FILE = path.join(ROOT, "data/news/stories.json");
const EDITORIAL_ANALYSES_FILE = path.join(ROOT, "data/news/editorial-analyses.json");
const LAGEN_FILE = path.join(ROOT, "data/news/lagen.json");
const TICKER_DIR = path.join(ROOT, "wirkungsticker");
const LEGACY_NEWS_DIR = path.join(ROOT, "news");
const MANIFEST_FILE = path.join(TICKER_DIR, ".generated-story-slugs.json");
const LEGACY_MANIFEST_FILE = path.join(LEGACY_NEWS_DIR, ".generated-story-slugs.json");
const EDITORIAL_MANIFEST_FILE = path.join(TICKER_DIR, "analyse/.generated-analysis-slugs.json");

function readJson(file) {
  return readRepositoryJson(file, "utf8");
}

function write(file, content) {
  const html = file.endsWith(".html");
  if (html) assertPublicImpactHtml(content);
  const normalized = content.replace(/[ \t]+$/gm, "");
  const output = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
  // Pages renders the current shared navigation for the public artifact.
  // The recurring Git commit only needs to carry changes to the page itself.
  if (html && process.env.WOEK_SKIP_TICKER_HEADER_ONLY_WRITES === "true"
      && file.startsWith(`${TICKER_DIR}${path.sep}`) && fs.existsSync(file)
      && matchesOutsideSiteHeader(fs.readFileSync(file, "utf8"), output)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporaryFile = `${file}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temporaryFile, output, "utf8");
    fs.renameSync(temporaryFile, file);
  } finally {
    fs.rmSync(temporaryFile, { force: true });
  }
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeXml(value = "") {
  return escapeHtml(value);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function navLink(item, base) {
  const match = (item.match || []).join("|");
  return `<a href="${escapeHtml(`${base}${item.href}`)}" data-nav-match="${escapeHtml(match)}">${escapeHtml(item.label)}</a>`;
}

function renderLayout(base) {
  const navigation = readJson(path.join(ROOT, "assets/data/navigation.json"));
  const header = renderSiteHeader('{{BASE}}')
    .replaceAll("{{BASE}}", base);
  const footerNav = (navigation.footerGroups || []).map((group) => `
<div class="footer-nav-group">
  <h3>${escapeHtml(group.title)}</h3>
  <div class="footer-nav-links">
    ${(group.items || []).map((item) => navLink(item, base)).join("\n    ")}
  </div>
</div>`).join("\n");
  const legal = (navigation.footerLegal || []).map((item) => navLink(item, base)).join("\n");
  const footer = fs.readFileSync(path.join(ROOT, "templates/footer.html"), "utf8")
    .replaceAll("{{BASE}}", base)
    .replace("{{FOOTER_NAV}}", footerNav)
    .replace("{{FOOTER_LEGAL_NAV}}", legal);
  return { header, footer };
}

function formatDate(value, options = {}) {
  if (!value) return "noch kein erfolgreicher Lauf";
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    dateStyle: options.dateOnly ? "medium" : "medium",
    ...(options.dateOnly ? {} : { timeStyle: "short" }),
  }).format(new Date(value));
}

export function formatEditorialSourceDate(source) {
  if (!source.published_at) return "Publikationsdatum nicht angegeben";
  // Journal issues may state a month, not an exact publication day.
  if (source.document_date_status === "month_only") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(source.published_at)) return "Publikationsdatum nicht angegeben";
    return new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${source.published_at}-01T00:00:00Z`));
  }
  return formatDate(source.published_at, { dateOnly: true });
}

function firstSourceDate(story) {
  return originalNewsDate(story) || story.first_seen;
}

function list(items, className = "") {
  if (!Array.isArray(items) || !items.length) return '<p class="news-analysis-copy">Offen – die Quellenlage reicht für eine belastbare Konkretisierung noch nicht aus.</p>';
  return `<ul${className ? ` class="${className}"` : ""}>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function prose(items, fallback = "Offen – die Quellenlage reicht für eine belastbare Konkretisierung noch nicht aus.") {
  if (!Array.isArray(items) || !items.length) return escapeHtml(fallback);
  return items.map((item) => {
    const sentence = String(item || "").trim();
    return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  }).map(escapeHtml).join(" ");
}

function sourceSummaryParagraphs(value) {
  return String(value || "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("");
}

function sentenceFragment(value, fallback, maxLength = 96) {
  const text = String(value || fallback || "").trim().replace(/[.!?]+$/, "");
  if (text.length <= maxLength) return text.replace(/[,;:–-]+$/, "").trim();
  const shortened = text.slice(0, maxLength + 1).replace(/\s+\S*$/, "").replace(/[,;:–-]+$/, "").trim();
  return shortened || text.slice(0, maxLength).trim();
}

function expandedDetailSummary(analysis) {
  const direct = String(analysis.detail_summary || "").trim();
  // Initial reports allow 300-499 characters. Never replace a supplied,
  // validated summary with longer template prose during publication.
  if (direct) return direct;
  const mechanism = sentenceFragment(analysis.mechanisms?.[0], analysis.impact_potential);
  const immediate = sentenceFragment(analysis.first_order?.[0], analysis.impact_potential);
  const downstream = sentenceFragment(analysis.second_order?.[0], analysis.side_effects?.[0]);
  const systemic = sentenceFragment(analysis.systemic_relevance, analysis.third_order?.[0]);
  const uncertainty = sentenceFragment(analysis.uncertainties?.[0], analysis.attribution);
  return [
    String(analysis.summary || "").trim(),
    `Die Relevanzbegründung lautet: ${sentenceFragment(analysis.why_relevant)}.`,
    `Als möglicher Wirkmechanismus gilt: ${mechanism}.`,
    `Als unmittelbare Folge kommt in Betracht: ${immediate}; nachgelagert ist zu prüfen: ${downstream}.`,
    `Für die systemische Perspektive gilt: ${systemic}.`,
    `Die Evidenzgrenze bleibt: ${sentenceFragment(evidenceLevelLabel(analysis.evidence_level))}; zur Zurechnung gilt: ${sentenceFragment(analysis.attribution)}; offen bleibt: ${uncertainty}.`,
  ].filter(Boolean).join(" ");
}

function dimensionLabel(key) {
  return { human: "Mensch", planet: "Planet", democracy: "Demokratie" }[key];
}

function renderImpactTime(story) { if (!publicImpactAssessment(story)) return ""; return `<span class="news-badge">${escapeHtml(deriveImpactPresentation(story).time_label)}</span>`; }

function dimensions(story) { return renderDimensionMeters(story); }

export function impactSourceRole(source) {
  return ({ event:'Ereignisbeleg', mechanism:'Wirkmechanismus / Kontextbeleg', reference:'Referenzrahmen', counter_evidence:'Gegenevidenz', primary_fact:'Primärbeleg zum Sachverhalt', official_data:'Amtliche Daten', legal_source:'Rechts-/Parlamentsquelle', original_statement:'Originalaussage / Programm', scientific_evidence:'Wissenschaftliche Evidenz', secondary_reporting:'Journalistischer Sekundärbericht', context:'Kontext', analysis:'Analyse', woek_reference:'WÖk-Referenz', official_status: 'Amtliche Einstufung', legal_framework: 'Rechtlicher Prüfrahmen', party_program: 'Programmaussage', scientific_mechanism: 'Wissenschaftlicher Mechanismusbeleg', scientific_outcome: 'Wissenschaftlicher Folgenbeleg', journalistic_analysis: 'Journalistische Analyse', assessment_context: 'Fachlicher Bewertungskontext' })[source.source_function || source.source_role]
    || (source.primary_source ? 'Primärbeleg / Selbstauskunft' : 'Journalistischer Bericht / Kontext');
}

function impactSourceDate(source) {
  if (Number.isFinite(Date.parse(source.published_at))) return formatDate(source.published_at, { dateOnly: true });
  return Number.isFinite(Date.parse(source.retrieved_at)) ? `Veröffentlichungsdatum nicht ausgewiesen · abgerufen ${formatDate(source.retrieved_at, { dateOnly: true })}` : 'Veröffentlichungsdatum nicht ausgewiesen';
}

// Der Verweis-Ursprung ist ausdruecklich, weil die Karten aus mehr als einer
// Seitentiefe gerendert werden. "./" gilt fuer /wirkungsticker/ selbst; eine
// Seite tiefer (z. B. eine Lage) uebergibt "/wirkungsticker/". Am 17.09.2026
// hat die stille Annahme "immer eine Ebene" 23 kaputte Links erzeugt und den
// Deploy blockiert - damit ging nichts mehr live.
function storyHref(story, base = './') {
  return `${base}${story.slug}/`;
}

function analysisTypeLabel(type) {
  return (ANALYSIS_TYPES[type] || ANALYSIS_TYPES.monitoring).label;
}

export function evidenceLevelLabel(value) {
  const raw = String(value || "").trim();
  const exact = {
    attributed_single_source: "Einer Quelle zugeschrieben; keine unabhängige Bestätigung",
    single_source_attributed: "Einer Quelle zugeschrieben; keine unabhängige Bestätigung",
    single_source_primary_statement: "Primärquelle / Selbstauskunft; keine unabhängige Bestätigung",
    single_source_secondary_report: "Ein journalistischer Bericht; keine unabhängige Bestätigung",
    "single primary-source statement with caveats": "Primärquelle / Selbstauskunft mit Vorbehalten",
  };
  if (exact[raw]) return exact[raw];
  return raw
    .replace(/\battributed_single_source\b/gi, "zugeschriebene Quellenlage")
    .replace(/\bsingle_source_attributed\b/gi, "zugeschriebene Einzelquelle")
    .replace(/\bsingle_source_primary_statement\b/gi, "Primärquelle / Selbstauskunft")
    .replace(/\bsingle_source_secondary_report\b/gi, "ein journalistischer Bericht")
    .replace(/\bsingle_source_claim\b/gi, "einer Quelle zugeschrieben")
    .replace(/\bsingle[-_]source\b/gi, "Einzelquelle")
    .replace(/\bprimary-source statement\b/gi, "Primärquelle / Selbstauskunft")
    .replace(/\bsingle secondary source\b/gi, "ein journalistischer Bericht")
    .replace(/\bsingle journalistische Quelle\b/gi, "einzelne journalistische Quelle");
}

function shareControl(story, suffix = "top", label = "Nachricht teilen") {
  const statusId = `news-share-status-${story.slug}-${suffix}`;
  const shareUrl = `${SITE}/wirkungsticker/${story.slug}/`;
  const shareText = `Wirkungsticker: ${story.analysis.summary}`;
  return `<div class="news-share" data-news-share data-search-exclude><button class="btn btn-secondary news-share__button" type="button" data-news-share-button data-share-title="${escapeHtml(story.title)}" data-share-text="${escapeHtml(shareText)}" data-share-url="${escapeHtml(shareUrl)}" aria-label="${escapeHtml(`Nachricht teilen: ${story.title}`)}" aria-describedby="${escapeHtml(statusId)}"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M18 8a3 3 0 1 0-2.83-4A3 3 0 0 0 15 5c0 .18.02.35.05.52L8.91 9.1A3 3 0 0 0 7 8.42a3 3 0 1 0 1.91 5.49l6.14 3.58A3 3 0 0 0 15 18a3 3 0 1 0 .83-2.07l-6.14-3.58c.2-.55.2-1.15 0-1.7l6.14-3.58A3 3 0 0 0 18 8Z" fill="currentColor"/></svg><span>${escapeHtml(label)}</span></button><p class="news-share__status" id="${escapeHtml(statusId)}" data-news-share-status aria-live="polite"></p></div>`;
}

function saveControl(story) {
  return `<button class="btn btn-secondary news-save-button" type="button" data-search-exclude data-wirkungsraum-save-url="/wirkungsticker/${escapeHtml(story.slug)}/" data-wirkungsraum-save-title="${escapeHtml(story.title)}" data-wirkungsraum-save-tags="${escapeHtml((story.topic || []).join(" · "))}" aria-pressed="false" hidden>☆ Merken</button>`;
}

function editorialSaveControl(analysis) {
  return `<button class="btn btn-secondary news-save-button" type="button" data-search-exclude data-wirkungsraum-save-url="/wirkungsticker/analyse/${escapeHtml(analysis.slug)}/" data-wirkungsraum-save-title="${escapeHtml(analysis.title)}" data-wirkungsraum-save-tags="${escapeHtml(editorialLabel(analysis))}" aria-pressed="false" hidden>☆ Merken</button>`;
}

function editorialShareControl(analysis, suffix = "card") {
  const statusId = `news-share-status-analysis-${analysis.slug}-${suffix}`;
  const url = `${SITE}/wirkungsticker/analyse/${analysis.slug}/`;
  return `<div class="news-share" data-news-share data-search-exclude><button class="btn btn-secondary news-share__button" type="button" data-news-share-button data-share-title="${escapeHtml(analysis.title)}" data-share-text="${escapeHtml(`${editorialLabel(analysis)}: ${analysis.teaser}`)}" data-share-url="${escapeHtml(url)}" aria-label="${escapeHtml(`${editorialLabel(analysis)} teilen: ${analysis.title}`)}" aria-describedby="${statusId}">${renderIcon("meldung")}<span>Teilen</span></button><p class="news-share__status" id="${statusId}" data-news-share-status aria-live="polite"></p></div>`;
}

function overviewHref(story) {
  return `../#story-${story.case_file?.representative_slug || story.slug}`;
}

// Natalie am 16.09.2026: „Nicht jeder kapiert das mit dem Wischen, dass man da
// mit wieder auf die Übersichtsseite kommt. Irgendwie fehlt die
// Zurücknavigation." Und: „Es ist nur am Ende des Artikels zurück." Stimmt - der
// Rückweg lag ausschliesslich im Fuss, bei einer langen Analyse also nach
// 13.000 Zeichen. Der Rückweg gehoert an den Anfang, sichtbar ohne Scrollen.
//
// Ein echter Verweis, nicht nur eine Schaltflaeche: ohne JavaScript fuehrt er
// zur Uebersicht, mit JavaScript uebernimmt derselbe Rueckweg wie das Wischen
// und behaelt Filter und Leseposition.
function backToOverview(href, label = "Zurück zur Übersicht") {
  return `<a class="news-back-top" href="${escapeHtml(href)}" data-news-return-to-list data-news-back-top><span class="news-back-top__arrow" aria-hidden="true">←</span><span>${escapeHtml(label)}</span></a>`;
}

function matchesFilter(story, value) {
  if (value === "all") return true;
  if (value === "high") return ["high", "very_high", "critical"].includes(deriveImpactPresentation(story).systemic_relevance);
  const topics = (story.topic || []).map((topic) => String(topic).toLowerCase());
  const dimensions = Object.entries({ human: "mensch", planet: "planet", democracy: "demokratie" })
    .filter(([key]) => publicImpactAssessment(story)?.dimensions[key].magnitude > 0)
    .map(([, label]) => label);
  return [...topics, ...dimensions].includes(value);
}

function caseFileBadge(story) {
  const caseFile = story.case_file;
  if (!caseFile) return "";
  return `<span class="news-badge news-badge--case">Lageakte · ${escapeHtml(caseFile.member_count)} Entwicklungen</span>`;
}

export function renderUpdateBanner(story, { detail = false, caseFile = story.case_file, hrefBase = null } = {}) {
  const update = storyUpdateNotice(story, caseFile);
  if (!update) return "";
  const isCase = update.scope === "case";
  const changes = isCase ? caseFile.update_details || [] : [storyUpdateDetails(story)].filter(Boolean);
  const target = changes.length && !detail ? "aktuelles-update" : isCase ? "lageakte" : "versionsverlauf";
  // Der Verweis-Ursprung wird uebergeben, wenn die Karte tiefer als
  // /wirkungsticker/ gerendert wird. Ohne Uebergabe bleibt es beim bisherigen
  // Verhalten: "./" in der Liste, "../" auf der Detailseite.
  const basis = hrefBase || (detail ? "../" : "./");
  const href = detail && update.slug === story.slug ? `#${target}` : `${basis}${update.slug}/#${target}`;
  const changeHtml = detail ? changes.slice(0, 3).map(change => `<div class="news-update-banner__change" data-news-update-content><p class="news-update-banner__label">${escapeHtml(change.label)}</p>${isCase || change.kind === "media" || change.kind === "analysis" ? `<p class="news-update-banner__context">${escapeHtml(change.title)}</p>` : ""}<p>${escapeHtml(change.text)}</p>${change.kind === "media" ? `<p class="news-update-banner__note">Ergänzt wurde die Einordnung der Berichterstattung. Das ist keine neue Entwicklung des Ereignisses.</p>` : ""}${change.kind === "current" ? `<p class="news-update-banner__note">Für diese ältere Akte ist kein Textvergleich mit der vorherigen Fassung verfügbar.</p>` : ""}${change.previous ? `<details class="news-update-banner__previous"><summary>Zum Vergleich: vorherige Fassung vom ${escapeHtml(formatDate(change.previous.at))} Uhr</summary><p>${escapeHtml(change.previous.text)}</p></details>` : ""}${isCase && change.slug !== story.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(change.slug || "") ? `<a class="news-update-banner__link" href="../${escapeHtml(change.slug)}/#nachricht">Diese Entwicklung lesen${renderIcon("pfeil")}</a>` : ""}</div>`).join("") : "";
  return `<aside class="news-update-banner${detail ? " news-update-banner--detail" : ""}"${detail ? ' id="aktuelles-update"' : ""} data-news-update-banner data-search-exclude aria-label="${isCase ? "Aktualisierung der Lageakte" : "Aktualisierung dieser Meldung"}"><span class="news-update-banner__flag">${renderIcon("aktualisieren")}<strong>Update</strong></span><div class="news-update-banner__copy"><strong>${isCase ? "Lageakte fortgeschrieben" : "Meldung aktualisiert"}</strong><time datetime="${escapeHtml(update.at)}">${escapeHtml(formatDate(update.at))} Uhr</time><span>Aktualisierter Stand - keine doppelte Meldung.</span></div>${changeHtml}<a class="news-update-banner__link news-update-banner__history" href="${escapeHtml(href)}">${!detail && changes.length ? "Was ist neu?" : isCase ? "Zum aktuellen Stand" : "Zum Versionsverlauf"}${renderIcon("pfeil")}</a></aside>`;
}

export function storyCard(story, index, {privateImpactPreview = false, hrefBase = './'} = {}) {
  const a = story.analysis;
  const publicAssessment = publicImpactAssessment(story);
  const topics = (story.topic || []).join(" ").toLowerCase();
  const dimensionKeys = Object.entries({ human: "mensch", planet: "planet", democracy: "demokratie" })
    .filter(([key]) => publicAssessment?.dimensions[key].magnitude > 0)
    .map(([, label]) => label)
    .join(" ");
  const impactProfile=deriveImpactPresentation(story);
  const high = ["high", "very_high", "critical"].includes(impactProfile.systemic_relevance);
  const searchText = [
    story.title,
    story.source_summary,
    a.summary,
    a.why_relevant,
    "Faktencheck",
    "Folgencheck",
    ...(story.topic || []),
    // Search is public output too. Superseded legacy dimension judgements
    // must not leak through data attributes when their profile is withheld.
    ...Object.values(publicAssessment?.dimensions || {})
      .flatMap((dimension) => [dimension.direction, dimension.rationale,
        ...(dimension.primary_paths || []).map(path => path.mechanism)]),
    ...story.sources.map((source) => source.publisher),
  ].join(" ").toLowerCase().slice(0, 2400);
  const visuals = sanitizeVisuals(a.visuals, story).visuals;
  const publishers = [...new Set(story.sources.map((source) => source.publisher).filter(Boolean))];
  const publisherLabel = `${publishers.slice(0, 2).join(", ")}${publishers.length > 2 ? " u. a." : ""}`;
  const version = Number(story.current_version || 1);
  const updateBanner = renderUpdateBanner(story, { hrefBase });
  const href = storyHref(story, hrefBase);
  const visual = renderStoryVisual(story, { href, loading: index === 0 ? "eager" : "lazy", sourceLabel: `${publisherLabel} · Ausgangsmeldung ${formatDate(firstSourceDate(story), { dateOnly: true })}`, impactContext:{privateImpactPreview} });
  return `<article class="news-card${visual ? " news-card--visual" : ""}${index === 0 ? " news-card--lead" : ""}" ${privateImpactPreview ? 'data-private-impact-preview ' : ''}id="story-${escapeHtml(story.slug)}" data-news-card data-news-story-id="${escapeHtml(story.slug)}" data-news-href="${escapeHtml(href)}" data-topic="${escapeHtml(topics)}" data-dimensions="${escapeHtml(dimensionKeys)}" data-high-impact="${high}" data-news-search="${escapeHtml(searchText)}" data-news-updated-at="${escapeHtml(feedDate(story))}" data-news-released-at="${escapeHtml(story.published_at || "")}" data-news-late-delivery="${isLateNewsDelivery(story)}">
  ${updateBanner}
  <div class="news-card__topline">
    <span class="news-card__topic">${renderIcon(topicIcon(story.topic), "wt-icon--topic")}<span class="card-kicker">${escapeHtml((story.topic || []).slice(0, 3).join(" · "))}</span></span>
    <span class="news-card__flags">${updateBanner || isLateNewsDelivery(story) ? "" : '<span class="news-badge news-badge--new" data-news-new-badge hidden>Neu</span>'}${caseFileBadge(story)}${!updateBanner && version > 1 ? `<span class="news-badge news-badge--update">Version ${version}</span>` : ""}${high ? `<span class="news-badge news-badge--high">${escapeHtml(impactProfile.relevance_label)} systemische Relevanz</span>` : ""}</span>
  </div>
  ${visual}
  <div class="news-card__body">
    ${visual ? "" : `<h2><a href="${escapeHtml(href)}">${escapeHtml(story.title)}</a></h2>`}
    ${story.case_file ? `<p class="news-case-card__meta"><strong>Aktueller Stand</strong> · ${escapeHtml(story.case_file.member_count)} Entwicklungen aus ${escapeHtml(story.case_file.publisher_count)} Medien und Institutionen werden gemeinsam fortgeführt.</p>` : ""}
    <p class="news-card__summary">${escapeHtml(a.summary)}</p>
    <p class="news-card__why"><strong>Warum relevant:</strong> ${escapeHtml(a.why_relevant)}</p>
  </div>
  ${visual ? "" : `<div class="news-card__signals">
    <div class="news-card__chips">${renderStatusChip(a.status)}${renderImpactTime(story)}</div>
    ${renderDimensionMeters(story, { compact: true, context:{privateImpactPreview} })}
  </div>`}
  <div class="news-card__footer">
    <span class="news-card__source">${renderIcon("quelle")}<span>${escapeHtml(publisherLabel)} · Ausgangsmeldung vom ${escapeHtml(formatDate(firstSourceDate(story), { dateOnly: true }))}</span></span>
    <span class="news-card__meta">${renderIcon("uhr")}<span>WÖk-Einordnung aktualisiert ${escapeHtml(formatDate(story.last_updated))}</span></span>
    <a class="btn btn-secondary news-card__cta" href="${escapeHtml(href)}">${story.case_file ? "Lageakte öffnen" : "Fakten- &amp; Folgencheck öffnen"}${renderIcon("pfeil")}</a>
    <div class="news-card__actions">${saveControl(story)}${shareControl(story, "card", "Teilen")}</div>
  </div>
</article>`;
}

export function editorialCard(analysis, story, index, { hrefBase = "./" } = {}) {
  const personal=analysis.format===PERSONAL_FORMAT;
  if(personal&&typeof analysis.body_markdown==='string')analysis={...analysis,reading_time_minutes:Math.max(1,Math.ceil(analysis.body_markdown.split(/\s+/).length/210))};
  const book = analysis.format === BOOK_FORMAT;
  const href = `${hrefBase}analyse/${analysis.slug}/`;
  const topic = (story?.topic || analysis.tags || []).join(" ").toLowerCase();
  const searchText = [analysis.title, analysis.subtitle, analysis.teaser, analysis.analysis_type, ...(story?.topic || [])].join(" ").toLowerCase();
  const titleImage = publicTitleImage(analysis.title_image);
  const episodeDate = episodeDateLabel(analysis);
  const preview = personal && analysis.source_media ? renderShowIdentity(analysis.source_media, {kind:analysis.subtype}) : book ? `<div class="news-editorial-card__book${analysis.book.volumes ? " news-editorial-card__book--volumes" : ""}">${renderBookCover(analysis)}</div>` : titleImage?.wide ? `<a class="news-editorial-card__preview" href="${escapeHtml(href)}" aria-hidden="true" tabindex="-1"><img src="${escapeHtml(titleImage.wide.url)}" width="1200" height="675" alt="" loading="lazy" decoding="async"></a>` : "";
  const textShowCard = preview.includes('news-show-identity--text');
  return `<article class="news-editorial-card${index === 0 ? " news-editorial-card--lead" : ""}${preview ? " news-editorial-card--illustrated" : ""}" data-news-card data-news-format="${book ? BOOK_FORMAT : "analysis"}" data-news-editorial-analysis data-news-story-id="analysis-${escapeHtml(analysis.analysis_id)}" data-news-href="${escapeHtml(href)}" data-topic="${escapeHtml(topic)}" data-dimensions="${book || !publicImpactAssessment(analysis) ? "" : "mensch planet demokratie"}" data-high-impact="${!book && !personal}" data-news-search="${escapeHtml(searchText)}" data-news-updated-at="${escapeHtml(feedDate(analysis, "analysis"))}" data-news-released-at="${escapeHtml(analysis.published_at || "")}" data-news-episode-date="${episodeDate ? escapeHtml(episodeFeedDate(analysis)) : ""}">
  <div class="news-editorial-card__content"><p class="hero-kicker">${escapeHtml(editorialLabel(analysis))}</p><h2><a href="${escapeHtml(href)}">${escapeHtml(analysis.title)}</a></h2><p class="news-editorial-card__subtitle">${escapeHtml(analysis.subtitle)}</p>${analysis.teaser === analysis.subtitle ? "" : `<p>${escapeHtml(analysis.teaser)}</p>`}${textShowCard ? "" : personal ? `<p class="news-editorial-card__origin">${escapeHtml(analysis.source_media?.show || personalLabel(analysis.subtype))}</p>` : book ? `<p class="news-editorial-card__origin">${escapeHtml(analysis.subtype)} · ${escapeHtml(analysis.book.author)} · ${escapeHtml(analysis.book.title)}</p>` : `<p class="news-editorial-card__origin">Entstanden aus: <a class="text-link" href="./${escapeHtml(story?.slug || "")}/">${escapeHtml(story?.title || "Wirkungsticker-Story")}</a></p>`}${episodeDate && !textShowCard ? `<div class="news-editorial-card__episode"><strong>${escapeHtml(episodeDate)}</strong>${analysis.source_media?.episode_title ? `<br>${escapeHtml(analysis.source_media.episode_title)}` : ''}</div>` : ''}<div class="news-editorial-card__byline"><img src="${personal ? personalPortrait(analysis.subtype) : book ? escapeHtml(analysis.author.image) : "../assets/img/people/natalie-weber-woek-analyse.jpg"}" alt="${book ? escapeHtml(analysis.author.image_alt) : "Natalie Weber"}" width="72" height="${book ? 96 : 72}" loading="lazy" decoding="async"><span><strong>Natalie Weber</strong><small><a class="text-link" href="../methodik/">${escapeHtml(analysis.transparency_note)}</a></small><small>${escapeHtml(`${analysis.reading_time_minutes || 8} Min. · ${episodeDate ? 'Einordnung veröffentlicht' : 'veröffentlicht'} ${formatDate(analysis.published_at, { dateOnly: true })}`)}</small>${Date.parse(analysis.updated_at) > Date.parse(analysis.published_at) ? `<small>Aktualisiert ${escapeHtml(formatDate(analysis.updated_at, {dateOnly:true}))}</small>` : ""}</span></div></div>
  ${preview}<div class="news-editorial-card__actions"><a class="btn btn-primary" href="${escapeHtml(href)}">${book ? (analysis.self_authored_work ? "Autorinnenbeitrag lesen" : "Buchbesprechung lesen") : "Analyse lesen"}${renderIcon("pfeil")}</a>${editorialSaveControl(analysis)}${editorialShareControl(analysis)}</div>
</article>`;
}

// Eine Lage ist ein Rahmen um die bestehenden Karten, kein neuer Kartentyp
// (docs/news/LAGEN-UMBAU.md, Abschnitt 6a). Gerendert wird mit derselben
// Funktion wie die Ticker-Liste - deshalb kann eine Lage keine Karte ohne
// Balken, Ringe, Quellen oder Wirkungsanalyse zeigen: diese Darstellung gibt es
// nirgends. Ein Eintrag ist eine Referenz auf die Wirkungsakte, keine Kopie.
export function lageBody(lage, storiesById) {
  // Wurzelrelativer Verweis-Ursprung: die Lage liegt eine Ebene tiefer als die
  // Liste. Ohne diese Uebergabe zeigten am 17.09.2026 23 Kartenlinks ins Leere
  // und der Website-Check blockierte den Deploy.
  const cards = (lage?.entries || []).map((entry, index) => {
    const story = storiesById.get(entry.story_id);
    return story ? storyCard(story, index, { hrefBase: '/wirkungsticker/' }) : "";
  }).filter(Boolean).join("\n");
  const stand = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(lage.stand));
  const datum = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long' }).format(new Date(lage.stand));
  return `<section class="news-lage" data-news-lage="${escapeHtml(lage.lage_id)}" data-news-lage-slot="${escapeHtml(lage.slot)}">
  <header class="news-lage__header">
    <p class="news-lage__kicker">${escapeHtml(lage.label)} · ${escapeHtml(datum)} · Stand ${escapeHtml(stand)} Uhr</p>
    <h1 class="news-lage__headline">${escapeHtml(lage.headline)}</h1>
    ${lage.publication_recovery?.note ? `<p class="news-analysis-copy" role="note">${escapeHtml(lage.publication_recovery.note)}</p>` : ''}
    ${lage.processing_status?.note ? `<p class="news-analysis-copy" role="status">${escapeHtml(lage.processing_status.note)}</p>` : ''}
  </header>
  ${cards || '<div class="news-empty"><h2>Noch keine neue Nachricht in diesem Zeitraum veröffentlicht.</h2><p>Das ist der Veröffentlichungsstand, kein Urteil über das Nachrichtenangebot. Der Ticker füllt keine Ausgabe künstlich.</p></div>'}
</section>`;
}

function mixedCards(stories, analyses, storiesById) {
  return mixedFeedItems(stories, analyses).map((item, index) => item.type === "analysis"
    ? editorialCard(item.value, storiesById.get(item.value.story_id), index)
    : storyCard(item.value, index)).join("\n");
}

export function pageShell({ title, description, canonical, base, body, jsonLd, feedLinks = true, extraScript = "", robots = "", titleImage = null, publicUpdatedAt = "", ogType = "website", sdgActive = false }) {
  const { header, footer } = renderLayout(base);
  // The shared card describes this page, never a parent story or a stale raster
  // overlay. The existing on-page illustrations remain unchanged.
  const shareCard = articleShareCard(jsonLd);
  const imageUrl = shareCard?.url || (titleImage?.og?.url?.startsWith("https://") ? titleImage.og.url : `${SITE}/assets/img/brand/wirkungsoekonomie-share-v2.png`);
  const imageAlt = shareCard?.alt || "Wirkungsökonomie - Mensch, Planet und Demokratie";
  if (shareCard) { jsonLd = { ...jsonLd, image: imageUrl }; ogType = "article"; }
  return `<!doctype html>
<html lang="de" class="ticker-app-document">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${escapeHtml(title)} | Wirkungsökonomie</title>
  <meta name="description" content="${escapeHtml(description)}">
  ${publicUpdatedAt ? `<meta name="woek-news-revision" content="${PUBLIC_RELEASE}:${escapeHtml(publicUpdatedAt)}">` : ""}
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${robots ? `<meta name="robots" content="${escapeHtml(robots)}">` : ""}
  <meta property="og:type" content="${escapeHtml(ogType)}">
  <meta property="og:locale" content="de_DE">
  <meta property="og:site_name" content="Wirkungsökonomie">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:type" content="${shareCard?.type || "image/png"}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}">
  <meta name="theme-color" content="#f7f1e8">
  <meta name="application-name" content="Wirkungsticker">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Wirkungsticker">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <link rel="manifest" href="${base}wirkungsticker/manifest.webmanifest">
  <link rel="apple-touch-icon" href="${base}assets/img/brand/apple-touch-icon.png">
  ${feedLinks ? `${sdgFeedDiscoveryLinks(canonical, { sdgActive })}${rssDiscoveryLinks([tickerNewsRssChannel(sdgActive), RSS_CHANNELS.analyses])}
  <link rel="alternate" type="application/atom+xml" title="Wirkungsticker Atom" href="${SITE}/wirkungsticker/feed.atom">
  <link rel="alternate" type="application/feed+json" title="Wirkungsticker JSON Feed" href="${SITE}/wirkungsticker/feed.json">` : ""}
  <link rel="icon" href="${base}assets/img/brand/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${base}assets/css/style.css?v=20260830-news">
  <link rel="stylesheet" href="${base}assets/css/news.css?v=${PUBLIC_RELEASE}-app-20260924-buchvisuals">
  ${sdgActive ? '<link rel="stylesheet" href="/assets/css/sdg-impact.css?v=20261128-impact">' : ""}
  <script type="application/ld+json">${safeJson(jsonLd)}</script>
</head>
<body class="ticker-app-shell">
${header}
${appNavigation(canonical, { sdgActive })}
${renderIconSprite()}
${body}
${footer.replace("</footer>", `<nav class="footer-nav-links" aria-label="Wirkungsticker-Transparenz"><a href="${base}wirkungsticker/quellen/">Quellen &amp; Auswahlkriterien</a></nav></footer>`)}
<script src="${base}assets/js/main.js?v=20260912-system-voice"></script>
<script src="${base}assets/js/news-install.js?v=20260904-reader2"></script>
<script src="${base}assets/js/news-pwa.js?v=${PUBLIC_RELEASE}-20261121-list-freshness"></script>
<script src="${base}assets/js/news-navigation.js?v=20260911-reader4"></script>
<script src="${base}assets/js/news-app-viewport.js?v=20260918-tastatur"></script>
<script src="${base}assets/js/news-share.js?v=20260911-dynamic-share"></script>
${extraScript}
</body>
</html>`;
}

export function indexPage(stories, updatedAt, { totalStories = stories.length, caseCount = 0, editorialAnalyses = [], storiesById = new Map() } = {}) {
  const hasReviewedProfiles = stories.some(story => publicImpactAssessment(story));
  const filterGroups = [
    { label: "Auswahl", filters: [["all", "Alle"], ["high", "Hohe systemische Relevanz"]] },
    { label: "Format", filters: [["analysis", "Meinung & Analyse"], [BOOK_FORMAT, "Buch & Wirkung"]] },
    ...(PUBLIC_IMPACT_PROFILE_VERSION || hasReviewedProfiles ? [{ label: "Dimension", filters: [["mensch", "Mensch"], ["planet", "Planet"], ["demokratie", "Demokratie"]] }] : []),
    { label: "Thema", filters: [
      ["politik", "Politik"], ["wirtschaft", "Wirtschaft"], ["finanzen", "Finanzen"], ["klima", "Klima"], ["energie", "Energie"],
      ["arbeit", "Arbeit"], ["soziales", "Soziales"], ["gesundheit", "Gesundheit"], ["digitalisierung", "Digitalisierung"], ["ki", "KI"],
      ["europa", "Europa"], ["geopolitik", "Geopolitik"], ["bildung", "Bildung"],
    ] },
  ];
  const highCount = stories.filter((story) => matchesFilter(story, "high")).length;
  const filterBar = filterGroups.map((group) => `<div class="news-filter-group" role="group" aria-label="${escapeHtml(group.label)}"><span class="news-filter-group__label" aria-hidden="true">${escapeHtml(group.label)}</span>${group.filters.map(([value, label]) => {
    const count = value === BOOK_FORMAT ? editorialAnalyses.filter(a => a.format === BOOK_FORMAT).length
      : value === "analysis" ? editorialAnalyses.filter(a => a.format !== BOOK_FORMAT).length : stories.filter(story => matchesFilter(story, value)).length;
    return `<button class="news-filter" type="button" data-news-filter="${value}" aria-pressed="${value === "all"}"${count === 0 && value !== "all" ? " hidden" : ""}>${label}<span class="news-filter__count" data-news-filter-count data-total="${count}">${count}</span></button>`;
  }).join("")}</div>`).join("");
  const cards = stories.length || editorialAnalyses.length ? mixedCards(stories, editorialAnalyses, storiesById) : `<div class="news-empty"><h2>Gerade keine ausreichend belegte Wirkungsnachricht.</h2><p>Der Ticker füllt keine Ausgabe künstlich. Eine Story erscheint erst, wenn Relevanz, Quellenlage und Qualitätsgate tragen.</p></div>`;
  assertChronologicalFeedHtml(cards);
  const body = `<main id="main-content" data-search-content data-no-glossary data-news-reader="list">
  <section class="hero news-hero">
    <div class="hero-copy">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="../index.html">Start</a><span aria-hidden="true">/</span><a href="../oeffentlicher-wirkungsraum/">Öffentlicher Wirkungsraum</a></nav>
      <p class="hero-kicker news-hero__kicker">${renderIcon("folgen")}<span>Wirkungsticker</span></p>
      <h1 class="hero-title">Wichtige Nachrichten. Fakten, Folgen, Zusammenhänge.</h1>
      <p class="news-method-note">Ein Projekt des Wirkungsinstituts. <a href="../institut/projekte/wirkungsticker/">Projektauftrag, Entwicklung und laufende Aufgaben</a>.</p>
      <p class="hero-subtitle">Aus Politik, Wirtschaft, Gesellschaft, Umwelt und Technik. Der Wirkungsticker erklärt, was passiert ist, was belegt ist und welche Folgen möglich sind. Er zeigt Zusammenhänge und prüft auch, wie über Ereignisse gesprochen wird.</p>
      <ul class="news-hero__stats"><li><strong>${stories.length}</strong> aktuelle Lagen und Einzelakten</li><li><strong>${totalStories}</strong> redaktionelle Wirkungsakten${caseCount ? ` · ${caseCount} automatisch gebündelte ${caseCount === 1 ? "Lageakte" : "Lageakten"}` : ""}</li>${editorialAnalyses.length ? `<li><strong>${editorialAnalyses.length}</strong> ${editorialAnalyses.length === 1 ? "Beitrag" : "Beiträge"} in Meinung &amp; Analyse / Buch &amp; Wirkung</li>` : ""}<li><strong>${highCount}</strong> mit hoher systemischer Relevanz</li><li>${renderIcon("uhr")}<span>Stand ${escapeHtml(formatDate(updatedAt))} · automatische Quellenprüfung</span></li><li><a class="text-link" href="#methodik">Methodik und Qualitätsgate</a> · <a class="text-link" href="quellen/">Quellen &amp; Auswahl</a></li></ul>
    </div>
  </section>
  <section class="section news-reading-guide" aria-labelledby="ticker-reading-title">
    <h2 id="ticker-reading-title">So liest du den Ticker</h2>
    <dl class="news-reading-guide__formats">
      <div><dt>Wirkungsakte</dt><dd>Eine Nachricht wird bei neuen belastbaren Entwicklungen weitergeführt, statt jedes Mal neu erzählt zu werden.</dd></div>
      <div><dt>Lageakte</dt><dd>Mehrere eigenständige Entwicklungen werden erst zusammengeführt, wenn ihr Zusammenhang belastbar ist.</dd></div>
      <div><dt>Meinung &amp; Analyse</dt><dd>Natalie Weber verbindet belegte Fakten, wirkungswissenschaftliche Analyse und persönliche Einordnung. Der Beitrag geht über die Nachricht hinaus: Was bedeutet die Entwicklung für Menschen, natürliche Lebensgrundlagen und demokratische Strukturen? Meinung bleibt als Meinung erkennbar.</dd></div>
    </dl>
    <details><summary>Relevanz und Wissensstand richtig lesen</summary><dl class="news-reading-guide__legend">
      <div><dt>Systemische Relevanz</dt><dd>Bedeutung der Meldung für das Gesamtsystem, getrennt vom MPD-Profil.</dd></div><div><dt>MPD-Balken</dt><dd>${IMPACT_LEGEND}.</dd></div>
      <div><dt>Wirkungspotenzial / Wirkungsrisiko</dt><dd>Mögliche Folge, noch keine eingetretene Wirkung.</dd></div>
      <div><dt>Beschlossen, aber noch nicht eingetreten?</dt><dd>Ein Beschluss kann bereits ein klar negatives Wirkungsrisiko oder positives Potenzial haben. Der Ticker ordnet plausible Folgen früh ein. Ob, wann und wie stark sie eintreten, wird davon getrennt geprüft.</dd></div>
      <div><dt>Beobachtete Wirkung</dt><dd>Festgestellte Zustandsveränderung mit entsprechender Evidenz.</dd></div>
      <div><dt>Tragweite 0</dt><dd>Der modellierte Pfad lässt im betrachteten Raum und Zeitraum eine praktisch vernachlässigbare Zustandsveränderung erwarten. Der Pfad bleibt dokumentiert.</dd></div>
      <div><dt>Richtung offen</dt><dd>Die Richtung des modellierten Pfads ist noch nicht ausreichend bestimmbar. Tragweite, Eintrittsplausibilität und Evidenz bleiben davon getrennt. Eine unsichere Zukunft macht einen begründeten positiven oder negativen Pfad nicht richtungsoffen.</dd></div>
      <div><dt>Gegenläufige Wirkpfade</dt><dd>Konkrete positive und negative Folgen brauchen denselben Vergleichszustand und werden nicht verrechnet. Weniger Schaden gegenüber einem schlechteren Entwurf ist noch keine Verbesserung gegenüber dem Ausgangszustand. Ohne getrennte Begründung gibt es keine belastbare Gesamtbilanz.</dd></div>
    </dl></details>
  </section>
  <aside class="news-install-promo" data-news-install-promo data-search-exclude hidden aria-labelledby="news-install-promo-title">
    <img src="../assets/img/brand/app-icon-192.png" alt="" width="64" height="64">
    <div class="news-install-promo__copy"><p class="hero-kicker">Deine Nachrichten. Direkt auf dem Startbildschirm.</p><h2 id="news-install-promo-title">Der Wirkungsticker als kostenlose Web-App</h2><p data-news-install-copy>Schnell öffnen, Artikel merken und auf Wunsch Push bei neuen Nachrichten erhalten. Ohne App-Store.</p><div class="news-app-tools__actions" data-news-install-actions><button class="btn btn-primary" type="button" data-news-install-button>Web-App hinzufügen</button><button class="btn btn-secondary" type="button" data-news-install-dismiss>Später</button></div></div>
  </aside>
  <section class="section news-toolbar" aria-label="Wirkungsticker durchsuchen">
    <p class="news-saved-link" data-search-exclude><a class="text-link" href="../mein-wirkungsraum/#gemerkte-inhalte">☆ Meine Merkliste</a></p>
    <div class="news-toolbar__inner">
      <form class="news-search" role="search" onsubmit="return false"><label class="sr-only" for="ticker-search-input">Im Ticker suchen</label><div class="news-search__field">${renderIcon("suche")}<input id="ticker-search-input" type="search" autocomplete="off" placeholder="Im Ticker suchen, z. B. Energie, Arbeit, Demokratie" data-news-search-input></div><p class="news-search__hint"><span>Durchsucht Titel, Kurzanalysen, Themen und Wirkungsdimensionen.</span><a class="text-link" href="../suche.html" data-news-site-search-link>Gesamte Website durchsuchen</a></p></form>
      <div class="news-toolbar__status"><div class="news-view-switch" role="group" aria-label="Darstellung des Newsfeeds"><button class="news-view-switch__button" type="button" data-news-view="detailed" aria-pressed="true">Ausführlich</button><button class="news-view-switch__button" type="button" data-news-view="compact" aria-pressed="false">Kompakt</button></div><button class="wt-iconbtn" type="button" data-news-refresh-button>${renderIcon("aktualisieren")}<span>Aktualisieren</span></button><span class="news-app-status" data-news-refresh-status aria-live="polite">Stand ${escapeHtml(formatDate(updatedAt))}</span></div>
    </div>
  </section>
  <nav class="news-filter-bar" aria-label="Wirkungsticker filtern"><div class="news-filter-bar__inner">${filterBar}</div></nav>
  <section class="section" aria-labelledby="ticker-stories-title"><div class="section-header"><p class="hero-kicker">Aktuelle Wirkungsakten und Vertiefungen</p><h2 id="ticker-stories-title">Neueste Veröffentlichungen und Aktualisierungen</h2><p data-news-results-status aria-live="polite">${stories.length} belastbar veröffentlichte Lagen und Einzelakten${editorialAnalyses.length ? ` sowie ${editorialAnalyses.length} vertiefende WÖk-${editorialAnalyses.length === 1 ? "Analyse" : "Analysen"}` : ""}. Nachrichten und Beiträge stehen gemeinsam in zeitlicher Reihenfolge – neueste zuerst.</p></div><p class="news-method-note">${IMPACT_LEGEND}. <a href="methodik/#richtung">○ Potenzial · ◔ erste Wirkung · ● beobachtet</a></p><div class="news-grid" data-news-grid>${cards}</div><div class="news-empty" data-news-filter-empty hidden><p>Für diesen Filter und Suchbegriff gibt es derzeit keine veröffentlichte Story.</p></div><div class="news-load-more" data-news-load-more-wrap hidden><button class="btn btn-secondary" type="button" data-news-load-more aria-expanded="false">Weitere Meldungen laden</button></div></section>
  <section class="section news-app-tools" data-news-app-tools hidden aria-labelledby="news-app-title"><article class="card news-app-tools__card"><div><p class="hero-kicker">Wirkungsticker für unterwegs</p><h2 id="news-app-title">${renderIcon("app")}<span>Als Web-App installieren</span></h2><p data-news-install-copy>Lege den Wirkungsticker auf deinen Startbildschirm. Er öffnet dann wie eine eigene App und hält die zuletzt geladenen Inhalte offline bereit.</p><div class="news-app-tools__actions" data-news-install-actions><button class="btn btn-primary" type="button" data-news-install-button>Installieren</button><button class="btn btn-secondary" type="button" data-news-install-dismiss>Später</button></div></div><div class="news-notification-settings"><h3>${renderIcon("glocke")}<span>Aktualisierung und Push</span></h3><p>Die App prüft beim Öffnen, Zurückkehren und regelmäßig während der Nutzung automatisch auf neue oder aktualisierte Wirkungsakten. Du kannst die Prüfung auch sofort anstoßen.</p><div class="news-app-tools__actions"><button class="btn btn-primary" type="button" data-news-refresh-button>Jetzt aktualisieren</button><button class="btn btn-secondary" type="button" data-news-notification-toggle aria-pressed="false">Push aktivieren</button><button class="btn btn-secondary" type="button" data-news-mark-read hidden>Neue als gesehen markieren</button></div><p class="news-app-status" data-news-refresh-status aria-live="polite">Beim Öffnen und danach automatisch aktuell.</p><p>Push-Benachrichtigungen sind nur nach deiner Zustimmung aktiv und jederzeit wieder abschaltbar. Dafür wird eine technische Zustelladresse geschützt gespeichert; Name und E-Mail-Adresse sind nicht erforderlich. <a href="../datenschutz.html#wirkungsticker-push">Datenschutzhinweise zu Push</a>. Unterstützte Smartphones melden neue Inhalte im Hintergrund und zeigen die Zahl ungelesener Meldungen am App-Icon.</p><p class="news-app-status" data-news-notification-status aria-live="polite">Push-Benachrichtigungen sind aus.</p></div></article></section>
  <section class="section section-soft" id="methodik" aria-labelledby="ticker-method-title"><div class="news-method-grid"><article class="card news-principle"><p class="hero-kicker">Was hier anders ist</p><h2>Aufmerksamkeit ist kein Relevanzbeweis.</h2><p>Der Wirkungsticker führt dieselbe Nachricht als lebende Wirkungsakte fort. Ab drei sicher zusammenhängenden Entwicklungen ordnet er auch mehrere getrennte Ereignisse automatisch in einer Lageakte; ihre Fakten, Quellen und Analysen bleiben einzeln nachvollziehbar. Wirkungspotenzial wird nicht als eingetretene Wirkung ausgegeben, und offene Evidenz bleibt offen.</p><p><strong>Was bedeutet Medien- &amp; Sprachwirkung?</strong> Bei relevanten Meldungen prüft der Ticker zusätzlich, wie Wortwahl, Frames, Überschriften und mediale Wiederholung den öffentlichen Resonanzraum beeinflussen können. Kommunikatives Wirkungspotenzial, tatsächlich belegte Wirkung und politische Bewertung bleiben strikt getrennt.</p><p class="news-method-note">Feeds: <a class="text-link" href="${RSS_CHANNELS.news.path}">News (RSS)</a> · <a class="text-link" href="${RSS_CHANNELS.analyses.path}">Analysen (RSS)</a> · <a class="text-link" href="feed.atom">Gesamtfeed (Atom)</a> · <a class="text-link" href="feed.json">JSON Feed</a></p><p class="wirkungsraum-save-row" data-wirkungsraum-actions-row></p></article><div><div class="section-header"><p class="hero-kicker">Qualität vor Takt</p><h2 id="ticker-method-title">So entsteht eine Veröffentlichung.</h2><p><a class="text-link" href="methodik/">Wie werden Richtung und Tragweite bewertet? Die vollständige Methodik.</a></p></div><div class="impact-process"><article class="impact-process__step"><span class="impact-process__index">1</span><h3>Breit recherchieren</h3><p>Medien, institutionelle Originalquellen und gezielte offene Forschungssuche liefern Recherchehinweise. Nur kostenlose öffentliche Zugänge, keine Paywall-Umgehung.</p></article><article class="impact-process__step"><span class="impact-process__index">2</span><h3>Vorprüfen und bündeln</h3><p>Doppelte Meldungen, zusammengehörende Entwicklungen, Aktualität und Relevanz werden vor der Analyse geprüft.</p></article><article class="impact-process__step"><span class="impact-process__index">3</span><h3>Gezielt analysieren</h3><p>Materiell relevante Entwicklungen werden quellengebunden analysiert: Was hat sich verändert, welche Folgen sind möglich und wie belastbar sind die Belege? Bei relevanter Wortwahl, Frames oder Wiederholung kommt ein Medien- und Sprachcheck hinzu.</p></article><article class="impact-process__step"><span class="impact-process__index">4</span><h3>Nur Belastbares veröffentlichen</h3><p>Zentrale Behauptungen, Quellenbelege, Attribution, erkennbare Abhängigkeiten und die eigene Sprache werden automatisch geprüft. Unzureichend belegte Aussagen werden zurückgestellt; gekennzeichnete offene Fragen dürfen offen bleiben.</p></article><article class="impact-process__step"><span class="impact-process__index">5</span><h3>Lernen</h3><p>Neue Quellen ergänzen dieselbe Story; frühere Analysen bleiben versioniert. Monitoring und Ex-post-Einordnung folgen erst mit neuen Daten.</p></article></div><p class="notice"><strong>Einordnung, kein amtliches Angebot:</strong> Die Analysen sind unabhängige WÖk-Einordnungen. Ziel- oder Indikatorbezug allein ist weder Wirkung noch Kausalitätsnachweis. Visuelle Anker wie Meter, Verfahrensstand oder Kennzahlen werden aus derselben quellengebundenen Analyse abgeleitet; Kennzahlen verweisen auf die zugrunde liegenden Quellen. Diagramme brauchen vergleichbare Messgrößen, eindeutige Einheiten und konkrete Einzelbelege; unzureichend belegte Diagramme entfallen.</p></div></div></section>
</main>`;
  return pageShell({
    title: "Wirkungsticker",
    publicUpdatedAt: updatedAt,
    description: "Automatisch aktualisierte Nachrichten, quellengebunden geprüft und wirkungsökonomisch eingeordnet: Fakten, mögliche Folgen, Risiken und beobachtete Veränderungen für Mensch, Planet und Demokratie.",
    canonical: `${SITE}/wirkungsticker/`,
    base: "../",
    body,
    jsonLd: {
      "@context": "https://schema.org", "@type": "CollectionPage", "@id": `${SITE}/wirkungsticker/#page`, url: `${SITE}/wirkungsticker/`, name: "Wirkungsticker", inLanguage: "de",
      dateModified: updatedAt, mainEntity: { "@type": "ItemList", itemListElement: stories.map((story, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE}/wirkungsticker/${story.slug}/`, name: story.title })) },
    },
    extraScript: '<script src="../assets/js/news.js?v=20260911-chronological2"></script><script src="../assets/js/news-share.js?v=20260911-dynamic-share"></script>',
  });
}

export function renderClaimEvidenceLinks(claim, sources = []) {
  const articles = new Map();
  for (const proof of claim.evidence || []) {
    const url = canonicalizeUrl(proof.url);
    if (!url) continue;
    if (!articles.has(url)) {
      const source = sources.find((item) => canonicalizeUrl(item.url) === url);
      articles.set(url, { source, excerpts: new Set() });
    }
    const excerpt = proof.excerpt_hash || proof.evidence_id || proof.excerpt;
    if (excerpt) articles.get(url).excerpts.add(excerpt);
  }
  return [...articles].map(([url, { source, excerpts }]) => {
    const publisher = source?.publisher || new URL(url).hostname;
    const count = excerpts.size;
    const label = `${publisher}${count ? ` · ${count} ${count === 1 ? "Textstelle" : "Textstellen"}` : ""}`;
    return `<a class="text-link" href="${escapeHtml(url)}"${source?.title ? ` title="${escapeHtml(source.title)}"` : ""} target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
  }).join("; ");
}

const NEWS_STATUS_LABELS = { developing: "Sich entwickelnde Nachrichtenlage", preliminary: "Vorläufiger Nachrichtenstand", confirmed: "Bestätigter Nachrichtenkern", disputed: "Widersprüchliche Quellenlage", corrected: "Korrigierter Stand", updated: "Aktualisierter Stand" };

function renderNewsStatusNotice(story) {
  if (!story.news_status) return "";
  const label = NEWS_STATUS_LABELS[story.news_status] || "Offener Stand";
  const note = { developing: "Weitere Erkenntnisse können diesen Stand verändern.", preliminary: "Wesentliche Angaben sind noch vorläufig.", disputed: "Die Quellen widersprechen sich in wesentlichen Punkten.", corrected: "Bitte den Korrekturhinweis zu diesem Artikel beachten." }[story.news_status];
  return `<aside class="news-status-notice" role="note" aria-label="Nachrichtenstand"><strong>${escapeHtml(label)}.</strong>${note ? ` ${escapeHtml(note)}` : ""} <a class="text-link" href="#belegstand">Belegstand ansehen</a></aside>`;
}

function renderNewsroomEvidence(story) {
  if (!story.news_status) return "";
  const status = NEWS_STATUS_LABELS[story.news_status] || "Offener Stand";
  const labels = { single_source_claim: "Einer Quelle zugeschrieben", confirmed_claim: "Durch mehrere Belege gestützt", disputed_claim: "Strittig", primary_source_claim: "Primärbeleg / Selbstauskunft", uncertain_claim: "Ungeklärt" };
  const claims = (story.claims || []).filter((claim) => claim.status).map((claim) => `<li><strong>${escapeHtml(labels[claim.status] || "Offen")}:</strong> ${escapeHtml(claim.claim)} ${renderClaimEvidenceLinks(claim, story.sources)}</li>`).join("");
  const followups = (story.followups || []).map((followup) => `<li>${escapeHtml(followup.claim)} – Prüfpunkt: ${escapeHtml(followup.measurable_indicator)}. Nächste Recherche: ${escapeHtml(formatDate(followup.follow_up_date, { dateOnly: true }))}${followup.expected_by ? `; in der Quelle genannter Termin: ${escapeHtml(formatDate(followup.expected_by, { dateOnly: true }))}` : "; kein verbindlicher Quellentermin bekannt"}.</li>`).join("");
  return `<article class="news-story-section news-evidence-status" id="belegstand" aria-label="Nachrichten- und Belegstand"><p class="hero-kicker">${escapeHtml(status)}</p><h2>Was ist wie belegt?</h2><ul>${claims}</ul><p class="news-method-note">Jeder Link führt zu einem Quellartikel. Mehrere Textstellen aus demselben Artikel sind keine voneinander unabhängigen Quellen.</p><p class="news-method-note">Automatische quellengebundene Prüfung, keine Garantie vollständiger oder fehlerfreier Berichterstattung. Abhängigkeiten zwischen Quellen können unerkannt bleiben; eine institutionelle Aussage belegt nicht automatisch den behaupteten Erfolg.</p>${followups ? `<details><summary>Geplante Folgeprüfungen</summary><ul>${followups}</ul></details>` : ""}</article>`;
}

export function renderRelatedStories(story, stories) {
  const related = relatedStories(story, stories);
  if (!related.length) return "";
  return `<section class="section news-related" data-news-related data-search-exclude aria-labelledby="news-related-title"><div class="section-header"><p class="hero-kicker">Im Zusammenhang</p><h2 id="news-related-title">Weitere Nachrichten zum Thema</h2><p>Andere Vorgänge und Hintergründe mit konkretem Themenbezug. Neue Entwicklungen zu diesem Vorgang werden in dieser Akte fortgeschrieben.</p></div><ul class="news-related__list">${related.map(({ story: item, reason }) => `<li><article class="news-story-section"><p class="news-method-note">${escapeHtml(reason)}</p><h3><a class="text-link" href="../${escapeHtml(item.slug)}/">${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.analysis.summary)}</p><p class="news-method-note">WÖk-Einordnung aktualisiert ${escapeHtml(formatDate(item.last_updated))}</p></article></li>`).join("")}</ul></section>`;
}

export function renderConsolidations(story, publicStorySlugs = new Set()) {
  // A merged discovery candidate may never have had a public page. Retain
  // history links only for actual publications, including archived ones.
  const entries = (story.living_file?.consolidations || []).filter(entry => publicStorySlugs.has(entry.slug));
  if (!entries.length) return "";
  return `<aside class="notice news-consolidation" role="note"><strong>Zusammengeführte Berichterstattung:</strong> Frühere Meldungen zum selben Vorgang werden in dieser Akte fortgeführt. Die Zusammenführung selbst ist keine neue Nachricht. Frühere Stände bleiben nachvollziehbar:<ul>${entries.map((entry) => `<li><a class="text-link" href="../${escapeHtml(entry.slug)}/">${escapeHtml(entry.title)}</a> · zusammengeführt ${escapeHtml(formatDate(entry.at))}</li>`).join("")}</ul>${story.pending_update?.consolidation ? "<p>Zusätzliche Quellen aus der Zusammenführung stehen zur erneuten Prüfung an. Der angezeigte Nachrichten- und Analysestand bleibt bis dahin unverändert.</p>" : ""}</aside>`;
}

export function renderCaseFile(story, caseFile) {
  if (!caseFile) return "";
  const representative = caseFile.members.find((member) => member.story_id === caseFile.representative_id);
  const isCurrent = story.story_id === caseFile.representative_id;
  const history = caseFile.members.map((member) => `<li${member.current ? ' class="is-current"' : ""}>
    <div class="news-case-file__time"><time datetime="${escapeHtml(member.updated_at)}">${escapeHtml(formatDate(member.updated_at))}</time><span class="news-badge news-badge--update">${escapeHtml(member.kind)}</span></div>
    <h3>${member.story_id === story.story_id ? escapeHtml(member.title) : `<a class="text-link" href="../${escapeHtml(member.slug)}/">${escapeHtml(member.title)}</a>`}</h3>
    <p>${escapeHtml(member.summary)}</p>
  </li>`).join("");
  return `<article class="news-story-section news-case-file" id="lageakte" data-news-case-id="${escapeHtml(caseFile.case_id)}">
    <p class="hero-kicker">${renderIcon("version")}<span>Entwickelnde Nachrichtenlage</span></p>
    <h2>${isCurrent ? "Diese Lageakte bündelt den fortlaufenden Stand" : "Diese Meldung gehört zu einer fortgeführten Lageakte"}</h2>
    <p class="news-analysis-copy">${escapeHtml(caseFile.member_count)} zusammenhängende Entwicklungen aus ${escapeHtml(caseFile.publisher_count)} Medien und Institutionen. Einzelereignisse, Belege und Analysen bleiben getrennt; die Bündelung ordnet nur den gemeinsamen Nachrichtenverlauf.</p>
    ${!isCurrent && representative ? `<p><a class="btn btn-primary" href="../${escapeHtml(representative.slug)}/">Zum aktuellen Stand der Lageakte${renderIcon("pfeil")}</a></p>` : ""}
    <details${isCurrent ? " open" : ""}><summary>Chronologischen Verlauf ${isCurrent ? "anzeigen" : "öffnen"}</summary><ol class="news-case-file__timeline">${history}</ol></details>
  </article>`;
}

function renderMediaImpact(story) {
  const media = story.analysis?.media_impact;
  if (!media?.relevant) return "";
  const framing = media.frame_analysis || media.framing || {};
  const attribution = media.attribution || {};
  const statement = media.speaker_statement || {};
  const resonance = media.discourse_effect || media.resonance || {};
  const path = media.impact_path || {};
  const evidence = media.evidence || {};
  const placement = attribution.placement || [framing.media_usage].filter(Boolean);
  const usage = placement.map((item) => ({ headline: "Überschrift", teaser: "Teaser", body: "Fließtext", quote: "Zitat", caption: "Bildunterschrift", comment: "Kommentar", editorial: "redaktionelle Formulierung", multiple: "mehrere Platzierungen" }[item] || "Platzierung offen")).join(" · ") || "offen";
  const frameTypes = (framing.frame_type || []).join(" · ");
  const detected = framing.frame_detected ?? framing.detected;
  const term = framing.frame_term || framing.term || attribution.original_term;
  const frameSource = attribution.frame_source || framing.origin_in_story;
  const quality = attribution.attribution_quality || framing.attribution_quality;
  const attributionQuality = ({ clear: "klar zugeordnet", clear_but_prominent: "klar zugeordnet, aber stark hervorgehoben", late: "Zuordnung erst im weiteren Text erkennbar", unclear: "unklare Zuordnung", editorial: "redaktionelle Formulierung", unknown: "Zuordnung nicht ausreichend feststellbar", "eindeutig attribuiert": "klar zugeordnet", "grundsätzlich attribuiert": "grundsätzlich zugeordnet", "Attribution erst später sichtbar": "Zuordnung erst im weiteren Text erkennbar", "unklare Attribution": "unklare Zuordnung", "erscheint wie redaktioneller Fakt": "erscheint wie eine redaktionelle Tatsachenfeststellung" })[quality] || "Zuordnung nicht ausreichend feststellbar";
  // The source of a frame is not necessarily the speaker of the reported statement.
  const speakerBlock = statement.present && statement.statement ? `<section><h3>Akteursaussage</h3><p><strong>${escapeHtml(statement.speaker || "Akteur nicht eindeutig benannt")}:</strong> ${escapeHtml(statement.statement)}</p></section>` : "";
  const frameBlock = detected ? `<section><h3>Sprachlicher Befund</h3><p>Die Bezeichnung <strong>„${escapeHtml(term)}“</strong> setzt einen <a class="text-link" href="../../begriffe/frame/">Deutungsrahmen</a>${frameTypes ? ` (${escapeHtml(frameTypes)})` : ""}. Quelle der Formulierung ist ${escapeHtml(frameSource || "noch nicht eindeutig feststellbar")}.</p><p><strong>Mediale Verwendung:</strong> ${escapeHtml(usage)} · ${escapeHtml(attributionQuality || "Attribution offen")}.</p>${framing.problem_definition ? `<p><strong>Problemdefinition:</strong> ${escapeHtml(framing.problem_definition)}</p>` : ""}${(framing.material_omissions || []).length ? `<p><strong>Materialitätsrelevanter Kontext:</strong> ${escapeHtml(framing.material_omissions.join(" "))}</p>` : ""}</section>` : "";
  const political = media.political_context || {};
  const history = political.relevant && political.evidence_based && political.classification ? `<p><strong>Belegte Verwendungsgeschichte:</strong> ${escapeHtml(political.classification)}${political.uncertainty ? ` ${escapeHtml(political.uncertainty)}` : ""}</p>` : (framing.political_history_relevant && framing.political_history ? `<p><strong>Belegte Verwendungsgeschichte:</strong> ${escapeHtml(framing.political_history)}</p>` : "");
  const comparison = media.source_comparison?.sufficient_basis && media.source_comparison.finding ? `<p><strong>Quellenvergleich:</strong> ${escapeHtml(media.source_comparison.finding)}</p>` : "";
  // Repetition is not automatically an illusory-truth finding. Show the actual
  // explanation/limits when supplied, not just a bare ordinal risk label.
  const repetitionExplanation = media.resonance?.repetition_effect || resonance.repetition_effect;
  const resonanceParts = [["Resonanzraum", resonance.resonance_space], ["Resonanzrisiko", resonance.resonance_risk], ["Normalisierungspotenzial", resonance.normalization_potential], ["Wiederholungsrisiko", repetitionExplanation || resonance.repetition_risk], ["Vertrauen", resonance.trust_effect_potential || resonance.trust_effect], ["Polarisierung", resonance.polarization_potential], ["Diskurs", resonance.discourse_effect_potential || resonance.discourse_effect]].filter(([, value]) => value && !["none", "open"].includes(value)).map(([label, value]) => [label, ({ low: "gering", medium: "mittel", high: "hoch", very_high: "sehr hoch" })[value] || value]);
  const pathItems = [["1. Ordnung", path.first_order], ["2. Ordnung", path.second_order], ["3. Ordnung", path.third_order]].filter(([, value]) => value);
  const known = (evidence.facts || []).join(" ") || evidence.what_is_known || "Offen";
  const inferred = (evidence.inferences || []).join(" ") || evidence.what_is_inferred || "Keine zusätzliche Inferenz ausgewiesen.";
  const limitations = (evidence.limitations || []).join(" ") || evidence.what_is_open || "Weitere Wirkungsevidenz bleibt offen.";
  const observed = media.observed_impact || {};
  const observedNotice = observed.present ? `<p><strong>Empirisch beobachtete Kommunikationswirkung:</strong> ${escapeHtml(observed.description)}</p>` : '<p><strong>Wissensgrenze:</strong> Es handelt sich um kommunikatives <a class="text-link" href="../../begriffe/wirkungspotenzial/">Wirkungspotenzial</a> beziehungsweise ein Resonanzrisiko; eine konkrete gesellschaftliche Wirkung ist hier nicht nachgewiesen.</p>';
  const alternative = media.fact_first_alternative || media.fact_first_reframe?.summary || media.factual_core;
  return `<article class="news-story-section news-media-impact" id="medienwirkung"><p class="hero-kicker">${renderIcon("meldung")}<span>Frame- &amp; Diskurscheck</span></p><h2>Medien- &amp; Sprachwirkung</h2>${String(media.public_explanation || "").split(/\n\s*\n/).filter(Boolean).map((paragraph) => `<p class="news-lead">${escapeHtml(paragraph)}</p>`).join("")}<div class="news-check-prose"><section><h3>${renderIcon("wahrheit")}Belegter Sachverhalt</h3><p>${escapeHtml(media.factual_core)}</p></section>${frameBlock}${speakerBlock}<section><h3>${renderIcon("folgen")}Mögliches Resonanzrisiko</h3>${resonanceParts.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`).join("") || "<p>Kein substanzieller Wirkungspfad aus den verfügbaren Belegen ableitbar.</p>"}${history}${comparison}${observedNotice}</section></div>${pathItems.length ? `<h3>Möglicher kommunikativer Wirkpfad</h3><div class="wt-path"><ol class="wt-path__steps">${pathItems.map(([label, value], index) => `<li class="wt-path__step" data-order="${index + 1}"><span class="wt-path__badge"><b>${index + 1}</b><span>${label}</span></span><p>${escapeHtml(value)}</p></li>`).join("")}</ol><p class="wt-path__legend">${renderIcon("folgen")}<span>Mit jeder Ordnung wächst der Abstand zum belegten Sachverhalt und damit die Unsicherheit.</span></p></div>` : ""}<div class="wt-questions"><div><h3>Was ist bekannt?</h3><p>${escapeHtml(known)}</p></div><div><h3>Was ist Inferenz – und was bleibt offen?</h3><p>${escapeHtml(inferred)}</p><p>${escapeHtml(limitations)}</p></div></div>${media.editorial_assessment ? `<p><strong>Einordnung der konkreten Vermittlung:</strong> ${escapeHtml(media.editorial_assessment)}</p>` : ""}<p class="notice"><strong>Sachliche Alternative:</strong> ${escapeHtml(alternative)}</p><p class="news-method-note">Wissensstatus: ${escapeHtml({ high: "hohe Belegnähe", medium: "mittlere Belegnähe", low: "geringe Belegnähe", open: "offen" }[evidence.level || evidence.status] || "offen")}.</p></article>`;
}

function readerRefreshControl() {
  return `<div class="news-reader-refresh" data-search-exclude><button class="btn btn-secondary" type="button" data-news-refresh-button hidden>${renderIcon("aktualisieren")}<span>Aktualisieren</span></button><span class="news-app-status" data-news-refresh-status role="status"></span></div>`;
}

export function renderEditorialLinks(analyses) {
  return analyses.map((analysis, index) => `<aside class="news-editorial-link" id="woek-analyse${index ? `-${index + 1}` : ""}" aria-labelledby="woek-analysis-link-title${index ? `-${index + 1}` : ""}"><p class="hero-kicker">Vertiefung</p><h2 id="woek-analysis-link-title${index ? `-${index + 1}` : ""}">${escapeHtml(editorialLabel(analysis))} zu diesem Thema</h2><p><strong>${escapeHtml(analysis.title)}</strong></p><p>${escapeHtml(analysis.teaser)}</p><a class="btn btn-primary" href="../analyse/${escapeHtml(analysis.slug)}/">${escapeHtml(analysis.origin_cta || "Systemischen Zusammenhang lesen")}${renderIcon("pfeil")}</a></aside>`).join("");
}

export const newsReaderKey = item => `${item.type}:${item.type === "analysis" ? item.value.analysis_id : item.value.story_id}`;

function preservesMergedPublication(story) {
  return story.published && story.listed === false
    && story.retirement?.reason_code === 'MERGED_INTO_LIVING_FILE'
    && story.retirement.preserve_full_publication === true;
}

function mergedPublicationNotice(story) {
  const retirement = story.retirement;
  const links = (retirement.canonical_stories || []).map(target =>
    `<li><a href="../${escapeHtml(target.slug)}/">${escapeHtml(target.title)}</a></li>`).join('');
  return `<aside class="notice news-correction" role="note" data-merged-publication-notice><p><strong>Transparenzhinweis: historischer Stand</strong></p><p>Zusammengeführt am ${escapeHtml(formatDate(retirement.at, { dateOnly: true }))}. ${escapeHtml(retirement.note)}</p><p>Der vollständige bisherige Artikel bleibt unten lesbar. Die Zusammenführung bestätigt seine frühere Bewertung nicht erneut.</p><p>Fortgeführte Wirkungsakte:</p><ul>${links}</ul></aside>`;
}

export function storyPage(story, { newerStory = null, nextStory = null, allStories = [], caseFile = null, editorialAnalysis = null, editorialAnalyses = null, publicStorySlugs = new Set(), privateImpactPreview = false, sdgActive = false } = {}) {
  const historicalArchive = preservesMergedPublication(story);
  const observationCorrection = loerrachObservationCorrection(story);
  const titleImage = observationCorrection ? null : publicTitleImage(story.title_image, story);
  const a = story.analysis;
  const detailSummary = expandedDetailSummary(a);
  const factStatement = String(story.source_summary || detailSummary || a.summary || "").match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() || a.summary;
  const truthOpening = story.news_status
    ? `Nach dem derzeit belegten Quellenstand: ${factStatement}`
    : /^(fakt|gesichert|belegt)\b/i.test(factStatement) ? factStatement : `Gesichert ist: ${factStatement}`;
  const primarySourceCount = story.sources.filter((source) => source.primary_source).length;
  const primarySourceNames = [...new Set(story.sources.filter((source) => source.primary_source).map((source) => source.publisher))].join(", ");
  const eventSources = story.sources.filter(source => !["legal_context", "election_calendar", "background"].includes(source.source_role));
  const primary = eventSources.find(source => source.primary_source) || eventSources[0] || story.sources[0];
  const visuals = sanitizeVisuals(a.visuals, story).visuals;
  const originalSources = eventSources
    .filter(source => source === primary || source.primary_source)
    .sort((left, right) => Date.parse(right.published_at || 0) - Date.parse(left.published_at || 0));
  const sourceSummaryLinks = originalSources.map((source, index) => `<a class="text-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer"><span>${index === 0 ? "Originalquelle ansehen" : `Weitere Originalquelle bei ${escapeHtml(source.publisher)}`}</span>${renderIcon("extern")}</a>`).join("");
  const sources = [...story.sources, ...(story.impact_sources || [])].map((source) => `<li class="news-source"><span class="news-source__avatar${source.primary_source ? "" : " news-source__avatar--secondary"}" aria-hidden="true">${escapeHtml(publisherInitials(source.publisher))}</span><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer"><span>${escapeHtml(source.publisher)}: ${escapeHtml(source.title)}</span>${renderIcon("extern")}</a><div class="news-source-meta"><span class="news-badge${source.primary_source ? "" : " news-badge--update"}">${escapeHtml(impactSourceRole(source))}</span><span>${escapeHtml(impactSourceDate(source))}</span>${source.publisher_id ? `<a class="text-link" href="../quellen/${escapeHtml(source.publisher_id)}/">Quellenprofil</a>` : ""}</div></li>`).join("");
  const history = [...(story.versions || [])].reverse().map((version, index) => `<li${index === 0 ? ' class="is-current"' : ""}><strong>Version ${escapeHtml(version.version)} · ${escapeHtml(analysisTypeLabel(version.analysis?.analysis_type))}</strong><span>WÖk-Einordnung ${escapeHtml(formatDate(version.analyzed_at))}</span></li>`).join("")
    + `<li><strong>Ausgangsmeldung</strong><span>${escapeHtml(formatDate(firstSourceDate(story), { dateOnly: true }))}${primary ? ` · ${escapeHtml(primary.publisher)}` : ""}</span></li>`;
  const risks = [...(a.impact_risks || []), ...(a.side_effects || [])];
  const riskList = risks.length
    ? `<ul class="wt-risks">${risks.map((item) => `<li>${renderIcon("risiko")}<span>${escapeHtml(item)}</span></li>`).join("")}</ul>`
    : '<p class="news-analysis-copy">Offen – die Quellenlage reicht für eine belastbare Konkretisierung noch nicht aus.</p>';
  const newerLink = newerStory ? `<a class="news-story-pagination__link news-story-pagination__link--newer" href="${escapeHtml(newerStory.href || `../${newerStory.slug}/`)}"><span aria-hidden="true">←</span><span><small>Neuerer Beitrag</small><strong>${escapeHtml(newerStory.title)}</strong></span></a>` : "";
  const nextLink = nextStory ? `<a class="news-story-pagination__link news-story-pagination__link--next" href="${escapeHtml(nextStory.href || `../${nextStory.slug}/`)}"><span><small>Nächster Beitrag</small><strong>${escapeHtml(nextStory.title)}</strong></span><span aria-hidden="true">→</span></a>` : "";
  const returnLink = `<a class="btn btn-secondary news-return-link" href="${escapeHtml(overviewHref(story))}" data-news-return-to-list><span aria-hidden="true">←</span><span>Zur Übersicht</span></a>`;
  const impactMeters = renderDimensionMeters(story,{context:{privateImpactPreview}});
  const body = `<main id="main-content" data-search-content data-no-glossary data-news-reader="detail"${story.editorial_approval_hash ? ` data-editorial-approval-hash="${escapeHtml(story.editorial_approval_hash)}"` : ""}>
  ${historicalArchive ? mergedPublicationNotice(story) : ''}<section class="hero news-hero news-hero--story"><div class="hero-copy">${renderUpdateBanner(story, { detail: true, caseFile })}<nav class="breadcrumb" aria-label="Breadcrumb"><a href="../../index.html">Start</a><span aria-hidden="true">/</span><a href="../">Wirkungsticker</a></nav>${backToOverview(overviewHref(story))}<p class="hero-kicker news-hero__kicker">${renderIcon(topicIcon(story.topic))}<span>${escapeHtml((story.topic || []).join(" · "))}</span></p>${renderStoryVisual(story, { detail: true, loading: "eager", sourceLabel: `${primary?.publisher || ""} · Ausgangsmeldung ${formatDate(firstSourceDate(story), { dateOnly: true })}`, impactContext:{privateImpactPreview} })}<div class="news-hero__meta">${renderStatusChip(a.status)}${renderImpactTime(story)}<span>Ausgangsmeldung vom ${escapeHtml(formatDate(firstSourceDate(story), { dateOnly: true }))}</span><span>WÖk-Einordnung: ${escapeHtml(formatDate(story.last_updated))} · Version ${escapeHtml(story.current_version)}</span></div><div class="hero-actions news-hero__actions">${returnLink}${primary ? `<a class="btn btn-primary news-hero__source" href="${escapeHtml(primary.url)}" target="_blank" rel="noopener noreferrer">${renderIcon("extern")}<span>${primary.primary_source ? "Primärquelle" : "Quellbericht"} öffnen: ${escapeHtml(primary.publisher)}</span></a>` : ""}${shareControl(story, "top")}${readerRefreshControl()}</div></div></section>

  ${renderNewsStatusNotice(story)}
  ${observationCorrection ? `<aside class="notice news-correction" role="note" data-impact-context-correction><p><strong>Korrektur vom 14. November 2026</strong></p><p>${escapeHtml(observationCorrection.note)} <a href="${escapeHtml(observationCorrection.source)}">Polizeimeldung</a></p></aside>` : ""}
  ${(story.corrections || []).map((correction) => `<aside class="notice news-correction" role="note"><p><strong>Korrektur vom ${escapeHtml(formatDate(correction.at, { dateOnly: true }))}</strong></p><p>${escapeHtml(correction.note)}</p></aside>`).join("")}
  <nav class="wt-subnav" aria-label="Abschnitte dieser Wirkungsakte"><div class="wt-subnav__inner"><a href="#nachricht">Nachricht</a><a href="#wirkungsprofil">Wirkungsprofil</a><a href="#faktencheck">Belege</a><a href="#folgencheck">Folgen</a><a href="#bedeutung">Vertiefung</a></div></nav>
  <section class="section"><div class="news-story-layout"><div class="news-story-main">
    <article class="news-story-section news-source-summary" data-news-source-summary id="nachricht"><p class="hero-kicker">${renderIcon("meldung")}<span>Nachricht</span></p><h2>Worum geht es?</h2><div class="news-source-summary__copy">${sourceSummaryParagraphs(story.source_summary)}</div>${renderKeyFigures(visuals, story)}${renderChart(visuals)}${renderTimeline(visuals)}<div class="news-source-summary__links">${sourceSummaryLinks}</div></article>
    ${renderEditorialLinks(editorialAnalyses || (editorialAnalysis ? [editorialAnalysis] : []))}
    ${renderCaseFile(story, caseFile)}
    <article class="news-story-section" id="wirkungsprofil"><p class="hero-kicker">Wirkungsprofil</p><h2>Was wird bewertet und welche Folgen sind möglich?</h2>${impactMeters || '<p class="news-method-note">Für diese Meldung liegt kein veröffentlichtes Wirkungsprofil vor.</p>'}${renderImpactSystem(story,{privateImpactPreview})}</article>
    ${renderNewsroomEvidence(story)}
    <article class="news-story-section news-fact-check" id="faktencheck"><p class="hero-kicker">${renderIcon("wahrheit")}<span>Quellenprüfung</span></p><h2>Faktencheck</h2><div class="news-check-prose"><section><h3>${renderIcon("check")}Gesicherter Ausgangspunkt</h3><p>${escapeHtml(truthOpening)}</p><p>Quellenbasis: ${primarySourceCount ? `${primarySourceCount} ${primarySourceCount === 1 ? "Primärquelle" : "Primärquellen"}${primarySourceNames ? ` von ${escapeHtml(primarySourceNames)}` : ""}` : `Berichterstattung von ${escapeHtml([...new Set(story.sources.map(source => source.publisher))].join(", "))}`}. Beleglage: ${escapeHtml(evidenceLevelLabel(a.evidence_level))}</p></section><section><h3>${renderIcon("offen")}Was dieser Stand nicht belegt</h3><p>${escapeHtml(a.attribution)} ${escapeHtml(story.claims[0]?.uncertainty || "Vollständiger Kontext und spätere Wirkungsdaten bleiben zu prüfen.")}</p></section></div></article>
    ${renderConsolidations(story, publicStorySlugs)}
    ${renderAtAGlance(story, { formatDate })}
    ${publicImpactAssessment(story)?.review?.status === 'reassessed' ? '<details class="news-story-section"><summary>Frühere redaktionelle Einordnung</summary><p>Die folgenden Texte gehören zur bisherigen Beitragsfassung. Das neu geprüfte Wirkungsprofil steht oben; die frühere Einordnung bleibt nachvollziehbar erhalten.</p>' : ''}
    <article class="news-story-section news-story-summary" id="analyse"><p class="hero-kicker">${renderIcon("systemisch")}<span>Wirkungsökonomische Analyse</span></p><h2>Einordnung im Überblick</h2><p class="news-analysis-copy">${escapeHtml(detailSummary)}</p>${renderAffectedGroups(visuals)}</article>
    <article class="news-story-section" id="einordnung"><p class="hero-kicker">${renderIcon("folgen")}<span>Einordnung</span></p><h2>Warum diese Meldung relevant ist</h2><p class="news-analysis-copy">${escapeHtml(a.why_relevant)}</p></article>
    <article class="news-story-section news-consequence-check" id="folgencheck"><p class="hero-kicker">${renderIcon("folgen")}<span>Folgencheck</span></p><h2>Wirkpfad und mögliche Folgen</h2><p class="news-method-note">Die folgenden möglichen Entwicklungen sind keine nachgewiesenen Folgen.</p><p class="news-lead"><strong>Wirkungspotenzial:</strong> ${escapeHtml(a.impact_potential)}</p>${renderImpactPath(a, prose, visuals)}<h3>Risiken, Gegenläufe und Prüfgrenzen</h3>${riskList}</article>
    <article class="news-story-section" id="bedeutung"><p class="hero-kicker">${renderIcon("transformation")}<span>Systemische Bedeutung</span></p><h2>Was die Meldung für das System bedeutet</h2><div class="wt-meaning"><div class="wt-meaning__item"><h3>${renderIcon("systemisch")}Systemrelevanz</h3><p>${escapeHtml(a.systemic_relevance)}</p></div><div class="wt-meaning__item"><h3>${renderIcon("transformation")}Transformationspotenzial</h3><p>${escapeHtml(a.transformation_potential)}</p></div><div class="wt-meaning__item"><h3>${renderIcon("resilienz")}Resilienz</h3><p>${escapeHtml(a.resilience)}</p></div></div></article>
    ${publicImpactAssessment(story)?.review?.status === "reassessed" ? "</details>" : ""}
    ${renderMediaImpact(story)}
    <article class="news-story-section" id="offen"><p class="hero-kicker">${renderIcon("offen")}<span>Offen</span></p><h2>Offene Fragen und Beobachtungspunkte</h2><div class="wt-questions"><div><h3>${renderIcon("offen")}Unsicherheiten</h3>${list(a.uncertainties)}</div><div><h3>${renderIcon("beobachten")}Worauf jetzt zu achten ist</h3>${list(a.watch_next)}</div></div></article>
  </div><aside class="news-story-aside">
    <article class="news-story-section" id="quellen"><p class="hero-kicker">${renderIcon("quelle")}<span>Quellenakte</span></p><h2>Quellen und Belegrollen</h2><ul class="news-source-list">${sources}</ul><div class="wt-evidence"><div class="wt-evidence__item"><strong>${renderIcon("wahrheit")}Evidenzgrad</strong><span>${escapeHtml(evidenceLevelLabel(a.evidence_level))}</span></div><div class="wt-evidence__item"><strong>${renderIcon("check")}Zurechnung</strong><span>${escapeHtml(a.attribution)}</span></div><div class="wt-evidence__item"><strong>${renderIcon("bildung")}Referenzrahmen</strong><span>${escapeHtml((a.reference_frameworks || []).map(formatReferenceFramework).join(" · ") || "objektspezifisch offen")}</span></div></div><p class="news-method-note"><a class="text-link" href="../../methodik/">Wie diese Einordnung entsteht</a> · <a class="text-link" href="../#methodik">So arbeitet der Wirkungsticker</a></p></article>
    <article class="news-story-section" id="versionsverlauf"><p class="hero-kicker">${renderIcon("version")}<span>Verlauf</span></p><h2>Versionsverlauf</h2><ol class="wt-versions">${history}</ol><p><a class="text-link" href="${escapeHtml(overviewHref(story))}" data-news-return-to-list>Zurück zur Übersicht an die vorige Leseposition</a></p></article>
  </aside></div></section>
  ${renderRelatedStories(story, allStories)}
  <section class="section news-story-footer" aria-label="Weitere Wirkungsnachrichten"><div class="news-story-footer__inner"><div class="news-story-footer__share"><p class="hero-kicker">Behalten &amp; weitergeben</p><h2>Nachricht merken oder teilen</h2><div class="news-reader-actions">${saveControl(story)}${shareControl(story, "bottom")}<a class="text-link" href="../../mein-wirkungsraum/#gemerkte-inhalte">Meine Merkliste</a></div></div><div class="news-reader-actions" data-search-exclude><button class="btn btn-secondary" type="button" data-news-reader-back hidden>← Zurück im Leseweg</button><p class="news-swipe-hint" data-news-swipe-hint hidden>Wischen: rechts zurück${nextStory ? ", links zur nächsten Meldung" : ""}.</p></div><nav class="news-story-pagination" aria-label="Zwischen Wirkungsnachrichten blättern">${newerLink}<a class="news-story-pagination__overview" href="${escapeHtml(overviewHref(story))}" data-news-return-to-list><span aria-hidden="true">↑</span><span>Zur Übersicht und Leseposition</span></a>${nextLink}</nav></div></section>
</main>`;
  return pageShell({
    title: story.title,
    description: a.summary.slice(0, 158),
    titleImage,
    canonical: `${SITE}/wirkungsticker/${story.slug}/`,
    base: "../../",
    sdgActive,
    robots: privateImpactPreview ? "noindex,nofollow" : historicalArchive ? "noindex,follow" : "",
    feedLinks: !historicalArchive,
    body: privateImpactPreview ? `<aside class="notice" data-private-impact-preview>Private Vorschau. Noch keine Freigabe zur Veröffentlichung.</aside>${body}` : body,
    jsonLd: {
      "@context": "https://schema.org", "@type": "AnalysisNewsArticle", "@id": `${SITE}/wirkungsticker/${story.slug}/#article`,
      url: `${SITE}/wirkungsticker/${story.slug}/`, headline: story.title, description: a.summary, abstract: story.source_summary, inLanguage: "de",
      datePublished: story.published_at, dateModified: story.last_updated,
      ...(titleImage?.og ? { image: titleImage.og.url.startsWith("/") ? `${SITE}${titleImage.og.url}` : titleImage.og.url } : {}),
      author: { "@type": "Organization", name: "Wirkungsökonomie", url: SITE },
      publisher: { "@type": "Organization", name: "Wirkungsökonomie", url: SITE },
      articleSection: story.topic, citation: story.sources.map((source) => source.url),
    },
    extraScript: '<script src="../../assets/js/news-share.js?v=20260911-dynamic-share"></script>',
  });
}

const CLAIM_TYPE_LABELS = {
  fact: "Fakt", observation: "Beobachtung", woek_definition: "WÖk-Definition",
  analytical_inference: "Analytische Inferenz", impact_potential: "Wirkungspotenzial",
  impact_risk: "Wirkungsrisiko", observed_impact: "Beobachtete Wirkung",
  attribution: "Zurechnung", normative_assessment: "Normative Bewertung",
  program_statement: "Programmaussage", scenario: "Szenario",
};

export function editorialAnalysisPage(analysis, story = {}, { nextItem = null, relatedAnalyses = [], sdgActive = false } = {}) {
  if(analysis.format===PERSONAL_FORMAT)return personalEditorialPage(analysis, {nextItem, sdgActive});
  const book = analysis.format === BOOK_FORMAT;
  const titleImage = publicTitleImage(analysis.title_image);
  if (titleImage) titleImage.label = "Wirkungskarte · Meinung & Analyse";
  const sourcesById = new Map([...(analysis.source_snapshot || []), ...(analysis.impact_sources || [])].map((source) => [source.source_id, source]));
  const storyAnalysis = story.analysis || {};
  const storyVisuals = sanitizeVisuals(storyAnalysis.visuals, story).visuals;
  const sourceVisuals = [
    renderKeyFigures(storyVisuals, story),
    renderChart(storyVisuals),
    renderTimeline(storyVisuals),
  ].filter(Boolean).join("");
  const visualAnchors = `<section class="news-editorial-visuals" aria-labelledby="analysis-visuals-title">
    <p class="hero-kicker">${renderIcon("systemisch")}<span>Visuelle Einordnung</span></p>
    <h2 id="analysis-visuals-title">Die Wirkungsstruktur auf einen Blick</h2>
    <p class="news-method-note">${IMPACT_LEGEND}.</p>
    ${sourceVisuals ? `<div class="news-editorial-visuals__source-data">${sourceVisuals}</div>` : ""}
    <div class="news-editorial-visuals__dimensions"><h3>Wirkungsprofil für Mensch, Planet und Demokratie</h3>${renderDimensionMeters(analysis.impact_assessment ? analysis : story)}</div>
    <div class="news-editorial-visuals__path"><h3>Vom Ereignis zur systemischen Folge</h3>${renderImpactPath(storyAnalysis, prose, storyVisuals)}</div>
  </section>`;
  const claimMap = renderEditorialClaimMap(analysis);
  const renderedSections = (analysis.sections || []).map((section) => {
    const refs = (section.source_ids || []).map(id => sourcesById.get(id)).filter(Boolean);
    const citations = refs.length ? `<p class="news-method-note">Quellen und Bezugsrahmen: ${refs.map(source => `<a class="text-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.publisher)}</a>`).join(" · ")}</p>` : "";
    const html = `<section class="news-editorial-article__section" id="${escapeHtml(section.id)}">${section.kicker ? `<p class="hero-kicker">${escapeHtml(section.kicker)}</p>` : ""}<h2>${section.icon ? renderIcon(section.icon) : ""}${escapeHtml(section.title)}</h2>${renderSectionAnchor(section)}${renderEditorialParagraphs(section, sourcesById)}${renderSystemicVisual(section.visual, sourcesById)}${section.id === "mpd" ? (analysis.editorial_rules_version ? renderEditorialBalance(analysis) : renderSystemicDimensions(analysis)) : ""}${citations}${(section.links || []).map(link => `<p><a class="text-link" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}${renderIcon("pfeil")}</a></p>`).join("")}${section.id === "system" && !isCommissionedAnalysis(analysis) ? claimMap : ""}</section>`;
    return { section, html };
  });
  const leadSections = renderedSections.filter(item => item.section.placement === "lead").map(item => item.html).join("");
  const heroSections = renderedSections.filter(item => item.section.placement === "hero").map(item => item.html).join("");
  const sections = renderedSections.filter(item => !item.section.placement).map(item => item.html).join("") + renderRelatedEditorialAnalyses(relatedAnalyses);
  const contents = renderEditorialContents(analysis);
  const sourceList = [...(analysis.source_snapshot || []), ...(analysis.impact_sources || [])].map((source) => `<li><a class="text-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.publisher)}: ${escapeHtml(source.title)}</a><span>${escapeHtml({ event:"Ereignisbeleg", mechanism:"Wirkmechanismus / Kontextbeleg", reference:"Referenzrahmen", counter_evidence:"Gegenevidenz", context: "Institutioneller Kontext / eigener Vorschlag", journalistic_context: "Journalistischer Bericht / attribuierte Angabe", counter_source: "Gegenposition oder kritischer Prüfbericht", research: "Fachlicher Forschungsstand", reference_framework: "Ziel- und Referenzrahmen" }[source.source_function] || (source.primary_source ? "Primärquelle / Selbstauskunft" : "Journalistische oder fachliche Kontextquelle"))} · ${source.editorial_review ? "Dokumentstand " : ""}${escapeHtml(formatEditorialSourceDate(source))}${source.editorial_review ? ` · geprüft ${escapeHtml(source.editorial_review.checked_at.slice(0, 10))}` : ""}${source.precise_location ? ` · ${escapeHtml(source.precise_location)}` : ""}</span></li>`).join("");
  const ledger = (analysis.claim_ledger || []).map((claim) => {
    const linkedSources = (claim.source_ids || []).map((sourceId) => sourcesById.get(sourceId)).filter(Boolean);
    return `<li><div><strong>${escapeHtml(CLAIM_TYPE_LABELS[claim.type] || "Einordnung")}</strong><p>${escapeHtml(claim.claim)}</p></div><p class="news-method-note">Evidenz: ${escapeHtml({ high: "hoch", medium: "mittel", low: "gering", open: "offen" }[claim.evidence_level] || "offen")}${linkedSources.length ? ` · ${linkedSources.map((source) => `<a class="text-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.publisher)}</a>`).join(" · ")}` : ""}${claim.uncertainty ? ` · Grenze: ${escapeHtml(claim.uncertainty)}` : ""}</p></li>`;
  }).join("");
  const counterEvidence = (analysis.counter_evidence || []).map((item) => `<li><strong>${escapeHtml(item.finding)}</strong>${(item.source_ids || []).map(id => sourcesById.get(id)).filter(Boolean).map(source => ` <a class="text-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.publisher)}</a>`).join(" · ")}${item.effect_on_assessment ? `<span>${escapeHtml(item.effect_on_assessment)}</span>` : ""}</li>`).join("");
  const watch = (analysis.what_changes_the_assessment || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  const canonical = `${SITE}/wirkungsticker/analyse/${analysis.slug}/`;
  const storyUrl = `${SITE}/wirkungsticker/${story.slug}/`;
  const nextLink = nextItem ? `<a class="news-story-pagination__link news-story-pagination__link--next" href="${escapeHtml(nextItem.href)}"><span><small>Nächster Beitrag</small><strong>${escapeHtml(nextItem.title)}</strong></span><span aria-hidden="true">→</span></a>` : "";
  const body = `<main id="main-content" data-search-content data-no-glossary data-news-reader="analysis"${analysis.approved_editorial_revision ? ` data-editorial-content-hash="${analysis.approved_editorial_revision.content_hash}"` : ""}${book ? ` data-manual-editorial="book_and_impact" data-manuscript-sha256="${analysis.manuscript_sha256}"` : ""}>
  <article class="news-editorial-article${analysis.analysis_variant === "systemic" ? " news-editorial-article--systemic" : (book || isEditorialCommentary(analysis)) ? " news-editorial-article--commentary" : ""}${book ? " news-editorial-article--book" : ""}${book && analysis.book.volumes ? " news-editorial-article--volumes" : ""}">
    <header class="hero news-editorial-hero"><div class="hero-copy"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../../../index.html">Start</a><span aria-hidden="true">/</span><a href="../../">Wirkungsticker</a><span aria-hidden="true">/</span><span>${escapeHtml(editorialLabel(analysis))}</span></nav>${backToOverview("../../analysen/", "Zurück zu den Analysen")}<p class="hero-kicker">${escapeHtml(editorialLabel(analysis))}</p><p class="news-editorial-format">${book ? escapeHtml(analysis.subtype) : analysis.analysis_variant === "systemic" ? "Systemische Sonderanalyse · WÖk" : "wirkungsökonomisch eingeordnet"}</p><h1 class="hero-title">${escapeHtml(analysis.title)}</h1><p class="hero-subtitle">${escapeHtml(analysis.subtitle)}</p><div class="news-editorial-byline"><img src="${book ? escapeHtml(analysis.author.image) : "../../../assets/img/people/natalie-weber-woek-analyse.jpg"}" alt="${book ? escapeHtml(analysis.author.image_alt) : "Natalie Weber"}" width="144" height="${book ? 192 : 144}"><div><strong>Natalie Weber</strong><span><a class="text-link" href="../../../methodik/">${escapeHtml(analysis.transparency_note)}</a></span><span>${escapeHtml(analysis.reading_time_minutes || 8)} Min. Lesezeit · veröffentlicht ${escapeHtml(formatDate(analysis.published_at, { dateOnly: true }))}${analysis.updated_at !== analysis.published_at ? ` · aktualisiert ${escapeHtml(formatDate(analysis.updated_at, { dateOnly: true }))}` : ""}</span></div></div>${renderEditorialAuthorship(analysis)}<div class="hero-actions">${book && analysis.book.onlineUrl ? `<a class="btn btn-primary" href="${escapeHtml(analysis.book.onlineUrl)}">Kostenlos online lesen</a>` : ""}<a class="btn btn-secondary" href="${book ? "../../analysen/?typ=book" : `../../${escapeHtml(story.slug)}/`}">${book ? "Alle Buchbesprechungen" : "Zur Ursprungsgeschichte"}</a>${editorialSaveControl(analysis)}${editorialShareControl(analysis, "top")}${readerRefreshControl()}</div>${book && analysis.spoiler_note ? `<blockquote class="news-book-spoiler"><p><strong>Hinweis:</strong> ${escapeHtml(analysis.spoiler_note)}</p></blockquote>` : ""}</div>${book ? `<div class="news-book-hero-cover${analysis.book.volumes ? " news-book-hero-cover--volumes" : ""}">${renderBookCover(analysis, { eager: true })}</div>` : ""}</header>
    <section class="section"><div class="news-editorial-layout"><div class="news-editorial-article__main">${analysis.approved_editorial_revision ? `<p class="news-method-note">Redaktionell überarbeitet und erneut freigegeben am ${escapeHtml(formatDate(analysis.approved_editorial_revision.at,{dateOnly:true}))}.</p>` : ""}${book ? renderManualArticle(analysis) + renderRelatedEditorialAnalyses(relatedAnalyses) : `${analysis.teaser.trim() === analysis.subtitle.trim() ? "" : `<p class="news-editorial-deck">${escapeHtml(analysis.teaser)}</p>`}<aside class="news-editorial-origin" role="note"><strong>Ausgangspunkt dieser Analyse</strong><a class="text-link" href="../../${escapeHtml(story.slug)}/">${escapeHtml(story.title)}</a><span>Aktueller Nachrichten-, Fakten- und Folgencheck</span></aside>${leadSections}${analysis.lead_statement ? `<aside class="news-editorial-callout"><p>${escapeHtml(analysis.lead_statement)}</p></aside>` : ""}${renderEditorialFinding(analysis)}${analysis.impact_assessment ? `<section class="news-story-section" id="wirkungsprofil"><h2>Wirkungsprofil</h2>${renderDimensionMeters(analysis)}${renderImpactSystem(analysis)}</section>` : ""}${heroSections}${contents}${sections}${analysis.author_perspective_position === "last" ? "" : renderAuthorPerspective(analysis)}${renderSystemicMonitoring(analysis, sourcesById)}${isCommissionedAnalysis(analysis) ? "" : `<details class="news-editorial-toc"><summary>Visuelle Einordnung der Ursprungsgeschichte</summary>${visualAnchors}</details>`}<section class="news-editorial-article__section" id="beobachtungspunkte"><h2>Was die Einschätzung verändern würde</h2><ul>${watch}</ul></section>${analysis.author_perspective_position === "last" ? renderAuthorPerspective(analysis) : ""}`}</div>${book ? "" : `<aside class="news-editorial-article__aside"><section class="news-story-section"><p class="hero-kicker">Autorin &amp; Methode</p><img class="news-editorial-author-image" src="../../../assets/img/people/natalie-weber-woek-analyse.jpg" alt="Natalie Weber" width="320" height="429" loading="lazy"><h2>Natalie Weber</h2><p>Gründerin der Wirkungsökonomie. Methodik des Wirkungstickers.</p><p><a class="btn btn-secondary" href="../../../so-wirkt-wirkungsoekonomie/">Wirkungsökonomie einfach erklärt</a></p><p class="news-method-note"><a class="text-link" href="../../../methodik/">Methodik hinter dieser Analyse</a><br><a class="text-link" href="../../#methodik">So arbeitet der Wirkungsticker</a></p></section><section class="news-story-section" id="quellen"><p class="hero-kicker">Recherchebasis</p><h2>Quellen</h2><ul class="news-editorial-sources">${sourceList}</ul><p class="news-method-note">Quellenrollen und Abhängigkeiten werden getrennt geprüft. Eine institutionelle Aussage belegt nicht automatisch ihre Wirkung.</p></section></aside>`}</div></section>
    ${book ? "" : `<section class="section section-soft"><article class="news-story-section"><p class="hero-kicker">Transparenz</p><h2>Was ist Fakt, was Analyse?</h2><details><summary>Aussagen und zugehörige Belege ansehen</summary><ol class="news-editorial-ledger">${ledger}</ol></details>${counterEvidence ? `<h3>Gegenbefunde und Grenzen</h3><ul class="news-editorial-counterevidence">${counterEvidence}</ul>` : ""}</article></section>`}
    <section class="section news-story-footer" aria-label="Weitere Wirkungsnachrichten"><div class="news-story-footer__inner"><div>${book ? `<p class="hero-kicker">Buch &amp; Wirkung</p><h2>Weitere Buchbesprechungen</h2><p><a class="text-link" href="../../../so-wirkt-wirkungsoekonomie/">Wirkungsökonomie einfach erklärt</a> · <a class="text-link" href="../../#methodik">So arbeitet der Wirkungsticker</a></p><a class="btn btn-primary" href="../../analysen/?typ=book">Zur Rubrik</a><details class="news-editorial-toc"><summary>Versionsverlauf</summary><ul>${analysis.versions.map(v => `<li>${escapeHtml(v.date)} · ${escapeHtml(v.note)}</li>`).join("")}</ul></details>` : `<p class="hero-kicker">Aktuelle Lage</p><h2>Zurück zur Wirkungsakte</h2><p>Die Nachricht wird weiter aktualisiert, wenn neue belastbare Entwicklungen hinzukommen.</p><a class="btn btn-primary" href="../../${escapeHtml(story.slug)}/">Aktuelle Wirkungsakte öffnen${renderIcon("pfeil")}</a>`}</div><div class="news-reader-actions">${editorialSaveControl(analysis)}${editorialShareControl(analysis, "bottom")}<a class="text-link" href="../../" data-news-return-to-list>Alle Wirkungsnachrichten</a></div><div class="news-reader-actions" data-search-exclude><button class="btn btn-secondary" type="button" data-news-reader-back hidden>← Zurück im Leseweg</button><p class="news-swipe-hint" data-news-swipe-hint hidden>Wischen: rechts zurück${nextItem ? ", links zum nächsten Beitrag" : ""}.</p></div>${nextItem ? `<nav class="news-story-pagination" aria-label="Zwischen Beiträgen blättern">${nextLink}</nav>` : ""}</div></section>
  </article>
</main>`;
  return pageShell({
    title: analysis.title, description: analysis.seo_description.replace(/WÖ[kK]-(?:Sonderanalyse|Analyse)(?: \/ Kommentar)?/g, "Meinung & Analyse"), canonical, base: "../../../", body, sdgActive, ogType: "article", titleImage,
    jsonLd: {
      "@context": "https://schema.org", "@type": "Article", "@id": `${canonical}#article`, url: canonical,
      headline: analysis.title, alternativeHeadline: analysis.subtitle, description: analysis.seo_description.replace(/WÖ[kK]-(?:Sonderanalyse|Analyse)(?: \/ Kommentar)?/g, "Meinung & Analyse"),
      inLanguage: "de", datePublished: analysis.published_at, dateModified: analysis.updated_at,
      author: { "@type": "Person", name: "Natalie Weber", url: `${SITE}/ueber-mich.html` },
      publisher: { "@type": "Organization", name: "Wirkungsökonomie", url: SITE },
      ...(book ? { about: { "@type": "Book", name: analysis.book.title, author: { "@type": "Person", name: analysis.book.author }, ...(analysis.book.publisher ? { publisher: { "@type": "Organization", name: analysis.book.publisher } } : {}), ...(analysis.book.isbn ? { isbn: analysis.book.isbn } : {}), ...(analysis.book.pages ? { numberOfPages: analysis.book.pages } : {}), ...(analysis.book.year ? { datePublished: String(analysis.book.year) } : {}), ...(analysis.book.volumes ? { hasPart: analysis.book.volumes.map(volume => ({ "@type": "Book", name: volume.title, url: volume.url, image: `${SITE}${volume.cover}`, author: { "@type": "Person", name: volume.author } })) } : {}), image: `${SITE}${analysis.book.cover}` } } : { isBasedOn: storyUrl }), citation: (analysis.source_snapshot || []).map((source) => source.url),
      ...(titleImage?.og?.url ? { image: titleImage.og.url } : {}),
      articleSection: editorialLabel(analysis), wordCount: (book ? analysis.body_markdown : (analysis.sections || []).flatMap((section) => section.paragraphs || []).join(" ")).split(/\s+/).filter(Boolean).length,
    },
    extraScript: '<script src="../../../assets/js/news-share.js?v=20260911-dynamic-share"></script>',
  });
}

function personalEditorialPage(a, {nextItem = null, sdgActive = false} = {}){
 // Display-derived metadata must not alter an immutable revision base/hash.
 a={...a,reading_time_minutes:Math.max(1,Math.ceil(a.body_markdown.split(/\s+/).length/210))};
 const label=personalLabel(a.subtype),canonical=`${SITE}/wirkungsticker/analyse/${a.slug}/`;
 const publicationHash=a.approved_editorial_revision?.content_hash||a.content_hash;
 const nextLink=nextItem?`<a class="news-story-pagination__link news-story-pagination__link--next" href="${escapeHtml(nextItem.href)}"><span><small>Nächster Beitrag</small><strong>${escapeHtml(nextItem.title)}</strong></span><span aria-hidden="true">→</span></a>`:'';
 const body=`<main id="main-content" data-search-content data-no-glossary data-news-reader="analysis" data-personal-editorial="true" data-editorial-content-hash="${escapeHtml(publicationHash)}"><article class="news-editorial-article news-editorial-article--commentary">
 <header class="hero news-editorial-hero"><div class="hero-copy"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../../../">Start</a><span>/</span><a href="../../">Wirkungsticker</a></nav>${backToOverview("../../analysen/", "Zurück zu den Analysen")}<p class="hero-kicker">${escapeHtml(label)}</p><h1 class="hero-title">${escapeHtml(a.title)}</h1><p class="hero-subtitle">${escapeHtml(a.subtitle)}</p><div class="news-editorial-byline"><img src="${personalPortrait(a.subtype)}" alt="${['listened','watched'].includes(a.subtype)?'Natalie Weber mit Kopfhörern und Smartphone am Tisch':'Natalie Weber'}" width="144" height="192"><div><strong>Natalie Weber</strong><span>Meinung &amp; Analyse</span><span>${escapeHtml(formatDate(a.published_at,{dateOnly:true}))} · ${a.reading_time_minutes} Min.</span></div></div>${renderEditorialAuthorship(a)}<div class="hero-actions" aria-label="Beitragsaktionen">${editorialSaveControl(a)}${editorialShareControl(a, "top")}</div></div></header>
 <section class="section"><div class="news-editorial-layout"><div class="news-editorial-article__main">${personalArticleBody(a)}</div></div></section><footer class="section news-story-footer"><div class="news-story-footer__inner"><p>Fassung ${a.revision} · ${escapeHtml(formatDate(a.published_at,{dateOnly:true}))}</p><div class="news-reader-actions">${editorialSaveControl(a)}${editorialShareControl(a, "bottom")}<a class="btn btn-secondary" href="../../" data-news-return-to-list>Zum Wirkungsticker</a></div><div class="news-reader-actions" data-search-exclude><button class="btn btn-secondary" type="button" data-news-reader-back hidden>← Zurück im Leseweg</button><p class="news-swipe-hint" data-news-swipe-hint hidden>Wischen: rechts zurück${nextItem?', links zum nächsten Beitrag':''}.</p></div>${nextItem?`<nav class="news-story-pagination" aria-label="Zwischen Beiträgen blättern">${nextLink}</nav>`:''}<p class="news-method-note"><a class="text-link" href="../../../so-wirkt-wirkungsoekonomie/">Wirkungsökonomie einfach erklärt</a> · <a class="text-link" href="../../../methodik/">Methodik hinter dieser Analyse</a> · <a class="text-link" href="../../#methodik">So arbeitet der Wirkungsticker</a></p></div></footer></article></main>`;
 return pageShell({title:a.title,description:a.subtitle,canonical,body,base:'../../../',sdgActive,extraScript:'<script src="../../../assets/js/news-share.js?v=20260911-dynamic-share"></script>',jsonLd:{'@context':'https://schema.org','@type':'Article',url:canonical,articleSection:label,headline:a.title,datePublished:a.published_at,dateModified:a.updated_at||a.published_at,author:{'@type':'Person',name:'Natalie Weber'},citation:a.sources.map(s=>s.url)}});
}

export function retiredStoryPage(story, { sdgActive = false } = {}) {
  if (preservesMergedPublication(story)) return storyPage(story, { sdgActive });
  const retirement = story.retirement || {};
  const canonicalTargets = (retirement.canonical_story_ids || []).map((storyId) => {
    const target = retirement.canonical_stories?.find((entry) => entry.story_id === storyId);
    return target ? `<li><a href="../${escapeHtml(target.slug)}/">${escapeHtml(target.title)}</a></li>` : "";
  }).filter(Boolean).join("");
  const sources = (story.sources || []).map((source) => `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.publisher)}: ${escapeHtml(source.title)}</a></li>`).join("");
  const body = `<main id="main-content" data-no-glossary>
  <section class="hero news-hero"><div class="hero-copy"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="../../index.html">Start</a><span aria-hidden="true">/</span><a href="../">Wirkungsticker</a></nav><p class="hero-kicker">Transparenzhinweis</p><h1 class="hero-title">${escapeHtml(story.title)}</h1><p class="hero-subtitle">Diese Meldung gehört nicht mehr zur laufenden Auswahl des Wirkungstickers.</p><div class="news-hero__meta"><span>Historisch veröffentlicht: ${escapeHtml(formatDate(story.published_at))}</span><span>Erneut geprüft: ${escapeHtml(formatDate(story.retired_at || retirement.at))}</span></div></div></section>
  <section class="section"><article class="news-story-section"><h2>Warum die Meldung nicht mehr gelistet wird</h2><p class="news-analysis-copy">${escapeHtml(retirement.note || "Die erneute Prüfung hat keinen hinreichend neuen und materiellen Nachrichtenwert für die laufende Auswahl bestätigt.")}</p><p>Die frühere Veröffentlichung wird nicht still gelöscht. Sie bleibt als transparenter historischer Stand erhalten, erscheint aber weder auf der aktuellen Übersicht noch in RSS, Atom oder JSON Feed.</p>${canonicalTargets ? `<h3>Fortgeführte Wirkungsakte</h3><ul>${canonicalTargets}</ul>` : ""}</article>
  <article class="news-story-section"><h2>Historische Einordnung</h2><p>${escapeHtml(story.analysis?.summary || "Keine historische Kurzfassung vorhanden.")}</p><h3>Quellen des damaligen Stands</h3><ul class="news-source-list">${sources}</ul><p><a class="text-link" href="../">Zur aktuellen Auswahl</a></p></article></section>
</main>`;
  return pageShell({
    title: `${story.title} – historischer Stand`,
    description: "Transparenzhinweis zu einer nach erneuter Relevanzprüfung nicht mehr gelisteten Wirkungsnachricht.",
    canonical: `${SITE}/wirkungsticker/${story.slug}/`,
    base: "../../",
    sdgActive,
    body,
    robots: "noindex,follow",
    feedLinks: false,
    jsonLd: {
      "@context": "https://schema.org", "@type": "WebPage", "@id": `${SITE}/wirkungsticker/${story.slug}/#historical`,
      url: `${SITE}/wirkungsticker/${story.slug}/`, name: story.title, inLanguage: "de", dateModified: story.retired_at || retirement.at,
    },
  });
}

function feedXml(items, updatedAt, atom = false) {
  if (atom) return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Wirkungsticker</title><subtitle>Wirkungsnachrichten sowie Meinung &amp; Analyse für Mensch, Planet und Demokratie</subtitle><link href="${SITE}/wirkungsticker/"/><link rel="self" href="${SITE}/wirkungsticker/feed.atom"/><id>${SITE}/wirkungsticker/</id><updated>${updatedAt || new Date(0).toISOString()}</updated>${items.map((item) => `<entry><title>${escapeXml(item.title)}</title><link href="${item.url}"/><id>${item.url}</id><published>${item.published_at}</published><updated>${item.updated_at}</updated><summary>${escapeXml(item.summary)}</summary></entry>`).join("")}</feed>`;
  return renderRssFeed(items, RSS_CHANNELS.news);
}

export function tickerRssFeeds(stories, analyses, { sdgActive = false } = {}) {
  // Receive the existing public selection; never read draft/job stores here.
  return {
    news: renderRssFeed(combinedFeedItems(stories.filter(item => item.published && item.analysis && item.listed !== false), []), tickerNewsRssChannel(sdgActive)),
    analyses: renderRssFeed(combinedFeedItems([], analyses.filter(item => item.status === "published")), RSS_CHANNELS.analyses),
  };
}

// The same displayed values as the cards; no internal review/health metadata.
// Stored editorial titles may already carry their format label
// ("Nachgesehen: …"); the feed must not repeat it.
export function labelledTitle(analysis) {
  const label = editorialLabel(analysis), title = String(analysis.title || '').trim();
  return new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i').test(title) ? title : `${label}: ${title}`;
}
export function publicImpactSummary(story) {
  if (!publicImpactAssessment(story)) return null;
  return Object.fromEntries(Object.entries(deriveImpactPresentation(story).dimensions).map(([key,d]) =>
    [key,{magnitude:d.magnitudeBars,direction:d.display_direction,status:d.ringStatus}]));
}

// date_published/date_modified tragen die Ereigniszeit: so gehoert der Ticker
// gelesen. _woek_released_at tragt daneben die echte Veroeffentlichungszeit.
// Benachrichtigungen brauchen diese zweite Zeit: eine Meldung, die wir jetzt
// ueber ein Ereignis von gestern Abend veroeffentlichen, ist fuer die Leserin
// neu, steht in der Chronologie aber weit unten. Wer dafuer die Ereigniszeit
// nimmt, verschickt nichts - genau das war am 17.09.2026 der Fall.
export function combinedFeedItems(stories, analyses) {
  return mixedFeedItems(stories, analyses).map(({type, value}) => type === 'story'
    ? { id: value.story_id, url: `${SITE}/wirkungsticker/${value.slug}/`, title: value.title, summary: value.analysis.summary, published_at: feedDate(value), updated_at: feedDate(value), released_at: value.published_at, late_delivery: isLateNewsDelivery(value), impact_profile:publicImpactSummary(value), tags: value.topic, type: "Wirkungsakte" }
    : { id: value.analysis_id, url: `${SITE}/wirkungsticker/analyse/${value.slug}/`, title: labelledTitle(value), summary: value.teaser, published_at: value.published_at, updated_at: value.updated_at, released_at: value.published_at, original_episode_date: originalEpisodeDate(value), tags: [editorialLabel(value)], type: editorialLabel(value) });
}

function legacyRedirect(target, title = "Wirkungsticker") {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(title)} – neue Adresse</title><link rel="canonical" href="${escapeHtml(`${SITE}${target}`)}">
<meta http-equiv="refresh" content="0;url=${escapeHtml(target)}"><script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script></head>
<body><main><h1>${escapeHtml(title)}</h1><p>Der Wirkungsticker hat eine eigene Adresse. <a href="${escapeHtml(target)}">Jetzt öffnen</a>.</p></main></body></html>`;
}

export function publicStory(story, editorialAnalysis = null) {
  return {
    story_id: story.story_id,
    title_image: loerrachObservationCorrection(story) ? null : publicTitleImage(story.title_image, story),
    slug: story.slug,
    title: story.title,
    source_summary: story.source_summary,
    summary: story.analysis.summary,
    detail_summary: story.analysis.detail_summary || null,
    why_relevant: story.analysis.why_relevant,
    topic: story.topic,
    status: story.analysis.status,
    analysis_type: deriveImpactPresentation(story).temporal_status,
    importance: story.analysis.importance,
    impact_assessment: publicImpactAssessment(story) ? deriveImpactPresentation(publicImpactAssessment(story)) : null,
    impact_sources: publicImpactAssessment(story) ? (story.impact_sources||[]).map(({url,title,publisher,source_id,source_function,source_role})=>({url,title,publisher,source_id,source_function:source_function||source_role})) : [],
    dimensions: publicImpactAssessment(story) ? deriveImpactPresentation(story).dimensions : null,
    visuals: sanitizeVisuals(story.analysis.visuals, story).visuals,
    media_impact: story.analysis.media_impact?.relevant ? story.analysis.media_impact : null,
    media_analysis_version: story.analysis.media_analysis_version || null,
    media_checked_at: story.analysis.media_checked_at || null,
    editorial_analysis: editorialAnalysis ? { analysis_id: editorialAnalysis.analysis_id, slug: editorialAnalysis.slug, title: editorialAnalysis.title, teaser: editorialAnalysis.teaser, published_at: editorialAnalysis.published_at, updated_at: editorialAnalysis.updated_at } : null,
    first_seen: story.first_seen,
    last_updated: story.last_updated,
    version: story.current_version,
    news_status: story.news_status || null,
    event_id: story.event_id || null,
    case_file: story.case_file ? {
      case_id: story.case_file.case_id,
      member_count: story.case_file.member_count,
      publisher_count: story.case_file.publisher_count,
      members: story.case_file.members,
    } : null,
    source_published_at: firstSourceDate(story),
    published_at: story.published_at,
    evidence_groups: story.evidence_groups || null,
    followups: story.followups || [],
    sources: story.sources.map(({ publisher, url, source_type, published_at, primary_source }) => ({ publisher, url, source_type, published_at, primary_source })),
  };
}

function updateSitemap(stories, updatedAt, oldSlugs, extraRoutes = []) {
  const file = path.join(ROOT, "sitemap.xml");
  if (!fs.existsSync(file)) return;
  let xml = fs.readFileSync(file, "utf8");
  const routes = new Set([
    "news/wirkungsticker/", "wirkungsticker/",
    ...extraRoutes,
    ...stories.flatMap((story) => [`news/${story.slug}/`, `wirkungsticker/${story.slug}/`]),
    ...oldSlugs.flatMap((slug) => [`news/${slug}/`, `wirkungsticker/${slug}/`]),
  ]);
  for (const route of routes) {
    const escaped = `${SITE}/${route}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    xml = xml.replace(new RegExp(`\\s*<url>\\s*<loc>${escaped}<\\/loc>[\\s\\S]*?<\\/url>`, "g"), "");
  }
  const lastmod = String(updatedAt || new Date().toISOString()).slice(0, 10);
  const entries = ["wirkungsticker/", ...stories.map((story) => `wirkungsticker/${story.slug}/`), ...extraRoutes].map((route) => `  <url><loc>${SITE}/${route}</loc><lastmod>${lastmod}</lastmod></url>`).join("\n");
  xml = xml.replace("</urlset>", `${entries}\n</urlset>`);
  write(file, xml);
}

export function buildNewsSite() {
  const sdgTicker = loadSdgTickerPresentation(ROOT);
  const sdgActive = Boolean(sdgTicker);
  const data = readJson(STORIES_FILE);
  // Pure release projection until the next regular locked worker persists it.
  // A changed/ambiguous edition blocks delivery instead of publishing twice.
  projectObersontheimPublication(data.stories || []);
  const editorialStore = fs.existsSync(EDITORIAL_ANALYSES_FILE) ? readJson(EDITORIAL_ANALYSES_FILE) : { analyses: [] };
  if (PUBLIC_IMPACT_PROFILE_VERSION) assertImpactCoverage(impactCoverage([...(data.stories || []),...(editorialStore.analyses || [])],{minimumMaterialCounts:IMPACT_RELEASE.minimum_material_counts}));
  const revisedEditorials=applyApprovedEditorialRevisions([...(editorialStore.analyses||[]),...loadManualEditorials(ROOT),...loadPersonalEditorials(ROOT)],ROOT);
  editorialStore.analyses=revisedEditorials.filter(a=>![BOOK_FORMAT,PERSONAL_FORMAT].includes(a.format));
  const manualEditorials = revisedEditorials.filter(a=>[BOOK_FORMAT,PERSONAL_FORMAT].includes(a.format));
  const publicationUpdatedAt = [data.public_updated_at || data.updated_at, editorialStore.updated_at, ...manualEditorials.filter(a => a.status === "published").map(a => a.updated_at)].filter(Boolean).sort((left, right) => Date.parse(right) - Date.parse(left))[0];
  const activeStories = (data.stories || []).filter((story) => story.published && story.analysis && story.listed !== false).sort((a, b) => Date.parse(feedDate(b)) - Date.parse(feedDate(a)));
  const publicStorySlugs = new Set((data.stories || []).filter(story => story.published && story.analysis).map(story => story.slug));
  const grouping = buildCaseFiles(activeStories);
  const stories = grouping.visibleStories;
  const pageStories = activeStories.map((story) => {
    const caseFile = grouping.caseByStory.get(story.story_id);
    return caseFile ? { ...story, case_file: caseFile } : story;
  });
  const storiesById = new Map(pageStories.map((story) => [story.story_id, story]));
  const editorialAnalyses = mixedFeedItems([], [...(editorialStore.analyses || []), ...manualEditorials].filter((analysis) => analysis.status === "published" && ([BOOK_FORMAT,PERSONAL_FORMAT].includes(analysis.format) || storiesById.has(analysis.story_id)))).map(item => item.value);
  if (new Set(editorialAnalyses.map(a => a.slug)).size !== editorialAnalyses.length) throw new Error("EDITORIAL_SLUG_COLLISION");
  const editorialsByStory = new Map();
  for (const analysis of editorialAnalyses) if (analysis.story_id) editorialsByStory.set(analysis.story_id, [...(editorialsByStory.get(analysis.story_id) || []), analysis]);
  const editorialByStory = new Map([...editorialsByStory].map(([id, analyses]) => [id, analyses[0]]));
  const readerSequence = mixedFeedItems(stories, editorialAnalyses);
  const readerKey = newsReaderKey;
  const readerNeighbor = (item, offset, fromAnalysis = false) => {
    const index = readerSequence.findIndex((candidate) => readerKey(candidate) === readerKey(item));
    const neighbor = index >= 0 ? readerSequence[index + offset] : null;
    if (!neighbor) return null;
    const prefix = fromAnalysis ? (neighbor.type === "analysis" ? "../" : "../../") : (neighbor.type === "analysis" ? "../analyse/" : "../");
    return { href: `${prefix}${neighbor.value.slug}/`, slug: neighbor.value.slug, title: neighbor.value.title };
  };
  const retiredStories = (data.stories || []).filter((story) => story.published && story.analysis && story.listed === false);
  const sourceManifest = fs.existsSync(MANIFEST_FILE) ? MANIFEST_FILE : LEGACY_MANIFEST_FILE;
  const oldSlugs = fs.existsSync(sourceManifest) ? readJson(sourceManifest).slugs || [] : [];
  const currentSlugs = new Set([...pageStories, ...retiredStories].map((story) => story.slug));
  for (const slug of oldSlugs) {
    if (!currentSlugs.has(slug) && /^[a-z0-9-]+$/.test(slug)) {
      fs.rmSync(path.join(TICKER_DIR, slug), { recursive: true, force: true });
      fs.rmSync(path.join(LEGACY_NEWS_DIR, slug), { recursive: true, force: true });
    }
  }
  const previousEditorialSlugs = fs.existsSync(EDITORIAL_MANIFEST_FILE) ? readJson(EDITORIAL_MANIFEST_FILE).slugs || [] : [];
  const currentEditorialSlugs = new Set(editorialAnalyses.map((analysis) => analysis.slug));
  for (const slug of previousEditorialSlugs) if (!currentEditorialSlugs.has(slug) && /^[a-z0-9-]+$/.test(slug)) fs.rmSync(path.join(TICKER_DIR, "analyse", slug), { recursive: true, force: true });
  // Die Ablage der Lagen wird einmal gelesen: die App zeigt sie auf der
  // Startseite, der Seitenbau erzeugt je Lage eine Seite. Fehlt die Ablage,
  // entsteht kein Abschnitt und keine Seite, und der Bau laeuft weiter.
  const lagenStore = fs.existsSync(LAGEN_FILE) ? readJson(LAGEN_FILE) : { lagen: [] };
  const appRoutes = buildAppPages({root:ROOT,stories,analyses:editorialAnalyses,storiesById,storyCard,editorialCard,pageShell,write,updatedAt:publicationUpdatedAt,lagen: lagenStore.lagen || [], sdgTicker, appTools:indexPage([],publicationUpdatedAt).match(/<section class="section news-app-tools"[\s\S]*?<\/section>/)?.[0]||""});
  for (const story of pageStories) {
    const representativeIndex = stories.findIndex((item) => item.story_id === (story.case_file?.representative_id || story.story_id));
    const sameCaseIds = new Set(story.case_file?.members.map((member) => member.story_id) || []);
    const sequenceItem = { type: "story", value: stories[representativeIndex] || story };
    write(path.join(TICKER_DIR, story.slug, "index.html"), storyPage(story, {
      newerStory: representativeIndex >= 0 ? readerNeighbor(sequenceItem, -1) : null,
      nextStory: representativeIndex >= 0 ? readerNeighbor(sequenceItem, 1) : null,
      allStories: pageStories.filter((item) => !sameCaseIds.has(item.story_id)),
      publicStorySlugs,
      sdgActive,
      caseFile: story.case_file || null,
      editorialAnalysis: editorialByStory.get(story.story_id) || null,
      editorialAnalyses: editorialsByStory.get(story.story_id) || [],
    }));
  }
  for (const analysis of editorialAnalyses) {
    const nextItem = readerNeighbor({ type: "analysis", value: analysis }, 1, true);
    write(path.join(TICKER_DIR, "analyse", analysis.slug, "index.html"), editorialAnalysisPage(analysis, storiesById.get(analysis.story_id), { nextItem, sdgActive, relatedAnalyses: analysis.format === BOOK_FORMAT ? editorialAnalyses.filter(a => analysis.manual_related_slugs.includes(a.slug)) : relatedEditorialAnalyses(analysis, editorialAnalyses) }));
  }
  for (const story of retiredStories) write(path.join(TICKER_DIR, story.slug, "index.html"), retiredStoryPage(story, { sdgActive }));
  const feedItems = combinedFeedItems(stories, editorialAnalyses);
  const rssFeeds = tickerRssFeeds(stories, editorialAnalyses, { sdgActive });
  write(path.join(TICKER_DIR, "feed.xml"), rssFeeds.news);
  write(path.join(TICKER_DIR, "analyse/feed.xml"), rssFeeds.analyses);
  write(path.join(TICKER_DIR, "feed.atom"), feedXml(feedItems, publicationUpdatedAt, true));
  write(path.join(TICKER_DIR, "feed.json"), JSON.stringify({
    _woek_revision: `${PUBLIC_RELEASE}:${publicationUpdatedAt}`,
    version: "https://jsonfeed.org/version/1.1", title: "Wirkungsticker", home_page_url: `${SITE}/wirkungsticker/`, feed_url: `${SITE}/wirkungsticker/feed.json`, language: "de",
    items: feedItems.map((item) => ({ id: item.url, url: item.url, title: item.title, summary: item.summary, date_published: item.published_at, date_modified: item.updated_at, _woek_released_at: item.released_at, ...(item.original_episode_date ? {_woek_original_episode_date: item.original_episode_date} : {}), tags: item.tags, _woek_type: item.type, ...(item.type === "Wirkungsakte" ? { _woek_late_delivery: item.late_delivery, _woek_impact_profile:item.impact_profile } : {}) })),
  }, null, 2));
  // Die oeffentliche Arbeitsliste fuer die automatisierte Einordnung: welche
  // veroeffentlichten Beitraege warten noch auf Natalies Stimme. Oeffentlich,
  // damit die Automatisierung auf ihrer Seite keine Zugangsdaten braucht -
  // sie liest diese Liste und den Beitrag, beides ohne Anmeldung.
  write(path.join(TICKER_DIR, "data/einordnung-offen.json"), JSON.stringify({
    schema_version: "1.0", updated_at: publicationUpdatedAt,
    hinweis: "Offene persoenliche Einordnungen. Antwort als Issue \"[EINORDNUNG] <slug>\" mit dem Text im Koerper; 300 bis 2600 Zeichen, keine neuen Zahlen, keine Adressen, keine Ueberschriften.",
    beitraege: offeneEinordnungen(loadPersonalEditorials(ROOT), { revisionen: approvedEditorialRevisions(ROOT) }) }, null, 2));
  write(path.join(TICKER_DIR, "data/stories.json"), JSON.stringify({ schema_version: "1.2", impact_profile_version: PUBLIC_IMPACT_PROFILE_VERSION || REVIEWED_IMPACT_PROFILE_VERSION, impact_profile_status: PUBLIC_IMPACT_PROFILE_VERSION ? "ready" : REVIEWED_IMPACT_PROFILE_VERSION ? "reviewed_records_only" : "reassessment_in_progress", updated_at: publicationUpdatedAt, stories: stories.map((story) => publicStory(story, editorialByStory.get(story.story_id))), editorial_analyses: editorialAnalyses.map((analysis) => ({ analysis_id: analysis.analysis_id, story_id: analysis.story_id, slug: analysis.slug, title: analysis.title, subtitle: analysis.subtitle, teaser: analysis.teaser, published_at: analysis.published_at, updated_at: analysis.updated_at, reading_time_minutes: analysis.reading_time_minutes, ...(analysis.format === BOOK_FORMAT ? { format: BOOK_FORMAT, manual_only: true, subtype: analysis.subtype, ...(analysis.self_authored_work ? { self_authored_work: true } : {}) } : {}) })) }));
  write(MANIFEST_FILE, JSON.stringify({ slugs: [...currentSlugs].sort() }, null, 2));
  write(EDITORIAL_MANIFEST_FILE, JSON.stringify({ slugs: [...currentEditorialSlugs].sort() }, null, 2));
  write(path.join(LEGACY_NEWS_DIR, "wirkungsticker/index.html"), legacyRedirect("/wirkungsticker/"));
  for (const story of stories) write(path.join(LEGACY_NEWS_DIR, story.slug, "index.html"), legacyRedirect(`/wirkungsticker/${story.slug}/`, story.title));
  for (const story of retiredStories) write(path.join(LEGACY_NEWS_DIR, story.slug, "index.html"), legacyRedirect(`/wirkungsticker/${story.slug}/`, story.title));
  write(path.join(LEGACY_NEWS_DIR, "feed.xml"), rssFeeds.news);
  write(path.join(LEGACY_NEWS_DIR, "feed.atom"), feedXml(feedItems, publicationUpdatedAt, true));
  write(path.join(LEGACY_NEWS_DIR, "feed.json"), JSON.stringify({
    version: "https://jsonfeed.org/version/1.1", title: "Wirkungsticker", home_page_url: `${SITE}/wirkungsticker/`, feed_url: `${SITE}/wirkungsticker/feed.json`, language: "de",
    items: feedItems.map((item) => ({ id: item.url, url: item.url, title: item.title, summary: item.summary, date_published: item.published_at, date_modified: item.updated_at, _woek_released_at: item.released_at, tags: item.tags, _woek_type: item.type, ...(item.type === "Wirkungsakte" ? { _woek_late_delivery: item.late_delivery, _woek_impact_profile:item.impact_profile } : {}) })),
  }, null, 2));
  // Lage-Seiten: eine je Lage, aus der oben gelesenen Ablage.
  for (const lage of (lagenStore.lagen || []).slice(0, 30)) {
    if (!lage?.lage_id || !Number.isFinite(Date.parse(lage.stand))) continue;
    write(path.join(TICKER_DIR, 'lage', lage.lage_id, 'index.html'), pageShell({
      title: `${lage.label} · ${lage.date}`,
      description: lage.headline,
      canonical: `${SITE}/wirkungsticker/lage/${lage.lage_id}/`,
      base: '../../../',
      body: lageBody(lage, storiesById),
      sdgActive,
      publicUpdatedAt: lage.stand,
      jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${lage.label} ${lage.date}`,
        url: `${SITE}/wirkungsticker/lage/${lage.lage_id}/`, dateModified: lage.stand },
    }));
  }
  const methodDescription = sdgTicker
    ? 'Wie der Global SDG Impact Tracker Maßnahmen und ihre möglichen und beobachteten Folgen für Mensch, Planet und Demokratie einordnet.'
    : 'Richtung, Tragweite, Eintrittsplausibilität und Evidenz: die sechs Faktoren und Schutzgrenzen des Wirkungstickers verständlich erklärt.';
  write(path.join(TICKER_DIR, 'methodik/index.html'), pageShell({title:'Wie der Wirkungsticker Wirkungen bewertet', description:methodDescription,
    canonical:`${SITE}/wirkungsticker/methodik/`, base:'../../', sdgActive,
    body:impactMethodology({sdgActive}),
    jsonLd:{'@context':'https://schema.org','@type':'WebPage',name:'Methodik des Wirkungstickers',url:`${SITE}/wirkungsticker/methodik/`}}));
  const sourceRoutes = buildSourcePages(loadNewsRegistry(ROOT), readJson(path.join(ROOT, "data/news/state.json")), { pageShell, write, escapeHtml, root: ROOT, site: SITE, formatDate, sdgActive });
  const sdgRoutes = buildSdgEditionPages({ root: ROOT, site: SITE,
    pageShell: data => pageShell({ ...data, sdgActive }), write, escapeHtml, catalog: sdgTicker, includeFeeds: true });
  const editorialRoutes = editorialAnalyses.map((analysis) => `wirkungsticker/analyse/${analysis.slug}/`);
  updateSitemap(pageStories, publicationUpdatedAt, oldSlugs, [...sourceRoutes, ...editorialRoutes, ...appRoutes, ...sdgRoutes, 'wirkungsticker/methodik/']);
  console.log(`Wirkungsticker gebaut: ${stories.length} aktuelle Lagen und Einzelakten aus ${activeStories.length} Wirkungsakten; ${editorialAnalyses.length} WÖk-Analyse(n), ${grouping.cases.length} Lageakte(n), ${retiredStories.length} transparent archivierte Storys, RSS/Atom/JSON.`);
  return { stories: stories.length, underlying_stories: activeStories.length, editorial_analyses: editorialAnalyses.length, case_files: grouping.cases.length, retired_stories: retiredStories.length, updated_at: publicationUpdatedAt };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildNewsSite();
