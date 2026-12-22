import fs from "node:fs";
import path from "node:path";

export const dialogTitle = "Der neue Kompass – Im Dialog";
export const dialogPath = "/podcast/im-dialog/";
export const feedPath = "/feeds/podcast-im-dialog.xml";
export const site = "https://wirkungsoekonomie.de";
export const coverAlt = "Natalie Weber mit Studiomikrofon und Kopfhörern – Der neue Kompass – Im Dialog, ein Podcast der Wirkungsökonomie.";
export const webCover = "/assets/img/podcast/Der_neue_Kompass_Im_Dialog_Cover_Website.webp";
export const rssCover = "/assets/img/podcast/Der_neue_Kompass_Im_Dialog_Cover_Spotify.jpg";
export const publisher = "Wirkungsinstitut";
export const seriesDescription = "Natalie Weber, Diplom-Physikerin und Begründerin der Wirkungsökonomie, im Gespräch mit einem anonymen Gesprächspartner aus dem Wirkungsinstitut. Themen sind Wirtschaft, Wohlstand, Gesellschaft, Staat, Demokratie, Umwelt und Wirkungsökonomie.";
export const catalogPath = "content/podcast/im-dialog.json";
const audioBase = "https://130.162.217.58.sslip.io/media/podcast-im-dialog/";
const episodePattern = /^S(0[1-9]|[1-9][0-9])E(0[1-9]|[1-9][0-9])$/;
export const previewHead = `<meta name="robots" content="noindex,nofollow">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'none'; connect-src 'none'">`;
const excludedNote = /redaktionell gestalteter dialog mit digital erzeugten stimmen|anonyme männerstimme werden mit ihrer freigabe verwendet/i;

const text = (value) => typeof value === "string" && /\S/u.test(value) &&
  !excludedNote.test(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(value);

function requireField(condition, field) {
  if (!condition) throw new Error(`Dialog-Podcast: ${field} fehlt oder ist ungültig.`);
}

export function episodeIdentity(id) {
  const match = typeof id === "string" && id.match(episodePattern);
  requireField(match, "Staffel-/Folgenkennung");
  const url = site + dialogPath + id.toLowerCase() + "/";
  const filename = `Der_neue_Kompass_Im_Dialog_${id}.mp3`;
  return { season: Number(match[1]), number: Number(match[2]), url, filename,
    audio: `${audioBase}${filename}` };
}

function sourceUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !/\s/.test(value) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function spotifyUrl(value, type) {
  return typeof value === "string" && new RegExp(`^https://open\\.spotify\\.com/${type}/[a-zA-Z0-9]{22}$`).test(value);
}

export function validateEpisode(episode) {
  const identity = episodeIdentity(episode.id);
  for (const key of ["seasonTitle", "title", "subtitle", "description"]) {
    requireField(text(episode[key]), key);
  }
  requireField(episode.additionalNotes === undefined || text(episode.additionalNotes), "weitere Angaben");
  requireField(episode.disclosure === undefined || text(episode.disclosure), "Offenlegung");
  requireField(Number.isSafeInteger(episode.duration) && episode.duration > 0, "Laufzeit in Sekunden");
  requireField(Number.isSafeInteger(episode.bytes) && episode.bytes > 0 && episode.bytes < 2 ** 31, "Dateigröße");
  requireField(typeof episode.sha256 === "string" && /^[a-f0-9]{64}$/.test(episode.sha256), "SHA-256");
  requireField(typeof episode.explicit === "boolean", "Jugendschutzkennzeichnung");
  requireField(Array.isArray(episode.sources) && episode.sources.length > 0 &&
    episode.sources.every((source) => text(source?.label) && sourceUrl(source?.url)), "Quellen");
  requireField(!episode.spotifyUrl || spotifyUrl(episode.spotifyUrl, "episode"), "Spotify-Folgenlink");
  return { ...episode, ...identity };
}

export function loadDialog(root) {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, catalogPath), "utf8"));
  requireField(Array.isArray(catalog.episodes), "Folgenliste");
  const ids = new Set();
  const hashes = new Set();
  const seasons = new Map();
  const episodes = catalog.episodes.map((entry) => {
    const episode = validateEpisode(entry);
    requireField(!episode.previewOnly, "freigabefähige Episodendatei");
    requireField(!ids.has(episode.id), "eindeutige Folgenkennung");
    requireField(!hashes.has(episode.sha256), "eindeutige Veröffentlichungsdatei");
    requireField(!seasons.has(episode.season) || seasons.get(episode.season) === episode.seasonTitle, "einheitlicher Staffeltitel");
    requireField(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(episode.publishedAt) &&
      Number.isFinite(Date.parse(episode.publishedAt)) && Date.parse(episode.publishedAt) <= Date.now(), "tatsächlicher Veröffentlichungszeitpunkt");
    ids.add(episode.id);
    hashes.add(episode.sha256);
    seasons.set(episode.season, episode.seasonTitle);
    return episode;
  });
  if (episodes.length) {
    requireField(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(catalog.ownerEmail), "öffentliches Funktionspostfach");
    for (const cover of [webCover, rssCover]) {
      requireField(fs.statSync(path.join(root, cover), { throwIfNoEntry: false })?.isFile(), path.basename(cover));
    }
  }
  requireField(!catalog.spotifyUrl || spotifyUrl(catalog.spotifyUrl, "show"), "Spotify-Reihenlink");
  return { ...catalog, episodes: episodes.sort((a, b) => a.season - b.season || a.number - b.number) };
}

export function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function durationLabel(seconds) {
  const values = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  if (!values[0]) values.shift();
  return values.map((value, index) => index ? String(value).padStart(2, "0") : value).join(":");
}

export function renderFeed({ ownerEmail, episodes }, candidate) {
  // Keep the description intact. Content-encoded adds the separately supplied subtitle and sources.
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${esc(dialogTitle)}</title>
    <link>${site + dialogPath}</link>
    <atom:link href="${site + feedPath}" rel="self" type="application/rss+xml" />
    <description>${esc(seriesDescription)}</description>
    <language>de</language>
    <itunes:author>${publisher}</itunes:author>
    ${ownerEmail ? `<itunes:owner><itunes:name>${publisher}</itunes:name><itunes:email>${esc(ownerEmail)}</itunes:email></itunes:owner>` : ""}
    <itunes:explicit>${episodes.some((episode) => episode.explicit)}</itunes:explicit>
    <itunes:type>episodic</itunes:type>
    <itunes:image href="${site + rssCover}" />
    <image><url>${site + rssCover}</url><title>${esc(dialogTitle)}</title><link>${site + dialogPath}</link></image>
    <itunes:category text="Business" />
    <itunes:category text="Society &amp; Culture" />
${[...episodes].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).concat(candidate || []).map((episode) => `    <item>
      <title>${esc(episode.title)}</title>
      <link>${episode.url}</link>
      <guid isPermaLink="true">${episode.url}</guid>
      <description>${esc(episodeDescription(episode))}</description>
      <content:encoded>${esc(`${disclosureHtml(episode)}<p>${esc(episode.subtitle)}</p>${paragraphs(episode.description)}${sourcesList(episode.sources)}${episode.additionalNotes ? paragraphs(episode.additionalNotes) : ""}`)}</content:encoded>
      ${episode.publishedAt ? `<pubDate>${new Date(episode.publishedAt).toUTCString()}</pubDate>` : ''}
      <enclosure url="${episode.audio}" length="${episode.bytes}" type="audio/mpeg" />
      <itunes:subtitle>${esc(episode.subtitle)}</itunes:subtitle>
      <itunes:duration>${episode.duration}</itunes:duration>
      <itunes:season>${episode.season}</itunes:season>
      <itunes:episode>${episode.number}</itunes:episode>
      <itunes:episodeType>full</itunes:episodeType>
      <itunes:explicit>${episode.explicit}</itunes:explicit>
    </item>`).join("\n")}
  </channel>
</rss>
`;
}

function cover(available) {
  if (!available) return '<p>Website-Cover ausstehend</p>';
  return `<figure class="hero-system-visual article-visual podcast-cover-visual">
    <img src="${webCover}" alt="${esc(coverAlt)}" width="1254" height="1254" decoding="async">
  </figure>`;
}

export function seriesChoice(hasCover) {
  return `<section class="section" aria-labelledby="podcast-reihen">
    <div class="section-header"><h2 id="podcast-reihen">Podcast-Reihen</h2></div>
    <div class="card-grid two">
      <article class="card">
        <h3 class="card-title">Der neue Kompass</h3>
        <a class="text-link" href="#folgen-der-neue-kompass">Zu den Folgen</a>
      </article>
      <article class="card">
        ${hasCover ? `<a href="${dialogPath}"><img src="${webCover}" alt="${esc(coverAlt)}" width="1254" height="1254" loading="lazy" decoding="async" style="width: 9rem; height: auto; border-radius: .75rem"></a>` : ""}
        <h3 class="card-title">${dialogTitle}</h3>
        <a class="text-link" href="${dialogPath}">Zur Dialog-Reihe</a>
      </article>
    </div>
  </section>`;
}

export const seriesSchema = {
  "@type": "PodcastSeries", "@id": site + dialogPath, url: site + dialogPath,
  name: dialogTitle, description: seriesDescription, image: site + webCover,
  webFeed: site + feedPath, inLanguage: "de",
  publisher: { "@type": "Organization", name: publisher },
};

export function withoutPreviewScripts(html) {
  return html.replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/g, "");
}

function page({ title, description, url, base, content, structuredData, layoutParts, preview }) {
  const { header, footer } = layoutParts(base);
  const schema = JSON.stringify({ "@context": "https://schema.org", ...structuredData }).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="search_title" content="${esc(title)}">
  <meta name="search_description" content="${esc(description)}">
  <meta name="search_section" content="Podcast">
  <meta name="search_type" content="Podcast">
  ${preview ? previewHead : `<link rel="canonical" href="${url}">`}
  <link rel="alternate" type="application/rss+xml" title="${esc(dialogTitle)}" href="${feedPath}">
  <link rel="icon" href="/assets/img/brand/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/css/style.css">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${site + webCover}">
  <meta property="og:image:alt" content="${esc(coverAlt)}">
  <meta property="og:image:width" content="1254">
  <meta property="og:image:height" content="1254">
  <meta name="twitter:card" content="summary">
  <script type="application/ld+json">${schema}</script>
</head>
<body>
  ${preview ? withoutPreviewScripts(header) : header}
  <main id="inhalt" data-pagefind-body>${content}</main>
  ${preview ? withoutPreviewScripts(footer) : footer}
  ${preview ? "" : '<script src="/assets/js/main.js"></script>'}
</body>
</html>
`;
}

const breadcrumb = (tail) => `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Start</a> / <a href="/podcast/">Podcast</a> / ${tail}</nav>`;
const plainDescription = (description) => description.replace(/\*\*([^*\n]+)\*\*/g, "$1");
const episodeDescription = ({ description, disclosure }) =>
  [disclosure, description && plainDescription(description)].filter(Boolean).join("\n\n");
const disclosureHtml = ({ disclosure }) => disclosure ? `<p><strong>${esc(disclosure)}</strong></p>` : "";
const inline = (part) => esc(part).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
const paragraphs = (description) => description.split(/\r?\n\s*\r?\n/).map((part) => {
  const lines = part.split("\n");
  const bulletStart = lines.findIndex((line) => line.startsWith("- "));
  if (bulletStart < 0 || !lines.slice(bulletStart).every((line) => line.startsWith("- "))) {
    return `<p>${inline(part).replaceAll("\n", "<br>")}</p>`;
  }
  const lead = lines.slice(0, bulletStart).map(inline).join("<br>");
  const bullets = lines.slice(bulletStart).map((line) => `<li>${inline(line.slice(2))}</li>`);
  return `${lead ? `<p>${lead}</p>` : ""}<ul>${bullets.join("")}</ul>`;
}).join("\n");
const sourcesList = (sources) => `<ul>${sources.map(({ label, url }) => `<li><a href="${esc(url)}">${esc(label)}</a></li>`).join("")}</ul>`;

function seriesPage(catalog, layoutParts, preview, hasCover) {
  const seasons = Map.groupBy(catalog.episodes, (episode) => episode.season);
  const list = [...seasons].map(([season, episodes]) => `<section class="section">
    <div class="section-header"><p class="hero-kicker">Staffel ${season}</p><h2>${esc(episodes[0].seasonTitle)}</h2></div>
    <div class="card-grid two">${episodes.map((episode) => `<article class="card">
      <p class="card-kicker">Folge ${episode.number} · ${durationLabel(episode.duration)}</p>
      <h3 class="card-title"><a href="${dialogPath + episode.id.toLowerCase()}/">${esc(episode.title)}</a></h3>
      <p class="card-text">${esc(episode.subtitle)}</p>
    </article>`).join("")}</div>
  </section>`).join("\n");
  return page({ title: dialogTitle, description: seriesDescription, url: site + dialogPath,
    base: "../../", layoutParts, preview, structuredData: seriesSchema, content: `
    <section class="hero">
      <div class="hero-copy">
        ${breadcrumb(esc(dialogTitle))}
        <p class="hero-kicker">Podcast · ${publisher}</p>
        <h1 class="hero-title">${dialogTitle}</h1>
        <p class="hero-subtitle">${esc(seriesDescription)}</p>
        <div class="hero-actions">
          <a class="btn btn-secondary" href="${feedPath}">RSS-Feed öffnen</a>
          ${catalog.spotifyUrl ? `<a class="btn btn-secondary" href="${esc(catalog.spotifyUrl)}">Auf Spotify öffnen</a>` : ""}
        </div>
      </div>
      ${cover(hasCover)}
    </section>
    ${preview ? '<section class="section"><p>Lokale Freigabevorschau</p></section>' : ""}
    ${list}` });
}

function episodePage(episode, layoutParts, preview, hasCover, localAudio) {
  const date = episode.publishedAt && new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeZone: "Europe/Berlin" }).format(new Date(episode.publishedAt));
  const audio = localAudio ? `/audio/${episode.filename}` : episode.audio;
  return page({ title: episode.title, description: episodeDescription(episode), url: episode.url,
    base: "../../../", layoutParts, preview, structuredData: {
      "@type": "PodcastEpisode", name: episode.title, alternativeHeadline: episode.subtitle, url: episode.url,
      description: episodeDescription(episode), image: site + webCover, datePublished: episode.publishedAt,
      episodeNumber: episode.number, partOfSeason: { "@type": "PodcastSeason", seasonNumber: episode.season, name: episode.seasonTitle },
      partOfSeries: seriesSchema, duration: episode.duration && `PT${episode.duration}S`,
      associatedMedia: episode.duration && { "@type": "MediaObject", contentUrl: episode.audio, encodingFormat: "audio/mpeg" },
    }, content: `
    <section class="hero">
      <div class="hero-copy">
        ${breadcrumb(`<a href="${dialogPath}">${dialogTitle}</a> / ${episode.id}`)}
        <p class="hero-kicker">Staffel ${episode.season} · ${esc(episode.seasonTitle)} · Folge ${episode.number}</p>
        <h1 class="hero-title">${esc(episode.title)}</h1>
        <p class="hero-subtitle">${esc(episode.subtitle)}</p>
        ${episode.duration ? `<p>${durationLabel(episode.duration)} Min.${date ? ` · <time datetime="${esc(episode.publishedAt)}">${date}</time>` : ""}</p>` : ""}
        ${disclosureHtml(episode)}
        ${episode.duration ? `<audio controls preload="metadata" style="width:100%" aria-label="Folge anhören" src="${esc(audio)}"></audio>` : ""}
        ${episode.spotifyUrl ? `<div class="hero-actions"><a class="btn btn-secondary" href="${esc(episode.spotifyUrl)}">Folge auf Spotify</a></div>` : ""}
        ${preview && !episode.duration ? "<p>Lokale Layoutvorschau. Die geprüfte Produktionsfassung steht aus.</p>" : ""}
      </div>
      ${cover(hasCover)}
    </section>
    ${episode.description ? `<section class="section"><h2>Über die Folge</h2>${paragraphs(episode.description)}</section>` : ""}
    ${episode.sources ? `<section class="section"><h2>Quellen</h2>${sourcesList(episode.sources)}
      ${episode.additionalNotes ? paragraphs(episode.additionalNotes) : ""}</section>` : ""}` });
}

export function writeDialog(output, catalog, layoutParts, { preview = false, candidate, hasCover = true } = {}) {
  if (!preview) {
    const expected = new Set(catalog.episodes.map(({ id }) => id.toLowerCase()));
    const seriesDir = path.join(output, dialogPath);
    const existing = fs.existsSync(seriesDir) ? fs.readdirSync(seriesDir, { withFileTypes: true }) : [];
    if (!catalog.episodes.length) {
      requireField(!existing.length && !fs.existsSync(path.join(output, feedPath)), "leerer Ausgabepfad vor Erstveröffentlichung");
      return;
    }
    requireField(existing.every((entry) => !entry.isDirectory() || expected.has(entry.name)), "Übereinstimmung von Katalog und veröffentlichten Folgenseiten");
  }
  const write = (route, contents) => {
    const file = path.join(output, route);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents.replace(/^[ \t]+$/gm, ""));
  };
  const seriesCatalog = preview && candidate?.duration
    ? { ...catalog, episodes: [...catalog.episodes, candidate] }
    : catalog;
  write(`${dialogPath}index.html`, seriesPage(seriesCatalog, layoutParts, preview, hasCover));
  write(feedPath, renderFeed(catalog, preview && candidate?.duration ? candidate : undefined));
  for (const episode of [...catalog.episodes, ...(candidate ? [candidate] : [])]) {
    write(`${dialogPath}${episode.id.toLowerCase()}/index.html`, episodePage(episode, layoutParts, preview, hasCover, episode === candidate));
  }
}
