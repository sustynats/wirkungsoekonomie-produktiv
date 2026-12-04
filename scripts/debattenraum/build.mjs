import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const content = 'content/debattenraum';
const root = 'debattenraum';
const base = '/debattenraum/';
const assets = base + 'assets/';
const site = 'https://wirkungsoekonomie.de';
const description = 'Wie moderierst du politische Livestreams? Regeln, konkrete Beispielsätze und kostenlose Karten für dein nächstes Live.';
const read = (file) => readFileSync(join(content, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const research = readJson('forschung.json');
const praxis = readJson('praxis.json');
const kompass = readJson('kompass.json');
const web = new Map(read('webtexte.md').split(/^## /m).slice(1).map((part) => {
  const end = part.indexOf('\n');
  return [part.slice(0, end), part.slice(end).trim()];
}));
const charter = read('charta.txt');
const charterHash = createHash('sha256').update(charter).digest('hex');
const chapterTitle = (name) => web.get(name).match(/^# (.+)$/m)?.[1] || name;
const inline = (value) => escape(value).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[(S[1-7](?:, S[1-7])*)\]/g, (_, codes) => codes.split(', ').map((code) => {
    const item = research[Number(code.slice(1)) - 1];
    return '<a class="source" href="' + base + 'wissen/#' + item[0] + '">' + code + '</a>';
  }).join(' '));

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

const logo = '<img src="' + assets + 'logo.svg" width="50" height="50" alt="">';
const header = '<header class="masthead"><div class="wrap masthead-inner"><a class="brand" href="' + base + '">' + logo + '<span>Bündnis für demokratische<br><strong>Debattenräume</strong></span></a><nav aria-label="Debattenraum"><a href="' + base + '#regeln">Regeln</a><a href="' + base + '#praxis">Praxis</a><a href="' + base + '#loesungen">Lösungen</a><a class="nav-cta" href="' + base + 'mitmachen/">Mitmachen</a></nav></div></header>';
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

const splitIntro = web.get('Hero').split('\n\n');
const scenarios = web.get('Kennst du das?').split('\n\n');
const scenarioCards = scenarios.slice(0, 3).map((scene, i) => {
  const [title, body] = scene.slice(2).split('** ');
  return '<article><span aria-hidden="true" class="scene-mark">' + ['↪', '↻', '„'][i] + '</span><h3>' + inline(title) + '</h3><p>' + inline(body) + '</p></article>';
}).join('');
const [wallIntro, ...wallParts] = web.get('Die drei Brandmauern').split(/^### /m);
const walls = wallParts.map((part, i) => {
  const [heading, ...rest] = part.trim().split('\n');
  return '<article class="wall wall-' + i + '"><h3>' + inline(heading.replace(/^\d · /, '')) + '</h3>' + prose(rest.join('\n').trim()) + '</article>';
}).join('');
const faqs = web.get('FAQ').split('\n\n').map((item) => {
  const [q, a] = item.slice(2).split('** ');
  return '<details><summary>' + inline(q) + '</summary><p>' + inline(a) + '</p></details>';
}).join('');
const solutions = web.get('Wofür wir stehen');
const [solutionsIntro, topics] = solutions.split('### Ideen für dein nächstes Live');
const belgium = web.get('Ein Blick nach Belgien').split('\n\nLink:')[0];
const hero = '<section class="hero"><div class="wrap hero-grid"><div><p class="eyebrow">Bündnis für demokratische Debattenräume</p><h1>Drei Brandmauern.<br><em>Eine offene Debatte.</em></h1><p class="lead">' + inline(splitIntro[2]) + '</p><p class="hero-audience">' + inline(splitIntro[3]) + '</p><div class="actions">' + link('#regeln', 'So funktioniert es', 'button primary') + link(base + 'mitmachen/', 'Charta und Teilnahme', 'button ghost') + '</div></div><div class="hero-graphic"><img src="' + assets + 'gespraech.svg" width="520" height="520" alt=""><p>' + praxis.host.map(([label]) => '<span>' + escape(label) + '</span>').join('') + '</p></div></div></section>';
const sourceRibbon = '<div class="ribbon"><div class="wrap">' + link(base + 'wissen/#wallonien', 'Was wir uns in Wallonien angeschaut haben') + '</div></div>';
const respect = web.get('Unser Fundament').split('\n\n');
const respectSection = '<section id="respekt" class="section respect"><div class="wrap respect-grid"><div><p class="eyebrow">Unser Fundament</p><h2>Hart in der Sache.<br><em>Respektvoll zum Menschen.</em></h2>' + prose(respect.slice(1, 3).join('\n\n')) + '</div><div class="dialogue">' + prose(respect.slice(3).join('\n\n')) + '</div></div></section>';
const compassHtml = kompass.situations.map(({ id, title, action, guidance, example }) => (
  '<details id="kompass-' + escape(id) + '"><summary>' + escape(title) + '</summary><div class="compass-answer"><strong>' + escape(action[0].toUpperCase() + action.slice(1)) + '</strong><p>' + escape(guidance) + '</p><blockquote>„' + escape(example) + '“</blockquote></div></details>'
)).join('');
const profileList = '<div data-directory><p data-directory-status>Hier erscheinen Profile, wenn die Teilnehmenden zustimmen und die Moderation sie freigibt.</p><ul data-profiles></ul></div>';

page('', 'Bündnis für demokratische Debattenräume', description,
  hero + sourceRibbon +
  section('situationen', 'Kennst du das?', '<div class="scenes">' + scenarioCards + '</div><p class="note">' + inline(scenarios[3]) + '</p>') +
  respectSection +
  section('regeln', 'Die drei Brandmauern', (wallIntro.trim() ? '<p class="lead">' + inline(wallIntro.trim()) + '</p>' : '') + '<div class="wall-grid">' + walls + '</div>') +
  section('dialog', 'Darf ich noch mit Menschen reden, die anders denken?', '<div class="reading">' + prose('**Ja.**\n\n' + web.get('Darf ich noch mit Menschen reden, die anders denken?').replace(/^# Ja\.\n\n/, '')) + '</div>', 'tint') +
  section('loesungen', chapterTitle('Wofür wir stehen'), '<div class="split"><div>' + prose(solutionsIntro) + '</div><div class="panel"><h3>Ideen für dein nächstes Live</h3>' + prose(topics.trim()) + link(base + 'hosts/#formate', 'Fünf Formate für faire Gespräche') + '</div></div>') +
  section('praxis', 'Der Live-Kompass', '<p class="lead">Wähl aus, was gerade im Live passiert. Zu jeder Situation findest du einen Vorschlag, was du tun und sagen kannst.</p><p class="note">' + escape(kompass.disclaimer) + '</p><div class="compass">' + compassHtml + '</div><div class="callout"><div><h3>Das Host-Kit</h3><p>Karten zum Ausdrucken, Sätze für die Moderation und ein Beispiel für ein 30-Minuten-Live.</p></div>' + link(base + 'hosts/', 'Zum Host-Kit', 'button primary') + '</div>', 'tint') +
  section('belgien', 'Ein Blick nach Belgien', '<div class="reading">' + prose(belgium) + link(base + 'wissen/', 'Forschung und Grenzen des Vergleichs') + '</div>') +
  section('beitritt', 'Wie du mitmachen kannst', '<p class="lead">In der Charta steht, auf welche Regeln sich die Hosts einigen. Wenn der Beitritt startet, kannst du freiwillig zustimmen und selbst entscheiden, ob dein Profil öffentlich erscheinen soll.</p>' + link(base + 'mitmachen/', 'Charta und Teilnahme', 'button primary') + '<h3>Diese Hosts machen mit</h3>' + profileList, 'tint') +
  section('faq', 'Häufige Fragen', '<div class="reading faq">' + faqs + '</div>')
);

const charterList = charter.trim().split('\n').slice(2).map((item) => '<li>' + escape(item.replace(/^\d+\. /, '')) + '</li>').join('');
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
  intro('Charta und Teilnahme', 'Hier kannst du die Regeln lesen. Sobald der Beitritt möglich ist, entscheidest du selbst, ob du zustimmst und ob dein Profil in der öffentlichen Liste stehen soll.') +
  section('charta', 'Die Charta', '<p class="eyebrow">Version 1.0</p><p>Ich verpflichte mich freiwillig:</p><ol class="charter reading">' + charterList + '</ol>' + download('charta-v1.0.txt', 'Charta als Textdatei')) +
  section('teilnahme', 'Deine Teilnahme', '<p>Um mitzumachen, bestätigst du zuerst dein Creator-Konto bei TikTok. Du stimmst der Teilnahme und der Veröffentlichung deines Profils getrennt zu. Dein Profil bleibt zunächst privat.</p>' + memberUI +
  '<p><a href="' + base + 'datenschutz/">Datenschutzhinweis zur Teilnahme</a></p>', 'tint') +
  section('hosts', 'Diese Hosts machen mit', profileList)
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
  section('host-karte', 'Hart in der Sache. Respektvoll zum Menschen.', '<div class="split"><div>' + cardList(praxis.host) + cardList(praxis.antworten) + '<p>Nehmt euch im nächsten Live ein konkretes Problem vor. Sammelt Vorschläge und prüft sie gemeinsam.</p></div><div class="panel downloads">' + download('host-karte-a4.pdf', 'Host-Karte · A4 PDF') + download('host-karte-kompakt.pdf', 'Host-Karte · A6 PDF') + download('host-karte-handy.png', 'Host-Karte · Handy PNG') + '</div></div>') +
  section('moderation', 'Für das Moderationsteam', cardList(praxis.moderation) + '<div class="actions">' + download('moderator-karte.pdf', 'Moderator-Karte · PDF') + download('live-regeln.txt', 'Kompakte Live-Regeln · TXT') + '</div>', 'tint') +
  section('agenda', 'Vorschlag für 30 Minuten', '<div data-copy-source>' + agenda + '</div><p>Passe die Zeiten an dein Live an.</p><div class="actions"><button hidden class="button primary" data-copy>Agenda kopieren</button><button hidden class="button secondary" data-print>Seite drucken</button>' + download('beispiel-agenda.pdf', 'Agenda · PDF') + '</div><p data-copy-status role="status"></p>') +
  section('formate', 'Fünf Formate für faire Gespräche', cardList(formatList), 'tint') +
  section('assets', 'Material für dein Publikum', '<p>In der Materialsammlung findest du das Logo, ein Overlay, eine Infokarte und das Einführungsvideo.</p>' + link(base + 'material/', 'Materialsammlung', 'button primary'))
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
  ['wortmarke.svg', 'Wortmarke', 'SVG']
];
page('material/', 'Material und Einführung | Debattenräume', 'Grafiken, Einführungsvideo und ein Text für deinen eigenen Aufruf zum Herunterladen.',
  intro('Material für dein Live', 'Hier kannst du die Grafiken, das Einführungsvideo und einen Text für deinen eigenen Aufruf herunterladen.') +
  section('downloads', 'Grafiken zum Download', '<div class="material-grid">' + materials.map(([file, label, spec]) =>
    '<article><div class="material-image"><img src="' + assets + file + '" alt="" loading="lazy" decoding="async" width="320" height="180"></div><h3>' + escape(label) + '</h3><p>' + escape(spec) + '</p>' + download(file, label + ' herunterladen') + '</article>'
  ).join('') + '</div><div class="actions">' + download('logo.svg', 'Logo · SVG') + download('logo-mono.svg', 'Monochromes Logo · SVG') + download('favicon.svg', 'Favicon · SVG') + '</div><p>Mit dem Abzeichen kannst du zeigen, dass du dich freiwillig an die Regeln hältst. Ob ein Profil offiziell freigegeben ist, siehst du in der öffentlichen Liste.</p>') +
  section('video', 'Einführung in rund einer Minute', '<div class="split"><div><video controls playsinline preload="none" width="360" height="640" poster="' + assets + 'story-teaser.png"><source src="' + assets + 'einfuehrung.mp4" type="video/mp4"><track kind="captions" label="Deutsch" srclang="de" src="' + assets + 'einfuehrung.vtt" default></video><p class="note">Mit Computerstimme und deutschen Untertiteln.</p>' + download('einfuehrung.mp4', 'Einführungsvideo · MP4') + '</div><div><h3>Was im Video gesagt wird</h3>' + readJson('video.json').map(([, copy]) => '<p>' + escape(copy.replace('wirkungsoekonomie punkt D E, Schrägstrich Debattenraum', 'wirkungsoekonomie.de/debattenraum')) + '</p>').join('') + '</div></div><div class="reading"><h3>Sprechertext für einen eigenen Aufruf</h3>' + prose(clip) + '<h3>Videobeschreibung</h3>' + prose(caption) + '<p>Du kannst die Regeln und das Material schon verwenden. TikTok muss die Anmeldung für den öffentlichen Beitritt noch freigeben.</p>' + download('einfuehrung.txt', 'Sprechertext, Beschreibung und Einblendungen · TXT') + '</div>', 'tint')
);

const sources = research.map(([id, title, citation, explanation, url]) => '<article id="' + id + '" class="research-item"><h3>' + escape(title) + '</h3><p class="note">' + escape(citation) + '</p><p>' + escape(explanation) + '</p>' + link(url, 'Originalquelle öffnen') + '</article>').join('');
page('wissen/', 'Forschung, Wallonien und Pilot | Debattenräume', 'Was die Forschung über Wallonien, Agenda-Setting, Wiederholung, Korrekturen und Umgangston zeigt.',
  intro('Forschung und Grenzen', 'Was haben Studien zu Gesprächen, Korrekturen und Wiederholungen gezeigt? Hier findest du die Originalquellen und unseren Vorschlag für einen Test im Live.') +
  section('quellen', 'Was untersucht wurde', '<div class="research-grid">' + sources + '</div>') +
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
writeFileSync(join(assets.slice(1), 'live-regeln.txt'), praxis.host.concat(praxis.antworten).map(([label, text]) => label + ' ' + text).join('\n') + '\n\n' + site + base + '\n');
const overlays = campaign.split('## Einblendung\n')[1].split('## Veröffentlichungsbedingung')[0].trim();
writeFileSync(join(assets.slice(1), 'einfuehrung.txt'), 'Sprechertext für etwa 60 Sekunden\n\n' + clip + '\n\nVideobeschreibung\n\n' + caption + '\n\nEinblendungen\n\n' + overlays + '\n');
