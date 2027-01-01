import books from "../../content/natalie/books.json" with { type: "json" };
import {renderSiteHeader} from '../lib/site-shell.mjs';
import satireBook from "../../content/publications/mehr-faschismus-wagen.json" with { type: "json" };
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, "assets/data/library-version-registry.json");
const DOCUMENT_LIBRARY_PATH = path.join(ROOT, "assets/data/document-library.json");
const BLOG_INDEX_PATH = path.join(ROOT, "assets/data/blog-index.json");
const PODCAST_INDEX_PATH = path.join(ROOT, "assets/data/podcast-index.json");
const CATALOG_PATH = path.join(ROOT, "assets/data/library-catalog.json");
const OUT = path.join(ROOT, "bibliothek/index.html");
const DETAIL_DIR = path.join(ROOT, "bibliothek/eintraege");
const DETAIL_REGISTRY_PATH = path.join(ROOT, "assets/data/library-source-details.json");
const NON_PUBLIC_FILE_EXTENSIONS = new Set([".docx", ".md", ".zip"]);
const T_SROI_STANDARD_ONLINE = "werkzeuge/impact-controlling/methodenpapiere/t-sroi-transformationsmessung/";

// Diese Dateien bleiben als zitierfähige historische Quellen verfügbar.  Die
// Bibliothek darf sie aber nicht wie eine aktuelle Rechenregel präsentieren.
// Die Zuordnung ist absichtlich pfadgenau: Sie betrifft keine bloße Erwähnung
// des Begriffs T-SROI in anderen Veröffentlichungen.
const EXPLICIT_ONLINE_URLS = new Map([
  ["public/downloads/originals/Wirkungsinstitut_Dossier_Sexarbeit_Nordisches_Modell_v0.2_Satzkorrektur.pdf", "bibliothek/sexarbeit-und-nordisches-modell/"],
  ["assets/downloads/23_woek_impact_controlling_t_sroi_transformationsmessung_methodenpapier_v1_1.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/downloads/woek_gesundheit_pflege_einzeldossier_set_v0_3.pdf", "wirkungsfelder/gesundheit-pflege/dossiers/"]
]);
const SUCCESSOR_URLS = new Map([
  ["assets/downloads/23_woek_impact_controlling_t_sroi_transformationsmessung_methodenpapier_v1_0.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/downloads/23_woek_impact_controlling_t_sroi_transformationsmessung_methodenpapier_v1_0 2.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/downloads/impact-controlling-einfach-erklaert.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/downloads/wirkungscontrolling_detailkonzept_dossier_v1_0.pdf", T_SROI_STANDARD_ONLINE],
  ["public/downloads/originals/Whitepaper-T-SROI.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/pdf/working-paper-wohnungsmarkt.pdf", T_SROI_STANDARD_ONLINE],
  ["public/downloads/originals/WP_Wohnungsmarkt.pdf", T_SROI_STANDARD_ONLINE],
  ["assets/downloads/woek_gesundheit_pflege_einzeldossier_set_v0_2.pdf", "wirkungsfelder/gesundheit-pflege/dossiers/"],
  ["assets/downloads/woek_gesundheit_pflege_einzeldossier_set_v0_2 2.pdf", "wirkungsfelder/gesundheit-pflege/dossiers/"]
]);
const SUCCESSOR_LABELS = new Map([
  ["assets/downloads/woek_gesundheit_pflege_einzeldossier_set_v0_2.pdf", "Aktuelle Korrekturfassung v0.3 lesen"],
  ["assets/downloads/woek_gesundheit_pflege_einzeldossier_set_v0_2 2.pdf", "Aktuelle Korrekturfassung v0.3 lesen"]
]);

function esc(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slug(value = "") {
  return String(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function siteHref(primary = "", prefix = "../") {
  if (!primary) return "#";
  if (/^(https?:|mailto:|tel:)/.test(primary)) return primary;
  return `${prefix}${primary.replace(/^\/+/, "")}`;
}

function isPublicLibraryFormat(primary = "") {
  const ext = path.extname(primary.split(/[?#]/)[0]).toLowerCase();
  return !NON_PUBLIC_FILE_EXTENSIONS.has(ext);
}

function fileSize(relPath = "") {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return "";
  const size = fs.statSync(abs).size;
  if (size > 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  if (size > 1024) return `${Math.round(size / 1024)} KB`;
  return `${size} B`;
}

function pdfPages(relPath = "") {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs) || path.extname(abs).toLowerCase() !== ".pdf") return "";
  try {
    const data = fs.readFileSync(abs, "latin1");
    const pages = (data.match(/\/Type\s*\/Page\b/g) || []).length;
    return pages ? String(pages) : "";
  } catch {
    return "";
  }
}

function officePages(relPath = "") {
  const abs = path.join(ROOT, relPath);
  const ext = path.extname(abs).toLowerCase();
  if (!fs.existsSync(abs) || ![".docx", ".pptx"].includes(ext)) return "";
  try {
    const xml = execFileSync("unzip", ["-p", abs, "docProps/app.xml"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const tag = ext === ".pptx" ? "Slides" : "Pages";
    const match = xml.match(new RegExp(`<${tag}>(\\d+)</${tag}>`));
    return match?.[1] || "";
  } catch {
    return "";
  }
}

function extent(doc) {
  const primary = doc.urls?.sourcePath || doc.urls?.primary || "";
  const formats = [...new Set(doc.formats || ["Online"])].join(", ");
  const publicFiles = doc.variants?.filter((variant) => /\.(pdf|pptx|xlsx|csv|json)$/i.test(variant.primary || "")) || [];
  const sizeSource = publicFiles.find((variant) => /\.pdf$/i.test(variant.primary || ""))?.sourcePath || primary;
  const pages = doc.pages || pdfPages(sizeSource) || pdfPages(primary) || officePages(primary);
  const knownBytes = Number.isSafeInteger(doc.sizeBytes) && doc.sizeBytes > 0 ? doc.sizeBytes : 0;
  const releasedSize = knownBytes > 1024 * 1024 ? `${(knownBytes / 1024 / 1024).toFixed(1)} MB` : knownBytes ? `${Math.round(knownBytes / 1024)} KB` : "";
  const size = releasedSize || fileSize(sizeSource) || fileSize(primary);
  const bits = [];
  if (pages) bits.push(`${pages} Seiten`);
  bits.push(formats);
  if (size) bits.push(size);
  if (!pages && !size && doc.source === "online-version") bits.push("Onlinefassung");
  return bits.join(" · ");
}

function normalizedPairKey(value = "") {
  return slug(String(value)
    .replace(/\bPDF\b/gi, "")
    .replace(/\bOnlinefassung\b/gi, "")
    .replace(/\bOnline\b/gi, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim());
}

function statusKey(value = "") {
  return String(value).trim().toLocaleLowerCase("de-DE");
}

function isHistoricalDocument(doc = {}) {
  return ["ersetzt", "archiviert", "ältere fassung"].includes(statusKey(doc.status));
}

function historicalSuccessor(doc = {}, prefix = "../") {
  if (!doc.successorUrl) return "";
  return `<a class="btn btn-primary" href="${esc(siteHref(doc.successorUrl, prefix))}">${esc(doc.successorLabel || "Aktuelle Einordnung öffnen")}</a>`;
}

function actionLinks(doc, onlineByKey, prefix = "../") {
  const primary = doc.urls?.primary || "";
  const sourcePath = doc.urls?.sourcePath || primary;
  const variants = doc.variants || [];
  const onlineVariant = variants.find((variant) => variant.kind === "online");
  const pdfVariant = variants.find((variant) => variant.kind === "pdf");
  const isPdf = /\.pdf$/i.test(primary);
  const isOnline = doc.source === "online-version" || /\.html$/i.test(primary) || /\/$/.test(primary);
  // Zitierbare Kapitel-Lesefassung, falls neben der Detailseite eine lesen/-Fassung existiert
  // (bibliothek/eintraege/<slug>/lesen/). Selbsttragend, ohne Registry-Eintrag.
  const readerHref = doc.detailSlug
    && fs.existsSync(path.join(ROOT, "bibliothek/eintraege", doc.detailSlug, "lesen", "index.html"))
    ? siteHref(`bibliothek/eintraege/${doc.detailSlug}/lesen/`, prefix) : "";
  const explicitOnline = EXPLICIT_ONLINE_URLS.get(sourcePath);
  const successor = SUCCESSOR_URLS.get(sourcePath);
  const successorLabel = SUCCESSOR_LABELS.get(sourcePath) || "Aktuellen T-SROI-Rechenstandard lesen";
  const sourceRecord = (explicitOnline || successor) ? "quellenarchiv/wok-q-1024/" : "";
  const historical = isHistoricalDocument(doc);
  const links = [];
  if (historical && doc.successorUrl) links.push(historicalSuccessor(doc, prefix));
  if (explicitOnline) links.push(`<a class="btn btn-secondary" href="${esc(siteHref(explicitOnline, prefix))}">Onlinefassung lesen</a>`);
  if (successor && successor !== explicitOnline) links.push(`<a class="btn btn-primary" href="${esc(siteHref(successor, prefix))}">${esc(successorLabel)}</a>`);
  if (sourceRecord) links.push(`<a class="btn btn-ghost" href="${esc(siteHref(sourceRecord, prefix))}">Quelle WÖK-Q-1024</a>`);
  if (onlineVariant) links.push(`<a class="btn btn-secondary" href="${esc(siteHref(onlineVariant.primary, prefix))}">${historical ? "Historische Onlinefassung öffnen" : "Onlinefassung lesen"}</a>`);
  if (pdfVariant) links.push(`<a class="btn ${historical ? "btn-secondary" : "btn-primary"}" href="${esc(siteHref(pdfVariant.primary, prefix))}">${historical ? "Historische PDF öffnen" : "PDF öffnen"}</a>`);
  if (links.length) {
    if (isPdf && !pdfVariant) links.push(`<a class="btn btn-secondary" href="${esc(siteHref(primary, prefix))}">${historical ? "Historische PDF öffnen" : "PDF öffnen"}</a>`);
    return `<div class="document-action-row">${links.join("")}</div>`;
  }
  const onlineMatch = !isOnline ? onlineByKey.get(normalizedPairKey(doc.title)) : "";
  if (isOnline) {
    links.push(`<a class="btn btn-secondary" href="${esc(siteHref(primary, prefix))}">${historical ? "Historische Onlinefassung öffnen" : "Online lesen"}</a>`);
  } else if (isPdf) {
    if (readerHref) links.push(`<a class="btn ${historical ? "btn-secondary" : "btn-primary"}" href="${esc(readerHref)}">${historical ? "Historische Onlinefassung öffnen" : "Onlinefassung lesen"}</a>`);
    links.push(`<a class="btn ${readerHref || historical ? "btn-secondary" : "btn-primary"}" href="${esc(siteHref(primary, prefix))}">${historical ? "Historische PDF öffnen" : "PDF öffnen"}</a>`);
    if (!readerHref && onlineMatch) links.push(`<a class="btn btn-secondary" href="${esc(siteHref(onlineMatch, prefix))}">Online lesen</a>`);
  } else if (/\.(xlsx|csv|json)$/i.test(primary)) {
    links.push(`<a class="btn btn-secondary" href="${esc(siteHref(primary, prefix))}">Daten öffnen</a>`);
  } else if (/\.(pptx)$/i.test(primary)) {
    links.push(`<a class="btn btn-secondary" href="${esc(siteHref(primary, prefix))}">Präsentation öffnen</a>`);
  } else if (/\.docx$/i.test(sourcePath)) {
    links.push(`<span class="btn btn-ghost" aria-disabled="true">PDF wird vorbereitet</span>`);
  } else if (!isPublicLibraryFormat(primary)) {
    links.push(`<span class="btn btn-ghost" aria-disabled="true">Onlinefassung wird vorbereitet</span>`);
  } else {
    links.push(`<a class="btn btn-secondary" href="${esc(siteHref(primary, prefix))}">Eintrag öffnen</a>`);
  }
  return `<div class="document-action-row">${links.join("")}</div>`;
}

function optionList(values) {
  return [...values].sort((a, b) => a.localeCompare(b, "de")).map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
}

function isBookLike(doc) {
  const title = doc.title || "";
  const primary = doc.urls?.primary || "";
  const sourcePath = doc.urls?.sourcePath || "";
  if (/^Die neue Ordnung des Wohlstands(?:\s*\(PDF\))?$/i.test(title)) return true;
  if (/^Handbuch\b/i.test(title)) return true;
  if (doc.isLeadingReference && /buch\.html|^referenz\/?$/i.test(primary)) return true;
  if (/\/(?:handbuch|buch)[^/]*\.pdf$/i.test(sourcePath)) return true;
  return false;
}

function displayType(doc) {
  if (isBookLike(doc)) return "Buch";
  const sourcePath = doc.urls?.sourcePath || doc.urls?.primary || "";
  if (/\/dossiers\/index\.html$/i.test(sourcePath)) return "Dossiersammlung";
  if (/\/detailkonzepte\/index\.html$/i.test(sourcePath)) return "Konzeptsammlung";
  if (/\bDossier\b/i.test(doc.type)) return "Dossier";
  if (doc.type !== "Arbeitspapier") return doc.type;
  if (/^assets\/pdf\/journal\//.test(sourcePath)) return "Journalartikel";
  if (/arbeitspapier|working[ _-]paper|(?:^|\/)wp[-_ ]/i.test(`${sourcePath} ${doc.title}`)) return "Arbeitspapier";
  if (/detailkonzept|konzeptpapier/i.test(`${sourcePath} ${doc.title}`)) return "Konzeptpapier";
  return doc.source === "online-version" ? "Onlinefassung" : "Material";
}

function typeIntro(type) {
  const map = {
    Journalartikel: "Aktuelle Einordnungen, Kommentare und Leitartikel aus dem Journal.",
    Buch: "Vollständige Bücher, Handbücher und online lesbare Gesamtfassungen.",
    Grundlagenwerk: "Tragende Referenzen, Bücher und Systemdarstellungen.",
    "Gesamtstudie 2.0": "Umfassende Arbeits- und Diskussionsstudie zu sozialen Wirkungsdilemmata, Kooperation, Integrität und den Schutzlinien einer tragfähigen Wirkungsordnung.",
    Dossier: "Systematische Vertiefungen mit Kontext, Einordnung und Online-/PDF-Fassung.",
    Whitepaper: "Fachliche Einordnung mit Argumentations- und Methodenfokus.",
    Arbeitspapier: "Arbeits- und Diskussionsmaterial, oft mit Entwurfs- oder Vertiefungscharakter.",
    Gesetzesentwurf: "Rechtliche Entwürfe, Begründungen und regulatorische Arbeitsstände.",
    Beispiel: "Fallbeispiele, Rechenbeispiele und Anwendungsszenarien.",
    Methodik: "Bewertungslogik, Datenqualität, Register, Scorecards und Prüfpfade.",
    Leitbild: "Normative Orientierung und Schutzlinien.",
    Glossar: "Begriffe, Definitionen und semantische Infrastruktur.",
    Podcast: "Hörfolgen mit Player, Transkript, Glossarbegriffen und Anschlussseiten.",
    Präsentation: "Folien und Lern-/Vortragsmaterial."
  };
  return map[type] || "Dokumente und Onlinefassungen der Wirkungsökonomie.";
}

function formatCount(value) {
  return new Intl.NumberFormat("de-DE").format(value);
}

function formatDate(value = "") {
  if (!value) return "";
  const [year, month, day] = String(value).split("-");
  if (!year || !month || !day) return value;
  return `${day}.${month}.${year}`;
}

function normalizeSitePath(value = "") {
  return String(value).replace(/^\/+/, "");
}

function comparableLibraryPath(value = "") {
  return normalizeSitePath(value).replace(/index\.html?$/i, "").replace(/\/?$/, "/");
}

// Redaktionell veröffentlichte Dokumente werden im Dokumenten-Register gepflegt.
// Sie erhalten bereits eine kanonische Veröffentlichungsseite und dürfen deshalb
// nicht zusätzlich als aus einem Dateinamen abgeleitete /eintraege/-Seite entstehen.
function loadCuratedPublicationDocuments() {
  if (!fs.existsSync(DOCUMENT_LIBRARY_PATH)) return [];
  try {
    const payload = JSON.parse(fs.readFileSync(DOCUMENT_LIBRARY_PATH, "utf8"));
    const records = Array.isArray(payload) ? payload : payload.documents || [];
    return records
      .filter((doc) => doc?.url && doc.includeInFullKnowledgeLibrary === true && ["public", "expert_public"].includes(doc.visibility))
      .map((doc) => ({
        id: `curated-${doc.id || doc.slug || slug(doc.url)}`,
        title: doc.title,
        subtitle: doc.subtitle || "",
        shortDescription: doc.summaryShort || "Redaktionell veröffentlichte Publikation der Wirkungsökonomie.",
        type: doc.publicationLabel || doc.documentType || "Publikation",
        status: doc.status || "aktuell",
        source: "curated-publication",
        formats: ["Online", ...(doc.downloadAllowed ? ["PDF"] : [])],
        urls: { primary: normalizeSitePath(doc.url) },
        topics: doc.topics || [],
        relatedMethods: doc.methods || [],
        relatedImpactFields: doc.impactFields || [],
        isLeadingReference: Boolean(doc.isLeadingReference),
        version: doc.version || "",
        dateOrStand: doc.date || "",
        publicationDate: doc.date || "",
        author: doc.author || "",
        pages: doc.pageCount || "",
        readingTime: doc.estimatedReadingTime || "",
        canonicalLibraryUrl: normalizeSitePath(doc.url),
      }));
  } catch (error) {
    console.warn(`Kuratiertes Dokumentenregister konnte nicht gelesen werden: ${error.message}`);
    return [];
  }
}

function excludeAlreadyIndexedCuratedDocuments(curatedDocuments, existingDocuments) {
  const indexedPaths = new Set(existingDocuments.map((doc) => comparableLibraryPath(doc.urls?.primary || "")).filter(Boolean));
  const indexedTitles = new Set(existingDocuments.map((doc) => normalizedPairKey(doc.title)).filter(Boolean));
  return curatedDocuments.filter((doc) => {
    const pathKnown = indexedPaths.has(comparableLibraryPath(doc.canonicalLibraryUrl || doc.urls?.primary));
    const titleKnown = indexedTitles.has(normalizedPairKey(doc.title));
    return !pathKnown && !titleKnown;
  });
}

function loadJournalArticles() {
  if (!fs.existsSync(BLOG_INDEX_PATH)) return [];
  const articles = JSON.parse(fs.readFileSync(BLOG_INDEX_PATH, "utf8"));
  return articles
    .filter((item) => item.status !== "draft" && item.url)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

function journalToLibraryDoc(article) {
  const tags = article.tags || [];
  const canonicalLibraryUrl = normalizeSitePath(article.url);
  return {
    id: `journal-${slug(article.url || article.title)}`,
    title: article.title,
    shortDescription: article.excerpt || "Journalartikel der Wirkungsökonomie.",
    type: "Journalartikel",
    status: "aktuell",
    source: "Journal",
    formats: ["Online"],
    urls: {
      primary: canonicalLibraryUrl,
    },
    // Journalartikel haben bereits ihre veröffentlichte kanonische Route. Die
    // Bibliothek verlinkt deshalb direkt dorthin, statt eine nicht vorhandene
    // abgeleitete Detailseite unter /bibliothek/eintraege/ zu behaupten.
    canonicalLibraryUrl,
    topics: [...new Set([article.category, ...tags].filter(Boolean))],
    relatedMethods: tags.filter((tag) => /wirk|debatte|resonanz|agenda|frame|folge/i.test(tag)).slice(0, 4),
    relatedImpactFields: [article.category].filter(Boolean),
    isLeadingReference: false,
    journalDate: article.date || "",
    readingTime: article.readingTime || "",
  };
}

function loadPodcastEpisodes() {
  if (!fs.existsSync(PODCAST_INDEX_PATH)) return [];
  return JSON.parse(fs.readFileSync(PODCAST_INDEX_PATH, "utf8"))
    .filter((episode) => episode.status === "published" && episode.slug);
}

function podcastToLibraryDocs(episodes) {
  const publishedEpisodes = episodes.map((episode) => ({
    id: `podcast-${episode.id || episode.slug}`,
    title: `${episode.series || "Podcast"}: ${episode.title}`,
    shortDescription: episode.description || episode.subtitle || "Podcast-Folge der Wirkungsökonomie.",
    type: "Podcast",
    status: "aktuell",
    source: "Podcast",
    formats: ["Online", "Audio", "Transkript"],
    urls: {
      primary: `podcast/${episode.slug}/`,
    },
    topics: [...new Set([...(episode.keywords || []), "Podcast"].filter(Boolean))],
    relatedMethods: (episode.relatedTerms || []).map((term) => term.label).filter(Boolean).slice(0, 6),
    relatedImpactFields: ["Grundlagen & Orientierung"],
    isLeadingReference: false,
    journalDate: episode.publishedAt || "",
    readingTime: episode.duration || "",
  }));
  if (!publishedEpisodes.length) return [];
  return [
    {
      id: "podcast-der-neue-kompass",
      title: "Podcast - Der neue Kompass",
      shortDescription: "Podcast-Rubrik der Wirkungsökonomie mit Folgen, Player, Transkripten, Glossarbegriffen, Anschlussseiten und RSS-Feed.",
      type: "Podcast",
      status: "aktuell",
      source: "Podcast",
      formats: ["Online", "Audio", "RSS"],
      urls: {
        primary: "podcast/",
      },
      topics: ["Grundlagen & Orientierung", "Wirkungsökonomie einfach erklärt", "Podcast"],
      relatedMethods: ["Wirkung", "Positive Netto-Wirkung", "Wirkungsrückkopplung"],
      relatedImpactFields: ["Grundlagen & Orientierung"],
      isLeadingReference: false,
    },
    ...publishedEpisodes,
  ];
}

function journalCard(article) {
  const image = article.image ? `<a class="journal-library-image" href="${esc(siteHref(normalizeSitePath(article.url)))}"><img src="${esc(siteHref(normalizeSitePath(article.image)))}" alt="${esc(article.imageAlt || article.title)}" loading="lazy"></a>` : "";
  const meta = [article.category, formatDate(article.date), article.readingTime].filter(Boolean).join(" · ");
  return `<article class="journal-library-card">
      ${image}
      <div class="journal-library-card-body">
        <p class="card-kicker">${esc(meta || "Journal")}</p>
        <h3>${esc(article.title)}</h3>
        <p>${esc(article.excerpt || "")}</p>
        <a class="text-link" href="${esc(siteHref(normalizeSitePath(article.url)))}">Artikel lesen</a>
      </div>
    </article>`;
}

function card(doc) {
  const topics = doc.topics || [];
  const methods = doc.relatedMethods || [];
  const fields = doc.relatedImpactFields || [];
  const type = displayType(doc);
  const detailHref = doc.canonicalLibraryUrl ? siteHref(doc.canonicalLibraryUrl) : `eintraege/${doc.detailSlug}/`;
  const detailLabel = doc.canonicalLibraryUrl ? "Veröffentlichung öffnen" : "Details zur Quelle";
  const size = extent(doc);
  return `<article class="knowledge-library-card">
      <div class="document-card-badges">
        <span class="status-badge status-badge--${slug(type)}">${esc(type)}</span>
        <span class="status-badge status-badge--${slug(doc.status)}">${esc(doc.status)}</span>
      </div>
      <h3>${esc(doc.title)}</h3>
      <p>${esc(doc.shortDescription || typeIntro(type))}</p>
      <dl class="document-card-meta">
        ${size ? `<dt>Umfang</dt><dd>${esc(size)}</dd>` : ""}
        ${topics.length ? `<dt>Themen</dt><dd>${esc(topics.slice(0, 4).join(", "))}</dd>` : ""}
      </dl>
      <div class="document-chip-row muted">${[...methods.slice(0, 3), ...fields.slice(0, 2)].map((item) => `<span>${esc(item)}</span>`).join("")}</div>
      <div class="document-action-row"><a class="btn btn-primary" href="${esc(detailHref)}">${detailLabel}</a></div>
    </article>`;
}

// Die bisherigen Reader-URLs enthalten gekürzte IDs. Ein geänderter
// Versionsstatus darf die drei Editionen je Detailkonzept nicht vertauschen.
const DETAIL_SLUGS_BY_SOURCE_PATH = new Map([
  ["assets/downloads/16_woek_produkte_konsum_wirkungsumsatzsteuer-produktwirkungssteuer_detailkonzept_v1_0.pdf", "download-or-document-assets-downloads-16-woek-produkte-konsum-wirkungsumsatzsteuer-produktwirkun"],
  ["assets/downloads/16_woek_produkte_konsum_wirkungsumsatzsteuer-produktwirkungssteuer_detailkonzept_v1_1.pdf", "download-or-document-assets-downloads-16-woek-produkte-konsum-wirkungsumsatzsteuer-produktwirkun-2"],
  ["assets/downloads/16_woek_produkte_konsum_wirkungsumsatzsteuer-produktwirkungssteuer_detailkonzept_v1_0 2.pdf", "download-or-document-assets-downloads-16-woek-produkte-konsum-wirkungsumsatzsteuer-produktwirkun-3"],
  ["assets/downloads/17_woek_produkte_konsum_produktscorecards-reverse-merit-order-digitale-produktpaesse_detailkonzept_v1_0.pdf", "download-or-document-assets-downloads-17-woek-produkte-konsum-produktscorecards-reverse-merit-or"],
  ["assets/downloads/17_woek_produkte_konsum_produktscorecards-reverse-merit-order-digitale-produktpaesse_detailkonzept_v1_1.pdf", "download-or-document-assets-downloads-17-woek-produkte-konsum-produktscorecards-reverse-merit-or-2"],
  ["assets/downloads/17_woek_produkte_konsum_produktscorecards-reverse-merit-order-digitale-produktpaesse_detailkonzept_v1_0 2.pdf", "download-or-document-assets-downloads-17-woek-produkte-konsum-produktscorecards-reverse-merit-or-3"]
]);

function assignDetailSlugs(items) {
  const used = new Set(DETAIL_SLUGS_BY_SOURCE_PATH.values());
  return items.map((doc, index) => {
    const reserved = DETAIL_SLUGS_BY_SOURCE_PATH.get(doc.urls?.sourcePath);
    if (reserved) return { ...doc, detailSlug: reserved };
    const base = (slug(doc.id || doc.title) || `eintrag-${index + 1}`).slice(0, 110);
    let detailSlug = base;
    let suffix = 2;
    while (used.has(detailSlug)) detailSlug = `${base}-${suffix++}`;
    used.add(detailSlug);
    return { ...doc, detailSlug };
  });
}

function sourceLabel(value = "") {
  const labels = {
    "curated-publication": "Kuratierte WÖk-Publikation",
    "leading-reference": "Führende WÖk-Referenz",
    "download-or-document": "Dokumentenbibliothek",
    "online-version": "Onlinefassung",
    Journal: "Journal",
    Podcast: "Podcast"
  };
  return labels[value] || value || "Bibliothek";
}

function relatedDocuments(doc, all) {
  const signals = new Set([...(doc.topics || []), ...(doc.relatedMethods || []), ...(doc.relatedImpactFields || [])]);
  return all
    .filter((candidate) => candidate.detailSlug !== doc.detailSlug)
    .map((candidate) => ({
      candidate,
      score: [...new Set([...(candidate.topics || []), ...(candidate.relatedMethods || []), ...(candidate.relatedImpactFields || [])])]
        .filter((item) => signals.has(item)).length
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.title.localeCompare(b.candidate.title, "de"))
    .slice(0, 4)
    .map((item) => item.candidate);
}

function detailPage(doc, all, onlineByKey) {
  const type = displayType(doc);
  const topics = doc.topics || [];
  const methods = doc.relatedMethods || [];
  const impactFields = doc.relatedImpactFields || [];
  const related = relatedDocuments(doc, all);
  const historical = isHistoricalDocument(doc);
  const successorHref = doc.successorUrl ? siteHref(doc.successorUrl, "../../../") : "";
  const historicalNotice = doc.historicalNotice || "Diese Fassung bleibt für nachvollziehbare Fundstellen erhalten, ist aber nicht der aktuelle fachliche Stand.";
  const facts = [
    ["Dokumentart", type],
    ["Status", doc.status],
    ["Version", doc.version || doc.dateOrStand],
    ["Stand", doc.publicationDate ? formatDate(doc.publicationDate) : doc.dateOrStand],
    ["Autor:in / Institution", doc.author || doc.publisher],
    ["Umfang", extent(doc)],
    ["Formate", [...new Set(doc.formats || [])].join(", ")],
    ["Herkunft", sourceLabel(doc.source)],
    ["Einordnung", doc.publicationStatus],
    ["Bibliotheks-ID", doc.id]
  ].filter(([, value]) => value);
  const factsHtml = facts.map(([key, value]) => `<div class="source-fact"><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join("\n");
  const keyPoints = (doc.keyPoints || []).map((item) => `<li>${esc(item)}</li>`).join("");
  const outline = (doc.contentOutline || topics).map((item) => `<li>${esc(item)}</li>`).join("");
  const chips = [...topics, ...methods, ...impactFields].slice(0, 16).map((item) => `<span class="term-chip">${esc(item)}</span>`).join("");
  const relatedHtml = related.map((item) => {
    const href = item.canonicalLibraryUrl ? siteHref(item.canonicalLibraryUrl, "../../../") : `../${item.detailSlug}/`;
    return `<li><a href="${esc(href)}">${esc(item.title)}</a></li>`;
  }).join("");
  const classification = doc.impactClassification || `${typeIntro(type)} Der Eintrag wird über Themen, Methoden, Status und Herkunft in die Wirkungsökonomie eingeordnet; die zugrunde liegende Quelle bleibt für ihre Aussagen verantwortlich.`;
  return `<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(doc.title)} | Bibliothek der Wirkungsökonomie</title>
    <meta name="description" content="${esc(doc.shortDescription || typeIntro(type))}">
    <meta name="search_section" content="Bibliothek">
    <meta name="search_type" content="${esc(type)}">
    ${historical ? '<meta name="robots" content="noindex,follow">' : ""}
    <link rel="stylesheet" href="../../../assets/css/style.css?v=20260612-mobile-table-fix">
  </head>
  <body>
    ${renderSiteHeader('../../../', 'de')}
    <main class="section" data-pagefind-body>
      <article class="article-shell quellenarchiv-detail">
        <nav class="breadcrumb" aria-label="Brotkrumen"><a href="../../">Bibliothek</a> / ${esc(doc.title)}</nav>
        <header class="term-detail-hero">
          <p class="hero-kicker">${esc(type)} · ${esc(doc.status)}</p>
          <h1>${esc(doc.title)}</h1>
          ${doc.subtitle ? `<p class="lead">${esc(doc.subtitle)}</p>` : ""}
          <p class="lead">${esc(doc.shortDescription || typeIntro(type))}</p>
          <div class="term-meta-row"><span>${esc(sourceLabel(doc.source))}</span>${doc.author ? `<span>${esc(doc.author)}</span>` : ""}${doc.dateOrStand ? `<span>${esc(doc.dateOrStand)}</span>` : ""}</div>
          ${actionLinks(doc, onlineByKey, "../../../")}
        </header>
        ${historical ? `<section class="term-section-card callout warning"><p class="section-eyebrow">Fachliche Korrektur</p><h2>Historische, ersetzte Fassung</h2><p>${esc(historicalNotice)}</p>${successorHref ? `<p><a class="btn btn-primary" href="${esc(successorHref)}">${esc(doc.successorLabel || "Aktuelle Einordnung öffnen")}</a></p>` : ""}</section>` : ""}
        <section class="term-summary-card"><h2>Auf einen Blick</h2><p>${esc(doc.abstract || doc.shortDescription || typeIntro(type))}</p>${keyPoints ? `<ul class="clean-list">${keyPoints}</ul>` : ""}</section>
        <div class="term-section-grid">
          <section class="term-section-card"><p class="section-eyebrow">Einordnung</p><h2>Wirkungsökonomische Einordnung</h2><p>${esc(classification)}</p></section>
          <section class="term-section-card"><p class="section-eyebrow">Inhalt</p><h2>Was die Quelle enthält</h2><ul>${outline || "<li>Inhaltserschließung wird ergänzt.</li>"}</ul></section>
        </div>
        ${chips ? `<section class="term-link-section"><div><p class="section-eyebrow">Verknüpfung</p><h2>Themen, Methoden und Wirkungsfelder</h2></div><div class="term-chip-row">${chips}</div></section>` : ""}
        <section class="meta-box source-steckbrief"><h2>Steckbrief</h2><dl class="source-fact-grid">${factsHtml}</dl>${doc.citation ? `<h3>Zitierangabe</h3><p>${esc(doc.citation)}</p>` : ""}</section>
        <section class="term-section-card"><p class="section-eyebrow">Hinweis</p><h2>Schutz- und Nutzungshinweis</h2><p>Diese Bibliotheksseite ordnet eine Quelle ein und ersetzt keine fachliche Einzelfallprüfung. Modellhafte Aussagen bleiben als Modell oder Referenzfassung gekennzeichnet. Es werden Tätigkeiten, Angebote, Systeme und Entscheidungen betrachtet, nicht der soziale Wert von Personen.</p></section>
        <section class="term-section-card term-related"><p class="section-eyebrow">Weiterlesen</p><h2>Verwandte Quellen</h2><ul class="clean-list">${relatedHtml || "<li>Noch keine verwandten Einträge zugeordnet.</li>"}</ul></section>
      </article>
    </main>
    <script src="../../../assets/js/main.js?v=20260612-mobile-table-fix"></script>
  </body>
</html>`;
}

function variantKind(doc) {
  const primary = doc.urls?.primary || "";
  if (doc.source === "online-version" || /\.html$/i.test(primary) || /\/$/.test(primary)) return "online";
  if (/\.pdf$/i.test(primary)) return "pdf";
  if (/\.(xlsx|csv|json)$/i.test(primary)) return "data";
  if (/\.pptx$/i.test(primary)) return "presentation";
  return "other";
}

function canonicalOnlinePrimary(doc, primary) {
  if (normalizedPairKey(doc.title) === "die-neue-ordnung-des-wohlstands" && primary === "buch.html") return "referenz/";
  return primary;
}

function mergeDocumentVariants(rawDocuments) {
  const byKey = new Map();
  for (const doc of rawDocuments) {
    // Gleichlautende historische und aktuelle Fassungen dürfen nicht in einem
    // Eintrag verschmelzen: Sonst kann eine aktuelle Onlinefassung den Status,
    // die Korrektur und das noindex-Signal einer ersetzten PDF verdecken.
    const key = `${normalizedPairKey(doc.title)}::${isHistoricalDocument(doc) ? "historical" : "current"}`;
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(doc);
  }
  return [...byKey.values()].flatMap((group) => {
    const kinds = new Set(group.map((doc) => variantKind(doc)));
    const hasFormatPair = kinds.has("pdf") && kinds.has("online");
    if (group.length < 2 || !hasFormatPair) return group;
    const online = group.find((doc) => variantKind(doc) === "online");
    const leading = group.find((doc) => doc.isLeadingReference);
    const base = online || leading || group[0];
    const formats = [...new Set(group.flatMap((doc) => doc.formats || []))];
    const variants = group
      .map((doc) => ({
        kind: variantKind(doc),
        title: doc.title,
        primary: canonicalOnlinePrimary(doc, doc.urls?.primary || ""),
        sourcePath: doc.urls?.sourcePath || doc.urls?.primary || "",
        formats: doc.formats || [],
      }))
      .filter((variant, index, variants) => variant.primary && variants.findIndex((item) => item.kind === variant.kind && item.primary === variant.primary) === index);
    return {
      ...base,
      title: base.title.replace(/\s*\((?:PDF|HTML|Onlinefassung)\)\s*$/i, ""),
      shortDescription: base.shortDescription || group.find((doc) => doc.shortDescription)?.shortDescription || "",
      formats: formats.length ? formats : base.formats,
      variants,
      isLeadingReference: group.some((doc) => doc.isLeadingReference),
      topics: [...new Set(group.flatMap((doc) => doc.topics || []))],
      relatedMethods: [...new Set(group.flatMap((doc) => doc.relatedMethods || []))],
      relatedImpactFields: [...new Set(group.flatMap((doc) => doc.relatedImpactFields || []))],
    };
  });
}

const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
const journalArticles = loadJournalArticles();
const podcastEpisodes = loadPodcastEpisodes();
const rawDocuments = registry.documents.filter((doc) => doc.urls?.primary && isPublicLibraryFormat(doc.urls.primary));
const curated = loadCuratedPublicationDocuments();
const curatedByUrl = new Map(curated.map((doc) => [doc.canonicalLibraryUrl, doc]));
const curatedDocuments = excludeAlreadyIndexedCuratedDocuments(curated, rawDocuments);
const documents = assignDetailSlugs(mergeDocumentVariants([
  ...rawDocuments,
  ...curatedDocuments,
  ...journalArticles.map(journalToLibraryDoc),
  ...podcastToLibraryDocs(podcastEpisodes)
]));
const typeValues = new Set(documents.map((doc) => displayType(doc)).filter(Boolean));
const statusValues = new Set(documents.map((doc) => doc.status).filter(Boolean));
const onlineByKey = new Map();
for (const doc of documents) {
  const primary = doc.urls?.primary || "";
  if (doc.source === "online-version" || /\.html$/i.test(primary) || /\/$/.test(primary)) {
    const key = normalizedPairKey(doc.title);
    if (key && !onlineByKey.has(key)) onlineByKey.set(key, primary);
  }
}

if (!process.argv.includes("--catalog-only")) {
  const previousDetailRegistry = fs.existsSync(DETAIL_REGISTRY_PATH)
    ? JSON.parse(fs.readFileSync(DETAIL_REGISTRY_PATH, "utf8"))
    : { entries: [] };
  const generatedDetailDocuments = documents.filter((doc) => !doc.canonicalLibraryUrl);
  for (const entry of previousDetailRegistry.entries || []) {
    if (entry.detailSlug && !generatedDetailDocuments.some((doc) => doc.detailSlug === entry.detailSlug)) {
      fs.rmSync(path.join(DETAIL_DIR, entry.detailSlug), { recursive: true, force: true });
    }
  }
  for (const doc of generatedDetailDocuments) {
    const directory = path.join(DETAIL_DIR, doc.detailSlug);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "index.html"), detailPage(doc, documents, onlineByKey).replace(/[ \t]+$/gm, ""));
  }
  fs.mkdirSync(path.dirname(DETAIL_REGISTRY_PATH), { recursive: true });
  fs.writeFileSync(DETAIL_REGISTRY_PATH, `${JSON.stringify({
    schemaVersion: "1.0.0",
    generatedAt: new Date().toISOString(),
    count: generatedDetailDocuments.length,
    entries: generatedDetailDocuments.map((doc) => ({
      id: doc.id,
      detailSlug: doc.detailSlug,
      title: doc.title,
      type: displayType(doc),
      status: doc.status,
      historicalNotice: doc.historicalNotice || "",
      successorUrl: doc.successorUrl || "",
      successorLabel: doc.successorLabel || "",
      source: doc.source,
      detailUrl: `/bibliothek/eintraege/${doc.detailSlug}/`,
      primaryUrl: doc.urls?.primary || ""
    }))
  }, null, 2)}\n`);
}

const latestJournalCards = journalArticles.slice(0, 2).map(journalCard).join("\n");
const pathCards = registry.readingPaths.map((item) => `
  <article class="document-reading-path">
    <h3>${esc(item.title)}</h3>
    <p>${esc(item.summary)}</p>
    <ol>${item.links.map(([label, href]) => `<li><a href="${esc(siteHref(href))}">${esc(label)}</a></li>`).join("")}</ol>
  </article>`).join("\n");
const allCards = documents.map(card).join("\n");
// Use the original landing pages for frequent searches while retaining dated entries.
const preferredCatalogEntries = new Map([
  ["dokumente/wp-wohnungsmarkt/", ["Working-Paper Wohnungsmarkt", "/bibliothek/wp-wohnungsmarkt/", "Mieten Wohnungsmarkt Wohnen"]],
  ["wirkungsfelder/gesundheit-pflege/dossier/", ["Gesamtdossier Gesundheit & Pflege", "/wirkungsfelder/gesundheit-pflege/dossier/", "Gesundheit Pflege"]],
  ["wirkungsfelder/arbeit-einkommen/wirkungseinkommen/dossier/", ["Dossier Wirkungseinkommen", "/wirkungsfelder/arbeit-einkommen/wirkungseinkommen/dossier/", "Arbeit Einkommen Grunddividende"]],
]);
const catalog = documents.map((doc) => {
  const preferred = preferredCatalogEntries.get(doc.urls?.primary);
  const onlinePublication = EXPLICIT_ONLINE_URLS.get(doc.urls?.sourcePath);
  const official = curatedByUrl.get(onlinePublication);
  const keywords = [...new Set([...(doc.topics || []), ...(official?.topics || []),
    ...(doc.relatedImpactFields || []), ...(doc.relatedMethods || []), preferred?.[2]])].filter(Boolean).join(" ");
  return [preferred?.[0] || official?.title || doc.title,
    preferred?.[1] || siteHref(doc.canonicalLibraryUrl || onlinePublication || `bibliothek/eintraege/${doc.detailSlug}/`, "/"),
    displayType(doc), doc.status, doc.dateOrStand || "", keywords];
});
for (const group of books.groups) {
  for (const book of group.books) {
    const edition = [book.paperback && "Taschenbuch", book.hardcover && "Gebunden", book.kindle && "Kindle"].filter(Boolean).join(" · ");
    catalog.push([book.title + " · " + book.subtitle, `https://www.amazon.de/dp/${book.paperback || book.hardcover || book.kindle}`,
      "Buch", "veröffentlicht", edition, group.heading]);
  }
}
catalog.push([satireBook.title, satireBook.path, "Buch", "veröffentlicht", satireBook.version, satireBook.genre]);
fs.writeFileSync(CATALOG_PATH, `[\n${catalog.map((entry) => JSON.stringify(entry)).join(",\n")}\n]\n`);

const html = `<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Bibliothek | Publikationen der Wirkungsökonomie</title>
    <meta name="description" content="Bücher, Dossiers, Arbeitspapiere und weitere Veröffentlichungen der Wirkungsökonomie nach Titel, Thema und Fassungsstand finden.">
    <meta name="search_title" content="Bibliothek | Publikationen der Wirkungsökonomie">
    <meta name="search_description" content="Bücher, Dossiers, Arbeitspapiere und weitere Veröffentlichungen der Wirkungsökonomie nach Titel, Thema und Fassungsstand finden.">
    <meta name="search_section" content="Bibliothek">
    <meta name="search_type" content="Dokument">
    <link rel="stylesheet" href="../assets/css/style.css?v=20260612-mobile-table-fix">
  </head>
  <body>
    ${renderSiteHeader('../', 'de')}
    <main data-pagefind-body>
      <section class="hero compact-hero document-library-hero">
        <h1>Bibliothek der Wirkungsökonomie</h1>
        <p class="hero-subtitle">Bücher, Dossiers und Arbeitspapiere. Suche nach einem Titel oder Thema oder steige direkt in ein Wirkungsfeld ein.</p>
        <div class="section-actions">
          <a class="btn btn-primary" href="#vollregister">Katalog durchsuchen</a>
          <a class="btn btn-secondary" href="../w/natalie-weber/publikationen/">Publikationen von Natalie Weber</a>
        </div>
      </section>
      <section class="section document-library-section" id="vollregister" data-library-catalog="../assets/data/library-catalog.json">
        <h2>Publikationen finden</h2>
        <p>${formatCount(catalog.length)} Katalogeinträge einschließlich Onlinefassungen, Ausgaben und Archivständen.</p>
        <form class="document-filter-grid full-library-controls" data-library-catalog-form hidden>
          <label for="library-query">Titel oder Thema<input id="library-query" type="search" name="q" placeholder="z. B. Wirkungseinkommen"></label>
          <label for="library-type">Dokumentart<select id="library-type" name="typ"><option value="">Alle</option><option value="Arbeitspapiere-und-Konzepte">Arbeitspapiere &amp; Konzepte</option>${optionList(typeValues)}</select></label>
          <label for="library-status">Fassungsstand<select id="library-status" name="stand"><option value="">Alle</option>${optionList(statusValues)}</select></label>
          <button type="submit" class="btn btn-primary">Suchen</button>
        </form>
        <nav class="section-actions" aria-label="Direkte Katalogsuche">
          <a class="chip" href="?typ=Buch#vollregister">Bücher</a>
          <a class="chip" href="?typ=Dossier#vollregister">Dossiers</a>
          <a class="chip" href="?typ=Arbeitspapiere-und-Konzepte#vollregister">Arbeitspapiere &amp; Konzepte</a>
          <a class="chip" href="?q=Wirkungseinkommen#vollregister">Wirkungseinkommen</a>
          <a class="chip" href="?q=Wirkungssteuer#vollregister">Wirkungssteuer</a>
          <a class="chip" href="?q=Mieten#vollregister">Mieten</a>
          <a class="chip" href="?q=Gesundheit#vollregister">Gesundheit</a>
          <a class="chip" href="?q=Sexarbeit#vollregister">Sexarbeit</a>
        </nav>
        <p class="library-result-count" data-library-catalog-status role="status"></p>
        <ol class="library-catalog-results" data-library-catalog-results></ol>
        <button type="button" class="btn btn-secondary" data-library-catalog-more hidden>Weitere Treffer zeigen</button>
        <p><a class="text-link" href="#public-directory-title">Im vollständigen Seitenverzeichnis blättern</a></p>
      </section>
      <section class="section section-muted">
        <h2>Nach Themen einsteigen</h2>
        <nav class="section-actions" aria-label="Wirkungsfelder und Quellen">
          <a class="chip" href="../wirkungsfelder/arbeit-einkommen/">Arbeit &amp; Einkommen</a>
          <a class="chip" href="../wirkungsfelder/arbeit-einkommen/dossiers/">Einzeldossiers zu Arbeit &amp; Einkommen</a>
          <a class="chip" href="../wirkungsfelder/">Alle Wirkungsfelder</a>
          <a class="chip" href="../fachbibliothek/">Fachbibliothek</a>
          <a class="chip" href="../begriffe/">Glossar</a>
          <a class="chip" href="../quellenarchiv/">Quellenarchiv</a>
        </nav>
      </section>
      <section class="section section-muted" id="journal">
        <div class="section-header">
          <p class="hero-kicker">Journal</p>
          <h2>Aktuelle Einordnungen aus dem Journal</h2>
          <p>Das Journal gehört zur Bibliothek: Es ordnet neue Texte, Debatten und Veröffentlichungen ein und macht sichtbar, was zuletzt hinzugekommen ist.</p>
        </div>
        <div class="journal-library-grid">${latestJournalCards}</div>
        <div class="section-actions">
          <a class="btn btn-primary" href="../blog.html">Alle Journalartikel öffnen</a>
          <a class="btn btn-secondary" href="../updates/">RSS &amp; Updates</a>
        </div>
      </section>
      <p class="section" id="politische-satire"><a class="text-link" href="../w/natalie-weber/publikationen/#weitere-buecher">Weitere Bücher von Natalie Weber</a></p>
      <details class="section section-muted">
        <summary>Lesepfade durch die Bibliothek</summary>
        <div class="document-reading-path-grid">${pathCards}</div>
      </details>
      <div hidden data-search-exclude>${allCards}</div>
    </main>
    <script src="../assets/js/main.js?v=20260612-mobile-table-fix"></script>
    <script type="module" src="../assets/js/library-catalog.js?v=20270101"></script>
  </body>
</html>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html.replace(/[ \t]+$/gm, ""));
console.log(`Full knowledge library written: ${documents.length} entries -> bibliothek/index.html`);
