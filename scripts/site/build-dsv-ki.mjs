import fs from 'node:fs';
import {writeContentPage} from '../lib/content-page.mjs';
import {escapeHtml as e} from '../lib/explainer-components.mjs';

const content = 'content/ki-brandmauer';
const route = 'ki-brandmauer';
const readJson = name => JSON.parse(fs.readFileSync(`${content}/${name}.json`, 'utf8'));
const page = readJson('seite');
const {version, systems} = readJson('systeme');
const catalog = readJson('testfaelle');
const date = new Intl.DateTimeFormat('de-DE', {dateStyle:'long', timeZone:'UTC'});
const displayDate = value => date.format(new Date(value));
const plainPrompt = name => fs.readFileSync(`${content}/prompts/${name}`, 'utf8');
const long = plainPrompt('lang.md');
const filename = (kind, ext) => `dsv-ki-${kind}-v${version}.${ext}`;
const prompts = {
  'prompts/kurz.txt': {name: 'Kurzfassung', file: filename('kurz', 'txt'), text: plainPrompt('kurz.txt')},
  'prompts/lang.md': {name: 'Langfassung', file: filename('lang', 'md'), text: long},
  'prompts/codex-agents-block.md': {name: 'AGENTS.md-Block', file: filename('agents', 'md'), text: `<!-- DSV-KI START v${version} -->\n\n${long.trimEnd()}\n\n<!-- DSV-KI ENDE -->\n`},
};

if (catalog.version !== version || Object.values(prompts).some(prompt => !prompt.text.includes(`v${version}`))) {
  throw Error('Die Fassungen im DSV-KI-Paket stimmen nicht überein.');
}
if (prompts['prompts/kurz.txt'].text.length > 1500) throw Error('Die Kurzfassung überschreitet 1.500 Zeichen.');

const stepList = (items, tag = 'ul') => `<${tag}>${items.map(value => `<li>${e(value)}</li>`).join('')}</${tag}>`;
const textCard = ({title, text, refs = []}) => `<article class="dsv-text-card"><h3>${e(title)}</h3><p>${e(text)}${refs.map(id => {
  const source = page.sources.find(item => item.id === id);
  if (!source) throw Error(`Fehlender DSV-KI-Quellenverweis ${id}`);
  return ` <a class="dsv-cite" href="#${id}" aria-label="Quelle ${e(source.title)}">[${id.slice(1)}]</a>`;
}).join('')}</p></article>`;

function promptBox({id, text, file, label}) {
  return `<div class="dsv-prompt" data-dsv-prompt>
    <textarea id="${id}" readonly rows="5" spellcheck="false" aria-label="${e(label)}">
${e(text)}</textarea>
    <div class="dsv-prompt-actions">
      <button type="button" class="dsv-small-button" data-copy-for="${id}" hidden>Kopieren</button>${file ? `
      <a class="dsv-small-button" href="dateien/${file}" download>Datei speichern</a>` : ''}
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
        <h4>Einrichten</h4>
        ${stepList(system.install, 'ol')}${system.docs.length ? `
        <ul class="dsv-docs">${system.docs.map((url, index) => `<li><a href="${e(url)}">${index ? 'Ergänzende Anleitung' : 'Offizielle Anleitung'}</a></li>`).join('')}</ul>` : ''}
        <p><a href="#testen">Mit Testfragen prüfen</a> · <a href="#rueckbau-${system.id}" data-open-rueckbau>Deaktivieren und entfernen</a></p>
      </div>
      <div class="dsv-files" aria-label="Arbeitsanweisungen für ${e(system.name)}">${files}</div>
    </div>
    <details class="dsv-rueckbau" id="rueckbau-${system.id}">
      <summary>Testen, pausieren und entfernen</summary>
      <h4>Testen</h4><p>${e(system.test)}</p>
      <h4>Pausieren</h4>${stepList(system.pause)}
      <h4>Vollständig entfernen</h4>${stepList(system.remove)}
      <h4>Grenzen</h4>${stepList(system.limitations)}
    </details>
  </article>`;
}

const caseDownload = filename('testfaelle', 'json');
const cases = catalog.cases.filter(testCase => ['T01', 'T03', 'T08'].includes(testCase.id));
const sectionNav = [
  ['einrichten', 'Einrichten'], ['warum', 'Hintergrund'], ['grundlagen', 'Grundlagen'],
  ['regeln', 'Regeln'], ['testen', 'Testen'], ['deaktivieren', 'Entfernen'], ['quellen', 'Quellen'],
];

const body = `<a class="dsv-skip" href="#dsv-main">Zum Inhalt</a>
<div class="dsv-page" id="dsv-main">
  <section class="dsv-hero" aria-labelledby="dsv-title">
    <div class="dsv-frame dsv-hero-grid">
      <div>
        <p class="dsv-kicker">${e(page.eyebrow)}</p>
        <h1 id="dsv-title">${e(page.title).replace('Demokratische ', '<span>Demokratische</span> ').replace('Schutzverantwortung', 'Schutz&shy;verantwortung')}</h1>
        <p class="dsv-lead">${e(page.intro)}</p>
        <div class="dsv-actions"><a class="dsv-button dsv-button-primary" href="#einrichten">KI konfigurieren</a><a class="dsv-button dsv-button-outline" href="#warum">Warum das nötig ist</a></div>
        <p class="dsv-hero-note">Kostenlos und freiwillig. Für diese Seite brauchst du kein Konto.</p>
      </div>
      <div class="dsv-hero-visual">
        <p class="dsv-visual-title">Zehn Meldungen. Eine Quelle.</p>
        <div class="dsv-flow" aria-hidden="true">
          <div class="dsv-stream">${Array.from({length:10}, () => '<i></i>').join('')}</div>
          <div class="dsv-origin"><span>Original</span></div>
          <div class="dsv-flow-line"></div>
          <div class="dsv-result"><span>Belege</span><strong>prüfen</strong></div>
        </div>
        <p>Mehr Kopien ergeben keinen zusätzlichen Beleg.</p>
      </div>
    </div>
  </section>
  <div class="dsv-jump"><nav class="dsv-frame" aria-label="Auf dieser Seite">${sectionNav.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav></div>

  <section class="dsv-section dsv-setup" id="einrichten">
    <div class="dsv-frame">
      <p class="dsv-kicker">Arbeitsanweisungen · v${version}</p>
      <h2>Wähle deine KI</h2>
      <p class="dsv-intro">Sichere deine bestehenden Anweisungen. Ergänze die passende Fassung oder probiere sie zuerst in einem neuen Gespräch aus.</p>
      <nav class="dsv-system-list" aria-label="KI-System auswählen">${systems.map(system => `<a href="#system-${system.id}" data-system-link><span>${e(system.name)}</span><span aria-hidden="true">↗</span></a>`).join('')}</nav>
      <div class="dsv-system-panels">${systems.map(systemCard).join('')}</div>
      <p class="dsv-smallprint">Die Seite überträgt keine Anweisung an einen Anbieter. Kopieren und Dateidownload erfolgen nur durch deine Aktion.</p>
    </div>
  </section>

  <section class="dsv-section" id="warum">
    <div class="dsv-frame">
      <h2>Wie irreführende Informationen in KI-Antworten gelangen</h2>
      <p class="dsv-intro">${e(page.why)}</p>
      <div class="dsv-grid">${page.mechanisms.map(textCard).join('')}</div>
      <details class="dsv-reading"><summary>Dokumentierte Fälle und Grenzen der Befunde</summary><div class="dsv-grid">${page.evidence.map(textCard).join('')}</div></details>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="grundlagen">
    <div class="dsv-frame"><h2>Was wir aus dem Journalismus lernen</h2><div class="dsv-grid">${page.origins.map(textCard).join('')}</div></div>
  </section>

  <section class="dsv-section" id="regeln">
    <div class="dsv-frame"><h2>Sechs Regeln für KI-Antworten</h2><div class="dsv-grid dsv-rules">${page.rules.map(textCard).join('')}</div></div>
  </section>

  <section class="dsv-section dsv-light" id="testen">
    <div class="dsv-frame">
      <h2>Probiere es an einem Beispiel aus</h2>
      <p class="dsv-intro">Stelle dieselbe Frage in vergleichbaren neuen Gesprächen mit und ohne Zusatzanweisung. Prüfe die Antworten anhand der Kriterien. Eine einzelne Antwort erlaubt keine allgemeine Aussage über die Wirksamkeit.</p>
      ${cases.map((item, index) => `<details class="dsv-reading"${index ? '' : ' open'}><summary>${e(item.category)}</summary>${promptBox({
        id: `case-${item.id.toLowerCase()}`, text: item.prompt, label: `Testfrage ${item.category}`,
      })}<h3>Das kannst du prüfen</h3>${stepList(item.criteria)}</details>`).join('')}
      <p><a class="dsv-button dsv-button-dark" href="dateien/${caseDownload}" download>Alle ${catalog.cases.length} Testfälle speichern (JSON)</a></p>
    </div>
  </section>

  <section class="dsv-section" id="deaktivieren">
    <div class="dsv-frame dsv-callout">
      <div><h2>Deaktivieren und entfernen</h2><p>Für eine Pause sicherst du den Zusatz und entfernst ihn vorübergehend. Bei einem Gesprächsprompt genügt für eine neue Anfrage in der Regel ein frisches Gespräch.</p></div>
      <div><p>Für den vollständigen Rückbau entfernst du den Zusatz gezielt an jeder Stelle, an der du ihn hinterlegt hast. Prüfe Erinnerung, frühere Chats, Projektdateien und Skills bei Bedarf gesondert. Ein Schalter für alle Anweisungen erfasst auch deine übrigen Regeln.</p><a href="#einrichten">Zur Anleitung für dein System</a></div>
    </div>
  </section>

  <section class="dsv-section dsv-light" id="grenzen">
    <div class="dsv-frame"><h2>Was die Anweisung leisten kann</h2>
      <p class="dsv-intro">Ein Prompt kann beeinflussen, was eine KI prüft und wie sie antwortet. Modellgewichte, Suchindex und Berechtigungen bleiben Sache des Anbieters. Prüfe wichtige Angaben am Original.</p>
      <details class="dsv-reading"><summary>Welche Daten verwendet diese Seite?</summary><p>Die Auswahl wird im Browser verarbeitet. Der Assistent fragt weder Chatverläufe noch Zugangsdaten ab und enthält keine eigene Telemetrie. Serverprotokolle unterliegen den <a href="../datenschutz.html">Datenschutzhinweisen der Website</a>. Für externe Seiten gelten deren eigene Regeln.</p></details>
      <details class="dsv-reading"><summary>Brauche ich ein Plugin?</summary><p>Die erste Fassung besteht aus lesbaren Textdateien. Du fügst sie selbst dort ein, wo du sie einsetzen möchtest. Für deine KI gelten weiterhin die Regeln und Zugriffsbeschränkungen ihres Anbieters.</p></details>
      <details class="dsv-reading"><summary>Was bedeutet „KI-Brandmauer“?</summary><p>Der Name im Seitenpfad steht für freiwillige Arbeitsregeln beim Prüfen und Einordnen von Informationen. Diese Seite macht keine politische Vorgabe. Begründete Kritik, verschiedene Auffassungen und überprüfbare Gegenbefunde gehören zur Prüfung.</p></details>
    </div>
  </section>

  <section class="dsv-section" id="quellen">
    <div class="dsv-frame"><h2>Quellen</h2>
      <ul class="dsv-sources">${page.sources.map(source => `<li id="${source.id}"><a href="${e(source.url)}">${e(source.title)}</a><p>${e(source.note)}</p></li>`).join('')}</ul>
    </div>
  </section>
  <section class="dsv-version" id="versionen">
    <div class="dsv-frame"><h2>Version ${version}</h2><p>Arbeitsfassung vom 14. Dezember 2026 zur redaktionellen Freigabe. Einrichtungswege, Quellen und Testfragen sind dokumentiert. Ein vergleichender Wirksamkeitsnachweis liegt noch nicht vor.</p></div>
  </section>
</div>`;

writeContentPage({
  file: `${route}/index.html`, title: page.title, description: page.description, section: 'Praxis & Tools',
  type: 'Anleitung', siteRuntime: false, body,
  head: `  <meta name="robots" content="noindex, nofollow">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
  <meta property="og:image" content="https://wirkungsoekonomie.de/assets/img/brand/wirkungsoekonomie-share-v2.png">
  <link rel="stylesheet" href="../assets/css/dsv-ki.css">
  <script type="module" src="../assets/js/dsv-ki.js"></script>
`,
});
fs.mkdirSync(`${route}/dateien`, {recursive: true});
for (const prompt of Object.values(prompts)) fs.writeFileSync(`${route}/dateien/${prompt.file}`, prompt.text);
fs.writeFileSync(`${route}/dateien/${caseDownload}`, `${JSON.stringify(catalog, null, 2)}\n`);
