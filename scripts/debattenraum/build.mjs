import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const content = 'content/debattenraum';
const root = 'debattenraum';
const base = '/debattenraum/';
const assets = base + 'assets/';
const site = 'https://wirkungsoekonomie.de';
const description = 'Drei Igel für faire politische Lives. Wer darf teilnehmen? Was wird diskutiert? Welche Regeln gelten?';
const read = (file) => readFileSync(join(content, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const research = readJson('forschung.json');
const praxis = readJson('praxis.json');
const areas = praxis.schutzbereiche;
const kompass = readJson('kompass.json');
const web = new Map(read('webtexte.md').split(/^## /m).slice(1).map((part) => {
  const end = part.indexOf('\n');
  return [part.slice(0, end), part.slice(end).trim()];
}));
const charter = read('charta.txt');
const charterHash = createHash('sha256').update(charter).digest('hex');
const inline = (value) => escape(value).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

function prose(markdown) {
  return markdown.split(/\n\s*\n/).map((block) => {
    if (!block.trim() || /^# /.test(block)) return '';
    if (block.startsWith('### ')) {
      const [heading, ...body] = block.slice(4).split('\n');
      return '<h3>' + inline(heading) + '</h3>' + (body.length ? prose(body.join('\n')) : '');
    }
    if (block.startsWith('- ')) return '<ul class="plain-list">' + block.split('\n').map((line) => '<li>' + inline(line.slice(2)) + '</li>').join('') + '</ul>';
    return '<p>' + inline(block) + '</p>';
  }).join('\n');
}

function link(url, label, style = 'text-link') {
  return '<a class="' + style + '" href="' + escape(url) + '">' + escape(label) + '<span aria-hidden="true"> ↗</span></a>';
}

function section(id, title, body, variant = '') {
  return '<section id="' + id + '" class="section ' + variant + '"><div class="wrap"><h2>' + inline(title) + '</h2>' + body + '</div></section>';
}

function cardList(items, ordered = false) {
  const tag = ordered ? 'ol' : 'ul';
  return '<' + tag + ' class="card-list">' + items.map(([name, text]) => '<li><strong>' + inline(name) + '</strong> ' + inline(text) + '</li>').join('') + '</' + tag + '>';
}

function download(name, label) {
  return '<a class="download" href="' + assets + name + '" download>' + escape(label) + ' <span aria-hidden="true">↓</span></a>';
}

const logo = '<img src="' + assets + 'igel-pop-trio.svg" width="96" height="32" alt="">';
const header = '<header class="masthead"><div class="wrap masthead-inner"><a class="brand" href="' + base + '">' + logo + '<span>Bündnis für demokratische<br><strong>Debattenräume</strong></span></a><nav aria-label="Debattenraum"><a href="' + base + '#regeln">Die drei Igel</a><a href="' + base + 'hosts/">Host-Kit</a><a class="nav-cta" href="' + base + 'mitmachen/">Mitmachen</a></nav></div></header>';
const footer = '<footer class="debate-footer"><div class="wrap"><div><a class="brand" href="' + base + '">' + logo + '<span>Bündnis für demokratische<br><strong>Debattenräume</strong></span></a><p>Eine Initiative der <a href="/">Wirkungsökonomie</a>.</p></div><nav aria-label="Weiterführende Links"><a href="' + base + 'wissen/">Forschung und Quellen</a><a href="' + base + 'kontakt/">Kontakt und Korrekturen</a><a href="' + base + 'datenschutz/">Datenschutz</a><a href="' + base + 'nutzungsbedingungen/">Nutzungsbedingungen</a><a href="/impressum/">Impressum</a></nav></div></footer>';
const template = readFileSync('templates/debattenraum.html', 'utf8');
const cssVersion = createHash('sha256').update(readFileSync(join(root, 'assets/debattenraum.css'))).digest('hex').slice(0, 12);
const sitemapUrls = [];
function page(path, title, summary, markup, indexable = true) {
  const file = join(root, path);
  const url = site + base + path;
  mkdirSync(file, { recursive: true });
  const html = template.replace(/{{([A-Z]+)}}/g, (_, key) => ({
    TITLE: escape(title), DESCRIPTION: escape(summary), CANONICAL: url,
    ROBOTS: indexable ? '<meta name="robots" content="index, follow">' : '<meta name="robots" content="noindex, nofollow">',
    HEADER: header, FOOTER: footer, CONTENT: markup, CSSVERSION: cssVersion
  })[key]);
  writeFileSync(join(file, 'index.html'), html);
  if (indexable) sitemapUrls.push(url);
}

function intro(title, text, label = 'Debattenräume') {
  return '<section class="subhero"><div class="wrap"><p class="eyebrow">' + escape(label) + '</p><h1>' + escape(title) + '</h1><p class="lead">' + escape(text) + '</p></div></section>';
}

const areaTitle = ({ label, topic }) => label + ' - ' + topic;
const hedgehog = (file, size) => '<img src="' + assets + escape(file) + '" width="' + size + '" height="' + size + '" alt="">';
const badge = ({ id }, size = 32) => hedgehog('igel-pop-' + id + '_rund.svg', size);
const areaList = (items) => '<ul class="area-list">' + items.map(([label, copy], i) => (
  '<li>' + badge(areas[i]) + '<div><strong>' + escape(label) + '</strong> ' + escape(copy) + '</div></li>'
)).join('') + '</ul>';
const quickRules = areas.map((area) => '<li class="area-' + area.id + '"><a href="#' + area.id + '">' + hedgehog(area.image, 132) +
  '<div><strong>' + escape(areaTitle(area)) + '</strong><span class="quick-claim">' + escape(area.claim) + '</span><span class="quick-detail">' + escape(area.preview) + '</span></div></a></li>').join('');
const [wallonia, welcome, walloniaResult] = web.get('Wallonien').split('\n\n');
const hero = `<section class="hero"><div class="wrap hero-grid">
  <div id="belgien">
    <h1>Drei Brandmauern.<br><em>Eine offene Debatte.</em></h1>
    <p>${inline(wallonia)}</p>
    <p>${inline(welcome)}</p>
  </div>
  <div class="hero-rules">
    <h2>Denk an die drei Igel!</h2><ul>${quickRules}</ul>
    <p class="hero-motto">Hart in der Sache. Respektvoll zum Menschen.</p>
  </div>
</div></section>`;
const electionContext = `<aside class="wallonia-result tint" aria-label="Regionalwahlen in Belgien 2024"><div class="wrap">
  <p>${inline(walloniaResult)} <a href="${base}wissen/#belgisches-modell">Walloniens Regeln und die Wahlergebnisse</a></p>
</div></aside>`;

const walls = areas.map((area, index) => '<article id="' + area.id + '" class="wall wall-' + index + '"><h3 class="area-heading">' + badge(area) + escape(areaTitle(area)) + '</h3><div class="wall-claim"><p>' + escape(area.claim) + '</p></div><p>' + escape(area.rule) + '</p><p><strong>Warum?</strong> ' + escape(area.why) + '</p>' + link(base + 'wissen/#schutz-' + area.id, 'Mehr zu ' + area.topic) + '</article>').join('');
const boundaries = areas.map((area, index) => '<article class="wall wall-' + index + '"><h3 class="area-heading">' + badge(area) + escape(areaTitle(area)) + '</h3><ul class="boundary-list">' + area.boundaries.map(([example, action]) => '<li>' + escape(example) + ' <strong>' + escape(action) + '</strong></li>').join('') + '</ul></article>').join('');
const faqs = web.get('FAQ').split('\n\n').map((item) => {
  const [q, a] = item.slice(2).split('** ');
  return '<details><summary>' + inline(q) + '</summary><p>' + inline(a) + (q.includes('Vorfall') ? ' ' + link(base + 'kontakt/#beschwerden', 'Kontakt und Korrekturen') : '') + '</p></details>';
}).join('');
const compassHtml = areas.map((area, index) => '<section class="compass-group wall-' + index + '"><h3 class="area-heading">' + badge(area) + escape(areaTitle(area)) + '</h3><div class="compass">' + kompass.situations.filter(({ bereich }) => bereich === area.id).map(({ id, title, action, guidance, example }) => (
  '<details><summary>' + escape(title) + '</summary><div class="compass-answer" id="kompass-' + escape(id) + '"><strong>' + escape(action) + '</strong><p>' + escape(guidance) + '</p><blockquote>„' + escape(example) + '“</blockquote></div></details>'
)).join('') + '</div></section>').join('');
const compassLinks = kompass.situations.map(({ id, title }) => '<a id="kompass-' + escape(id) + '" href="' + base + 'hosts/#kompass-' + escape(id) + '">Zum Beispiel „' + escape(title) + '“</a>').join('');
const profileList = '<div data-directory><p data-directory-status>Hier erscheinen Profile, wenn die Teilnehmenden zustimmen und die Moderation sie freigibt.</p><ul data-profiles></ul></div>';

page('', 'Bündnis für demokratische Debattenräume', description,
  hero + electionContext +
  section('regeln', 'Die drei Brandmauern', '<div id="respekt" class="wall-grid">' + walls + '</div>') +
  section('dialog', 'Wo ziehen wir die Grenze?', '<div id="situationen" class="bounds-grid">' + boundaries + '</div><div class="reading boundary-note">' + prose(web.get('Grenzen')) + '</div>', 'tint') +
  section('loesungen', 'Warum hilft das?', '<div class="reading">' + cardList(praxis.gruende) + '</div>') +
  section('praxis', 'Für dein nächstes Live', '<div class="actions">' + link(base + 'hosts/#live-kompass', 'Fälle und Sätze im Live-Kompass', 'button primary') + link(base + 'hosts/', 'Karten im Host-Kit', 'button secondary') + link(base + 'material/', 'Material und Video') + '</div><div class="compass-links">' + compassLinks + '</div>', 'tint') +
  section('beitritt', 'Drei Igel. Gemeinsame Regeln.', '<p>Schließe dich dem Bündnis an.</p><div class="actions">' + link(base + 'mitmachen/', 'Mitmachen', 'button primary') + '<a href="' + base + 'mitmachen/#hosts">Diese Hosts machen mit</a><a id="faq" href="' + base + 'mitmachen/#faq">Häufige Fragen</a></div>')
);

const ruleLinks = '<ul class="area-links" aria-label="Die drei Regeln">' + areas.map((area) => '<li><a href="' + base + '#' + area.id + '">' + badge(area) + escape(areaTitle(area)) + '</a></li>').join('') + '</ul>';
const communityCue = '<aside class="community-cue"><p>Wenn ein Live aus dem Ruder läuft, schick drei Igel in den Chat <span aria-hidden="true">🦔🦔🦔</span></p><p><strong>Hey, denk an die Igelz!</strong></p></aside>';
const campaignFiles = [
  ['story-teaser.png', 'Sharepic für TikTok und Storys (9:16)'],
  ['Sharepic_Drei-Igel_4zu5.png', 'Sharepic für Instagram (4:5)'],
  ['live-overlay.png', 'Live-Einblendung (9:16)'],
  ['Live-Einblendung_Drei-Igel_Banner_transparent.png', 'Live-Einblendung als Banner'],
  ['Live-Einblendung_Igelz_9zu16_transparent.png', 'Igelz-Einblendung für TikTok LIVE Studio und OBS'],
  ['Sticker_Die-Igelz-sind-die-Igelz_transparent.png', 'Sticker „Die Igelz sind die Igelz!“'],
  ['Sticker_Hey-denk-an-die-Igelz_transparent.png', 'Sticker „Hey, denk an die Igelz!“']
];
const charterClauses = charter.trim().split('\n').slice(2);
const charterList = charterClauses.map((item, index) => {
  const area = areas.find(({ charter }) => charter.includes(index + 1));
  return '<li><span class="charter-tag">' + escape(areaTitle(area)) + '</span> ' + escape(item.replace(/^\d+\. /, '')) + '</li>';
}).join('');
const memberUI = `<div id="tiktok-test" data-membership data-charter-hash="${charterHash}">
  <p data-member-status role="status">Zum Mitmachen brauchen wir noch TikToks Freigabe für die Anmeldung.</p>
  <div data-login hidden><p>Bestätige dein Creator-Konto direkt bei TikTok. Hier findest du den <a href="/debattenraum/datenschutz/">Datenschutzhinweis</a>.</p><button type="button" class="button primary" data-tiktok disabled>Mit TikTok bestätigen</button></div>
  <div data-account hidden>
    <p data-verification></p>
    <form data-action="join" hidden>
      <label class="choice"><input type="checkbox" name="adult" required> Ich bin mindestens 18 Jahre alt.</label>
      <label class="choice"><input type="checkbox" name="charter" required> Ich stimme der Charta (Version 1.0) freiwillig zu. Ich willige ausdrücklich ein, dass meine Daten für die Mitgliedschaft wie im Datenschutzhinweis beschrieben verarbeitet werden.</label>
      <p data-preview></p><label data-public-choice class="choice"><input type="checkbox" name="public"> Ich willige ein, dass mein bestätigtes Creator-Profil in der öffentlichen Liste erscheint.</label>
      <button class="button primary">Teilnahme bestätigen</button>
    </form>
    <div data-controls hidden><p data-member-state></p><div class="actions"><button class="button secondary" data-member-action="private">Profil privat stellen</button><button class="button secondary" data-member-action="public">Profil zur Veröffentlichung einreichen</button><button class="button secondary" data-member-action="withdraw">Teilnahme widerrufen</button><button class="button secondary" data-member-action="delete">Bündnisdaten löschen</button></div></div>
    <p><button class="button secondary" data-sign-out>Abmelden</button> <a href="${base}kontakt/">Hilfe zur Mitgliedschaft</a></p>
  </div>
</div>`;
page('mitmachen/', 'Mitmachen und Charta | Debattenräume', 'Lies die Charta und erfahre, wie du dich mit deinem TikTok-Konto anmelden kannst.',
  intro('Drei Igel. Gemeinsame Regeln.', 'Wir können unterschiedliche politische Meinungen haben und uns trotzdem auf faire Regeln für unsere Lives verständigen. Schließe dich dem Bündnis an.') +
  section('charta', 'Die Charta', '<p class="eyebrow">Version 1.0</p><p>Ich verpflichte mich freiwillig:</p><ol class="charter reading">' + charterList + '</ol>' + download('charta-v1.0.txt', 'Charta als Textdatei')) +
  section('teilnahme', 'Deine Teilnahme', '<p>Um mitzumachen, bestätigst du zuerst dein Creator-Konto bei TikTok. Du stimmst der Teilnahme und der Veröffentlichung deines Profils getrennt zu. Dein Profil bleibt zunächst privat.</p>' + memberUI +
  '<p><a href="' + base + 'datenschutz/">Datenschutzhinweis zur Teilnahme</a></p>', 'tint') +
  section('hosts', 'Diese Hosts machen mit', profileList) +
  section('faq', 'Häufige Fragen', '<div class="reading">' + ruleLinks + '<div class="faq">' + faqs + '</div>' + communityCue + '</div>', 'tint')
);

const agenda = cardList(praxis.agenda, true);
const formatList = [
  ['Eine Frage, mehrere Wege', 'Vergleicht bei bezahlbarem Wohnen zum Beispiel Neubau, Förderung und Mietregeln. Fragt bei jedem Vorschlag, wem er hilft, was er kostet und wo es Nachteile geben könnte.'],
  ['Wie soll unser Ort 2035 aussehen?', 'Sammelt, was sich im Ort ändern soll. Besprecht konkrete Vorschläge und auch, wenn sich zwei Wünsche schlecht vereinbaren lassen.'],
  ['Was ist eigentlich der Plan?', 'Erkläre einen öffentlichen Plan anhand eines Beispiels. Wer soll was tun, bis wann und mit welchem Geld? Verlinke die Quelle und sag, von wann sie ist.'],
  ['Stimmt das?', 'Nehmt euch eine Behauptung vor und zeigt die Quelle. Sagt, was ihr sicher wisst, und ergänzt später eine Korrektur, falls nötig.'],
  ['Ein ruhiges Gespräch', 'Lade wenige Gäste ein. Klärt das Thema und vereinbart vorher, wann ihr unterbrecht. Wenn es um Persönliches geht, biete ein Gespräch unter vier Augen an.']
];
page('hosts/', 'Host-Kit für faire Lives | Debattenräume', 'Karten für Hosts und Moderation, Live-Regeln und ein Ablaufvorschlag für 30 Minuten.',
  intro('Das Host-Kit', 'Hier findest du Karten zum Ausdrucken und Beispiele dafür, was du im Live sagen kannst.') +
  section('host-karte', 'Hart in der Sache. Respektvoll zum Menschen.', '<div class="split"><div>' + areaList(praxis.host) + cardList(praxis.antworten) + '<p>Nehmt euch im nächsten Live ein konkretes Problem vor. Sammelt Vorschläge und prüft sie gemeinsam.</p></div><div class="panel downloads">' + download('host-karte-a4.pdf', 'Host-Karte · A4 PDF') + download('host-karte-kompakt.pdf', 'Host-Karte · A6 PDF') + download('host-karte-handy.png', 'Host-Karte · Handy PNG') + '</div></div>') +
  section('moderation', 'Für das Moderationsteam', areaList(praxis.moderation) + '<div class="actions">' + download('moderator-karte.pdf', 'Moderator-Karte · PDF') + download('live-regeln.txt', 'Kompakte Live-Regeln · TXT') + '</div>', 'tint') +
  section('agenda', 'Vorschlag für 30 Minuten', '<div data-copy-source>' + agenda + '</div><p>Passe die Zeiten an dein Live an.</p><div class="actions"><button hidden class="button primary" data-copy>Agenda kopieren</button><button hidden class="button secondary" data-print>Seite drucken</button>' + download('beispiel-agenda.pdf', 'Agenda · PDF') + '</div><p data-copy-status role="status"></p>') +
  section('formate', 'Fünf Formate für faire Gespräche', cardList(formatList), 'tint') +
  section('assets', 'Bilder, Einblendungen und Sticker', communityCue + '<div class="actions">' + campaignFiles.map(([file, label]) => download(file, label)).join('') + '</div>' + link(base + 'material/', 'Infokarte, Figuren und Einführungsvideo')) +
  section('live-kompass', 'Der Live-Kompass', '<p>Was passiert gerade im Live? Wähle eine Situation und finde einen passenden Satz.</p><p class="note">' + escape(kompass.disclaimer) + '</p>' + compassHtml, 'tint')
);

const campaign = read('kampagne.md');
const clip = campaign.split('## Sprechertext, ca. 60 Sekunden\n')[1].split('## Kurze Videobeschreibung')[0].trim();
const caption = campaign.split('## Kurze Videobeschreibung\n')[1].split('## Einblendung')[0].trim();
const materials = [
  ['live-overlay.png', 'Live-Overlay', '1080 × 1920 · PNG mit Transparenz'],
  ['info-karte.png', 'Infokarte', '1080 × 1080 · PNG'],
  ['story-teaser.png', 'Story-Teaser', '1080 × 1920 · PNG'],
  ['badge.png', 'Abzeichen zur Charta', 'PNG · Selbstverpflichtung'],
  ['vorschau.png', 'Linkvorschau', '1200 × 630 · PNG'],
  ['igel-pop-trio.svg', 'Die drei Igel als Vektorgrafik', 'SVG'],
  ...campaignFiles.slice(1).filter(([file]) => file !== 'live-overlay.png').map(([file, label]) => [file, label, 'PNG'])
];
page('material/', 'Material und Einführung | Debattenräume', 'Grafiken, Einführungsvideo und ein Text für deinen eigenen Aufruf zum Herunterladen.',
  intro('Material für dein Live', 'Hier kannst du die Grafiken, das Einführungsvideo und einen Text für deinen eigenen Aufruf herunterladen.') +
  section('downloads', 'Grafiken zum Download', '<div class="material-grid">' + materials.map(([file, label, spec]) =>
    '<article><div class="material-image"><img src="' + assets + file + '" alt="" loading="lazy" decoding="async" width="320" height="180"></div><h3>' + escape(label) + '</h3><p>' + escape(spec) + '</p>' + download(file, label + ' herunterladen') + '</article>'
  ).join('') + '</div><div class="actions">' + areas.map((area) => download('igel-pop-' + area.id + '_figur.svg', areaTitle(area) + ' · freigestellte Figur')).join('') + '</div><p>Mit dem Abzeichen kannst du zeigen, dass du dich freiwillig an die Regeln hältst. Ob ein Profil offiziell freigegeben ist, siehst du in der öffentlichen Liste.</p>') +
  section('video', 'Einführung in rund einer Minute', '<div class="split"><div><video controls playsinline preload="none" width="360" height="640" poster="' + assets + 'story-teaser.png"><source src="' + assets + 'einfuehrung.mp4" type="video/mp4"><track kind="captions" label="Deutsch" srclang="de" src="' + assets + 'einfuehrung.vtt" default></video><p class="note">Mit Computerstimme und deutschen Untertiteln.</p>' + download('einfuehrung.mp4', 'Einführungsvideo · MP4') + '</div><div><h3>Was im Video gesagt wird</h3>' + readJson('video.json').map(([, copy]) => '<p>' + escape(copy.replace('wirkungsoekonomie punkt D E, Schrägstrich Debattenraum', 'wirkungsoekonomie.de/debattenraum')) + '</p>').join('') + '</div></div><div class="reading"><h3>Sprechertext für einen eigenen Aufruf</h3>' + prose(clip) + '<h3>Videobeschreibung</h3>' + prose(caption) + download('einfuehrung.txt', 'Sprechertext, Beschreibung und Einblendungen · TXT') + '</div>', 'tint')
);

const sourceCard = ([id, title, citation, explanation, url]) => '<article id="' + id + '" class="research-item"><h3>' + escape(title) + '</h3><p class="note">' + escape(citation) + '</p><p>' + escape(explanation) + '</p>' + link(url, title + ' im Original') + '</article>';
const researchCards = (ids) => '<div class="research-grid">' + ids.map((id) => sourceCard(research.find(([key]) => key === id))).join('') + '</div>';
const deepDives = {
  wer: ['gatekeeping'],
  was: ['agenda', 'framing', 'priming'],
  wie: ['wiederholung', 'false-balance', 'respekt', 'korrekturen']
};
page('wissen/', 'Forschung und Vorbild Wallonien | Debattenräume', 'Das belgische Vorbild, Forschung zu den drei Regeln und offene Fragen für TikTok-Lives.',
  intro('Was wir aus Wallonien lernen', 'Parteien und Redaktionen im französischsprachigen Belgien haben Regeln für den Umgang mit antidemokratischen Akteuren entwickelt.') +
  section('belgisches-modell', 'Was in Belgien vereinbart wurde', '<div class="reading">' + prose(web.get('Belgisches Modell')) + '</div>' + researchCards(['belgische-charta', 'csa', 'cdj', 'clause'])) +
  section('wahl-2024', 'Die Regionalwahl 2024', researchCards(['wahl-wallonien-2024', 'wahl-flandern-2024'])) +
  section('vergleich', 'Was die Forschung beobachtet hat', '<div class="reading">' + prose(web.get('Vergleichsstudie')) + '</div>' + researchCards(['wallonien', 'kommunalwahlen', 'crisp']), 'tint') +
  section('uebertragung', 'Was wir für unsere Lives daraus machen', '<div class="reading">' + prose(web.get('Übertragung auf Lives')) + '</div>') +
  section('toleranz', 'Karl Popper über offene Gesellschaften', researchCards(['popper']), 'tint') +
  '<div id="quellen">' + areas.map((area) => section('schutz-' + area.id, areaTitle(area), researchCards(deepDives[area.id]))).join('') + '</div>' +
  section('pilot', 'Wie wir aus der Praxis lernen wollen', '<div class="reading"><p>Wer teilnehmen möchte, beobachtet die eigenen Lives zunächst zwei Wochen. In den folgenden vier Wochen probiert ihr die Regeln aus. Notiert pro Live nur Zeiten und Anzahlen. Wie lange ging es um das Thema oder um Lösungen? Wie viele Aussagen wurden geklärt oder berichtigt? Wie oft kam es zu persönlichen Angriffen? Wer möchte, kann anonym sagen, wie fair und verständlich das Gespräch war.</p><p>Wir schauen, was sich verändert hat. Thema, Größe des Lives und Moderation können dabei eine Rolle spielen. Kleine Gruppen fassen wir so zusammen, dass niemand erkennbar ist. Für die Auswertung erfassen wir keine Namen, Parteien, politischen Ansichten oder Daten einzelner Zuschauerinnen und Zuschauer. Ein Vergleich vor und nach dem Test zeigt allein noch nicht, warum sich etwas verändert hat.</p><p>Wir veröffentlichen auch, was sich kaum verändert oder verschlechtert hat. Danach entscheiden wir, welche Regeln wir überarbeiten.</p></div>', 'tint')
);

const contact = 'mailto:impact@wirkungsoekonomie.org';
page('kontakt/', 'Kontakt, Beschwerden und Korrekturen | Debattenräume', 'Kontakt zur Initiative, Beschwerdeverfahren und Korrekturen.',
  intro('Kontakt und Korrekturen', 'Schreib uns, wenn du eine Frage hast, dir ein Fehler aufgefallen ist oder du einen Vorfall melden möchtest.') +
  section('kontakt', 'Wer hinter dem Debattenraum steht', '<div class="reading"><p>Die Wirkungsökonomie hat den Debattenraum gestartet. Wer für die Website verantwortlich ist und wie du uns erreichst, steht im <a href="/impressum/">Impressum</a>.</p>' + link(contact + '?subject=Debattenraum%20%7C%20Kontakt', 'E-Mail an die Initiative', 'button primary') + '</div>') +
  section('beschwerden', 'So läuft eine Beschwerde ab', '<div class="reading"><ol class="charter"><li>Schreib kurz, was passiert ist und welche Regel betroffen ist. Wenn es einen öffentlichen Link gibt, schick ihn mit.</li><li>Die Moderation prüft die Meldung und hört die Betroffenen an. Bei einem akuten schweren Angriff kann sie ein öffentliches Profil vorläufig ausblenden.</li><li>Die Moderation hält ihre Entscheidung und die Gründe dafür fest. Du kannst weitere Hinweise schicken oder um eine erneute Prüfung bitten.</li><li>Beschwerden und Entscheidungen zu einzelnen Personen behandeln wir vertraulich. Wenn auf der Website ein Fehler steht, berichtigen wir ihn an der betreffenden Stelle.</li></ol>' + link(contact + '?subject=Debattenraum%20%7C%20Beschwerde%20oder%20Korrektur', 'Beschwerde oder Korrektur per E-Mail') + '<div data-report-form hidden><h3>Hinweis an die Moderation</h3><form data-action="report"><label>Kategorie <select name="category" required><option value="correction">Korrektur</option><option value="conduct">Regelverstoß</option><option value="privacy">Datenschutz</option></select></label><label>Was ist passiert? <textarea name="details" minlength="20" maxlength="1200" required></textarea></label><label>Öffentlicher Link (freiwillig) <input name="link" type="url" maxlength="400"></label><label class="trap" hidden>Website <input name="website" tabindex="-1" autocomplete="off"></label><button class="button primary">Hinweis übermitteln</button></form><p data-report-status role="status"></p></div></div>', 'tint')
);

function informationSections(file) {
  return readJson(file).map(({ id, title, paragraphs, links, variant }) => {
    const body = paragraphs.map((text) => '<p>' + escape(text) + '</p>').join('');
    const resources = '<ul class="plain-list">' + links.map(([label, url]) => '<li>' + link(url, label) + '</li>').join('') + '</ul>';
    return section(id, title, '<div class="reading">' + body + resources + '</div>', variant);
  }).join('');
}
page('datenschutz/', 'Datenschutz im Debattenraum', 'Datenschutzhinweise zum öffentlichen Debattenraum und zur geplanten Kontobestätigung mit TikTok und Supabase.',
  intro('Datenschutz im Debattenraum', 'Du brauchst kein Konto, um die Seiten zu lesen, Material herunterzuladen oder den Live-Kompass zu nutzen.') + informationSections('datenschutz.json'));

page('nutzungsbedingungen/', 'Nutzungsbedingungen für den Debattenraum', 'Bedingungen für das öffentliche Angebot, die freiwillige Teilnahme und die Kontobestätigung.',
  intro('Regeln für die Nutzung', 'Hier steht, wie du das Angebot nutzen kannst und welche Regeln für die Teilnahme gelten.') + informationSections('nutzungsbedingungen.json'));

page('auth/tiktok/callback/', 'TikTok-Bestätigung | Debattenräume', 'Nach der Freigabe bei TikTok geht es zurück zur Teilnahme.',
  intro('Kontobestätigung', 'Du kommst von TikTok zurück. Gleich geht es weiter zur Teilnahme.') + '<div class="wrap"><p data-oauth-status role="status">Wenn es hier nicht weitergeht, geh zurück zur Teilnahme und starte die TikTok-Bestätigung erneut.</p><p><a data-oauth-retry href="' + base + 'mitmachen/">Zur Teilnahme</a></p></div>', false);

page('verwaltung/', 'Moderation | Debattenräume', 'Geschützter Arbeitsbereich für die Moderation.',
  intro('Moderation', 'Anträge, Profilfreigaben und Beschwerden bearbeiten.') + '<section class="section"><div class="wrap" data-admin><p data-admin-status role="status">Melde dich über die Teilnahme-Seite an, um den Moderationsbereich zu öffnen.</p><a href="' + base + 'mitmachen/">Zur Anmeldung</a><div data-admin-output></div></div></section>', false);

const sitemapPath = 'sitemap.xml';
let sitemap = readFileSync(sitemapPath, 'utf8').replace(/\s*<url>\s*<loc>https:\/\/wirkungsoekonomie\.de\/debattenraum\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '');
sitemap = sitemap.replace('</urlset>', sitemapUrls.map((url) => '  <url><loc>' + url + '</loc></url>\n').join('') + '</urlset>');
writeFileSync(sitemapPath, sitemap);
writeFileSync(join(assets.slice(1), 'charta-v1.0.txt'), charter);
writeFileSync(join(assets.slice(1), 'live-regeln.txt'), praxis.host.concat(praxis.antworten).map(([label, text]) => label + ' ' + text).join('\n') + '\n\nHey, denk an die Igelz!\n' + site + base + '\n');
const overlays = campaign.split('## Einblendung\n')[1].split('## Veröffentlichungsbedingung')[0].trim();
writeFileSync(join(assets.slice(1), 'einfuehrung.txt'), 'Sprechertext für etwa 60 Sekunden\n\n' + clip + '\n\nVideobeschreibung\n\n' + caption + '\n\nEinblendungen\n\n' + overlays + '\n');
