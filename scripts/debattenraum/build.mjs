import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { endpoint as registrationEndpoint } from '../../debattenraum/assets/konfiguration.js';

const content = 'content/debattenraum';
const root = 'debattenraum';
const base = '/debattenraum/';
const assets = base + 'assets/';
const site = 'https://wirkungsoekonomie.de';
const registrationConfigured = Boolean(registrationEndpoint);
const description = 'Drei Igel für faire politische Lives. Wer darf teilnehmen? Was wird diskutiert? Welche Regeln gelten?';
const read = (file) => readFileSync(join(content, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));
function chapters(markdown, level = 2) {
  const heading = new RegExp('^' + '#'.repeat(level) + ' ', 'm');
  return markdown.split(heading).map((part) => part.trim()).filter(Boolean);
}
function headingAndBody(part) {
  const [heading, ...lines] = part.split('\n');
  return [heading, lines.join('\n').trim()];
}
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const research = readJson('forschung.json');
const praxis = readJson('praxis.json');
const areas = praxis.schutzbereiche;
const kompass = readJson('kompass.json');
const hostChecklist = readJson('host-checkliste.json');
const liveStory = readJson('live-geschichte.json');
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
    const heading = block.match(/^(#{3,4}) (.+)/);
    if (heading) {
      return '<h3>' + inline(heading[2]) + '</h3>' + prose(block.slice(heading[0].length));
    }
    if (/^1\. /.test(block)) return '<ol class="plain-list">' + block.split('\n').map((line) => '<li>' + inline(line.replace(/^\d+\. /, '')) + '</li>').join('') + '</ol>';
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

const trio = '<img src="' + assets + 'igel-graffiti-trio_klein.png" width="96" height="32" alt="" fetchpriority="low">';
const logoAlt = 'Logo des Bündnisses für demokratische Debattenräume: drei Igel mit Mikrofon, Kompass und Regelbuch vor einer lila Kuppel';
const logo = '<img class="plaque" src="' + assets + 'logo-debattenraeume.svg" width="1200" height="1200" alt="' + escape(logoAlt) + '" loading="lazy" decoding="async" fetchpriority="low">';
const charterPath = base + 'mitmachen/';
const header = '<header class="masthead"><div class="wrap masthead-inner"><a class="brand" href="' + base + '">' + trio + '<span>Bündnis für demokratische<br><strong>Debattenräume</strong></span></a><nav aria-label="Debattenraum"><a href="' + base + '#regeln">Die drei Igel</a><a href="' + base + 'hosts/">Host-Kit</a><a class="nav-cta" href="' + charterPath + '">' + (registrationConfigured ? 'Mitmachen' : 'Charta') + '</a></nav></div></header>';
const footer = '<footer class="debate-footer"><div class="wrap"><div><a class="footer-logo" href="' + base + '">' + logo + '</a><p>Eine Initiative der <a href="/">Wirkungsökonomie</a>.</p></div><nav aria-label="Weiterführende Links"><a href="' + base + 'regeln/">Regelwerk</a><a href="' + base + 'wissen/">Grundlagen und Quellen</a><a href="' + base + 'kontakt/">Kontakt und Korrekturen</a><a href="' + base + 'datenschutz/">Datenschutz</a><a href="' + base + 'nutzungsbedingungen/">Nutzungsbedingungen</a><a href="/impressum/">Impressum</a></nav></div></footer>';
const template = readFileSync('templates/debattenraum.html', 'utf8');
const assetVersion = (file) => createHash('sha256').update(readFileSync(join(root, 'assets', file))).digest('hex').slice(0, 12);
const cssVersion = assetVersion('debattenraum.css');
const graffitiVersion = assetVersion('debattenraum-graffiti.css');
const jsVersion = assetVersion('debattenraum.js');
const shareImage = site + assets + 'vorschau-graffiti.jpg';
const wallMobile = assets + 'graffiti-wand-640.webp';
const wallMobileMedia = '(width <= 480px)';
const wallVariants = [800, 1280, 1920].map(width => assets + 'graffiti-wand-' + width + '.webp ' + width + 'w').join(', ');
const wallPreload = '  <link rel="preload" as="image" href="' + wallMobile + '" media="' + escape(wallMobileMedia) + '" fetchpriority="high">\n' +
  '  <link rel="preload" as="image" imagesrcset="' + wallVariants + '" imagesizes="100vw" media="(width > 480px)" fetchpriority="high">\n';
const heroFonts = ['source-sans-3-400', 'source-serif-4-400', 'source-serif-4-400-italic', 'source-sans-3-700'];
const heroFontPreloads = heroFonts.map(font =>
  '  <link rel="preload" as="font" href="/assets/fonts/' + font + '.woff2" type="font/woff2" crossorigin>\n'
).join('');
const sitemapUrls = [];
function page(path, title, summary, markup, indexable = true) {
  const file = join(root, path);
  const url = site + base + path;
  mkdirSync(file, { recursive: true });
  const html = template.replace(/{{([A-Z]+)}}/g, (_, key) => ({
    TITLE: escape(title), DESCRIPTION: escape(summary), CANONICAL: url,
    ROBOTS: indexable ? '<meta name="robots" content="index, follow">' : '<meta name="robots" content="noindex, nofollow">',
    HEADER: header, FOOTER: footer, CONTENT: markup, SHAREIMAGE: shareImage, HEROPRELOAD: path === '' ? wallPreload + heroFontPreloads : '',
    CSSVERSION: cssVersion, GRAFFITIVERSION: graffitiVersion, JSVERSION: jsVersion
  })[key]);
  writeFileSync(join(file, 'index.html'), html);
  if (indexable) sitemapUrls.push(url);
}

function intro(title, text, label = 'Debattenräume') {
  return '<section class="subhero"><div class="wrap"><p class="eyebrow">' + escape(label) + '</p><h1>' + escape(title) + '</h1><p class="lead">' + escape(text) + '</p></div></section>';
}

const areaTitle = ({ label, topic }) => label + ' - ' + topic;
const hedgehog = (file, size, alt = '', lazy = false) => '<img src="' + assets + escape(file) + '" width="' + size + '" height="' + size + '" alt="' + escape(alt) + '"' +
  (lazy ? ' loading="lazy" decoding="async" fetchpriority="low"' : '') + '>';
const badge = ({ id }, size = 32, alt) => hedgehog('igel-graffiti-' + id + '_rund.webp', size, alt, true);
const areaList = (items) => '<ul class="area-list">' + items.map(([label, copy], i) => (
  '<li>' + badge(areas[i]) + '<div><strong>' + escape(label) + '</strong> ' + escape(copy) + '</div></li>'
)).join('') + '</ul>';
const homeClaim = (area) => area.id === 'wer' ? 'Ich schütze die Bühne.' : area.claim;
const quickRules = areas.map((area) => '<li class="area-' + area.id + '"><a href="#' + area.id + '">' + hedgehog('igel-graffiti-' + area.id + '.webp', 600, '', true) +
  '<div><strong>' + escape(area.label + ' ' + area.character) + '</strong><span class="quick-claim">' + escape(homeClaim(area)) + '</span></div></a></li>').join('');
const wallAlt = 'Illustration im Graffiti-Stil auf einer Betonwand: der Schriftzug „WER? WAS? WIE?“, darunter drei Igel mit Mikrofon, Kompass und Regelbuch.';
const hero = `<section class="hero hero-graffiti">
  <figure class="graffiti-wand"><picture>
    <source media="${escape(wallMobileMedia)}" srcset="${wallMobile}">
    <img src="${assets}graffiti-wand-1280.webp" srcset="${wallVariants}" sizes="100vw"
      width="1920" height="1080" fetchpriority="high" alt="${escape(wallAlt)}">
  </picture></figure>
  <div class="wrap hero-grid">
  <div class="hero-intro"><p class="hero-label">Bündnis für demokratische Debattenräume</p><h1>Drei Brandmauern.<br><em>Eine offene Debatte.</em></h1><p>Jemand will ans Mikrofon, der Chat wechselt das Thema und eine Behauptung kommt immer wieder. Welcher Igel hilft dir wann?</p></div>
  <div class="hero-rules"><h2>Denk an die drei Igel!</h2><ul>${quickRules}</ul><p class="hero-motto">Hart in der Sache. Respektvoll zum Menschen.</p>
  <p class="hero-practice"><a href="#warum">Zum Beispiel-Live</a></p></div>
</div></section>`;
const boundaries = areas.map((area, index) => '<article class="wall wall-' + index + '"><h3 class="area-heading">' + badge(area) + escape(areaTitle(area)) + '</h3><ul class="boundary-list">' + area.boundaries.map(([example, action]) => '<li>' + escape(example) + ' <strong>' + escape(action) + '</strong></li>').join('') + '</ul></article>').join('');
const faqs = [web.get('FAQ zum Regelwerk'), web.get('FAQ')].join('\n\n').split('\n\n').map((item) => {
  const [q, a] = item.slice(2).split('** ');
  return '<details><summary>' + inline(q) + '</summary><p>' + inline(a) + (q.includes('Vorfall') ? ' ' + link(base + 'kontakt/#beschwerden', 'Kontakt und Korrekturen') : '') + '</p></details>';
}).join('');
const ruleNumber = (id) => id.toUpperCase().replace('-', '.');
function ruleReferences(ids) {
  return '<ul class="rule-links" aria-label="Zugehörige Regeln">' + ids.map((id) => '<li><a href="' + base + 'regeln/#' + id + '">' + ruleNumber(id) + '</a></li>').join('') + '</ul>';
}
const compassHtml = areas.map((area, index) => '<section class="compass-group wall-' + index + '"><h3 class="area-heading">' + badge(area) + escape(areaTitle(area)) + '</h3><div class="compass">' + kompass.situations.filter(({ bereich }) => bereich === area.id).map(({ id, title, action, guidance, example, rules }) => (
  '<details data-linked-detail><summary>' + escape(title) + '</summary><div class="compass-answer" id="kompass-' + escape(id) + '"><strong>' + escape(action) + '</strong><p>' + escape(guidance) + '</p><blockquote>„' + escape(example) + '“</blockquote>' + (rules ? ruleReferences(rules) : '') + '</div></details>'
)).join('') + '</div></section>').join('');
const compassLinks = kompass.situations.map(({ id, title }) => '<a id="kompass-' + escape(id) + '" href="' + base + 'hosts/#kompass-' + escape(id) + '">Zum Beispiel „' + escape(title) + '“</a>').join('');

const practiceExamples = readJson('regelwerk-beispiele.json').map(([title, ids, action, example], index) => (
  '<details id="praxis-' + (index + 1) + '"><summary>' + escape(title) + '</summary><div class="compass-answer"><p>' + escape(action) + '</p><blockquote>„' + escape(example) + '“</blockquote><ul class="rule-links" aria-label="Zugehörige Regeln">' + ids.map((id) => '<li><a href="' + base + 'regeln/#' + id + '">' + ruleNumber(id) + '</a></li>').join('') + '</ul></div></details>'
)).join('');

const scenes = liveStory.scenes.map(({ area, moment, cue, event, why, speech, rules, recall }, index) => {
  const igel = areas[index];
  if (area !== igel?.id) throw new Error('Die Reihenfolge der Live-Geschichte passt nicht zu den drei Igeln.');
  return {
    story: `<li class="wall wall-${index} story-scene" id="${igel.id}">
      <div class="story-scene-heading">${badge(igel, 96, 'Igel mit ' + cue)}<div><p class="eyebrow">${escape(areaTitle(igel))}</p><h3>${escape(igel.character)}</h3><p class="story-claim">${escape(homeClaim(igel))}</p></div></div>
      <div class="story-scene-body"><h4>${escape(moment)}</h4><p>${escape(event)}</p><p>${escape(why)}</p><blockquote>„${escape(speech)}“</blockquote>
      ${ruleReferences(rules)}</div>
    </li>`,
    recall: `<li>${badge(igel)}<div><strong>${escape(cue)} · ${escape(igel.character)}</strong><br>${escape(homeClaim(igel))} ${escape(recall)}</div></li>`
  };
});
const storyHtml = `<section id="warum" class="section story-section"><div class="wrap">
  <p class="eyebrow">Verstehen</p><h2>${escape(liveStory.title)}</h2>
  <p class="story-opening">${escape(liveStory.opening)}</p>
  <ol id="regeln" class="story-scenes" role="list" aria-label="Die drei Igel im Live">${scenes.map(scene => scene.story).join('')}</ol>
  <div id="respekt" class="story-ending"><h3>Was am Ende offen bleibt</h3><p>${escape(liveStory.ending)}</p>
    <h3>Welchen Igel brauchst du?</h3><p>${escape(liveStory.prompt)}</p>
    <details class="story-recall"><summary>Die drei Antworten ansehen</summary><ul class="area-list">${scenes.map(scene => scene.recall).join('')}</ul></details>
    <nav class="story-next" aria-label="Weiterlesen nach der Geschichte"><a href="#vertiefen">Vertiefen</a><a href="#nachpruefen">Nachprüfen und anwenden</a></nav>
  </div>
</div></section>`;

const walloniaIntro = `<section id="belgien" class="section tint"><div class="wrap"><h2>Wo liegt Wallonien?</h2><div class="map-intro">
  <div>${prose(web.get('Wallonien auf einen Blick'))}<p><a class="text-link" href="#wallonien-hintergrund">Mehr zum belgischen Vorbild</a></p></div>
  <figure><img src="${assets}belgien-wallonien.webp" width="1200" height="830" alt="Belgien liegt zwischen Frankreich, den Niederlanden und Deutschland. Wallonien ist im Süden lila hervorgehoben, Flandern liegt nördlich davon. Brüssel und Luxemburg sind markiert." loading="lazy" decoding="async" fetchpriority="low"><figcaption>Karte aus Daten von <a href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a></figcaption></figure>
</div></div></section>`;

const deepenHtml = section('vertiefen', 'Vertiefen', '<div class="story-details">' +
  '<details data-linked-detail id="dialog"><summary>Wo ziehen wir die Grenze?</summary><div class="story-detail-body"><div id="situationen" class="bounds-grid">' + boundaries + '</div><div class="reading boundary-note">' + prose(web.get('Grenzen')) + '</div></div></details>' +
  '<details data-linked-detail id="wallonien-hintergrund"><summary>Was wir von Wallonien lernen können</summary><div class="reading story-detail-body">' + prose(web.get('Was wir von Wallonien lernen können')) +
    '<div class="actions">' + link(base + 'wissen/#belgisches-modell', 'Belgisches Vorbild und Originalquellen') + link(base + 'wissen/#wahl-2024', 'Amtliche Wahlergebnisse und Vergleich') + link(base + 'wissen/#menschenrechte', 'Meinungs- und Pressefreiheit') + '</div></div></details>' +
  '<details data-linked-detail id="loesungen"><summary>Wofür wir stehen</summary><div class="reading story-detail-body">' + prose(web.get('Selbstverständnis')) + '</div></details>' +
  '</div><nav class="actions" aria-label="Hintergrund zu den drei Igeln">' + areas.map(area => link(base + 'wissen/#schutz-' + area.id, 'Grundlagen · ' + area.topic)).join('') + '</nav>', 'tint');

const nextSteps = [
  ['regeln/', 'Die 25 Regeln', 'Lies nach, wann eine Regel gilt und wie du sie begründen kannst.'],
  ['wissen/', 'Grundlagen und Quellen', 'Prüfe das belgische Vorbild, die Forschung und die Originalbelege.'],
  ['hosts/', 'Host-Kit und Live-Kompass', 'Bereite dein Live mit der Checkliste vor und finde Sätze für knifflige Situationen.']
];

page('', 'Bündnis für demokratische Debattenräume', description,
  hero + walloniaIntro + storyHtml + deepenHtml +
  section('nachpruefen', 'Nachprüfen und anwenden', '<ul class="story-resources" role="list">' + nextSteps.map(([path, label, copy]) =>
    '<li><a href="' + base + path + '"><strong>' + escape(label) + '</strong><span>' + escape(copy) + '</span></a></li>'
  ).join('') + '</ul><p class="story-resource-links"><a href="#praxis">Weitere Situationen auf dieser Seite</a> · ' + link(base + 'material/', 'Material und Video') + '</p>') +
  section('praxis-faelle', 'Was sag ich im Live?', '<div class="story-details"><details data-linked-detail id="praxis"><summary>Die acht Praxisfälle ansehen</summary><div class="story-detail-body"><p>Such dir die Situation aus, die gerade vorkommt. Jede Antwort enthält einen Satz, den du direkt sagen kannst.</p><div class="compass">' + practiceExamples + '</div><div class="compass-links">' + compassLinks + '</div></div></details></div>', 'tint') +
  section('beitritt', 'Drei Igel. Gemeinsame Regeln.', '<div class="logo-download">' + logo + '<div class="actions">' + link(charterPath, registrationConfigured ? 'Mitmachen' : 'Charta lesen', registrationConfigured ? 'button primary' : 'button secondary') + '<a id="faq" href="' + charterPath + '#faq">Häufige Fragen</a></div></div>')
);

const ruleSummaries = readJson('regel-kurz.json');
const rulebook = chapters(read('regelwerk.md')).slice(1);
const rulebookAreas = rulebook.map((part, index) => {
  const [areaHeading, areaBody] = headingAndBody(part);
  const area = areas[index];
  if (areaHeading !== areaTitle(area)) throw new Error('Das Regelwerk passt nicht zur Reihenfolge der Igel.');
  const [introduction, ...rules] = chapters(areaBody, 3);
  const filename = 'regelwerk-' + area.id + '-v1.0.txt';
  const rulesHtml = rules.map((rule, ruleIndex) => {
    const [heading, body] = headingAndBody(rule);
    const id = area.id + '-' + (ruleIndex + 1);
    const number = ruleNumber(id);
    if (!heading.startsWith(number + ' - ') || !ruleSummaries[id]) throw new Error('Fehlende oder falsch nummerierte Regel ' + number);
    return '<details class="rule-detail" id="' + id + '"><summary><span class="rule-heading">' + escape(heading) + '</span><span class="rule-summary">' + escape(ruleSummaries[id]) + '</span></summary><div class="rule-body reading">' + prose(body) + '<p class="rule-permalink"><a href="' + base + 'regeln/#' + id + '">Direktlink zu ' + number + '</a></p></div></details>';
  }).join('');
  const markdown = '# ' + areaHeading + '\n\n' + areaBody.replace(/^#### (.+)$/gm, '**$1**') + '\n\n' + site + base + 'regeln/#' + area.id + '\n';
  writeFileSync(join(assets.slice(1), filename), markdown);
  return section(area.id, areaHeading, '<div class="reading rule-intro">' + badge(area, 48) + '<p class="character">' + escape(area.character) + '</p>' + prose(introduction) + '</div><div class="rule-stack">' + rulesHtml + '</div><div class="rule-tools" data-rule-tools><div class="actions"><button class="button primary" hidden data-copy-rules="' + assets + filename + '" aria-label="Für Discord kopieren - ' + escape(areaHeading) + '">Für Discord kopieren</button>' + download(filename, 'Regeltext herunterladen') + '</div><p role="status" data-rules-copy-status></p></div>', index === 1 ? 'tint' : '');
}).join('');

page('regeln/', 'Regelwerk | Bündnis für demokratische Debattenräume', '25 Regeln für Hosts, Creator und Moderation. WER schützt den Zugang, WAS das Thema und WIE das Gespräch.',
  intro('Unser Regelwerk', 'Für deine nächste Debatte reichen die drei Fragen als Einstieg. Klapp eine Regel auf, wenn du genauer wissen willst, wann und wie sie gilt.', 'Version 1.0 · 11. Dezember 2026') +
  section('ueberblick', 'Drei Fragen für dein Live', '<ul class="area-links" aria-label="Zu den Regelbereichen">' + areas.map((area) => '<li><a href="#' + area.id + '">' + badge(area) + escape(areaTitle(area)) + '</a></li>').join('') + '</ul><p>Wer bekommt das Mikrofon? Was ist gerade das Thema? Wie bleiben wir fair?</p><div class="actions">' + link(base + '#praxis', 'Beispiele und Antworten für Hosts', 'button secondary') + '<button class="button secondary" hidden data-print>Regelwerk drucken</button></div><p class="note">Längere Regeltexte kannst du als Textdatei in Discord teilen.</p>') +
  rulebookAreas +
  section('zusammen', 'Alle drei Brandmauern gehören zusammen', '<div class="reading"><p>Wer eine Provokation nicht ins Live holt, kann ihr trotzdem Aufmerksamkeit geben, indem er das Thema übernimmt oder die Behauptung ständig wiederholt. Deshalb prüfen wir alle drei Fragen.</p><table class="rule-table"><caption>Was die drei Brandmauern schützen</caption><thead><tr><th scope="col">Regelbereich</th><th scope="col">Wir schützen</th><th scope="col">Wir stoppen</th></tr></thead><tbody><tr><th scope="row">WER?</th><td>Den Zugang</td><td>Unkontrollierte Bühnen für antidemokratische Agitation</td></tr><tr><th scope="row">WAS?</th><td>Unsere Themenwahl</td><td>Aufgezwungene Themen und Problemdefinitionen</td></tr><tr><th scope="row">WIE?</th><td>Die Gesprächsführung</td><td>Desinformation, menschenfeindliche Deutungen und Einschüchterung</td></tr></tbody></table><p>' + link(base + 'wissen/', 'Grundlagen und Quellen') + '</p></div>', 'tint')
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
const charterV2 = read('selbstverpflichtung-v2.0.md');
const charterClauses = charter.trim().split('\n').slice(2);
const charterList = charterClauses.map((item, index) => {
  const area = areas.find(({ charter }) => charter.includes(index + 1));
  return '<li><span class="charter-tag">' + escape(areaTitle(area)) + '</span> ' + escape(item.replace(/^\d+\. /, '')) + '</li>';
}).join('');
const memberUI = `<div id="tiktok-test" data-membership data-charter-hash="${charterHash}">
  <p data-member-status role="status">${registrationConfigured ? 'Der Anmeldestatus wird geladen.' : 'Die Anmeldung ist geschlossen. Wir warten auf TikToks Freigabe.'}</p>
  <div data-login hidden><p>Bestätige dein Creator-Konto direkt bei TikTok. Hier findest du den <a href="/debattenraum/datenschutz/">Datenschutzhinweis</a>.</p><button type="button" class="button primary" data-tiktok disabled>Mit TikTok bestätigen</button></div>
  <div data-account hidden>
    <p data-verification></p>
    <form data-action="join" hidden>
      <label class="choice"><input type="checkbox" name="adult" required> Ich bin mindestens 18 Jahre alt.</label>
      <label class="choice"><input type="checkbox" name="charter" required> Ich stimme der Charta (Version 1.0) freiwillig zu. Ich willige ausdrücklich ein, dass meine Daten für die Mitgliedschaft wie im Datenschutzhinweis beschrieben verarbeitet werden.</label>
      <button class="button primary">Teilnahme bestätigen</button>
    </form>
    <div data-controls hidden><p data-member-state></p><div class="actions"><button class="button secondary" data-member-action="withdraw">Teilnahme widerrufen</button><button class="button secondary" data-member-action="delete">Bündnisdaten löschen</button></div></div>
    <p><button class="button secondary" data-sign-out>Abmelden</button> <a href="${base}kontakt/">Hilfe zur Mitgliedschaft</a></p>
  </div>
</div>`;
page('mitmachen/', (registrationConfigured ? 'Mitmachen und Charta' : 'Charta des Bündnisses') + ' | Debattenräume', 'Die freiwillige Selbstverpflichtung des Bündnisses und der Stand der privaten Anmeldung.',
  intro('Drei Igel. Gemeinsame Regeln.', 'Wir können unterschiedliche politische Meinungen haben und uns trotzdem auf faire Regeln für unsere Lives verständigen.') +
  section('selbstverpflichtung', 'Ich schütze demokratische Debattenräume.', '<div class="reading"><p class="eyebrow">Selbstverpflichtung · Version 2.0</p>' + prose(charterV2) + '<p class="note">Diese Fassung ist für künftige Beitritte vorgesehen. Bereits erteilte Zustimmungen gelten für ihre jeweilige Charta-Version.</p><div class="actions">' + (registrationConfigured ? link(charterPath + '#teilnahme', 'Dem Bündnis beitreten', 'button primary') : '') + download('charta-v2.0.txt', 'Selbstverpflichtung herunterladen') + '</div></div>') +
  section('charta', 'Bisherige Charta', '<p class="eyebrow">Version 1.0</p><p>Ich verpflichte mich freiwillig:</p><ol class="charter reading">' + charterList + '</ol>' + download('charta-v1.0.txt', 'Charta als Textdatei')) +
  section('teilnahme', registrationConfigured ? 'Deine Teilnahme' : 'Stand der Anmeldung', (registrationConfigured ? '<p>Um mitzumachen, bestätigst du zuerst dein Creator-Konto bei TikTok. Danach kannst du der Charta zustimmen. Deine Teilnahme bleibt privat.</p>' : '') + memberUI +
  (registrationConfigured ? '' : '<p>Wenn die Anmeldung öffnet, bleibt jede Teilnahme privat.</p>') +
  '<p><a href="' + base + 'datenschutz/">Datenschutzhinweis zur Teilnahme</a></p>', 'tint') +
  section('faq', 'Häufige Fragen', '<div class="reading">' + ruleLinks + '<div class="faq">' + faqs + '</div>' + communityCue + '</div>', 'tint')
);

const checklistFile = 'host-checkliste.txt';
const checklistTitle = 'So richtest du die drei Brandmauern für deinen Debattenraum ein';
const checklistDownload = download(checklistFile, 'Checkliste für dein Live · TXT');
const checklistHtml = '<div class="checklist-grid">' + hostChecklist.map(([phase, tasks]) =>
  '<section><h3>' + escape(phase) + '</h3><ul>' + tasks.map((task) => '<li>' + escape(task) + '</li>').join('') + '</ul></section>'
).join('') + '</div>';
const agenda = cardList(praxis.agenda, true);
const formatList = [
  ['Eine Frage, mehrere Wege', 'Vergleicht bei bezahlbarem Wohnen zum Beispiel Neubau, Förderung und Mietregeln. Fragt bei jedem Vorschlag, wem er hilft, was er kostet und wo es Nachteile geben könnte.'],
  ['Wie soll unser Ort 2035 aussehen?', 'Sammelt, was sich im Ort ändern soll. Besprecht konkrete Vorschläge und auch, wenn sich zwei Wünsche schlecht vereinbaren lassen.'],
  ['Was ist eigentlich der Plan?', 'Erkläre einen öffentlichen Plan anhand eines Beispiels. Wer soll was tun, bis wann und mit welchem Geld? Verlinke die Quelle und sag, von wann sie ist.'],
  ['Stimmt das?', 'Nehmt euch eine Behauptung vor und zeigt die Quelle. Sagt, was ihr sicher wisst, und ergänzt später eine Korrektur, falls nötig.'],
  ['Ein ruhiges Gespräch', 'Lade wenige Gäste ein. Klärt das Thema und vereinbart vorher, wann ihr unterbrecht. Wenn es um Persönliches geht, biete ein Gespräch unter vier Augen an.']
];
page('hosts/', 'Host-Kit für faire Lives | Debattenräume', 'Karten für Hosts und Moderation, Live-Regeln und ein Ablaufvorschlag für 30 Minuten.',
  intro('Das Host-Kit', 'Hier findest du einen Ablauf für dein Live, Karten zum Ausdrucken und passende Sätze für schwierige Situationen.') +
  '<nav class="wrap foundations-nav" aria-label="Auf dieser Seite"><ul class="rule-links"><li><a href="#checkliste">Checkliste</a></li><li><a href="#host-karte">Moderationskarten</a></li><li><a href="#live-kompass">Live-Kompass</a></li></ul></nav>' +
  section('checkliste', checklistTitle, '<p>Du kannst die Regeln in jedem eigenen Live anwenden. Alle Beispiele und Downloads sind frei zugänglich.</p>' + checklistHtml + '<div class="actions">' + checklistDownload + link(base + 'hosts/#live-kompass', 'Zu den Situationen im Live-Kompass') + '</div>') +
  section('host-karte', 'Hart in der Sache. Respektvoll zum Menschen.', '<div class="split"><div>' + areaList(praxis.host) + cardList(praxis.antworten) + '<p>Nehmt euch im nächsten Live ein konkretes Problem vor. Sammelt Vorschläge und prüft sie gemeinsam.</p></div><div class="panel downloads">' + download('host-karte-a4.pdf', 'Host-Karte · A4 PDF') + download('host-karte-kompakt.pdf', 'Host-Karte · A6 PDF') + download('host-karte-handy.png', 'Host-Karte · Handy PNG') + '</div></div>') +
  section('moderation', 'Für das Moderationsteam', areaList(praxis.moderation) + '<div class="actions">' + download('moderator-karte.pdf', 'Moderator-Karte · PDF') + download('live-regeln.txt', 'Kompakte Live-Regeln · TXT') + '</div>', 'tint') +
  section('agenda', 'Vorschlag für 30 Minuten', '<div data-copy-source>' + agenda + '</div><p>Passe die Zeiten an dein Live an.</p><div class="actions"><button hidden class="button primary" data-copy>Agenda kopieren</button><button hidden class="button secondary" data-print>Seite drucken</button>' + download('beispiel-agenda.pdf', 'Agenda · PDF') + '</div><p data-copy-status role="status"></p>') +
  section('formate', 'Fünf Formate für faire Gespräche', cardList(formatList), 'tint') +
  section('assets', 'Bilder, Einblendungen und Sticker', communityCue + '<div class="actions">' + campaignFiles.map(([file, label]) => download(file, label)).join('') + '</div>' + link(base + 'material/', 'Infokarte, Figuren und Einführungsvideo')) +
  section('live-kompass', 'Der Live-Kompass', '<p>Was passiert gerade im Live? Wähle eine Situation und finde einen passenden Satz.</p><p class="note">' + escape(kompass.disclaimer) + '</p><p>' + link(base + 'regeln/', 'Alle Regeln im Wortlaut') + '</p>' + compassHtml, 'tint')
);

const campaign = read('kampagne.md');
const clip = campaign.split('## Sprechertext, ca. 60 Sekunden\n')[1].split('## Kurze Videobeschreibung')[0].trim();
const caption = campaign.split('## Kurze Videobeschreibung\n')[1].split('## Einblendung')[0].trim();
const materials = [
  ['graffiti-sharepic-4zu5.jpg', 'Graffiti-Sharepic', '1080 × 1350 · JPG'],
  ['graffiti-story-9zu16.jpg', 'Graffiti-Story', '1080 × 1920 · JPG'],
  ['graffiti-wand-16zu9.jpg', 'Graffiti-Wand', '1920 × 1080 · JPG'],
  ['igel-graffiti-trio.webp', 'Die drei Igel im Graffiti-Stil', '1440 × 480 · WebP'],
  ['vorschau-graffiti.jpg', 'Graffiti-Linkvorschau', '1200 × 630 · JPG'],
  ['live-overlay.png', 'Live-Overlay', '1080 × 1920 · PNG mit Transparenz'],
  ['info-karte.png', 'Infokarte', '1080 × 1080 · PNG'],
  ['story-teaser.png', 'Story-Teaser', '1080 × 1920 · PNG'],
  ['vorschau.png', 'Linkvorschau', '1200 × 630 · PNG'],
  ['igel-trio.svg', 'Die drei Igel als Vektorgrafik', 'SVG'],
  ...campaignFiles.slice(1).filter(([file]) => file !== 'live-overlay.png').map(([file, label]) => [file, label, 'PNG'])
];
page('material/', 'Material und Einführung | Debattenräume', 'Grafiken, Einführungsvideo und ein Text für deinen eigenen Aufruf zum Herunterladen.',
  intro('Material für dein Live', 'Hier kannst du die Grafiken, das Einführungsvideo und einen Text für deinen eigenen Aufruf herunterladen.') +
  section('logo', 'Logo des Bündnisses', '<div class="logo-download">' + logo + '<div class="actions">' + download('logo-debattenraeume.svg', 'Logo · SVG') + download('logo-debattenraeume.png', 'Logo · PNG') + '</div></div>') +
  section('checkliste', 'Checkliste für dein Live', '<p>Ein kurzer Ablauf für die Vorbereitung, das Gespräch und die Zeit danach.</p><div class="actions">' + checklistDownload + link(base + 'hosts/#checkliste', 'Checkliste online lesen') + '</div>') +
  section('downloads', 'Grafiken zum Download', '<div class="material-grid">' + materials.map(([file, label, spec]) =>
    '<article><div class="material-image"><img src="' + assets + file + '" alt="" loading="lazy" decoding="async" width="320" height="180"></div><h3>' + escape(label) + '</h3><p>' + escape(spec) + '</p>' + download(file, label + ' herunterladen') + '</article>'
  ).join('') + '</div><div class="actions">' + areas.map((area) => download('igel-' + area.id + '_figur.svg', areaTitle(area) + ' · freigestellte Figur')).join('') + '</div>') +
  section('video', 'Einführung in rund einer Minute', '<div class="split"><div><video controls playsinline preload="none" width="360" height="640" poster="' + assets + 'story-teaser.png"><source src="' + assets + 'einfuehrung.mp4" type="video/mp4"><track kind="captions" label="Deutsch" srclang="de" src="' + assets + 'einfuehrung.vtt" default></video><p class="note">Mit Computerstimme und deutschen Untertiteln.</p>' + download('einfuehrung.mp4', 'Einführungsvideo · MP4') + '</div><div><h3>Was im Video gesagt wird</h3>' + readJson('video.json').map(([, copy]) => '<p>' + escape(copy.replace('wirkungsoekonomie punkt D E, Schrägstrich Debattenraum', 'wirkungsoekonomie.de/debattenraum')) + '</p>').join('') + '</div></div><div class="reading"><h3>Sprechertext für einen eigenen Aufruf</h3>' + prose(clip) + '<h3>Videobeschreibung</h3>' + prose(caption) + download('einfuehrung.txt', 'Sprechertext, Beschreibung und Einblendungen · TXT') + '</div>', 'tint')
);

const sourceCard = ([id, title, citation, explanation, url]) => '<article id="' + id + '" class="research-item"><h3>' + escape(title) + '</h3><p class="note">' + escape(citation) + '</p><p>' + escape(explanation) + '</p>' + link(url, title + ' im Original') + '</article>';
const researchCards = (ids) => '<div class="research-grid">' + ids.map((id) => sourceCard(research.find(([key]) => key === id))).join('') + '</div>';
const foundations = new Map(chapters(read('grundlagen.md')).slice(1).map(headingAndBody));
const foundationCopy = (heading) => '<div class="reading">' + prose(foundations.get(heading)) + '</div>';
const ndm = readJson('ndm.json');
const matrix = readJson('quellenmatrix.json');
const sourceNames = new Map([...research.map(([id, title]) => [id, title]), ...ndm.map(({ id, date }) => [id, 'NdM ' + date.slice(0, 4)])]);
const matrixHtml = '<table class="rule-table"><caption>Eigene Regeln und ihre Bezugspunkte</caption><thead><tr><th scope="col">Regel</th><th scope="col">Bezugsgrundlagen</th></tr></thead><tbody>' + matrix.map(([id, sources, explanation]) => (
  '<tr><th scope="row"><a href="' + base + 'regeln/#' + id + '">' + ruleNumber(id) + '</a></th><td>' + escape(explanation) + '<br>' +
  sources.map((source) => '<a href="#' + escape(source) + '">' + escape(sourceNames.get(source)) + '</a>').join(' · ') + '</td></tr>'
)).join('') + '</tbody></table>';
const ndmDate = (date) => date.split('-').reverse().join('.');
const ndmHtml = '<div class="reading"><p>Die Neuen deutschen Medienmacher*innen geben als journalistischer Verein Empfehlungen. Die vier Stellungnahmen beziehen sich auf die Berichterstattung in Deutschland. Hier zeigen wir, wie sich ihre Vorschläge im Live, im Podcast, auf Discord, in Kurzvideos und in Kommentaren anwenden lassen. Die Stellungnahmen setzen kein Recht und messen die Wirkung der Vorschläge nicht.</p>' +
  ndm.map(({ id, date, title, url, items }) => (
    '<details id="' + escape(id) + '" data-linked-detail><summary>' + escape(ndmDate(date) + ' · ' + title) + '</summary><div class="compass-answer"><ol class="plain-list source-recommendations">' +
    items.map(([name, application, rules]) => '<li><strong>' + escape(name) + '.</strong> ' + escape(application) + ' ' + rules.map((id) => '<a href="' + base + 'regeln/#' + id + '">' + ruleNumber(id) + '</a>').join(' · ') + '</li>').join('') +
    '</ol><p>' + link(url, 'Stellungnahme im Original') + '</p></div></details>'
  )).join('') + '</div>';
page('wissen/', 'Grundlagen und Quellen | Debattenräume', 'Originaldokumente aus Belgien, menschenrechtliche Grundlagen und Forschung zu Zugangsentscheidungen, Themenwahl und Gesprächsführung.',
  intro('Warum wir demokratische Debattenräume so schützen', 'Unser Regelwerk greift Erfahrungen aus dem französischsprachigen Belgien auf. Hier stehen die Rechtsgrundlagen, Empfehlungen, Studien und Entscheidungen des Bündnisses.', 'Grundlagen und Quellen') +
  '<nav class="wrap foundations-nav" aria-label="Auf dieser Seite"><ul class="rule-links"><li><a href="#belgisches-modell">Belgisches Vorbild</a></li><li><a href="#artikel-14">Artikel 14</a></li><li><a href="#vergleich">Wallonien und Flandern</a></li><li><a href="#ndm">Neue deutsche Medienmacher*innen</a></li><li><a href="#pressekodex">Deutscher Pressekodex</a></li><li><a href="#quellen">Forschung</a></li><li><a href="#quellenmatrix">Quellenmatrix</a></li></ul></nav>' +
  section('belgisches-modell', 'Das belgische Vorbild', foundationCopy('Belgisches Vorbild') + researchCards(['belgische-charta', 'cdj-empfehlung', 'cdj-einordnung', 'cdj-referenzen', 'cdj-direktiven', 'cdj'])) +
  section('cdj-zehn-fragen', 'Die zehn Fragen des CDJ', foundationCopy('Zehn Fragen des CDJ') + researchCards(['clause'])) +
  section('artikel-14', 'Vier Kategorien in Artikel 14', foundationCopy('Artikel 14 der belgischen Medienregelung') + researchCards(['csa', 'csa-uebersicht', 'csa-faq']), 'tint') +
  section('vergleich', 'Was die Forschung in Belgien beobachtet', foundationCopy('Forschung zum belgischen Modell') + researchCards(['wallonien', 'medien-benelux', 'kommunalwahlen', 'crisp', 'biard-2026'])) +
  section('wahl-2024', 'Die Regionalwahl 2024', researchCards(['wahl-wallonien-2024', 'wahl-flandern-2024', 'chez-nous-biard']), 'tint') +
  section('menschenrechte', 'Menschenrechtliche Grundlagen', foundationCopy('Menschenrechtlicher Bezugsrahmen') + researchCards(['aemr', 'emrk', 'grundgesetz', 'verfassung-belgien'])) +
  section('ndm', 'Neue deutsche Medienmacher*innen', ndmHtml) +
  section('pressekodex', 'Der deutsche Pressekodex', foundationCopy('Der deutsche Pressekodex') + researchCards(['presserat', 'presserat-online']), 'tint') +
  section('toleranz', 'Karl Popper über offene Gesellschaften', researchCards(['popper'])) +
  '<div id="quellen">' + section('schutz-wer', 'WER? - Wer wird gehört?', foundationCopy('Von der Medienpraxis zur Bühne') + researchCards(['gatekeeping', 'normalisierung', 'normalisierung-volltext', 'soziale-normen']), 'tint') +
  section('schutz-was', 'WAS? - Welche Frage bleibt im Mittelpunkt?', foundationCopy('Von der redaktionellen Unabhängigkeit zum Thema') + researchCards(['agenda', 'issue-ownership', 'framing', 'priming'])) +
  section('schutz-wie', 'WIE? - Welche Aussagen bleiben hängen?', foundationCopy('Von journalistischer Sorgfalt zur Moderation') + researchCards(['fazio', 'wiederholung', 'false-balance', 'respekt', 'hassrede', 'ecker', 'factchecking', 'gegenbefund', 'korrekturen', 'handbuch-institution', 'ecker-autor', 'matias', 'matias-original']), 'tint') + '</div>' +
  section('quellenmatrix', 'Was hat welche Grundlage?', '<p>Die Matrix zeigt, an welche Quellen unsere Regeln anknüpfen. Die Formulierungen und der Geltungsbereich stammen vom Bündnis.</p>' + matrixHtml) +
  section('uebertragung', 'Was das Bündnis selbst festlegt', foundationCopy('Unser Regelwerk') + link(base + 'regeln/', 'Zum Regelwerk'), 'tint') +
  section('pilot', 'Was noch zu untersuchen ist', foundationCopy('Grenzen der Forschung')) +
  section('anwendungen', 'Gemeinsame Quellen, zwei Anwendungen', foundationCopy('Gemeinsame Quellen, zwei Anwendungen'), 'tint')
);

const contact = 'mailto:impact@wirkungsoekonomie.org';
page('kontakt/', 'Kontakt, Beschwerden und Korrekturen | Debattenräume', 'Kontakt zur Initiative, Beschwerdeverfahren und Korrekturen.',
  intro('Kontakt und Korrekturen', 'Schreib uns, wenn du eine Frage hast, dir ein Fehler aufgefallen ist oder du einen Vorfall melden möchtest.') +
  section('kontakt', 'Wer hinter dem Debattenraum steht', '<div class="reading"><p>Die Wirkungsökonomie hat den Debattenraum gestartet. Wer für die Website verantwortlich ist und wie du uns erreichst, steht im <a href="/impressum/">Impressum</a>.</p>' + link(contact + '?subject=Debattenraum%20%7C%20Kontakt', 'E-Mail an die Initiative', 'button primary') + '</div>') +
  section('beschwerden', 'So läuft eine Beschwerde ab', '<div class="reading"><ol class="charter"><li>Schreib kurz, was passiert ist und welche Regel betroffen ist. Wenn es einen öffentlichen Link gibt, schick ihn mit.</li><li>Die Moderation prüft die Meldung und hört die Betroffenen an. Bei einem akuten schweren Angriff kann sie eine Teilnahme vorläufig aussetzen.</li><li>Die Moderation hält ihre Entscheidung und die Gründe dafür fest. Du kannst weitere Hinweise schicken oder um eine erneute Prüfung bitten.</li><li>Beschwerden und Entscheidungen zu einzelnen Personen behandeln wir vertraulich. Wenn auf der Website ein Fehler steht, berichtigen wir ihn an der betreffenden Stelle.</li></ol>' + link(contact + '?subject=Debattenraum%20%7C%20Beschwerde%20oder%20Korrektur', 'Beschwerde oder Korrektur per E-Mail') + '<div data-report-form hidden><h3>Hinweis an die Moderation</h3><form data-action="report"><label>Kategorie <select name="category" required><option value="correction">Korrektur</option><option value="conduct">Regelverstoß</option><option value="privacy">Datenschutz</option></select></label><label>Was ist passiert? <textarea name="details" minlength="20" maxlength="1200" required></textarea></label><label>Öffentlicher Link (freiwillig) <input name="link" type="url" maxlength="400"></label><label class="trap" hidden>Website <input name="website" tabindex="-1" autocomplete="off"></label><button class="button primary">Hinweis übermitteln</button></form><p data-report-status role="status"></p></div></div>', 'tint')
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
  intro('Moderation', 'Teilnahmen, Beschwerden und Korrekturen bearbeiten.') + '<section class="section"><div class="wrap" data-admin><p data-admin-status role="status">Melde dich über die Teilnahme-Seite an, um den Moderationsbereich zu öffnen.</p><a href="' + base + 'mitmachen/">Zur Anmeldung</a><div data-admin-output></div></div></section>', false);

const sitemapPath = 'sitemap.xml';
const sitemap = readFileSync(sitemapPath, 'utf8');
const debateEntries = /^ *<url>\s*<loc>https:\/\/wirkungsoekonomie\.de\/debattenraum\/[^<]*<\/loc>[\s\S]*?<\/url>\r?\n/gm;
const firstEntry = sitemap.search(debateEntries);
const retained = sitemap.replace(debateEntries, '');
const insertAt = firstEntry < 0 ? retained.indexOf('</urlset>') : firstEntry;
const entries = sitemapUrls.map((url) => '  <url><loc>' + url + '</loc></url>\n').join('');
writeFileSync(sitemapPath, retained.slice(0, insertAt) + entries + retained.slice(insertAt));
writeFileSync(join(assets.slice(1), 'charta-v1.0.txt'), charter);
writeFileSync(join(assets.slice(1), 'charta-v2.0.txt'), charterV2);
writeFileSync(join(assets.slice(1), 'live-regeln.txt'), praxis.host.concat(praxis.antworten).map(([label, text]) => label + ' ' + text).join('\n') + '\n\nHey, denk an die Igelz!\n' + site + base + '\n');
writeFileSync(join(root, 'assets', checklistFile), 'Bündnis für demokratische Debattenräume\n' + checklistTitle + '\n\n' + hostChecklist.map(([phase, tasks]) =>
  phase + '\n' + tasks.map((task) => '[ ] ' + task).join('\n')
).join('\n\n') + '\n\n' + site + base + 'hosts/#checkliste\n');

const overlays = campaign.split('## Einblendung\n')[1].split('## Veröffentlichungsbedingung')[0].trim();
writeFileSync(join(assets.slice(1), 'einfuehrung.txt'), 'Sprechertext für etwa 60 Sekunden\n\n' + clip + '\n\nVideobeschreibung\n\n' + caption + '\n\nEinblendungen\n\n' + overlays + '\n');
