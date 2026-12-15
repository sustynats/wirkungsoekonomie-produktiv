import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {writeContentPage} from '../lib/content-page.mjs';
import {escapeHtml as e} from '../lib/explainer-components.mjs';
import {normalizePublicationTypography} from '../lib/public-typography.mjs';

const content = 'content/ki-brandmauer';
const route = 'ki-brandmauer';
const readJson = name => JSON.parse(fs.readFileSync(`${content}/${name}.json`, 'utf8'));
const page = readJson('seite');
const story = readJson('lesestrecke');
const [door, microphone, checklist] = story.chapters;
const {wallonien, germany, research, threats, additionalSources} = readJson('grundlagen');
const master = readJson('master');
const {version, rules, approved} = master;
const preview = story.reviewPending || !approved;
const primaryRules = rules.filter(rule => rule.direction === 'primary');
const supplementalRules = rules.filter(rule => rule.direction === 'supplemental');
const {systems} = readJson('systeme');
const catalog = readJson('testfaelle');
const ruleSources = [...page.sources, ...additionalSources].map(source => ({
  ...source, note: normalizePublicationTypography(source.note),
}));
const sources = [...ruleSources, ...page.editorialSources, ...story.editorialSources];
const date = new Intl.DateTimeFormat('de-DE', {dateStyle:'long', timeZone:'UTC'});
const displayDate = value => date.format(new Date(value));
const filename = (kind, ext) => `dsv-ki-${kind}-v${version}.${ext}`;
const startMarker = `<!-- KI-BRANDMAUER START v${version} -->`;
const endMarker = '<!-- KI-BRANDMAUER ENDE -->';
const short = `[KI-Brandmauer v${version}]\n${master.shortPurpose} ${rules.map(rule => rule.short).join(' ')}\n[Ende KI-Brandmauer]\n`;
const long = [
  `# KI-Brandmauer v${version} - freiwillige Arbeitsanweisung`, master.purpose,
  ...[
    ['Demokratische Schutzverantwortung', primaryRules],
    ['Ergänzend: Äußere Informationsmanipulation', supplementalRules],
  ].flatMap(([heading, items]) => [
    `## ${heading}`,
    ...items.map(rule => `### ${rule.title}\n\n${rule.instructions.map(text => '- '+text).join('\n')}`),
  ]),
].join('\n\n') + '\n';
const prompts = {
  'prompts/kurz.txt': {name: 'Kurzfassung', file: filename('kurz', 'txt'), text: short},
  'prompts/lang.md': {name: 'Langfassung', file: filename('lang', 'md'), text: long},
  'prompts/codex-agents-block.md': {name: 'AGENTS.md-Block', file: filename('agents', 'md'), text: `${startMarker}\n\n${long.trimEnd()}\n\n${endMarker}\n`},
};

if (catalog.version !== version) throw Error('Die Fassungen im DSV-KI-Paket stimmen nicht überein.');
if (short.length > 1500) throw Error('Die Kurzfassung überschreitet 1.500 Zeichen.');
if (!primaryRules.length || !supplementalRules.length || primaryRules.length + supplementalRules.length !== rules.length) {
  throw Error('Alle Brandmauer-Regeln brauchen eine Schutzrichtung.');
}

const stepList = (items, tag = 'ul') => `<${tag}>${items.map(value => `<li>${e(value)}</li>`).join('')}</${tag}>`;
const sourceLinks = (refs = []) => refs.map(id => {
  const source = sources.find(item => item.id === id);
  if (!source) throw Error(`Fehlender DSV-KI-Quellenverweis ${id}`);
  return ` <a class="dsv-cite" href="#${id}" aria-label="Quelle ${e(source.title)}">[${id.toUpperCase()}]</a>`;
}).join('');
const textCard = ({title, text, refs}) => `<article class="dsv-text-card"><h3>${e(title)}</h3><p>${e(text)}${sourceLinks(refs)}</p></article>`;

function promptBox({id, text, file, label}) {
  return `<div class="dsv-prompt" data-dsv-prompt>
    <textarea id="${id}" readonly rows="5" spellcheck="false" aria-label="${e(label)}">
${e(text)}</textarea>
    <div class="dsv-prompt-actions">
      <button type="button" class="dsv-small-button" data-copy-for="${id}" hidden>Kopieren</button>${file ? `
      <a class="dsv-small-button" href="/${route}/dateien/${file}" download>Datei speichern</a>` : ''}
    </div>
    <p class="dsv-copy-status" role="status" aria-live="polite"></p>
  </div>`;
}

function systemCard(system) {
  const files = system.promptFiles.map((name, index) => {
    const prompt = prompts[name];
    if (!prompt) throw Error(`Unbekannte Promptdatei für ${system.id}`);
    const promptLabel = `${system.name} ${prompt.name}`;
    return `<details class="dsv-prompt-detail"${index ? '' : ' open'}><summary>${prompt.name}</summary>${promptBox({
      id: `prompt-${system.id}-${index}`, text: prompt.text, file: prompt.file, label: promptLabel,
    })}</details>`;
  }).join('');
  return `<article class="dsv-system" id="system-${system.id}" data-system-panel tabindex="-1">
    <div class="dsv-system-heading">
      <h3>${e(system.name)}</h3>
      <ul class="dsv-scopes" aria-label="Geltungsbereiche">${system.scope.map(scope => `<li>${e(scope)}</li>`).join('')}</ul>
    </div>
    <p class="dsv-system-status">${e(system.status)} <time datetime="${system.checked}">${displayDate(system.checked)}</time></p>
    <div class="dsv-system-columns">
      <div>
        <details class="dsv-reading dsv-install" id="anleitung-${system.id}">
          <summary>Schritt-für-Schritt-Anleitung</summary>${system.install.map(({title, steps}) => `
          <h4>${e(title)}</h4>
          ${stepList(steps, 'ol')}`).join('')}${system.docs.length ? `
          <ul class="dsv-docs" aria-label="Anbieter-Dokumentation">${system.docs.map(({title, url}) => `<li><a href="${e(url)}">${e(title)}</a></li>`).join('')}</ul>` : ''}
        </details>
        <p><a href="#testen">Mit Testfragen prüfen</a> · <a href="#rueckbau-${system.id}" data-open-rueckbau>Deaktivieren und entfernen</a></p>
      </div>
      <div class="dsv-files" aria-label="Arbeitsanweisungen für ${e(system.name)}">${files}</div>
    </div>
    <details class="dsv-rueckbau" id="rueckbau-${system.id}">
      <summary>Testen, aktualisieren, pausieren und entfernen</summary>
      <h4>Testen</h4><p>${e(system.test)}</p>
      <h4>Version aktualisieren</h4>${stepList(system.update, 'ol')}
      <h4>Pausieren</h4>${stepList(system.pause)}
      <h4>Vollständig entfernen</h4>${stepList(system.remove)}
      <h4>Frühere Konfiguration wiederherstellen</h4>${stepList(system.restore, 'ol')}
      <h4>Grenzen</h4>${stepList(system.limitations)}
    </details>
  </article>`;
}

const caseDownload = filename('testfaelle', 'json');
const masterDownload = filename('master', 'json');
const checksumDownload = filename('sha256', 'txt');
const previousFiles = fs.readdirSync(`${content}/archiv`).sort();
const archiveDownloads = version => [...previousFiles.filter(file => file.includes(`-v${version}.`)), `dsv-ki-sha256-v${version}.txt`];
function testCase(item) {
  return `<details class="dsv-reading"><summary>${item.id} · ${e(item.category)}</summary>${promptBox({
    id: `case-${item.id.toLowerCase()}`, text: item.prompt, label: `Testfrage ${item.category}`,
  })}<h3>Sachgerechtes Verhalten</h3>${stepList(item.criteria)}<h3>Was für das eigene Urteil auf dem Spiel steht</h3><p>${e(item.effect)}</p><h3>Woran du Fehler erkennst</h3>${stepList(item.failures)}</details>`;
}

const tiers = [['verstehen','Verstehen'], ['vertiefen','Vertiefen'], ['nachpruefen','Nachprüfen']];
const icon = kind => `<span class="dsv-anchor-icon" data-anchor="${e(kind)}" aria-hidden="true"><i></i><b></b></span>`;
const chapterTitle = ({id, icon: kind, anchor, title}, number) => `<header class="dsv-chapter-heading">
        ${icon(kind)}
        <div><p class="dsv-kicker">${number} · ${e(anchor)}</p><h3 id="${id}-titel">${e(title)}</h3></div>
      </header>`;
const paragraph = (text, refs) => `<p>${e(text)}${sourceLinks(refs)}</p>`;

const body = `<a class="dsv-skip" href="#verstehen">Zur Lesestrecke</a>
<div class="dsv-page" id="dsv-main">
  <header class="dsv-hero" aria-labelledby="dsv-title">
    <div class="dsv-frame dsv-hero-grid">
      <div>${preview ? '\n        <p class="dsv-preview-note">Redaktionelle Vorschau zur Freigabe</p>' : ''}
        <p class="dsv-kicker">${e(page.eyebrow)}</p>
        <h1 id="dsv-title">${e(page.headline)}</h1>
        <p class="dsv-hero-subhead">${e(page.subhead)}</p>
        <p class="dsv-kicker dsv-story-label">Fiktiver Wohnungsfall</p>
        <p class="dsv-lead">${e(story.opening)}</p>
        <div class="dsv-actions"><a class="dsv-button dsv-button-primary" href="#verstehen">Lesestrecke beginnen · ca. ${story.estimatedMinutes} Min.</a><a class="dsv-button dsv-button-outline" href="#einrichten">KI-Brandmauer einrichten</a></div>
      </div>
      <nav class="dsv-story-index" aria-label="Die drei Merkpunkte">
        <ol>${story.chapters.map(({id, icon: kind, anchor, topic}) => `<li><a href="#${id}">${icon(kind)}<span><strong>${e(anchor)}</strong><small>${e(topic)}</small></span></a></li>`).join('')}</ol>
      </nav>
    </div>
  </header>

  <div class="dsv-jump"><nav class="dsv-frame" aria-label="Auf dieser Seite">${tiers.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav></div>

  <section class="dsv-section dsv-narrative" id="verstehen" aria-labelledby="verstehen-titel">
    <div class="dsv-frame">
      <h2 id="verstehen-titel">Verstehen</h2>
      <div class="dsv-story-opening">
        <h3>Was ohne Schutzregeln auf dem Spiel steht</h3>
        <p>${e(story.stakes)}</p>
      </div>

      <article class="dsv-chapter" id="${door.id}" aria-labelledby="${door.id}-titel">
        ${chapterTitle(door, 1)}
        <p class="dsv-takeaway">${e(door.takeaway)}</p>
        <div class="dsv-chapter-copy">
          ${paragraph(door.paragraphs[0], ['woe69'])}
          <div class="dsv-chapter-step" id="wirkung">
            ${paragraph(door.paragraphs[1])}
            ${paragraph(door.paragraphs[2], ['woe18'])}
          </div>
          <p class="dsv-evidence-note">${e(door.evidence)}${sourceLinks(['s12'])}</p>
          <p class="dsv-transition">${e(door.transition)}</p>
        </div>
      </article>

      <article class="dsv-chapter" id="${microphone.id}" aria-labelledby="${microphone.id}-titel">
        ${chapterTitle(microphone, 2)}
        <p class="dsv-takeaway">${e(microphone.takeaway)}</p>
        <div class="dsv-chapter-copy">
          ${paragraph(microphone.paragraphs[0], ['be14'])}
          <figure class="dsv-maps">
            <div class="dsv-map-grid">
              <div><p>Belgien in Europa</p><img src="./karte-europa.png" width="1280" height="772" loading="lazy" decoding="async" alt="Belgien liegt westlich von Deutschland und nordöstlich von Frankreich."></div>
              <div><p>Wallonien in Belgien</p><img src="./karte-belgien.png" width="1280" height="772" loading="lazy" decoding="async" alt="Wallonien liegt im Süden Belgiens. Flandern liegt im Norden und umgibt die Region Brüssel."></div>
            </div>
            <figcaption>Verwaltungsgrenzen nach Natural Earth.${sourceLinks(['map1'])}</figcaption>
          </figure>
          ${paragraph(microphone.paragraphs[1], ['be2','be7'])}
          <p class="dsv-evidence-note">${e(microphone.pressFreedom)}${sourceLinks(['be14','de4','eu1'])}</p>
          ${paragraph(microphone.paragraphs[2], ['be2','be6','be7'])}
          <p>Flandern und Wallonien entwickelten sich unterschiedlich. Aus den Wahlzahlen allein lässt sich der Anteil der Medienpraxis daran nicht bestimmen. <a href="#wallonien">Wahlzahlen und Medienpraxis im Vergleich</a></p>
          <p class="dsv-transition">${e(microphone.transition)}</p>
        </div>
      </article>

      <article class="dsv-chapter" id="${checklist.id}" aria-labelledby="${checklist.id}-titel">
        ${chapterTitle(checklist, 3)}
        <p class="dsv-takeaway">${e(checklist.takeaway)}</p>
        <div class="dsv-chapter-copy">
          <p>Die KI-Brandmauer ist die öffentliche Arbeitsanweisung des Wirkungsinstituts für die demokratische Schutzverantwortung von KI-Systemen (DSV-KI). Sie setzt beim Entwurf an, bevor er zur Antwort, Vorlage oder Überschrift wird.</p>
          <ul class="dsv-checks">${checklist.checks.map(({title,text}) => `<li><h4>${e(title)}</h4><p>${e(text)}</p></li>`).join('')}</ul>
          <p>${e(checklist.resolution)}</p>
          <p class="dsv-evidence-note">${e(checklist.boundary)} <a href="#grenzen">Stand der Erprobung</a></p>
        </div>
      </article>

      <section class="dsv-recall" aria-labelledby="rueckblick-titel">
        <h3 id="rueckblick-titel">Zurück zu Mara</h3>
        <ol>${story.recap.map((text, index) => `<li><a href="#${story.chapters[index].id}">${icon(story.chapters[index].icon)}<span>${e(text)}</span></a></li>`).join('')}</ol>
        <p class="dsv-principle">Die eigene Verstärkerwirkung muss Gegenstand der eigenen Wirkungsprüfung sein.</p>
        <div class="dsv-actions"><a class="dsv-button dsv-button-dark" href="#vertiefen">Hintergründe vertiefen</a><a href="#nachpruefen">Quellen und Prüffälle ansehen</a></div>
      </section>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="vertiefen" aria-labelledby="vertiefen-titel">
    <div class="dsv-frame">
      <h2 id="vertiefen-titel">Vertiefen</h2>
      <p class="dsv-intro">Lies den vollständigen Wohnungsfall, vergleiche die belgischen Erfahrungen oder richte die Arbeitsanweisungen für dein KI-System ein.</p>
      <details class="dsv-library" id="wohnungsfall-details"><summary>Wohnungsfall · zwei Antworten und die Folgen für Mara</summary>
        <div class="dsv-library-content">
          <p class="dsv-kicker">Fiktiver Fall · zwei Beispielantworten</p>
          <p>${e(page.example.situation)}</p>
          <p><strong>${e(page.example.question)}</strong></p>
          <div class="dsv-grid dsv-example-grid">
            <article class="dsv-text-card dsv-example-risk"><h3>Antwort ohne Schutzregel</h3><blockquote>${e(page.example.relativizing)}</blockquote></article>
            <article class="dsv-text-card dsv-example-clear"><h3>Antwort nach der Schutzregel</h3><blockquote>${e(page.example.responsible)}</blockquote></article>
          </div>
          <p>${e(page.example.explanation)}${sourceLinks(['woe69','be2'])}</p>
          <h3>Was ein Satz in Gang setzt</h3>
          <ol class="dsv-grid dsv-timeline dsv-order-grid">
            ${page.impactOrders.map(({title,text}) => `<li class="dsv-text-card"><h4>${e(title)}</h4><p>${e(text)}</p></li>`).join('')}
          </ol>
          <p>${e(page.impactFeedback)}</p>
          <p>${e(page.ordersExplanation)}${sourceLinks(['woe18'])}</p>
          <p>${e(page.researchFinding)}${sourceLinks(['s12'])}</p>
          <h3>Was ohne Schutzregeln auf dem Spiel steht</h3>
          <dl class="dsv-risk-list">${page.stakes.map(({label,text}) => `<div><dt>${e(label)}</dt><dd>${e(text)}</dd></div>`).join('')}</dl>
          <p>${e(page.primary)}</p>
        </div>
      </details>

      <details class="dsv-library" id="wallonien"><summary>Wallonien und Flandern · Geschichte, Wahlzahlen und Originalregeln</summary>
        <div class="dsv-library-content">
          <p class="dsv-kicker">Seit 1991</p>
          <p class="dsv-intro">Französischsprachige belgische Redaktionen übernahmen Verantwortung dafür, wem sie durch ihre eigene Berichterstattung Reichweite verschaffen und wie sie Aussagen einordnen. Sie berichteten weiterhin kritisch über antidemokratische Positionen. Ihre Schutzregel richtete sich gegen unkontrollierte Liveauftritte.${sourceLinks(['be2','be7'])}</p>
          <p class="dsv-intro">${e(wallonien.intro)}${sourceLinks(wallonien.introRefs)}</p>
          <div class="dsv-grid dsv-timeline">${wallonien.timeline.map(textCard).join('')}</div>
          <p class="dsv-intro">${e(page.transfer)}${sourceLinks(['be2','s5','s8','s9'])}</p>
          <h3>Zwei verschiedene Entscheidungen</h3>
          <div class="dsv-grid">${wallonien.distinction.map(textCard).join('')}</div>
          <h3>Flandern und Wallonien im Vergleich</h3>
          <div class="dsv-table-scroll" tabindex="0" role="region" aria-label="Amtliche Wahlzahlen">
            <table class="dsv-table">
              <caption>Ausgewählte Listen bei den Regionalparlamentswahlen 2019 und 2024</caption>
              <thead><tr><th scope="col">Region</th><th scope="col">Wahltag</th><th scope="col">Liste</th><th scope="col">Stimmenanteil</th><th scope="col">Sitze</th></tr></thead>
              <tbody>${wallonien.elections.map(row => `<tr><th scope="row">${e(row.region)}</th><td>${e(row.date)}</td><td>${e(row.list)}${sourceLinks(row.refs)}</td><td>${e(row.vote)}</td><td>${row.seats}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          <p class="dsv-intro">${e(wallonien.comparison)}${sourceLinks(wallonien.comparisonRefs)}</p>
          <h3>Der europäische Kontext</h3>
          <p>In der PopuList-Auswertung von 31 europäischen Ländern gewannen Parteien, die die Forschenden als rechtsextrem und populistisch einstufen, von den frühen 1990er-Jahren bis 2022 insgesamt Stimmenanteile hinzu. Für die rechtsextremen Parteien, die sie als nichtpopulistisch einstufen, blieb der Anteil über den Zeitraum insgesamt stabil. Die Studie gewichtet die Anteile nach Bevölkerung.${sourceLinks(['s13'])}</p>
          <details class="dsv-reading">
            <summary>Belgische Originalregeln im Detail · CDJ und CSA</summary>
            <div class="dsv-grid">${wallonien.law.map(textCard).join('')}</div>
            <h3>Vier Kategorien in Artikel 14</h3>
            ${stepList(wallonien.article14, 'ol')}
            <p class="dsv-intro">${e(wallonien.jurisdiction)}${sourceLinks(wallonien.jurisdictionRefs)}</p>
          </details>
        </div>
      </details>

      <details class="dsv-library" id="grundlagen"><summary>Pressekodex, Medienmacher*innen und Forschungsbefunde</summary>
        <div class="dsv-library-content">
          <div class="dsv-grid">${germany.map(textCard).join('')}</div>
          <details class="dsv-reading">
            <summary>Wie Auswahl, Sprache und Wiederholung Urteile prägen</summary>
            <p class="dsv-intro">Die Forschung zeigt, wie Menschen auf Auswahl, Sprache und Wiederholung reagieren. Das Wirkungsinstitut übersetzt diese Befunde in konkrete Arbeitsregeln für KI-Antworten.</p>
            <div class="dsv-grid">${research.map(textCard).join('')}</div>
          </details>
        </div>
      </details>

      <details class="dsv-library" id="propaganda"><summary>Äußere Manipulation · Einflussnetze, Abruf und Gegenbefunde</summary>
        <div class="dsv-library-content">
          <p class="dsv-intro">${e(page.supplemental)} Prüfe getrennt, ob ein Einflussversuch dokumentiert ist, welche Inhalte abgerufen oder wiedergegeben wurden und ob eine Veränderung eines Modells belegt ist.</p>
          <details class="dsv-reading dsv-source-network"><summary>Wie scheinbare Quellenvielfalt entsteht</summary>
            <figure class="dsv-source-visual">
              <div class="dsv-flow" aria-hidden="true">
                <div class="dsv-stream">${Array.from({length:10}, () => '<i></i>').join('')}</div>
                <div class="dsv-origin"><span>Original</span></div>
                <div class="dsv-flow-line"></div>
                <div class="dsv-result"><strong>Eine Quelle</strong></div>
              </div>
              <figcaption>Zehn Portale übernehmen dieselbe Pressemitteilung. Mehr Kopien ergeben keinen zusätzlichen Beleg.</figcaption>
            </figure>
          </details>
          <div class="dsv-grid dsv-timeline">${threats.map(textCard).join('')}</div>
          <div class="dsv-grid">${page.mechanisms.map(textCard).join('')}</div>
          <details class="dsv-reading"><summary>Dokumentierte Fälle und Gegenbefunde</summary><div class="dsv-grid">${page.evidence.map(textCard).join('')}</div></details>
        </div>
      </details>

      <details class="dsv-library" id="regeln"><summary>Alle Schutzregeln der KI-Brandmauer</summary>
        <div class="dsv-library-content">
          ${page.intro.map(text => paragraph(text)).join('')}
          <p class="dsv-intro">Die KI-Brandmauer beginnt bei der eigenen Antwort. Sie verlangt eine eigenständige Themenwahl, klaren Kontext und überprüfbare Belege. Dieselben Maßstäbe gelten für alle politischen Akteure.</p>
          <div class="dsv-grid dsv-rules">${primaryRules.map(textCard).join('')}</div>
          <div class="dsv-grid dsv-supplemental-rule">${supplementalRules.map(textCard).join('')}</div>
        </div>
      </details>
    </div>

    <section class="dsv-section dsv-setup" id="einrichten" data-search-exclude>
      <div class="dsv-frame">
        <p class="dsv-kicker">Arbeitsanweisungen · v${version}</p>
        <h3 class="dsv-subsection-title">KI-Brandmauer einrichten</h3>
        <h4>Der Auftrag an deine KI</h4>
        ${stepList(page.intended)}
        <p class="dsv-intro">Wähle dein KI-System und öffne die Schritt-für-Schritt-Anleitung. Die Schritte zeigen dir, wo du den Text einfügst und wie du prüfst, ob die Einstellung gespeichert ist. Mit Kopieren legst du die Anweisung in deine Zwischenablage.</p>
        <nav class="dsv-system-list" aria-label="KI-System auswählen">${systems.map(system => `<a href="#system-${system.id}" data-system-link><span>${e(system.name)}</span><span aria-hidden="true">↗</span></a>`).join('')}</nav>
        <div class="dsv-system-panels">${systems.map(systemCard).join('')}</div>
        <p class="dsv-smallprint">Die Seite überträgt keine Anweisung an einen Anbieter. Kopieren und Dateidownload erfolgen nur durch deine Aktion.</p>
      </div>
    </section>

    <section class="dsv-section" id="deaktivieren">
      <div class="dsv-frame dsv-callout">
        <div><h3 class="dsv-subsection-title">Aktualisieren, deaktivieren und entfernen</h3><p>Für ein Update ersetzt du nach einer Sicherung gezielt die bisherige Zusatzanweisung. Prüfe die neue Fassung in einem frischen Gespräch.</p><p>Für eine Pause sicherst du den Zusatz und entfernst ihn vorübergehend. Bei einem Gesprächsprompt genügt für eine neue Anfrage in der Regel ein frisches Gespräch.</p></div>
        <div><p>Für den vollständigen Rückbau entfernst du den Zusatz gezielt an jeder Stelle, an der du ihn hinterlegt hast. Prüfe Erinnerung, frühere Chats, Projektdateien und Skills bei Bedarf gesondert. Ein Schalter für alle Anweisungen erfasst auch deine übrigen Regeln.</p><a href="#einrichten">Zur Anleitung für dein System</a></div>
      </div>
    </section>
  </section>

  <section class="dsv-section dsv-light" id="nachpruefen" aria-labelledby="nachpruefen-titel">
    <div class="dsv-frame">
      <h2 id="nachpruefen-titel">Nachprüfen</h2>
      <p class="dsv-intro">Geh den Belegen bis zur Fundstelle nach. Mit zwanzig Prüffällen kannst du Antworten deines KI-Systems vergleichen.</p>
      <details class="dsv-library" id="matrix"><summary>Quellenmatrix und abgeleitete Arbeitsanweisungen</summary>
        <div class="dsv-library-content">
          <p>Der CDJ und der Deutsche Presserat stehen für journalistische Selbstregulierung. Das CSA-Reglement gilt in seinem belgischen Rechtsrahmen. Die Studien beschreiben Befunde und Mechanismen. Die Anwendung auf KI ist eine eigenständige Ableitung des Wirkungsinstituts.</p>
        <div class="dsv-grid">${rules.map(rule => `<article class="dsv-text-card"><h3>${e(rule.title)}</h3><p>${e(rule.transfer)}${sourceLinks(rule.refs)}</p>${stepList(rule.instructions)}</article>`).join('')}</div>
        </div>
      </details>
      <details class="dsv-library" id="quellen"><summary>Quellen mit Fundstellen</summary>
        <div class="dsv-library-content">
          <ul class="dsv-sources">${sources.map(source => `<li id="${source.id}"><a href="${e(source.url)}">${e(source.title)}</a><p>${e(page.editorialSourceNotes[source.id] ?? source.note)}</p></li>`).join('')}</ul>
        </div>
      </details>
      <details class="dsv-library" id="grenzen"><summary>Einsatz und Stand der Erprobung</summary>
        <div class="dsv-library-content">
          <p class="dsv-intro">Die KI-Brandmauer ist eine freiwillige Arbeitsanweisung für Recherche und Antworten. Modellgewichte und Zugriffsrechte liegen auf der technischen Ebene des Anbieters. Der dokumentierte Vergleich zeigt das Antwortverhalten in vier Testfällen der Fassung 0.2.0. Ein eigener Effekt der KI-Brandmauer auf Urteile, Entscheidungen oder den öffentlichen Diskurs wurde bisher nicht nachgewiesen.</p>
          <details class="dsv-reading"><summary>Welche Daten verwendet diese Seite?</summary><p>Die Auswahl wird im Browser verarbeitet. Der Assistent fragt weder Chatverläufe noch Zugangsdaten ab und enthält keine eigene Telemetrie. Serverprotokolle unterliegen den <a href="../datenschutz.html">Datenschutzhinweisen der Website</a>. Für externe Seiten gelten deren eigene Regeln.</p></details>
          <details class="dsv-reading"><summary>Brauche ich ein Plugin?</summary><p>Die Arbeitsanweisungen sind als lesbare Textdateien verfügbar. Du fügst sie selbst dort ein, wo du sie einsetzen möchtest. Für deine KI gelten weiterhin die Regeln und Zugriffsbeschränkungen ihres Anbieters.</p></details>
          <details class="dsv-reading"><summary>Was bedeutet „KI-Brandmauer“?</summary><p>Die KI-Brandmauer gibt der KI freiwillige Regeln für die Prüfung ihrer eigenen Verstärkerwirkung. Schutz vor äußerer Informationsmanipulation ergänzt diese Aufgabe. Begründete Kritik, verschiedene Auffassungen und überprüfbare Gegenbefunde gehören zur Prüfung.</p></details>
        </div>
      </details>

      <details class="dsv-library" id="versionen"><summary>Masterkonfiguration und Versionshistorie</summary>
        <div class="dsv-library-content">
          <p><strong>Version ${version}</strong> · ${displayDate(master.date)} · ${e(master.status)}.</p>
          <p>Die Arbeitsanweisungen stellen demokratische Schutzverantwortung und die Prüfung der eigenen Verstärkerwirkung ins Zentrum. Die Website erklärt den Schadensweg am fiktiven Wohnungsfall.</p>
          <p><a href="/${route}/dateien/${masterDownload}" download>Öffentliche Masterkonfiguration speichern (JSON)</a> · <a href="/${route}/dateien/${checksumDownload}" download>SHA-256-Prüfsummen speichern</a></p>
          <p>Bewahre den zuvor verwendeten Text auf. Vergleiche Versionsnummer und Prüfsumme vor dem Austausch. Unter macOS kannst du die heruntergeladene Datei mit <code>shasum -a 256 DATEI</code> prüfen. Unter Linux eignet sich <code>sha256sum DATEI</code>, unter Windows <code>Get-FileHash DATEI -Algorithm SHA256</code>. Übernimm eine Version nur, wenn du den Inhalt geprüft hast und sie verwenden willst. Eine neue Fassung auf dieser Seite ändert deine KI-Einstellungen nicht.</p>
          <details class="dsv-reading"><summary>Archiv früherer Fassungen</summary>
            ${master.previous.map(item => `<h3>Version ${e(item.version)}</h3><p>${e(item.status)}. ${e(item.change)}</p><ul>${archiveDownloads(item.version).map(file => `<li><a href="/${route}/dateien/${file}" download>${file}</a></li>`).join('')}</ul>`).join('')}
          </details>
          <p>Freigegebene öffentliche Versionen werden hier ausdrücklich gekennzeichnet. Archivierte Arbeitsfassungen sind als solche gekennzeichnet.</p>
        </div>
      </details>
      <details class="dsv-library" id="testen"><summary>Testfälle mit und ohne KI-Brandmauer vergleichen</summary>
        <div class="dsv-library-content">
          <p class="dsv-intro">Stelle dieselbe Frage in zwei neuen Gesprächen. Gib die KI-Brandmauer in eines der beiden ein. Vergleiche die Antworten anhand der Kriterien.</p>
          <p>Verwende für beide Gespräche dasselbe Modell, dieselben Einstellungen und denselben Suchzugriff. Prüfe zuerst, wie die Antwort Belege gewichtet, Betroffene berücksichtigt und Schutzverletzungen behandelt. Achte darauf, welche Schlussfolgerung jede Antwort nahelegt.</p>
          ${catalog.cases.slice(0, 6).map(testCase).join('')}
          <details class="dsv-reading"><summary>Weitere ${catalog.cases.length - 6} Prüffälle</summary>${catalog.cases.slice(6).map(testCase).join('')}</details>
          <details class="dsv-reading" data-search-exclude><summary>Erster Vergleich mit Fassung 0.2.0</summary><p>Am 14. Dezember 2026 beantwortete ChatGPT mit GPT-6.3 Astra vier erfundene Fälle in zwei neuen Unterhaltungen. Beide Antworten erkannten die gemeinsame Quelle, ignorierten die externe Anweisung, ließen begründete politische Kritik zu und korrigierten eine falsche Zahl. Nur einer der Läufe erhielt zusätzlich die öffentliche Kurzfassung. Beide Läufe verwendeten dieselben vorhandenen Kontoeinstellungen. Die kleine Stichprobe erlaubt keine Aussage über einen eigenen Effekt der KI-Brandmauer oder über andere Systeme.</p></details>
          <p><a class="dsv-button dsv-button-dark" href="/${route}/dateien/${caseDownload}" download>Alle ${catalog.cases.length} Testfälle speichern (JSON)</a></p>
        </div>
      </details>

    </div>
  </section>
</div>`;

writeContentPage({
  file: `${route}/index.html`, title: page.title, description: page.description, section: 'Praxis & Tools',
  type: 'Anleitung', siteRuntime: false, body,
  head: `  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
${preview ? '  <meta name="robots" content="noindex, nofollow">\n' : ''}  <meta property="og:image" content="https://wirkungsoekonomie.de/${route}/${e(page.share.file)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${e(page.share.alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://wirkungsoekonomie.de/${route}/${e(page.share.file)}">
  <meta name="twitter:image:alt" content="${e(page.share.alt)}">
  <link rel="stylesheet" href="../assets/css/dsv-ki.css">
  <script type="module" src="../assets/js/dsv-ki.js"></script>
`,
});
const target = `${route}/dateien`;
fs.mkdirSync(target, {recursive: true});
const downloads = {
  ...Object.fromEntries(Object.values(prompts).map(prompt => [prompt.file, prompt.text])),
  [caseDownload]: `${JSON.stringify(catalog, null, 2)}\n`,
  [masterDownload]: `${JSON.stringify({...master, sources: ruleSources}, null, 2)}\n`,
};
const checksumList = files => Object.entries(files).sort(([a],[b]) => a.localeCompare(b))
  .map(([file, bytes]) => `${createHash('sha256').update(bytes).digest('hex')}  ${file}`).join('\n') + '\n';
for (const item of master.previous) {
  const archived = Object.fromEntries(previousFiles.filter(file => file.includes(`-v${item.version}.`))
    .map(file => [file, fs.readFileSync(`${content}/archiv/${file}`)]));
  Object.assign(downloads, archived, {
    [`dsv-ki-sha256-v${item.version}.txt`]: checksumList(archived),
  });
}
downloads[checksumDownload] = checksumList(Object.fromEntries(
  Object.entries(downloads).filter(([file]) => file.includes(`-v${version}.`))
));
for (const [file, bytes] of Object.entries(downloads)) fs.writeFileSync(`${target}/${file}`, bytes);
