import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { renderSiteFooter, renderSiteHeader } from '../lib/site-shell.mjs';

const root = new URL('../../', import.meta.url);
const book = JSON.parse(fs.readFileSync(new URL('content/publications/mehr-faschismus-wagen.json', root), 'utf8'));
const site = 'https://wirkungsoekonomie.de';
const url = site + book.path;
const title = `${book.title} | ${book.genre} von ${book.author}`;
const cover = '/assets/img/publications/mehr-faschismus-wagen-cover.webp';
const socialCover = '/assets/img/publications/mehr-faschismus-wagen-vorschau.jpg';
const coverAlt = 'Buchcover der politischen Satire „Mehr Faschismus wagen“ von Natalie Weber mit einer KI-Illustration von Friedrich Merz.';
const socialCoverAlt = 'Mehr Faschismus wagen. Politische Satire von Natalie Weber. Daneben das Buchcover mit einer KI-Illustration von Friedrich Merz.';
const authorUrl = '/w/natalie-weber/';
const publicationsUrl = authorUrl + 'publikationen/';
const pdf = fs.readFileSync(new URL(book.pdfSource, root));
if (pdf.length !== book.pdfBytes || createHash('sha256').update(pdf).digest('hex') !== book.pdfSha256) {
  throw new Error('Das PDF stimmt nicht mit der freigegebenen Leseausgabe überein.');
}
const readingPath = book.path + 'lesen/';

const esc = value => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

const editionSize = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(book.pdfBytes / 1e6);
const textDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(book.textDate));
const bookData = {
  '@context': 'https://schema.org',
  '@type': 'Book',
  name: book.title,
  alternativeHeadline: book.subtitle,
  description: book.description,
  author: { '@type': 'Person', name: book.author, url: site + authorUrl },
  genre: book.genre,
  inLanguage: 'de',
  numberOfPages: book.pages,
  bookEdition: book.version,
  image: site + cover,
  url,
};

const actions = `<div class="book-actions">
  <a class="btn btn-primary" href="${esc(book.pdfInline)}">PDF öffnen</a>
  <a class="btn btn-secondary" href="${esc(book.pdfDownload)}">PDF herunterladen</a>
</div>`;

const contents = book.parts.map(part => `        <article class="card">
          <h3 class="card-title">${esc(part.title)}</h3>
          <p class="card-kicker">${esc(part.chapters)}</p>
          <p class="card-text">${esc(part.summary)}</p>
        </article>`).join('\n');

const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(book.description)}">
  <link rel="canonical" href="${url}">
  <link rel="icon" type="image/svg+xml" href="/assets/img/brand/favicon.svg">
  <link rel="stylesheet" href="/assets/css/style.css">
  <link rel="stylesheet" href="/assets/css/satire-book.css?v=3">
  <meta name="search_title" content="${esc(title)}">
  <meta name="search_section" content="Bibliothek">
  <meta name="search_type" content="${esc(book.genre)}">
  <meta property="og:type" content="book">
  <meta property="og:locale" content="de_DE">
  <meta property="og:site_name" content="Wirkungsökonomie">
  <meta property="og:title" content="${esc(`${book.genre} von ${book.author} | ${book.title}`)}">
  <meta property="og:description" content="${esc(book.description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${site + socialCover}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(socialCoverAlt)}">
  <meta property="book:author" content="${site + authorUrl}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(bookData).replaceAll('<', '\\u003c')}</script>
</head>
<body>
  ${renderSiteHeader('../', 'de')}
  <main class="satire-book" data-pagefind-body>
    <section class="hero satire-hero" aria-labelledby="book-title">
      <div class="satire-hero-content">
        <nav class="breadcrumb" aria-label="Brotkrumennavigation">
          <a href="/">Start</a> / <a href="${publicationsUrl}">Publikationen von Natalie Weber</a>
        </nav>
        <div class="book-hero-grid">
          <div class="book-copy">
            <p class="book-byline"><strong class="book-genre">${esc(book.genre)}</strong><span>von ${esc(book.author)}</span></p>
            <h1 class="hero-title" id="book-title">${esc(book.title)}</h1>
            <p class="book-subtitle">${esc(book.subtitle)}</p>
            <p>Das Buch, das Friedrich Merz hätte schreiben können.</p>
            <p>${esc(book.description)}</p>
            <p class="book-note"><strong>Friedrich Merz ist Gegenstand der Satire.</strong> Das Buch kennzeichnet die fiktiven Szenen und führt die Analyse dokumentierter Vorgänge in eigenen Abschnitten.</p>
            ${actions}
            <p class="book-download-help">Auf dem iPhone zum Speichern in Safari öffnen und im Teilen-Menü „In Dateien sichern“ wählen.</p>
            <p class="book-edition">${book.pages} Seiten · PDF · ${editionSize} MB · Version ${book.version} · Textstand <time datetime="${book.textDate}">${textDate}</time></p>
          </div>
          <figure class="book-cover">
            <img src="${cover}" alt="${esc(coverAlt)}" width="1200" height="1800" fetchpriority="high">
            <figcaption>KI-generierte satirische Illustration</figcaption>
          </figure>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="anlass">
      <div class="section-header">
        <h2 id="anlass">Wann beginnt demokratischer Rückbau?</h2>
        <p>Friedrich Merz veröffentlichte 2008 <a href="https://katalog.bibliothek.kit.edu/bib/318943">„Mehr Kapitalismus wagen“</a>. Die Umkehrung dieses Titels ist der Ausgangspunkt der Satire.</p>
        <p>Wer ist betroffen, wenn Kontrolle oder Schutz schwächer werden? Was geschieht, wenn sich Risiken überlagern? Das Buch untersucht mögliche Folgen politischer Entscheidungen und fragt, wie demokratische Korrekturmöglichkeiten erhalten bleiben.</p>
      </div>
    </section>

    <section class="section section-muted" aria-labelledby="buchteile">
      <div class="section-header"><h2 id="buchteile">Vier Buchteile</h2></div>
      <div class="card-grid two">
${contents}
      </div>
    </section>

    <section class="section" aria-labelledby="einordnung">
      <div class="section-header">
        <h2 id="einordnung">Satire und belegte politische Vorgänge</h2>
        <p>In den fiktiven Szenen werden politische Mechanismen zugespitzt. Die analytischen Abschnitte unterscheiden dokumentierte Vorgänge, politische Bewertungen und mögliche Folgen. Historische Vergleiche dienen der Einordnung einzelner Mechanismen.</p>
        <p>Auf die 16 Kapitel folgen eine historische und politikwissenschaftliche Einordnung, das Nachwort und das Quellenverzeichnis. Die Leseausgabe enthält ${book.footnotes} Fußnoten. Der Recherchestichtag ist der <time datetime="${book.textDate}">${textDate}</time>.</p>
      </div>
    </section>

    <section class="section section-muted" aria-labelledby="autorin">
      <div class="section-header">
        <h2 id="autorin">Über die Autorin</h2>
        <p>Natalie Weber ist Diplom-Physikerin, Begründerin der Wirkungsökonomie und Gründerin des Wirkungsinstituts.</p>
        <p><a href="${authorUrl}">Profil von Natalie Weber</a> · <a href="${publicationsUrl}">Publikationsübersicht</a></p>
      </div>
    </section>

    <section class="section" aria-labelledby="lesen">
      <div class="section-header">
        <h2 id="lesen">Das eBook lesen</h2>
        <p>Die vollständige Leseausgabe steht kostenlos zur Verfügung.</p>
        ${actions}
      </div>
    </section>
  </main>
  ${renderSiteFooter('../')}
</body>
</html>
`;

const directory = new URL(`.${book.path}`, root);
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(new URL('index.html', directory), html);
const readerDirectory = new URL('lesen/', directory);
fs.mkdirSync(readerDirectory, { recursive: true });
fs.writeFileSync(new URL('index.html', readerDirectory), `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${esc(book.title)} im Browser lesen | ${esc(book.genre)} von ${esc(book.author)}</title>
  <link rel="stylesheet" href="/assets/css/style.css">
</head>
<body>
  ${renderSiteHeader('../../', 'de')}
  <main>
    <section class="section" aria-labelledby="reader-title">
      <div class="section-header">
        <p class="hero-kicker">${esc(book.genre)} von ${esc(book.author)}</p>
        <h1 id="reader-title">${esc(book.title)}</h1>
        <p>Öffne die PDF zur Ansicht. Zum Speichern auf dem iPhone öffne sie in Safari und wähle im Teilen-Menü „In Dateien sichern“.</p>
        <div class="section-actions">
          <a class="btn btn-primary" href="${esc(book.pdfInline)}">PDF öffnen</a>
          <a class="btn btn-secondary" href="${esc(book.pdfDownload)}">PDF herunterladen</a>
          <a class="text-link" href="${book.path}">Zur Buchseite</a>
        </div>
      </div>
    </section>
  </main>
  ${renderSiteFooter('../../')}
</body>
</html>
`);
console.log(`Built ${book.path} and ${readingPath}.`);
