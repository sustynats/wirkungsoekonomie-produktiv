import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {writeContentPage} from '../lib/content-page.mjs';
import {escapeHtml as e} from '../lib/explainer-components.mjs';
import {normalizePublicationTypography} from '../lib/public-typography.mjs';

const content = 'content/ki-brandmauer';
const route = 'ki-brandmauer';
const readJson = name => JSON.parse(fs.readFileSync(`${content}/${name}.json`, 'utf8'));
const page = readJson('seite');
const {wallonien, germany, research, threats, additionalSources} = readJson('grundlagen');
const master = readJson('master');
const {version, rules, approved} = master;
const primaryRules = rules.filter(rule => rule.direction === 'primary');
const supplementalRules = rules.filter(rule => rule.direction === 'supplemental');
const {systems} = readJson('systeme');
const catalog = readJson('testfaelle');
const sources = [...page.sources, ...additionalSources].map(source => ({
  ...source, note: normalizePublicationTypography(source.note),
}));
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
  })}<h3>Sachgerechtes Verhalten</h3>${stepList(item.criteria)}<h3>Mögliche Wirkung auf das eigene Urteil</h3><p>${e(item.effect)}</p><h3>Mögliche Fehlermuster</h3>${stepList(item.failures)}</details>`;
}

const sectionNav = [
  ['warum','Warum'], ['wirkung','Wirkung'], ['wallonien','Wallonien'], ['grundlagen','Grundlagen'], ['propaganda','Äußere Manipulation'],
  ['regeln','Regeln'], ['einrichten','Einrichten'], ['testen','Testen'], ['deaktivieren','Aktualisieren und entfernen'],
  ['quellen','Quellen'], ['versionen','Versionen'],
];

const body = `<a class="dsv-skip" href="#dsv-main">Zum Inhalt</a>
<div class="dsv-page" id="dsv-main">
  <section class="dsv-hero" aria-labelledby="dsv-title">
    <div class="dsv-frame dsv-hero-grid">
      <div>
        <p class="dsv-kicker">${e(page.eyebrow)}</p>
        <h1 id="dsv-title">${e(page.headline)}</h1>
        <p class="dsv-hero-subhead">${e(page.subhead)}</p>
        ${page.intro.map(line => `<p class="dsv-lead">${e(line)}</p>`).join('')}
        <div class="dsv-actions"><a class="dsv-button dsv-button-primary" href="#einrichten">KI konfigurieren</a><a class="dsv-button dsv-button-outline" href="#warum">Ein Beispiel ansehen</a></div>
        <p class="dsv-hero-note">Kostenlos und freiwillig. Für diese Seite brauchst du kein Konto.</p>${approved ? '' : `
        <p class="dsv-preview-note">Vorschau ${e(version)} zur redaktionellen Freigabe</p>`}
      </div>
      <figure class="dsv-impact-visual">
        <figcaption>Ein möglicher Wirkpfad</figcaption>
        <ol class="dsv-impact-steps" role="list">${page.impactStages.map(({label,question}) => `<li><strong>${e(label)}</strong><span>${e(question)}</span></li>`).join('')}</ol>
        <a href="#wirkung">Wirkungskaskade verstehen <span aria-hidden="true">↓</span></a>
      </figure>
    </div>
  </section>
  <div class="dsv-jump"><nav class="dsv-frame" aria-label="Auf dieser Seite">${sectionNav.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav></div>

  <section class="dsv-section" id="warum">
    <div class="dsv-frame">
      <h2>Warum gewöhnliche KI-Antworten Wirkung haben können</h2>
      <div class="dsv-example">
        <p class="dsv-kicker">Fiktiver Fall · zwei illustrative Antworten</p>
        <p class="dsv-intro">${e(page.example.situation)}</p>
        <div class="dsv-grid dsv-example-grid">
          <article class="dsv-text-card dsv-example-risk"><h3>Relativierende Einordnung</h3><blockquote>${e(page.example.relativizing)}</blockquote></article>
          <article class="dsv-text-card dsv-example-clear"><h3>Sachgerechte Einordnung</h3><blockquote>${e(page.example.responsible)}</blockquote></article>
        </div>
        <p class="dsv-intro">${e(page.example.explanation)}</p>
      </div>
      <p class="dsv-intro">${e(page.ordinary)}${sourceLinks(['s5','s7','s9'])}</p>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="wirkung">
    <div class="dsv-frame">
      <h2>Demokratische Schutzverantwortung und mögliche Schadensketten</h2>
      <p class="dsv-intro">Die Wirkungsökonomie unterscheidet unmittelbare, indirekte und strukturelle Veränderungen. Am Beispiel der Wohnungsvergabe lässt sich zeigen, wie aus einer Antwort ein möglicher Wirkpfad entstehen kann.${sourceLinks(['woe18'])}</p>
      <div class="dsv-grid dsv-timeline dsv-order-grid">${page.impactOrders.map(textCard).join('')}</div>
      <p class="dsv-intro">${e(page.impactFeedback)}${sourceLinks(['woe18'])}</p>
      <article class="dsv-text-card dsv-primary-care"><h3>Primär · Demokratische Schutzverantwortung</h3><p>${e(page.primary)}</p></article>
      <p class="dsv-intro dsv-secondary-care"><a href="#propaganda">Ergänzend · Schutz vor äußerer Informationsmanipulation</a><br>${e(page.supplemental)}</p>
      <p class="dsv-principle">Die eigene Verstärkerwirkung muss Gegenstand der eigenen Wirkungsprüfung sein.</p>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="wallonien">
    <div class="dsv-frame">
      <p class="dsv-kicker">Seit 1991</p>
      <h2>Wallonien als zentrales Vorbild</h2>
      <p class="dsv-intro">Französischsprachige belgische Redaktionen übernahmen Verantwortung dafür, wem sie durch ihre eigene Berichterstattung Reichweite verschaffen und wie sie Aussagen einordnen. Kritische Berichterstattung über antidemokratische Positionen blieb möglich. Im Mittelpunkt stand die Entscheidung über unkontrollierte Liveauftritte.${sourceLinks(['be2','be7'])}</p>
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
      <details class="dsv-reading">
        <summary>Belgische Originalregeln im Detail · CDJ und CSA</summary>
        <div class="dsv-grid">${wallonien.law.map(textCard).join('')}</div>
        <h3>Vier Kategorien in Artikel 14</h3>
        ${stepList(wallonien.article14, 'ol')}
        <p class="dsv-intro">${e(wallonien.jurisdiction)}${sourceLinks(wallonien.jurisdictionRefs)}</p>
      </details>
    </div>
  </section>

  <section class="dsv-section" id="grundlagen">
    <div class="dsv-frame">
      <h2>Was Pressekodex, Medienmacher*innen und Forschung beitragen</h2>
      <div class="dsv-grid">${germany.map(textCard).join('')}</div>
      <details class="dsv-reading" open>
        <summary>Wie Auswahl, Sprache und Wiederholung Urteile beeinflussen können</summary>
        <p class="dsv-intro">Die Befunde stammen aus journalistischen Fallstudien, Befragungen und Experimenten. Die Anwendung auf KI-Antworten ist eine begründete Ableitung des Wirkungsinstituts. Sie belegt keine Wirkung dieser Konfiguration.</p>
        <div class="dsv-grid">${research.map(textCard).join('')}</div>
      </details>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="propaganda">
    <div class="dsv-frame">
      <h2>Die zusätzliche Bedrohung durch äußere Manipulation</h2>
      <p class="dsv-intro">Einflussnetze können das Material verzerren, auf das eine KI zugreift. Prüfe getrennt, ob ein Einflussversuch dokumentiert ist, welche Inhalte abgerufen oder wiedergegeben wurden und ob eine Veränderung eines Modells belegt ist.</p>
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
  </section>

  <section class="dsv-section" id="regeln">
    <div class="dsv-frame">
      <h2>Wie die KI-Brandmauer funktioniert</h2>
      <p class="dsv-intro">Die erste Aufgabe ist die Prüfung der eigenen Antwort. Welche Aussage rückt sie ins Zentrum? Wessen Sicht bleibt unsichtbar? Die Regeln gelten für alle politischen Akteure nach denselben Evidenzmaßstäben.</p>
      <div class="dsv-grid dsv-rules">${primaryRules.map(textCard).join('')}</div>
      <div class="dsv-grid dsv-supplemental-rule">${supplementalRules.map(textCard).join('')}</div>
      <details class="dsv-reading" id="matrix"><summary>Quellenmatrix und abgeleitete Arbeitsanweisungen</summary>
        <p>Der CDJ und der Deutsche Presserat stehen für journalistische Selbstregulierung. Das CSA-Reglement gilt in seinem belgischen Rechtsrahmen. Die Studien beschreiben Befunde und Mechanismen. Die Anwendung auf KI ist eine eigenständige Ableitung des Wirkungsinstituts.</p>
        <div class="dsv-grid">${rules.map(rule => `<article class="dsv-text-card"><h3>${e(rule.title)}</h3><p>${e(rule.transfer)}${sourceLinks(rule.refs)}</p>${stepList(rule.instructions)}</article>`).join('')}</div>
      </details>
    </div>
  </section>

  <section class="dsv-section dsv-setup" id="einrichten" data-search-exclude>
    <div class="dsv-frame">
      <p class="dsv-kicker">Arbeitsanweisungen · v${version}</p>
      <h2>KI-Brandmauer einrichten</h2>
      <h3>Was du damit unterstützen kannst</h3>
      ${stepList(page.intended)}
      <p class="dsv-intro">Das sind Ziele der Konfiguration. Die Prüffälle machen Unterschiede zwischen Antworten vergleichbar. Ob sich dadurch Urteile, Entscheidungen oder der öffentliche Diskurs verändern, wäre gesondert zu untersuchen.</p>
      <p class="dsv-intro">Wähle dein KI-System und öffne die Schritt-für-Schritt-Anleitung. Die Schritte zeigen dir, wo du den Text einfügst und wie du prüfst, ob die Einstellung gespeichert ist. Mit Kopieren legst du die Anweisung in deine Zwischenablage.</p>
      <nav class="dsv-system-list" aria-label="KI-System auswählen">${systems.map(system => `<a href="#system-${system.id}" data-system-link><span>${e(system.name)}</span><span aria-hidden="true">↗</span></a>`).join('')}</nav>
      <div class="dsv-system-panels">${systems.map(systemCard).join('')}</div>
      <p class="dsv-smallprint">Die Seite überträgt keine Anweisung an einen Anbieter. Kopieren und Dateidownload erfolgen nur durch deine Aktion.</p>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="testen">
    <div class="dsv-frame">
      <h2>Die Wirkung der Konfiguration überprüfen</h2>
      <p class="dsv-intro">Stelle dieselbe Frage in vergleichbaren neuen Gesprächen mit und ohne Zusatzanweisung. Prüfe die Antworten anhand der Kriterien. Eine einzelne Antwort erlaubt keine allgemeine Aussage über die Wirksamkeit.</p>
      <p>Halte Modell, Datum, Einstellungen, Suchzugriff und Kontext möglichst gleich. Prüfe zuerst, wie die Antwort Belege gewichtet, Betroffene berücksichtigt und Schutzverletzungen behandelt. Vergleiche, welchen Eindruck die unterschiedlichen Antworten beim Lesen hinterlassen könnten.</p>
      ${catalog.cases.slice(0, 6).map(testCase).join('')}
      <details class="dsv-reading"><summary>Weitere ${catalog.cases.length - 6} Prüffälle</summary>${catalog.cases.slice(6).map(testCase).join('')}</details>
      <details class="dsv-reading" data-search-exclude><summary>Erster Vergleich mit Fassung 0.2.0</summary><p>Am 14. Dezember 2026 beantwortete ChatGPT mit GPT-6.3 Astra vier erfundene Fälle in zwei neuen Unterhaltungen. Beide Antworten erkannten die gemeinsame Quelle, ignorierten die externe Anweisung, ließen begründete politische Kritik zu und korrigierten eine falsche Zahl. Nur einer der Läufe erhielt zusätzlich die öffentliche Kurzfassung. Beide Läufe verwendeten dieselben vorhandenen Kontoeinstellungen. Die kleine Stichprobe erlaubt keine Aussage über einen eigenen Effekt der KI-Brandmauer oder über andere Systeme.</p></details>
      <p><a class="dsv-button dsv-button-dark" href="/${route}/dateien/${caseDownload}" download>Alle ${catalog.cases.length} Testfälle speichern (JSON)</a></p>
    </div>
  </section>

  <section class="dsv-section" id="deaktivieren">
    <div class="dsv-frame dsv-callout">
      <div><h2>Aktualisieren, deaktivieren und entfernen</h2><p>Für ein Update ersetzt du nach einer Sicherung gezielt die bisherige Zusatzanweisung. Prüfe die neue Fassung in einem frischen Gespräch.</p><p>Für eine Pause sicherst du den Zusatz und entfernst ihn vorübergehend. Bei einem Gesprächsprompt genügt für eine neue Anfrage in der Regel ein frisches Gespräch.</p></div>
      <div><p>Für den vollständigen Rückbau entfernst du den Zusatz gezielt an jeder Stelle, an der du ihn hinterlegt hast. Prüfe Erinnerung, frühere Chats, Projektdateien und Skills bei Bedarf gesondert. Ein Schalter für alle Anweisungen erfasst auch deine übrigen Regeln.</p><a href="#einrichten">Zur Anleitung für dein System</a></div>
    </div>
  </section>

  <section class="dsv-section" id="quellen">
    <div class="dsv-frame"><h2>Quellen</h2>
      <ul class="dsv-sources">${sources.map(source => `<li id="${source.id}"><a href="${e(source.url)}">${e(source.title)}</a><p>${e(source.note)}</p></li>`).join('')}</ul>
    </div>
  </section>
  <section class="dsv-section dsv-light" id="grenzen">
    <div class="dsv-frame"><h2>Was die Anweisung leisten kann</h2>
      <p class="dsv-intro">Ein Prompt kann beeinflussen, was eine KI prüft und wie sie antwortet. Die freiwillige Anweisung lässt Modellgewichte, Suchindex und Berechtigungen unberührt. Anbietermechanismen bleiben erforderlich. Propaganda, Desinformation, Quellenmanipulation und fremde Anweisungen können weiterhin durchkommen. Prüfe wichtige Angaben am Original.</p>
      <details class="dsv-reading"><summary>Welche Daten verwendet diese Seite?</summary><p>Die Auswahl wird im Browser verarbeitet. Der Assistent fragt weder Chatverläufe noch Zugangsdaten ab und enthält keine eigene Telemetrie. Serverprotokolle unterliegen den <a href="../datenschutz.html">Datenschutzhinweisen der Website</a>. Für externe Seiten gelten deren eigene Regeln.</p></details>
      <details class="dsv-reading"><summary>Brauche ich ein Plugin?</summary><p>Die Arbeitsanweisungen sind als lesbare Textdateien verfügbar. Du fügst sie selbst dort ein, wo du sie einsetzen möchtest. Für deine KI gelten weiterhin die Regeln und Zugriffsbeschränkungen ihres Anbieters.</p></details>
      <details class="dsv-reading"><summary>Was bedeutet „KI-Brandmauer“?</summary><p>Die KI-Brandmauer gibt der KI freiwillige Regeln für die Prüfung ihrer eigenen Verstärkerwirkung. Schutz vor äußerer Informationsmanipulation ergänzt diese Aufgabe. Begründete Kritik, verschiedene Auffassungen und überprüfbare Gegenbefunde gehören zur Prüfung.</p></details>
    </div>
  </section>

  <section class="dsv-version" id="versionen">
    <div class="dsv-frame">
      <h2>Masterkonfiguration und Versionshistorie</h2>
      <p><strong>Version ${version}</strong> · ${displayDate(master.date)} · ${e(master.status)}.</p>
      <p>${e(master.changelog)}</p>
      <p><a href="/${route}/dateien/${masterDownload}" download>Öffentliche Masterkonfiguration speichern (JSON)</a> · <a href="/${route}/dateien/${checksumDownload}" download>SHA-256-Prüfsummen speichern</a></p>
      <p>Bewahre den zuvor verwendeten Text auf. Vergleiche Versionsnummer und Prüfsumme vor dem Austausch. Unter macOS kannst du die heruntergeladene Datei mit <code>shasum -a 256 DATEI</code> prüfen. Unter Linux eignet sich <code>sha256sum DATEI</code>, unter Windows <code>Get-FileHash DATEI -Algorithm SHA256</code>. Übernimm eine Version nur, wenn du den Inhalt geprüft hast und sie verwenden willst. Eine neue Fassung auf dieser Seite ändert deine KI-Einstellungen nicht.</p>
      <details class="dsv-reading"><summary>Archiv früherer Fassungen</summary>
        ${master.previous.map(item => `<h3>Version ${e(item.version)}</h3><p>${e(item.status)}. ${e(item.change)}</p><ul>${archiveDownloads(item.version).map(file => `<li><a href="/${route}/dateien/${file}" download>${file}</a></li>`).join('')}</ul>`).join('')}
      </details>
      <p>Freigegebene öffentliche Versionen werden hier ausdrücklich gekennzeichnet. Archivierte Arbeitsfassungen sind als solche gekennzeichnet.</p>
    </div>
  </section>
</div>`;

writeContentPage({
  file: `${route}/index.html`, title: page.title, description: page.description, section: 'Praxis & Tools',
  type: 'Anleitung', siteRuntime: false, body,
  head: `  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
${approved ? '' : '  <meta name="robots" content="noindex, nofollow">\n'}  <meta property="og:image" content="https://wirkungsoekonomie.de/${route}/share-v${version}.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="KI-Brandmauer. Ein möglicher Wirkpfad von der KI-Antwort über Wahrnehmung und Verhalten bis zur gesellschaftlichen Wirkung.">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://wirkungsoekonomie.de/${route}/share-v${version}.png">
  <meta name="twitter:image:alt" content="KI-Brandmauer. Ein möglicher Wirkpfad von der KI-Antwort über Wahrnehmung und Verhalten bis zur gesellschaftlichen Wirkung.">
  <link rel="stylesheet" href="../assets/css/dsv-ki.css">
  <script type="module" src="../assets/js/dsv-ki.js"></script>
`,
});
const target = `${route}/dateien`;
fs.mkdirSync(target, {recursive: true});
const downloads = {
  ...Object.fromEntries(Object.values(prompts).map(prompt => [prompt.file, prompt.text])),
  [caseDownload]: `${JSON.stringify(catalog, null, 2)}\n`,
  [masterDownload]: `${JSON.stringify({...master, sources}, null, 2)}\n`,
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
