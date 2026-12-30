import {renderSiteHeader} from './lib/site-shell.mjs';
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const DOC_MODEL = path.join(ROOT, "content/documents/documents.json");
const INVENTORY_DOC = path.join(ROOT, "docs/document-inventory.md");
const AUDIT_DOC = path.join(ROOT, "docs/document-publication-audit.md");
const PUBLIC_DATA = path.join(ROOT, "assets/data/document-library.json");
const DOWNLOADS_PAGE = path.join(ROOT, "downloads.html");
const BIB_INDEX = path.join(ROOT, "bibliothek/index.html");
const BIB_DIR = path.join(ROOT, "bibliothek");

const DOCUMENT_EXTENSIONS = new Set([".pdf", ".docx", ".xlsx", ".pptx", ".md"]);
const NON_PUBLIC_FILE_EXTENSIONS = new Set([".docx", ".md", ".zip"]);
const PUBLIC_VISIBILITIES = new Set(["public", "expert_public"]);
const ARCHIVE_VISIBILITIES = new Set(["archive"]);
const NON_PUBLIC_VISIBILITIES = new Set(["review_required", "internal", "hidden"]);

const SKIP_PARTS = [
  ".git/",
  ".github/",
  ".claude/",
  ".codex-backup/",
  ".next/",
  "_site/",
  ".vercel/",
  "node_modules/",
  ".wt-",
  "woek-akademie-app/",
  "woek-institut-app/",
  "outputs/"
];

const EXISTING_DOCUMENT_META = (() => {
  if (!fs.existsSync(DOC_MODEL)) return new Map();
  try {
    const current = JSON.parse(fs.readFileSync(DOC_MODEL, "utf8"));
    return new Map((current.documents || []).map((doc) => [doc.id, {
      fileSize: doc.fileSize,
      pageCount: doc.pageCount,
      estimatedReadingTime: doc.estimatedReadingTime,
    }]));
  } catch {
    return new Map();
  }
})();

const AUDIT_PATTERNS = [
  { id: "soll-ich", label: "Arbeitsprozess-Satz: Soll ich", pattern: /Soll ich/i },
  { id: "moechtest-du", label: "Arbeitsprozess-Satz: Möchtest du", pattern: /Möchtest du|Moechtest du/i },
  { id: "chatgpt", label: "ChatGPT-Hinweis", pattern: /ChatGPT/i },
  { id: "utm-chatgpt", label: "Tracking-URL chatgpt", pattern: /utm_source=chatgpt/i },
  { id: "interne-dokumentation", label: "Interne Dokumentation", pattern: /interne Dokumentation/i },
  { id: "interner-entwurf", label: "Interner Entwurf", pattern: /interner Entwurf/i },
  { id: "todo", label: "TODO", pattern: /\bTODO\b/i },
  { id: "tbd", label: "TBD", pattern: /(?:^|[\s:;,.!?-])TBD(?:[\s:;,.!?-]|$)/ },
  { id: "platzhalter", label: "Platzhalter", pattern: /Platzhalter/i },
  { id: "stand-offen", label: "Genauer Stand offen", pattern: /genauer Stand offen/i },
  { id: "nicht-final", label: "Nicht final", pattern: /nicht final/i },
  { id: "arbeitsfassung", label: "Arbeitsfassung", pattern: /Arbeitsfassung/i },
  { id: "entwurf", label: "Entwurf", pattern: /Entwurf/i },
  { id: "interne-quelle", label: "Direkter Hinweis auf interne Quellen", pattern: /interne (Quelle|Quellen|WÖk-Quellen|WOeK-Quellen)/i }
];

const REQUIRED_FIELDS = [
  "id",
  "slug",
  "title",
  "subtitle",
  "author",
  "publicationLabel",
  "fileName",
  "filePath",
  "fileType",
  "fileSize",
  "pageCount",
  "estimatedReadingTime",
  "documentType",
  "status",
  "visibility",
  "audience",
  "level",
  "summaryShort",
  "whatToExpect",
  "keyQuestions",
  "topics",
  "methods",
  "impactFields",
  "relatedDocuments",
  "version",
  "date",
  "replaces",
  "replacedBy",
  "legalNotice",
  "editorialNote",
  "internalNote",
  "downloadAllowed",
  "previewAllowed",
  "includeInFullKnowledgeLibrary"
];

const RESTORED_PUBLIC_BOOK_IDS = new Set([
  "nachhaltiges-marketing-mix",
  "nachhaltiger-einzelhandel",
  "nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen",
  "nachhaltigkeitstransformation-im-handwerk"
]);

const REVIEW_RELEASE_OVERRIDES = new Map(Object.entries({
  "beispiel-apfel-wirkungssteuer": {
    title: "Beispiel: Regionaler Apfel vs. Chile-Apfel",
    subtitle: "Automatisierte Einstufung einer Wirkungssteuer als Modellbeispiel",
    fileName: "Beispiel_Apfel_Wirkungssteuer_Bonusregel.pdf",
    filePath: "public/downloads/originals/Beispiel_Apfel_Wirkungssteuer_Bonusregel.pdf",
    contentHtmlPath: "content/documents/online/beispiel-apfel-wirkungssteuer.inc",
    documentType: "fallbeispiel",
    status: "aktuell",
    visibility: "public",
    audience: ["Praxis", "Methodik", "Politik"],
    level: "intermediate",
    summaryShort: "Modellbeispiel zur Frage, wie eine Wirkungssteuer bei zwei äußerlich ähnlichen Produkten unterschiedliche Wirkpfade sichtbar machen kann.",
    whatToExpect: "Ein konkretes Beispiel zur wirkungsökonomischen Produktbewertung am Vergleich regionaler und importierter Äpfel.",
    keyQuestions: ["Wie unterscheiden sich Preis und Wirkung?", "Welche Daten könnten in eine Wirkungssteuer einfließen?", "Wie bleibt die Bewertung modellhaft und nicht personenbezogen?"],
    topics: ["Produktwirkung", "Wirkungssteuer", "Wahre Preise"],
    methods: ["Scorecard", "Wirkungssteuer", "Positive Netto-Wirkung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    legalNotice: "Illustratives Modellbeispiel. Keine Steuer-, Rechts-, Förder-, Anlage- oder Unternehmensberatung; keine amtliche Bewertungsmethode.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Praxisbeispiele",
    order: 310
  },
  "beispiel-konzern": {
    title: "Fallbeispiel: Von der CSRD zur Produktscorecard",
    subtitle: "Wie Unternehmensdaten in produktbezogene Wirkung übersetzt werden können",
    fileName: "Beispiel-Konzern.pdf",
    filePath: "public/downloads/originals/Beispiel-Konzern.pdf",
    contentHtmlPath: "content/documents/online/beispiel-konzern.inc",
    documentType: "fallbeispiel",
    status: "aktuell",
    visibility: "public",
    audience: ["Unternehmen", "Investoren", "Methodik"],
    level: "intermediate",
    summaryShort: "Illustratives Fallbeispiel zur Übersetzung von CSRD-/ESG-Daten in produktbezogene Wirkungslogik.",
    whatToExpect: "Ein modellhafter Weg von Nachhaltigkeitsdaten zur Produktscorecard, ohne eine reale Unternehmensbewertung zu behaupten.",
    keyQuestions: ["Wie werden Unternehmensdaten produktbezogen?", "Wo endet Reporting und wo beginnt Rückkopplung?", "Welche Schutzlinien braucht ein Modellbeispiel?"],
    topics: ["CSRD", "Produktscorecard", "Unternehmenswirkung"],
    methods: ["Produktwirkung", "Scorecard", "Wirkungscontrolling"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    legalNotice: "Illustratives Modellbeispiel. Keine tatsächliche Unternehmensbewertung, kein Rating und keine Rechts-, Prüfungs-, Steuer-, Anlage- oder Unternehmensberatung.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Praxisbeispiele",
    order: 312
  },
  "wp-produkte": {
    title: "Produktbesteuerung durch Wirkung",
    subtitle: "Historische Quellenfassung zur Produkt- und Preissteuerung",
    fileName: "WP_Produkte.pdf",
    filePath: "public/downloads/originals/WP_Produkte.pdf",
    contentHtmlPath: "",
    suppressHistoricalText: true,
    documentType: "working-paper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Politik", "Unternehmen", "Wissenschaft"],
    level: "expert",
    summaryShort: "Historische Quellenfassung zur Produktsteuerung. Sie enthält überholte automatische Zuordnungen von Scores zu Steuerklassen und dehnt die Logik teilweise auf Personen und Einkommen aus.",
    whatToExpect: "Die Fassung bleibt als Entwicklungsspur verfügbar. Der aktuelle Ansatz trennt Produkt-, Organisations- und Personenebene strikt: Ein Score löst weder automatisch einen Preis noch eine Steuerklasse aus; Entscheidungen brauchen Rechtsgrundlage, Datenqualität, Prüfung und demokratische Kontrolle.",
    keyQuestions: ["Welche automatische Score- und Steuerlogik ist verworfen?", "Wie begrenzen Nichtkompensation und Reverse Merit Order eine aktuelle Produktprüfung?", "Wo liegt das aktuelle Dossier Produkte & Konsum?"],
    topics: ["Produktwirkung", "Wirkungssteuerung", "Historische Quellenfassung"],
    methods: ["Wirkungssteuer", "Reverse Merit Order", "Nichtkompensation"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    successorUrl: "wirkungsfelder/produkte-konsum/dossier/",
    successorLabel: "Aktuelles Dossier Produkte & Konsum öffnen",
    historicalNotice: "Diese Fassung koppelt Scores teilweise automatisch an Steuerklassen, Preise und personenbezogene Daten. Das ist verworfen: Die WÖk bewertet keine Personen und setzt weder individuelle Steuern noch Preise automatisch aus einem Score fest. Nichtkompensation und Reverse Merit Order sind Schutz-Gates, keine Rechenabkürzung für automatische Entscheidungen.",
    legalNotice: "Historische Quellenfassung. Nicht als Grundlage für Personenbewertungen, automatische Steuer- oder Preisentscheidungen oder reale Produktklassifikationen verwenden. Keine Rechts-, Steuer-, Förder-, Anlage-, Prüfungs- oder Unternehmensberatung; keine amtliche Bewertungsmethode.",
    editorialNote: "",
    internalNote: "",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 912
  },
  "wp-einkommen": {
    title: "Wirkungseinkommen",
    subtitle: "Ein neuer Blick auf soziale Sicherheit in der Wirkungsökonomie",
    fileName: "WP_Einkommen.pdf",
    filePath: "public/downloads/originals/WP_Einkommen.pdf",
    contentHtmlPath: "content/documents/online/wp-einkommen.inc",
    documentType: "working-paper",
    status: "aktuell",
    visibility: "public",
    audience: ["Politik", "Soziales", "Wissenschaft"],
    level: "expert",
    summaryShort: "Working Paper zur Idee eines Wirkungseinkommens als sozialer Sicherungs- und Rückkopplungslogik.",
    whatToExpect: "Eine konzeptionelle Einordnung, wie Einkommen, Automatisierung, soziale Sicherheit und positive Netto-Wirkung zusammengedacht werden können.",
    keyQuestions: ["Wie verändert Automatisierung die Einkommensfrage?", "Was unterscheidet Wirkungseinkommen von Arbeits- oder Grundeinkommen?", "Welche Schutzlinien braucht ein solches Modell?"],
    topics: ["Wirkungseinkommen", "Soziale Sicherheit", "Arbeit"],
    methods: ["Wirkungsarchitektur", "Positive Netto-Wirkung", "Systemische Rückkopplung"],
    impactFields: ["Mensch", "Demokratie"],
    legalNotice: "Konzeptionelles Working Paper. Keine Rechts-, Steuer-, Sozial-, Förder-, Anlage- oder Rentenberatung und keine politische Programmatik.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Wirkungssteuerung",
    order: 316
  },
  "wp-wohnungsmarkt": {
    title: "Working-Paper Wohnungsmarkt",
    subtitle: "Historische T-SROI- und Wohnwirkungsdarstellung",
    fileName: "WP_Wohnungsmarkt.pdf",
    filePath: "public/downloads/originals/WP_Wohnungsmarkt.pdf",
    contentHtmlPath: "content/documents/online/wp-wohnungsmarkt.inc",
    documentType: "working-paper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Kommunen", "Politik", "Wohnen"],
    level: "expert",
    summaryShort: "Historisches Working Paper mit einer vereinfachten T-SROI-Darstellung. Für T-SROI-Berechnungen gilt der aktuelle Rechenstandard.",
    whatToExpect: "Die Wohnungsmarktanalyse bleibt als historische Quellenfassung lesbar; ihre T-SROI-Aussagen sind durch die kausale, diskontierte Netto-Nutzenrechnung eingeordnet.",
    keyQuestions: ["Welche T-SROI-Annahmen sind historisch?", "Wie lautet der aktuelle Rechenstandard?"],
    topics: ["Wohnen", "Boden", "Wohnwirkung"],
    methods: ["Wirkungssteuer", "Scorecard", "Reverse Merit Order"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    successorUrl: "werkzeuge/impact-controlling/methodenpapiere/t-sroi-transformationsmessung/",
    successorLabel: "Aktuellen T-SROI-Rechenstandard öffnen",
    legalNotice: "Working Paper. Keine Rechts-, Steuer-, Miet-, Immobilien-, Förder-, Anlage- oder Kommunalberatung.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Wirkungsfelder",
    order: 318
  },
  "wenn-maschinen-arbeiten": {
    title: "Wenn Maschinen arbeiten",
    subtitle: "Historische Quellenfassung zu Automatisierung und Wirkungseinkommen",
    fileName: "Wenn-Maschinen-arbeiten.pdf",
    filePath: "public/downloads/originals/Wenn-Maschinen-arbeiten.pdf",
    // Die frühere Online-Transkription bleibt als interne Quellenableitung
    // erhalten, wird aber nicht mehr als öffentliche Dokumentseite ausgespielt.
    // Die historische, noindex geschützte Lesefassung liegt im Bibliotheksarchiv.
    contentHtmlPath: "",
    suppressHistoricalText: true,
    documentType: "working-paper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Politik", "Wirtschaft", "Wissenschaft"],
    level: "expert",
    summaryShort: "Historische Quellenfassung. Sie dokumentiert einen frühen Denkweg zu Automatisierung und sozialer Sicherung, enthält aber verworfene Vorschläge zur personenbezogenen Bewertung und zu automatischen individuellen Steuer- und Transferfolgen.",
    whatToExpect: "Die historische Argumentation bleibt nur als Entwicklungsspur lesbar. Der aktuelle Ansatz bewertet Wirkungen von Angeboten, Entscheidungen und Systemen – nicht Menschen – und trifft keine automatischen Individualentscheidungen.",
    keyQuestions: ["Welche Annahmen dieser historischen Fassung sind verworfen?", "Wie werden Automatisierung und soziale Sicherung heute ohne Personen-Scoring eingeordnet?", "Wo liegt die aktuelle Einordnung zu Arbeit und Einkommen?"],
    topics: ["Automatisierung", "Arbeit & Einkommen", "Historische Quellenfassung"],
    methods: ["Wirkungsarchitektur", "Systemanalyse", "Schutzlinien"],
    impactFields: ["Mensch", "Demokratie"],
    successorUrl: "wirkungsfelder/arbeit-einkommen/",
    successorLabel: "Aktuelle Einordnung zu Arbeit & Einkommen öffnen",
    historicalNotice: "Diese Fassung enthält Passagen zu individuellen Wirkungswerten, Konten und automatischen Steuer-, Transfer- oder Leistungsfolgen. Diese Passagen sind verworfen: Die WÖk bewertet keine Personen, vergibt keine sozialen Punkte und trifft keine automatischen Entscheidungen über Menschen. Nichtkompensation und Reverse Merit Order begrenzen die Bewertung von Angeboten und Entscheidungen; sie rechtfertigen keine Personeneingriffe.",
    legalNotice: "Historische Quellenfassung. Nicht als Grundlage für Bewertungen von Personen, automatische Entscheidungen oder Steuer-, Transfer-, Leistungs- oder Zugangsentscheidungen verwenden. Keine Rechts-, Steuer-, Sozial-, Arbeitsmarkt-, Anlage- oder Unternehmensberatung.",
    editorialNote: "",
    internalNote: "",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 920
  },
  "nats-woek-allgemein": {
    title: "Von Kapital zu Wirkung",
    subtitle: "Vortragsfolien zur Grundidee der Wirkungsökonomie",
    fileName: "NATS_WOeK_allgemein.pdf",
    filePath: "public/downloads/originals/NATS_WOeK_allgemein.pdf",
    contentHtmlPath: "content/documents/online/nats-woek-allgemein.inc",
    documentType: "vortrag",
    status: "aktuell",
    visibility: "public",
    audience: ["Einstieg", "Praxis", "Veranstaltungen"],
    level: "intro",
    summaryShort: "Vortragsunterlage zur Verschiebung von Kapital als Maßstab hin zu Wirkung als Kompass.",
    whatToExpect: "Folienhafte Einführung in Grundbegriffe, Beispiele und Schutzlinien der Wirkungsökonomie.",
    keyQuestions: ["Warum reicht Kapital als Maßstab nicht aus?", "Was bedeutet Wirkung als Kompass?", "Welche Missverständnisse muss die WÖk vermeiden?"],
    topics: ["Einführung", "Wirkung lenkt Kapital", "Vortrag"],
    methods: ["Wirkungslogik", "Systembild", "Schutzlinien"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    legalNotice: "Vortragsunterlage. Keine Rechts-, Steuer-, Förder-, Anlage-, Unternehmens- oder Politikberatung.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Einstieg & Vorträge",
    order: 322
  },
  "woek-master-items-register": {
    title: "WÖk-Masterregister v1.5",
    subtitle: "Führendes MasterItems-Register mit Zwei-Ebenen-, Quellen- und Prüfarchitektur",
    fileName: "WOeK_Masterregister_v1.5_2026-08-21.xlsx",
    filePath: "assets/downloads/woek-register/v1.5/WOeK_Masterregister_v1.5_2026-08-21.xlsx",
    contentHtmlPath: "content/documents/online/woek-master-items-register.inc",
    documentType: "datenregister",
    status: "führend",
    visibility: "expert_public",
    audience: ["Methodik", "Daten", "Wissenschaft"],
    level: "expert",
    summaryShort: "Führendes Register mit 621 stabilen MasterItems, expliziter Trennung vom Wirkindikatorenregister sowie sichtbaren offenen Mapping- und Prüfstatus.",
    whatToExpect: "Ein technisches Register für Expert:innen: Wirkungsobjekt, StateVariable- und Indicator-Mappingstatus, Regeln, Quellenfunktion, Systemgrenzen, Datenqualität und Assurance.",
    keyQuestions: ["Welche MasterItems und Prüfpfade sind aktuell geführt?", "Welche Zuordnungen bleiben OPEN_REVIEW_REQUIRED?", "Wie bleiben MasterItem, Indikator, Beobachtung und Wirkung getrennt?"],
    topics: ["WÖk-ID", "MasterItems", "Wirkindikatorenregister", "Staatliche Nachhaltigkeitsarchitektur"],
    methods: ["MasterItem → StateVariable → Indicator → Observation", "Datenqualität & Assurance"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    legalNotice: "Technisches Register. Keine amtliche Klassifikation, keine Rechts-, Steuer-, Förder-, Anlage- oder Unternehmensberatung.",
    editorialNote: "Führende Fassung v1.5, Stand 21. August 2026. Alle 621 IDs aus v1.4 bleiben unverändert. Offene Mappings, Kalibrierungen und Benchmarks bleiben offen; leere Eingaben bleiben unbewertet.",
    replaces: ["woek-master-items-v1-2"],
    downloadAllowed: true,
    previewAllowed: true,
    section: "Register & Daten",
    order: 324
  },
  "sexarbeit-als-soziale-infrastruktur": {
    title: "Sexarbeit als soziale Infrastruktur",
    subtitle: "Grundlagen für eine funktionale und realitätsnahe Regulierung",
    fileName: "Sexarbeit-als-soziale-Infrastruktur.pdf",
    filePath: "public/downloads/originals/Sexarbeit-als-soziale-Infrastruktur.pdf",
    contentHtmlPath: "content/documents/online/sexarbeit-als-soziale-infrastruktur.inc",
    documentType: "konzeptpapier",
    status: "aktuell",
    visibility: "expert_public",
    audience: ["Politik", "Soziales", "Wissenschaft"],
    level: "expert",
    summaryShort: "Konzeptpapier zur funktionalen Einordnung von Sexarbeit als soziale Infrastruktur und Regulierungsfrage.",
    whatToExpect: "Eine wirkungsökonomische Einordnung mit Fokus auf Schutz, Rechte, Realität, Risiken und institutionelle Rückkopplung.",
    keyQuestions: ["Warum greift eine rein moralische Betrachtung zu kurz?", "Welche Wirkungsrisiken entstehen durch Verdrängung?", "Wie können Schutz, Rechte und Regulierung zusammen gedacht werden?"],
    topics: ["Sexarbeit", "Soziale Infrastruktur", "Regulierung"],
    methods: ["Wirkungsanalyse", "Schutzarchitektur", "SDG+"],
    impactFields: ["Mensch", "Demokratie"],
    legalNotice: "Konzeptpapier. Keine Rechts-, Sozial-, Gesundheits-, Sicherheits- oder Beratungsleistung und keine Bewertung einzelner Personen oder Gruppen.",
    editorialNote: "Aus der DOCX-Quelle als öffentliche PDF- und Onlinefassung erzeugt; das Word-Dokument bleibt nicht downloadbar.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Wirkungsfelder",
    order: 326
  },
  "illusionmaschine-buerokratieabbau": {
    title: "IllusionMaschine Bürokratieabbau",
    subtitle: "Warum weniger Regeln nicht automatisch mehr Wirkung erzeugen",
    fileName: "IllusionMaschine-Buerokratieabbau.pdf",
    filePath: "public/downloads/originals/IllusionMaschine-Buerokratieabbau.pdf",
    contentHtmlPath: "content/documents/online/illusionmaschine-buerokratieabbau.inc",
    documentType: "working-paper",
    status: "aktuell",
    visibility: "public",
    audience: ["Politik", "Verwaltung", "Methodik"],
    level: "expert",
    summaryShort: "Working Paper zur Frage, wann Bürokratieabbau Wirkung schafft und wann er nur Schutz- und Rückkopplungsfunktionen abbaut.",
    whatToExpect: "Eine systemische Einordnung von Bürokratie, Regulierung, Reparaturaufwand und Wirkungsarchitektur.",
    keyQuestions: ["Wann ist Bürokratie Reparaturfolge falscher Anreize?", "Wann schützt Verwaltung reale Wirkungsgrenzen?", "Wie unterscheidet man Vereinfachung von Schutzabbau?"],
    topics: ["Bürokratie", "Regulierung", "Wirkungsarchitektur"],
    methods: ["Systemanalyse", "Wirkungsfolgenabschätzung", "Rückkopplung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    legalNotice: "Working Paper. Keine Rechts-, Verwaltungs-, Steuer-, Förder-, Anlage- oder Politikberatung.",
    editorialNote: "Öffentliche Fassung nach Red-Flag-Prüfung freigegeben.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Staat & Demokratie",
    order: 328
  },
  "wp-rente": {
    title: "Working-Paper Rente",
    subtitle: "Historische Quellenfassung zu Rente und sozialer Sicherung",
    fileName: "WP_Rente.pdf",
    filePath: "public/downloads/originals/WP_Rente.pdf",
    contentHtmlPath: "",
    suppressHistoricalText: true,
    documentType: "working-paper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Politik", "Soziales", "Wissenschaft"],
    level: "expert",
    summaryShort: "Historische Quellenfassung zu Rente und sozialer Sicherung. Sie enthält verworfene Formeln, die individuelle Biografien und Wirkungsfaktoren zu automatischen Rentenfolgen verrechnen.",
    whatToExpect: "Die Fassung bleibt nur für die Entwicklungsgeschichte lesbar. Die aktuelle Einordnung schützt Grundsicherung, Gleichbehandlung, Datenschutz und Rechtsschutz; sie bewertet keine Menschen und automatisiert keine individuellen Rentenansprüche.",
    keyQuestions: ["Welche individuellen Rentenformeln dieser Fassung sind verworfen?", "Wie werden Automatisierung und Alterssicherung heute ohne Personen-Scoring eingeordnet?", "Wo liegt die aktuelle Einordnung zu Rente und sozialer Sicherung?"],
    topics: ["Rente", "Soziale Sicherung", "Historische Quellenfassung"],
    methods: ["Wirkungsarchitektur", "Systemanalyse", "Schutzlinien"],
    impactFields: ["Mensch", "Demokratie"],
    successorUrl: "wirkungsfelder/rente-soziale-sicherung/",
    successorLabel: "Aktuelle Einordnung zu Rente & sozialer Sicherung öffnen",
    historicalNotice: "Diese Fassung verrechnet individuelle Biografien, Wirkungsfaktoren und Rentenhöhen. Diese Logik ist verworfen: Die WÖk bewertet keine Personen, führt keine persönlichen Wirkungskonten und trifft keine automatischen Entscheidungen über individuelle Renten- oder Leistungsansprüche.",
    legalNotice: "Historische Quellenfassung. Nicht als Grundlage für Personenbewertungen, automatische Renten-, Steuer-, Transfer- oder Leistungsentscheidungen verwenden. Keine Rechts-, Steuer-, Renten-, Sozial-, Versicherungs-, Förder- oder Anlageberatung.",
    editorialNote: "",
    internalNote: "",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 916
  }
}));

function applyReviewReleaseOverrides(doc) {
  const override = REVIEW_RELEASE_OVERRIDES.get(doc.id);
  return override ? { ...doc, ...override } : doc;
}

const DOCUMENTS = [
  {
    id: "sexarbeit-und-nordisches-modell",
    slug: "sexarbeit-und-nordisches-modell",
    title: "Die Regulierungsökonomik der Sexarbeit",
    subtitle: "Eine wirkungsökonomische Analyse internationaler Regulierungsmodelle und die Entwicklung eines integrierten Ordnungsrahmens",
    author: "Natalie Weber",
    publicationLabel: "Wissenschaftliches Dossier des Wirkungsinstituts",
    fileName: "Wirkungsinstitut_Regulierungsoekonomik_der_Sexarbeit_1.0.pdf",
    filePath: "public/downloads/originals/Wirkungsinstitut_Regulierungsoekonomik_der_Sexarbeit_1.0.pdf",
    fileSize: "920 KB",
    pageCount: 85,
    sourceIndexHtmlPath: "content/documents/online/sexarbeit-und-nordisches-modell-quellen.inc",
    documentType: "dossier",
    status: "diskussionsfassung",
    visibility: "expert_public",
    audience: ["Fachöffentlichkeit", "Politik", "Zivilgesellschaft"],
    level: "expert",
    summaryShort: "Dossierfassung 1.0 zur fachlichen Beratung. Natalie Weber vergleicht Regulierungsmodelle für einvernehmliche Sexarbeit Erwachsener und untersucht ihre Folgen für Sicherheit, Ausbeutung, Selbstbestimmung und Rechtszugang.",
    whatToExpect: "Das Dossier verbindet vergleichende Rechts- und Institutionenanalyse mit einer narrativen Evidenzsynthese. Es stellt einen integrierten Regulierungsrahmen für Deutschland zur Diskussion. Die Wirkung dieses Gesamtpakets ist nicht kausal nachgewiesen.",
    keyQuestions: ["Welche Befunde gibt es zu Sicherheit, Gesundheit und Rechtszugang?", "Was zeigen amtliche Zahlen über Menschenhandel und was bleibt im Dunkelfeld?", "Wie ließen sich Schutzrechte, Abhilfe und Wirkungsmonitoring verbinden?"],
    topics: ["Sexarbeit", "Regulierungsökonomik", "Nordisches Modell", "Menschenhandel", "Arbeitsschutz", "Selbstbestimmung"],
    methods: ["Vergleichende Rechtsanalyse", "Narrative Evidenzsynthese", "Wirkungsanalyse"],
    impactFields: ["Mensch", "Demokratie"],
    relatedDocuments: ["sexarbeit-und-nordisches-modell-v0-2", "sexarbeit-als-soziale-infrastruktur", "woek-begriffsleitfaden-fuehrend"],
    version: "1.0 · zur fachlichen Beratung",
    date: "2026-12-30",
    legalNotice: "Keine externe Peer-Review oder fachjuristische Begutachtung ausgewiesen. Keine Rechtsberatung und keine beschlossene Verbands- oder Kommissionsposition.",
    editorialNote: "Diese Beratungsfassung ersetzt den Arbeitsentwurf v0.2 als aktuelle Dokumentfassung. Die frühere Fassung bleibt als historische Quelle zugänglich. Der Quellen- und Rechtsstand sowie die Grenzen der Prüfung sind im Dossier angegeben.",
    downloadAllowed: true,
    previewAllowed: false,
    includeInFullKnowledgeLibrary: true,
    section: "Wirkungsfelder",
    order: 43
  },
  {
    id: "sexarbeit-und-nordisches-modell-v0-2",
    slug: "sexarbeit-und-nordisches-modell-v0-2",
    title: "Sexarbeit und das Nordische Modell",
    subtitle: "Eine wirkungsökonomische Analyse von Regulierung, Kriminalisierung und Selbstbestimmung",
    author: "Natalie Weber",
    publicationLabel: "Wissenschaftliches Dossier des Wirkungsinstituts",
    fileName: "Wirkungsinstitut_Dossier_Sexarbeit_Nordisches_Modell_v0.2_Satzkorrektur.pdf",
    filePath: "public/downloads/originals/Wirkungsinstitut_Dossier_Sexarbeit_Nordisches_Modell_v0.2_Satzkorrektur.pdf",
    fileSize: "640 KB",
    pageCount: 56,
    sourceIndexHtmlPath: "content/documents/online/sexarbeit-und-nordisches-modell-v0-2-quellen.inc",
    documentType: "dossier",
    status: "ersetzt",
    visibility: "expert_public",
    audience: ["Fachöffentlichkeit", "Politik", "Zivilgesellschaft"],
    level: "expert",
    summaryShort: "Öffentlicher Arbeitsentwurf v0.2. Das Dossier vergleicht Regulierungsmodelle für einvernehmliche Sexarbeit Erwachsener und fragt nach den Folgen für Gewalt, Ausbeutung, Selbstbestimmung und Zugang zu Schutz.",
    whatToExpect: "Eine vergleichende Rechts- und Institutionenanalyse und eine narrative Evidenzsynthese. Das Dossier prüft die Belege für und gegen ein allgemeines Sexkaufverbot und stellt einen eigenen Reformvorschlag zur Diskussion. Dessen Wirkung ist nicht als Gesamtmodell nachgewiesen.",
    keyQuestions: ["Welche Befunde gibt es zu Sicherheit, Gesundheit und Rechtszugang?", "Was zeigen amtliche Zahlen über Menschenhandel und was bleibt im Dunkelfeld?", "Welche Schutz- und Arbeitsrechte sollen nach dem Vorschlag des Dossiers gestärkt werden?"],
    topics: ["Sexarbeit", "Nordisches Modell", "Menschenhandel", "Arbeitsschutz", "Selbstbestimmung"],
    methods: ["Vergleichende Rechtsanalyse", "Narrative Evidenzsynthese", "Wirkungsanalyse"],
    impactFields: ["Mensch", "Demokratie"],
    relatedDocuments: ["sexarbeit-und-nordisches-modell", "sexarbeit-als-soziale-infrastruktur", "woek-begriffsleitfaden-fuehrend"],
    successorUrl: "bibliothek/sexarbeit-und-nordisches-modell/",
    successorLabel: "Dossierfassung 1.0 zur fachlichen Beratung öffnen",
    historicalNotice: "Dieser Arbeitsentwurf wurde durch die Dossierfassung 1.0 ersetzt. Der ursprüngliche Download bleibt für Zitate erhalten.",
    version: "v0.2 (Satzkorrektur)",
    date: "2026-12-30",
    legalNotice: "Öffentliche Arbeitsfassung, nicht extern begutachtet und keine Rechtsberatung. Keine beschlossene Verbands- oder Kommissionsposition.",
    editorialNote: "Der Prüf- und Transparenzstatus steht im Dossier. Für die öffentliche Arbeitsfassung wurden Satz, Inhaltsübersicht und zwei Quellendownloads korrigiert; die fachlichen Aussagen sind unverändert.",
    downloadAllowed: true,
    previewAllowed: false,
    includeInFullKnowledgeLibrary: true,
    section: "Wirkungsfelder",
    order: 44
  },
  {
    id: "nachhaltigkeit-als-systemresilienz-definition-und-klimamodell-v1-0",
    slug: "nachhaltigkeit-als-systemresilienz-definition-und-klimamodell-v1-0",
    title: "Nachhaltigkeit als Systemresilienz v1.0",
    subtitle: "Archivierte erste Online-Ausgabe der Fachveröffentlichung",
    fileName: "Nachhaltigkeit_als_Systemresilienz_Definition_und_Klimamodell_v1.0.pdf",
    filePath: "public/downloads/originals/Nachhaltigkeit_als_Systemresilienz_Definition_und_Klimamodell_v1.0.pdf",
    documentType: "grundlagenpapier",
    status: "archiviert",
    visibility: "archive",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Methodik"],
    level: "expert",
    summaryShort: "Erste Online-Ausgabe der Fachveröffentlichung, für bestehende Zitate unverändert erhalten.",
    whatToExpect: "Die kompaktere v1.0-Ausgabe ohne die vollständige Abbildungs- und Formelstrecke. Für die vollständige Fachfassung gilt v1.1.",
    keyQuestions: ["Wo liegt die vollständige Fachfassung?", "Welche erste Online-Ausgabe bleibt zitierfähig?"],
    topics: ["Nachhaltigkeit", "Resilienz", "Systemresilienz", "Archiv"],
    methods: ["Systemresilienz", "Wirkungsarchitektur", "Nichtkompensation"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["nachhaltigkeit-als-systemresilienz-definition-und-klimamodell"],
    version: "1.0",
    date: "2026-07-30",
    replacedBy: "nachhaltigkeit-als-systemresilienz-definition-und-klimamodell",
    editorialNote: "Archivierte erste Online-Ausgabe. Nicht still überschrieben; die vollständige Fachfassung mit gesetzten Formeln und Abbildungen ist Version 1.1.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 208
  },
  {
    id: "minifest-wirkungsoekonomie",
    slug: "minifest-wirkungsoekonomie",
    title: "Minifest Wirkungsökonomie",
    subtitle: "Sehr kurzer Einstieg in die Grundidee",
    fileName: "Minifest_Wirkungsoekonomie.pdf",
    filePath: "public/downloads/originals/Minifest_Wirkungsoekonomie.pdf",
    documentType: "kurzfassung",
    status: "aktuell",
    visibility: "public",
    audience: ["Einsteiger:innen", "Bürger:innen"],
    level: "einsteiger",
    summaryShort: "Sehr kurzer Einstieg in die Grundidee der Wirkungsökonomie.",
    whatToExpect: "Ein kompakter Einstieg in den Maßstabswechsel von Kapital zu Wirkung.",
    keyQuestions: ["Was bedeutet „Wirkung lenkt Kapital“?", "Warum braucht es einen anderen Maßstab?"],
    topics: ["Grundlagen", "Customer Journey", "Wirkung lenkt Kapital"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["leitbild-mensch-planet-demokratie", "grundlagenpapier-wirkungsoekonomie"],
    version: "v1.0",
    date: "2026-05",
    editorialNote: "Als schneller Einstieg geeignet.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Empfohlener Einstieg",
    order: 10
  },
  {
    id: "leitbild-mensch-planet-demokratie",
    slug: "leitbild-mensch-planet-demokratie",
    title: "Leitbild für Mensch, Planet und Demokratie",
    subtitle: "Normativer Kompass der Wirkungsökonomie",
    fileName: "Leitbild für Mensch Planet und Demokratie.pdf",
    filePath: "public/downloads/originals/Leitbild für Mensch Planet und Demokratie.pdf",
    documentType: "leitbild",
    status: "aktuell",
    visibility: "public",
    audience: ["Einsteiger:innen", "Politik", "Bildung"],
    level: "einsteiger",
    summaryShort: "Verständliches Leitbild für die Ausrichtung auf Mensch, Planet und Demokratie.",
    whatToExpect: "Eine kurze normative Einordnung, warum Mensch, Planet und Demokratie gemeinsam betrachtet werden.",
    keyQuestions: ["Warum diese drei Bezugspunkte?", "Was heißt positive Netto-Wirkung?"],
    topics: ["Mensch-Planet-Demokratie", "Leitbild", "Positive Netto-Wirkung"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["minifest-wirkungsoekonomie", "woek-manifest"],
    version: "v1.0",
    date: "2026-05",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Grundlagen & Leitbild",
    order: 20
  },
  {
    id: "woek-manifest",
    slug: "woek-manifest",
    title: "WÖk-Manifest",
    subtitle: "Wirkung lenkt Kapital. Ein Manifest für Mensch, Planet und Demokratie.",
    fileName: "WÖk-Manifest.pdf",
    filePath: "public/downloads/originals/WÖk-Manifest.pdf",
    documentType: "manifest",
    status: "aktuell",
    visibility: "public",
    audience: ["Einsteiger:innen", "Mitgestalter:innen"],
    level: "einsteiger",
    summaryShort: "Ein Manifest dafür, Kapital an seinen Folgen für Mensch, Planet und Demokratie auszurichten.",
    whatToExpect: "Ein pointierter, normativer Text für Menschen, die die Grundidee schnell erfassen wollen.",
    keyQuestions: ["Warum reicht Kapital als Leitgröße nicht?", "Welche neue Richtung schlägt die WÖk vor?"],
    topics: ["Manifest", "Wirkung lenkt Kapital", "Mitgestaltung"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["minifest-wirkungsoekonomie", "leitbild-mensch-planet-demokratie"],
    version: "v1.0",
    date: "2026-05",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Grundlagen & Leitbild",
    order: 30
  },
  {
    id: "grundlagenpapier-wirkungsoekonomie",
    slug: "grundlagenpapier-wirkungsoekonomie",
    title: "Grundlagenpapier Wirkungsökonomie",
    subtitle: "Systematische Einführung in Prinzipien und Grundmodell",
    fileName: "Grundlagenpapier-Wirkungsökonomie WÖk.pdf",
    filePath: "public/downloads/originals/Grundlagenpapier-Wirkungsökonomie WÖk.pdf",
    documentType: "grundlagenpapier",
    status: "aktuell",
    visibility: "public",
    audience: ["Einsteiger:innen", "Fachöffentlichkeit", "Politik"],
    level: "fortgeschritten",
    summaryShort: "Systematische Einführung in Notwendigkeit, Prinzipien und Grundmodell der Wirkungsökonomie.",
    whatToExpect: "Eine längere Einführung, die die Grundlogik, Begriffe und Systemannahmen zusammenführt.",
    keyQuestions: ["Was ist die WÖk?", "Wie entstehen Bewertung und Rückkopplung?", "Wo liegen Schutzlinien?"],
    topics: ["Grundlagen", "Rückkopplung", "SDGs & SDG+"],
    methods: ["Scorecards", "Wirkungsrückkopplung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["leitbild-mensch-planet-demokratie", "whitepaper-t-sroi"],
    version: "v1.0",
    date: "2026-05",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Grundlagen & Leitbild",
    order: 40
  },
  {
    id: "wirkungsdilemmata-kooperation-sdgplus-gesamtstudie",
    slug: "wirkungsdilemmata-kooperation-sdgplus-gesamtstudie",
    title: "Die Wirkungsökonomie als kooperative, lernende und wehrhafte Wirkungsordnung",
    subtitle: "Soziale Dilemmata, psychologische Dynamiken, Vertrauen, Macht, Wirkungsintegrität, SDG+ und die Bedingungen gelingender Transformation",
    author: "Natalie Weber",
    publicationLabel: "Gesamtstudie 2.0",
    fileName: "woek_gesamtstudie_wirkungsdilemmata_kooperation_sdgplus_v2_0.pdf",
    filePath: "assets/downloads/woek_gesamtstudie_wirkungsdilemmata_kooperation_sdgplus_v2_0.pdf",
    contentHtmlPath: "content/documents/online/wirkungsdilemmata-kooperation-sdgplus-gesamtstudie.inc",
    documentType: "grundlagenpapier",
    status: "arbeitsfassung",
    visibility: "expert_public",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Politik", "Methodik", "Zivilgesellschaft"],
    level: "expert",
    summaryShort: "Gesamtstudie 2.0 zur Wirkungsökonomie als kooperative, lernende und wehrhafte Wirkungsordnung. Sie ordnet soziale Dilemmata, psychologische Dynamiken, Vertrauen, Macht, Wirkungsintegrität und SDG+ als Bedingungen gelingender Transformation ein.",
    whatToExpect: "Eine umfassende Theorie- und Architekturstudie zu sozialen Wirkungsdilemmata, Kooperation, Rückkopplung, Wirkungstragung, Nichtkompensation, Reverse Merit Order, Wirkungsintegrität, SDG+ und institutioneller Lernfähigkeit. Modellhafte Vorschläge bleiben als Arbeits- und Diskussionsfassung gekennzeichnet.",
    keyQuestions: [
      "Unter welchen Bedingungen wird Kooperation ohne Naivität tragfähig und wehrhaft?",
      "Wie lassen sich soziale Wirkungsdilemmata, Macht- und Informationsprobleme, Externalisierung und Vertrauensverluste gemeinsam einordnen?",
      "Wie schützen Nichtkompensation, Reverse Merit Order, Rechtsstaatlichkeit und Wirkungsintegrität vor Scheingenauigkeit, Machtmissbrauch und Personenbewertung?",
      "Wie kann eine Wirkungsordnung positive Netto-Wirkung am Referenzrahmen Mensch, Planet, Demokratie, SDGs und SDG+ ausrichten?"
    ],
    topics: ["Soziale Wirkungsdilemmata", "Kooperation", "Vertrauen", "Macht", "Wirkungsintegrität", "Wirkungstragung", "Externalisierung", "Nichtkompensation", "Reverse Merit Order", "SDG+"],
    methods: ["Wirkungsarchitektur", "Wirkungsrückkopplung", "Wirkungsintegrität", "Polyzentralität", "Wirkungsassurance"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "systemmodell-wirkungsoekonomie", "woek-begriffsleitfaden-fuehrend", "whitepaper-t-sroi", "technische-leitlinien-wustg", "wirkungsrat-konzept"],
    version: "v2.0",
    date: "2026-08-05",
    legalNotice: "Konzeptionelle Gesamtstudie und Arbeitsfassung. Kein empirischer Nachweis einer bereits gesamtwirtschaftlich bewährten Wirkungsökonomie; keine Rechts-, Steuer-, Förder-, Anlage-, Prüfungs-, Unternehmens- oder Politikberatung, keine amtliche Bewertungsmethode, keine Personenbewertung und kein Social-Credit-System.",
    editorialNote: "Die öffentliche Fassung trennt Theorie, Modelle, Forschungsfragen und Quellen von redaktioneller Arbeitsplanung. Modellhafte Aussagen, Pilotlogiken und institutionelle Module sind als Vorschläge gekennzeichnet.",
    downloadAllowed: true,
    previewAllowed: true,
    includeInFullKnowledgeLibrary: true,
    section: "Grundlagen & Leitbild",
    order: 42
  },
  {
    id: "von-der-wissensgesellschaft-zur-wirkungsgesellschaft",
    slug: "von-der-wissensgesellschaft-zur-wirkungsgesellschaft",
    title: "Von der Wissensgesellschaft zur Wirkungsgesellschaft",
    subtitle: "Warum die nächste Stufe des Fortschritts nicht mehr fragt: Was wissen wir?, sondern: Was bewirkt es?",
    fileName: "von-der-wissensgesellschaft-zur-wirkungsgesellschaft-dossier.pdf",
    filePath: "public/downloads/originals/von-der-wissensgesellschaft-zur-wirkungsgesellschaft-dossier.pdf",
    documentType: "dossier",
    status: "aktuell",
    visibility: "public",
    audience: ["Einsteiger:innen", "Fachöffentlichkeit", "Politik", "Wissenschaft", "Bildung"],
    level: "fortgeschritten",
    summaryShort: "Dossier v2.0 zum Übergang von der Wissensgesellschaft zur Wirkungsgesellschaft: Die neue Fassung schärft Labels, Zertifikate, Scores, Faktenchecks und Berichte als Sichtbarkeitsinstrumente, die erst durch Bewertung und Rückkopplung Wirkung erzeugen.",
    whatToExpect: "Eine verständliche und zugleich systematische Einordnung der nächsten Fortschrittsstufe: von Wissen, Bericht und Messung zu Wirkungsarchitektur, demokratischer Lernfähigkeit und realer Zustandsveränderung.",
    keyQuestions: [
      "Warum reicht Wissen allein nicht mehr als Fortschrittsmaßstab?",
      "Was unterscheidet Wissensgesellschaft und Wirkungsgesellschaft?",
      "Wie werden Daten, KI, Wissenschaft, Märkte, Staat und Medien zu Rückkopplungsarchitekturen für positive Netto-Wirkung?"
    ],
    topics: ["Wissensgesellschaft", "Wirkungsgesellschaft", "Labels", "Zertifikate", "Scores", "Faktencheck", "Folgencheck", "Wirkungsrückkopplung", "positive Netto-Wirkung"],
    methods: ["Wirkungsarchitektur", "Wirkungsrückkopplung", "Scorecards", "WÖk-IDs", "T-SROI"],
    impactFields: ["Mensch", "Planet", "Demokratie", "Öffentlichkeit & Wissen", "Wissenschaft & Innovation"],
    relatedDocuments: [
      "grundlagenpapier-wirkungsoekonomie",
      "systemmodell-wirkungsoekonomie",
      "whitepaper-t-sroi",
      "standardwerk-neue-ordnung-wohlstands-2026"
    ],
    version: "v2.0",
    date: "2026-06-15",
    legalNotice: "Konzeptionelles Dossier. Keine Rechts-, Steuer-, Anlage-, Förder-, Bildungs-, Gesundheits- oder Politikberatung; keine amtliche Bewertung.",
    editorialNote: "Aus dem Ausgangsdossier in das WÖK-CI-Template überführt, als PDF veröffentlicht und als Online-Lesefassung verankert.",
    downloadAllowed: true,
    previewAllowed: true,
    onlinePath: "dokumente/von-der-wissensgesellschaft-zur-wirkungsgesellschaft/",
    foundationPath: "verstehen/wissensgesellschaft-wirkungsgesellschaft/",
    section: "Grundlagen & Leitbild",
    order: 45
  },
  {
    id: "standardwerk-neue-ordnung-wohlstands-2026",
    slug: "standardwerk-neue-ordnung-wohlstands-2026",
    title: "Die neue Ordnung des Wohlstands",
    subtitle: "Standardwerk und Langfassung der Wirkungsökonomie",
    fileName: "Natalie-Weber_Die neue Ordnung des Wohlstands_2026.pdf",
    filePath: "assets/pdf/die-neue-ordnung-des-wohlstands.pdf",
    documentType: "standardwerk",
    status: "führend",
    visibility: "public",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Politik"],
    level: "expert",
    summaryShort: "Umfassendes Standardwerk und Langfassung der Wirkungsökonomie.",
    whatToExpect: "Eine fachlich dichte Langfassung mit Systemarchitektur, Begriffen, Wirkungsfeldern und politischer Einordnung.",
    keyQuestions: ["Wie hängt das Gesamtmodell zusammen?", "Welche Ordnungsidee steht hinter „Wirkung lenkt Kapital“?"],
    topics: ["Standardwerk", "Systemarchitektur", "Referenzfassung"],
    methods: ["Wirkungsarchitektur", "Wirkungsrückkopplung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "systemmodell-wirkungsoekonomie"],
    version: "2026",
    date: "2026",
    editorialNote: "Eigene Standardwerk-Seite verwenden; nicht als kleine Normalkachel behandeln.",
    internalNote: "Formale QA, Quellenstatus und Tracking-URLs prüfen.",
    downloadAllowed: true,
    previewAllowed: true,
    onlinePath: "referenz/",
    section: "Empfohlener Einstieg",
    order: 5
  },
  {
    id: "nachhaltiges-marketing-mix",
    slug: "nachhaltiges-marketing-mix",
    title: "Nachhaltiges Marketing-Mix",
    subtitle: "Agenda 2030 und SDGs im Marketing-Mix von Industrie und Handel",
    fileName: "nachhaltiges-marketing-mix.pdf",
    filePath: "assets/pdf/imported/nachhaltiges-marketing-mix.pdf",
    contentHtmlPath: "assets/data/document-online/nachhaltiges-marketing-mix.html",
    documentType: "buch",
    status: "aktuell",
    visibility: "public",
    audience: ["Unternehmen", "Marketing", "Handel", "Industrie"],
    level: "fortgeschritten",
    summaryShort: "Frühe Buchfassung zur Frage, wie Agenda 2030 und SDGs im Marketing-Mix von Industrie und Handel praktisch verankert werden können.",
    whatToExpect: "Online lesbarer Praxisleitfaden zu Produktentwicklung, Preisgestaltung, Platzierung, Promotion und dem fünften P Planet.",
    keyQuestions: ["Wie erweitert Planet den klassischen Marketing-Mix?", "Wie werden SDGs in Produkt-, Preis-, Vertriebs- und Kommunikationsentscheidungen übersetzt?"],
    topics: ["Marketing", "Nachhaltigkeit", "SDGs & SDG+", "5. P Planet", "Kreislaufwirtschaft"],
    methods: ["Scorecards", "Wirkungsrückkopplung", "SDGs & SDG+"],
    impactFields: ["Wirtschaft & Kapital", "Planet & Resilienz", "Öffentlichkeit & Wissen"],
    relatedDocuments: ["standardwerk-neue-ordnung-wohlstands-2026", "grundlagenpapier-wirkungsoekonomie", "wirkungsoekonomie-lieferkette"],
    version: "frühe Buchfassung",
    date: "2024",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Wiederhergestellte öffentliche Online- und PDF-Fassung aus dem Bibliotheksbestand.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Bücher & Praxisleitfäden",
    order: 55
  },
  {
    id: "nachhaltiger-einzelhandel",
    slug: "nachhaltiger-einzelhandel",
    title: "Nachhaltiger Einzelhandel",
    subtitle: "Nachhaltigkeit, Verantwortung und Kreislaufwirtschaft im Handel",
    fileName: "nachhaltiger-einzelhandel.pdf",
    filePath: "assets/pdf/imported/nachhaltiger-einzelhandel.pdf",
    contentHtmlPath: "assets/data/document-online/nachhaltiger-einzelhandel.html",
    documentType: "buch",
    status: "aktuell",
    visibility: "public",
    audience: ["Handel", "Unternehmen", "Mittelstand"],
    level: "fortgeschritten",
    summaryShort: "Frühe Ausarbeitung dazu, wie Einzelhandel Nachhaltigkeit, Verantwortung, Kreislaufwirtschaft und konkrete Best Practices in Geschäftsmodelle übersetzen kann.",
    whatToExpect: "Online lesbarer Praxisleitfaden mit Schwerpunkt Handel, Kund:innenbeziehung, Kreislaufwirtschaft und Umsetzung.",
    keyQuestions: ["Wie kann Einzelhandel Nachhaltigkeit praktisch verankern?", "Welche Rolle spielen Sortiment, Lieferketten, Rücknahme und Kommunikation?"],
    topics: ["Einzelhandel", "Nachhaltigkeit", "Kreislaufwirtschaft", "Produkte & Konsum"],
    methods: ["Scorecards", "Wirkungsrückkopplung", "Produktwirkung"],
    impactFields: ["Wirtschaft & Kapital", "Produkte & Konsum", "Planet & Resilienz"],
    relatedDocuments: ["nachhaltiges-marketing-mix", "wirkungsoekonomie-lieferkette", "standardwerk-neue-ordnung-wohlstands-2026"],
    version: "frühe Buchfassung",
    date: "2023",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Wiederhergestellte öffentliche Online- und PDF-Fassung aus dem Bibliotheksbestand.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Bücher & Praxisleitfäden",
    order: 56
  },
  {
    id: "nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen",
    slug: "nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen",
    title: "Nachhaltigkeitsstrategie für mittelständische Beratungsunternehmen",
    subtitle: "Agenda 2030, SDGs und ESG-Anforderungen in Beratungsunternehmen",
    fileName: "nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen.pdf",
    filePath: "assets/pdf/imported/nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen.pdf",
    contentHtmlPath: "assets/data/document-online/nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen.html",
    documentType: "buch",
    status: "aktuell",
    visibility: "public",
    audience: ["Beratungsunternehmen", "Mittelstand", "Unternehmen"],
    level: "fortgeschritten",
    summaryShort: "Frühe Ausarbeitung zur Umsetzung von Agenda 2030, SDGs und ESG-Anforderungen in mittelständischen Beratungsunternehmen.",
    whatToExpect: "Online lesbarer Praxisleitfaden zu Strategie, Organisation, Kund:innenanforderungen, Lieferanten, Berichtswesen und Umsetzung.",
    keyQuestions: ["Wie wird Nachhaltigkeit in Beratungsunternehmen organisatorisch verankert?", "Wie lassen sich SDGs und ESG-Anforderungen praktisch strukturieren?"],
    topics: ["Beratungsunternehmen", "Mittelstand", "SDGs & SDG+", "ESG", "Unternehmensstrategie"],
    methods: ["SDGs & SDG+", "Wirkungscontrolling", "Wirkungsrückkopplung"],
    impactFields: ["Wirtschaft & Kapital", "Öffentlichkeit & Wissen", "Planet & Resilienz"],
    relatedDocuments: ["nachhaltiges-marketing-mix", "grundlagenpapier-wirkungsoekonomie", "systemmodell-wirkungsoekonomie"],
    version: "frühe Buchfassung",
    date: "2023",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Wiederhergestellte öffentliche Online- und PDF-Fassung aus dem Bibliotheksbestand.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Bücher & Praxisleitfäden",
    order: 57
  },
  {
    id: "nachhaltigkeitstransformation-im-handwerk",
    slug: "nachhaltigkeitstransformation-im-handwerk",
    title: "Nachhaltigkeitstransformation im Handwerk",
    subtitle: "Ein Leitfaden für kleine Betriebe",
    fileName: "nachhaltigkeitstransformation-im-handwerk.pdf",
    filePath: "assets/pdf/imported/nachhaltigkeitstransformation-im-handwerk.pdf",
    contentHtmlPath: "assets/data/document-online/nachhaltigkeitstransformation-im-handwerk.html",
    documentType: "buch",
    status: "aktuell",
    visibility: "public",
    audience: ["Handwerk", "Mittelstand", "Kleine Betriebe"],
    level: "fortgeschritten",
    summaryShort: "Frühe Ausarbeitung zur Nachhaltigkeitstransformation kleiner Handwerksbetriebe mit Blick auf gesetzliche Vorgaben, Kundenanforderungen, Lieferanten und betriebliche Umsetzung.",
    whatToExpect: "Online lesbarer Praxisleitfaden für Holz-, Elektro-, Bau- und Sanitärhandwerk mit Umsetzungs- und Checklistenlogik.",
    keyQuestions: ["Welche Nachhaltigkeitsanforderungen betreffen kleine Handwerksbetriebe?", "Wie können Betrieb, Kund:innenbeziehung und Lieferanten praktisch umgestellt werden?"],
    topics: ["Handwerk", "Mittelstand", "SDGs & SDG+", "Nachhaltigkeit", "Kleine Betriebe"],
    methods: ["SDGs & SDG+", "Wirkungsrückkopplung", "Datenqualität & Assurance"],
    impactFields: ["Wirtschaft & Kapital", "Alltag & Grundbedürfnisse", "Planet & Resilienz"],
    relatedDocuments: ["nachhaltigkeitsstrategie-mittelstaendische-beratungsunternehmen", "nachhaltiges-marketing-mix", "leitbild-mensch-planet-demokratie"],
    version: "frühe Buchfassung",
    date: "2023",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Wiederhergestellte öffentliche Online- und PDF-Fassung aus dem Bibliotheksbestand.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Bücher & Praxisleitfäden",
    order: 58
  },
  {
    id: "whitepaper-t-sroi",
    slug: "whitepaper-t-sroi",
    title: "Whitepaper T-SROI",
    subtitle: "Historische Multiplikatorlogik und ihr wissenschaftlicher Ersatz",
    fileName: "Whitepaper-T-SROI.pdf",
    filePath: "public/downloads/originals/Whitepaper-T-SROI.pdf",
    documentType: "whitepaper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Unternehmen", "Wissenschaft", "Impact Controlling"],
    level: "fortgeschritten",
    summaryShort: "Historische Whitepaper-Fassung mit multiplikativer T-SROI-Logik. Für Berechnungen gilt der aktuelle T-SROI-Rechenstandard.",
    whatToExpect: "Die frühere Argumentation bleibt nachvollziehbar; die enthaltene Multiplikatorformel ist durch die kausale, diskontierte Netto-Nutzenrechnung ersetzt.",
    keyQuestions: ["Wie ist die historische Multiplikatorlogik einzuordnen?", "Wo steht der aktuelle T-SROI-Rechenstandard?"],
    topics: ["T-SROI", "Impact Controlling", "Transformationswirkung"],
    methods: ["T-SROI", "Impact Controlling"],
    impactFields: ["Wirtschaft & Kapital", "Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "technische-leitlinien-wustg"],
    version: "v1.0",
    date: "2026-05",
    successorUrl: "werkzeuge/impact-controlling/methodenpapiere/t-sroi-transformationsmessung/",
    successorLabel: "Aktuellen T-SROI-Rechenstandard öffnen",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Methoden & Werkzeuge",
    order: 110
  },
  {
    id: "arbeitspapier-doppelte-wesentlichkeit-impact-controlling",
    slug: "arbeitspapier-doppelte-wesentlichkeit-impact-controlling",
    title: "Doppelte Wesentlichkeit, Impact-Controlling und Wirkungsökonomie",
    subtitle: "Arbeitspapier zur Verbindung von CSRD/ESRS, IRO-Logik, Wirkungsdaten und Steuerung",
    fileName: "Arbeitspapier_Doppelte_Wesentlichkeit_Impact_Controlling_Wirkungsoekonomie.pdf",
    filePath: "public/downloads/originals/Arbeitspapier_Doppelte_Wesentlichkeit_Impact_Controlling_Wirkungsoekonomie.pdf",
    documentType: "working-paper",
    status: "arbeitsfassung",
    visibility: "expert_public",
    audience: ["Fachöffentlichkeit", "Unternehmen", "Nachhaltigkeit", "Controlling", "Marketing"],
    level: "expert",
    summaryShort: "Arbeitspapier zur doppelten Wesentlichkeit als Brücke von Berichtspflichten zu Impact-Controlling, Wirkungsdaten und wirkungsorientierter Steuerung.",
    whatToExpect: "Eine fachliche Einordnung, wie CSRD/ESRS, IROs, Impact Materiality, Financial Materiality, Key Impact Indicators und Impact-Marketing in eine steuerbare Wirkungsarchitektur übersetzt werden.",
    keyQuestions: [
      "Wie wird doppelte Wesentlichkeit von einer Berichtspflicht zu einer Steuerungslogik?",
      "Welche Rolle spielen Impact-Controlling, Impact-Management und Key Impact Indicators?",
      "Wie schützt Wirkungsökonomie vor Impact-Washing und bloßer Wirkungssimulation?"
    ],
    topics: ["Doppelte Wesentlichkeit", "Impact-Controlling", "Impact-Management", "Impact-Marketing", "CSRD", "ESRS", "IRO", "Wirkungsdaten"],
    methods: ["Wesentlichkeitsanalyse", "Impact-Controlling", "Key Impact Indicators", "Wirkungsdatenraum"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["whitepaper-t-sroi", "grundlagenpapier-wirkungsoekonomie", "woek-begriffsleitfaden-fuehrend"],
    version: "Arbeitsfassung 2026-06",
    date: "2026-06",
    legalNotice: "Keine Rechts-, Steuer-, Prüfungs-, Nachhaltigkeits-, Anlage- oder Unternehmensberatung.",
    editorialNote: "Als Arbeitspapier für PDF-Download, Website-Verankerung und Glossar-Erweiterung bereitgestellt.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Methoden & Werkzeuge",
    order: 112
  },
  {
    id: "impact-strategie-controlling-marketing-management-einkauf-chemieindustrie",
    slug: "impact-strategie-controlling-marketing-management-einkauf-chemieindustrie",
    title: "Impact-Strategie, Impact-Controlling, Impact-Marketing und Impact-Management im Unternehmenseinkauf",
    subtitle: "Ein anonymisiertes Praxispaper aus der Chemieindustrie",
    fileName: "woek-paper-impact-strategie-controlling-marketing-management-einkauf-chemieindustrie.pdf",
    filePath: "public/downloads/originals/woek-paper-impact-strategie-controlling-marketing-management-einkauf-chemieindustrie.pdf",
    contentHtmlPath: "content/documents/online/impact-strategie-controlling-marketing-management-einkauf-chemieindustrie.inc",
    documentType: "paper",
    status: "aktuell",
    visibility: "expert_public",
    audience: ["Fachöffentlichkeit", "Unternehmen", "Einkauf", "Controlling", "Marketing"],
    level: "expert",
    summaryShort: "Anonymisiertes Praxispaper zur operativen Verankerung von Impact-Strategie, Impact-Management, Impact-Controlling und Impact-Marketing im Unternehmenseinkauf.",
    whatToExpect: "Ein praxisnaher Weg von doppelter Wesentlichkeit über Key Impact Indicators, Scorecards, Lieferantensteuerung, Warengruppenlogik und Claim-Freigaben bis zur Roadmap.",
    keyQuestions: [
      "Wie wird doppelte Wesentlichkeit im strategischen Einkauf operationalisiert?",
      "Welche KIIs und Scorecards machen Lieferanten, Warengruppen und Transformationsmaßnahmen steuerbar?",
      "Wie wird Impact-Marketing als belegbare Wirkungskommunikation statt Green Marketing verankert?"
    ],
    topics: ["Wirkungsökonomie", "Impact-Strategie", "Impact-Management", "Impact-Controlling", "Impact-Marketing", "Key Impact Indicators", "Doppelte Wesentlichkeit", "Einkauf", "Lieferkette", "Chemieindustrie", "Unternehmenssteuerung", "T-SROI", "Wirkungsdaten", "WÖk-IDs", "Scorecard"],
    methods: ["Impact-Controlling", "Key Impact Indicators", "Scorecards", "T-SROI", "Reverse Merit Order", "Wesentlichkeitsanalyse"],
    impactFields: ["Wirtschaft & Kapital", "Produkte & Konsum", "Daten & Infrastruktur", "Planet & Resilienz"],
    relatedDocuments: ["arbeitspapier-doppelte-wesentlichkeit-impact-controlling", "whitepaper-t-sroi", "wirkungsoekonomie-lieferkette", "technische-leitlinien-wustg"],
    version: "Anonymisierte Publikationsfassung 2026-06",
    date: "2026-06-04",
    legalNotice: "Anonymisiertes Praxispaper. Keine Rechts-, Steuer-, Prüfungs-, Nachhaltigkeits-, Anlage- oder Unternehmensberatung; keine offizielle Position eines Unternehmens.",
    editorialNote: "Das Word-Ausgangsdokument wurde anonymisiert übernommen; Produktgruppen- und Zielpfadbeispiele wurden in der Publikationsfassung zusätzlich neutralisiert.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Methoden & Werkzeuge",
    order: 113
  },
  {
    id: "technische-leitlinien-wustg",
    slug: "technische-leitlinien-wustg",
    title: "Technische Leitlinien WUStG",
    subtitle: "WÖk-IDs, Archetypen, Benchmarks, Scorecards und Assurance",
    fileName: "Technische_Leitlinien_WUStG_Vollversion_Extended_v2.pdf",
    filePath: "public/downloads/originals/Technische_Leitlinien_WUStG_Vollversion_Extended_v2.pdf",
    documentType: "technische-leitlinie",
    status: "fachoeffentlich",
    visibility: "expert_public",
    audience: ["Methodik", "Daten", "Pilotierung"],
    level: "technisch",
    summaryShort: "Technische Leitlinien zu WÖk-IDs, Archetypen, Benchmarks, Scorecards, Datenquellen und Assurance.",
    whatToExpect: "Technische Methodik für Datenquellen, Bewertungslogik und Qualitätssicherung.",
    keyQuestions: ["Welche Daten braucht die WÖk?", "Wie werden Scorecards methodisch abgesichert?"],
    topics: ["WÖk-IDs", "Datenqualität", "WUStG"],
    methods: ["WÖk-IDs", "Scorecards", "Datenqualität & Assurance"],
    impactFields: ["Daten & Infrastruktur", "Staat & Demokratie"],
    relatedDocuments: ["whitepaper-t-sroi", "woek-master-items-register"],
    version: "v2",
    date: "2026-05",
    legalNotice: "Fachliche Methodik. Nicht amtlich. Keine Rechts-, Steuer- oder Anlageberatung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Technische Anlagen",
    order: 410
  },
  {
    id: "wirkungsrat-konzept",
    slug: "wirkungsrat-konzept",
    title: "Wirkungsrat Konzept",
    subtitle: "Institutionelle Verankerung von Prüfung, Lernen und Korrektur",
    fileName: "Wirkungsrat_Konzept.pdf",
    filePath: "public/downloads/originals/Wirkungsrat_Konzept.pdf",
    documentType: "konzept",
    status: "aktuell",
    visibility: "public",
    audience: ["Politik", "Verwaltung", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Konzept zur institutionellen Verankerung des Wirkungsrats.",
    whatToExpect: "Ein Modell für demokratisch legitimierte Prüfung, Evaluation und Korrektur.",
    keyQuestions: ["Wer prüft Wirkung?", "Wie bleibt Bewertung lernfähig und rechtsstaatlich?"],
    topics: ["Wirkungsrat", "Evaluation", "Rechtsschutz"],
    methods: ["Wirkungsrat", "Evaluation"],
    impactFields: ["Staat & Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "wirkungssteuer-wstg-3-0"],
    version: "v1.0",
    date: "2026-05",
    legalNotice: "Konzeptpapier. Nicht amtlich. Keine Rechts-, Steuer- oder Anlageberatung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Recht & Steuerung",
    order: 210
  },
  {
    id: "wirkungsoekonomie-lieferkette",
    slug: "wirkungsoekonomie-lieferkette",
    title: "Wirkungsökonomie in der Lieferkette",
    subtitle: "Scorecards, Lieferkettenwirkung und Vorsteuerlogik",
    fileName: "Wirkungsökonomie in der Lieferkette.pdf",
    filePath: "public/downloads/originals/Wirkungsökonomie in der Lieferkette.pdf",
    documentType: "working-paper",
    status: "diskussionsfassung",
    visibility: "expert_public",
    audience: ["Unternehmen", "Beschaffung", "Lieferketten"],
    level: "fortgeschritten",
    summaryShort: "Anwendung der Wirkungsökonomie auf globale Lieferketten, Scorecards und Vorsteuerlogik.",
    whatToExpect: "Ein Working Paper zu Produkt- und Lieferkettenwirkung mit methodischen Annahmen.",
    keyQuestions: ["Wie wird Lieferkettenwirkung sichtbar?", "Welche Daten und Scorecards werden gebraucht?"],
    topics: ["Lieferkette", "Produktwirkung", "WUStG"],
    methods: ["Scorecards", "WÖk-IDs", "Wirkungsumsatzsteuer"],
    impactFields: ["Wirtschaft & Kapital", "Planet & Resilienz"],
    relatedDocuments: ["technische-leitlinien-wustg", "beispiel-apfel-wirkungssteuer"],
    version: "v1.0",
    date: "2026-05",
    legalNotice: "Diskussionsfassung. Nicht amtlich. Keine Rechts-, Steuer- oder Anlageberatung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Wirkungsfelder",
    order: 320
  },
  {
    id: "beispiel-apfel-wirkungssteuer",
    slug: "beispiel-apfel-wirkungssteuer",
    title: "Beispiel Apfel Wirkungssteuer Bonusregel",
    subtitle: "Didaktisches Fallbeispiel zu Produktwirkung",
    fileName: "Beispiel_Apfel_Wirkungssteuer_Bonusregel.pdf",
    filePath: "content/internal-documents/originals/Beispiel_Apfel_Wirkungssteuer_Bonusregel.pdf",
    documentType: "fallbeispiel",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Einsteiger:innen", "Produktteams"],
    level: "einsteiger",
    summaryShort: "Fallbeispiel zur Wirkungssteuer anhand regionaler und importierter Äpfel.",
    whatToExpect: "Ein einfaches Produktbeispiel, das vor Veröffentlichung redaktionell bereinigt werden muss.",
    keyQuestions: ["Wie kann Produktwirkung modellhaft erklärt werden?"],
    topics: ["Produktwirkung", "Fallbeispiel", "Wirkungssteuer"],
    methods: ["Scorecards", "Wirkungsumsatzsteuer"],
    impactFields: ["Alltag & Grundbedürfnisse", "Planet & Resilienz"],
    relatedDocuments: ["wirkungsoekonomie-lieferkette"],
    version: "v1.0",
    date: "2026-05",
    internalNote: "Interne Referenzen entfernen oder durch öffentliche Quellen ersetzen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Anwendungen & Fallbeispiele",
    order: 310
  },
  {
    id: "beispiel-konzern",
    slug: "beispiel-konzern",
    title: "Beispiel Konzern",
    subtitle: "Illustratives Modellbeispiel zu Produktscorecards",
    fileName: "Beispiel-Konzern.pdf",
    filePath: "content/internal-documents/originals/Beispiel-Konzern.pdf",
    documentType: "fallbeispiel",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Unternehmen", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Beispiel zur Ableitung einer Produktscorecard aus CSRD-Daten.",
    whatToExpect: "Ein Modellbeispiel, das erst mit deutlichem Disclaimer öffentlich werden darf.",
    keyQuestions: ["Wie könnte aus CSRD-Daten eine Scorecard entstehen?"],
    topics: ["CSRD", "Produktscorecard", "Fallbeispiel"],
    methods: ["Scorecards", "Impact Controlling"],
    impactFields: ["Wirtschaft & Kapital"],
    relatedDocuments: ["technische-leitlinien-wustg"],
    version: "v1.0",
    date: "2026-05",
    internalNote: "Disclaimer ergänzen: illustratives Modellbeispiel, keine tatsächliche Unternehmensbewertung.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Anwendungen & Fallbeispiele",
    order: 315
  },
  {
    id: "systemmodell-wirkungsoekonomie",
    slug: "systemmodell-wirkungsoekonomie",
    title: "Systemmodell der Wirkungsökonomie",
    subtitle: "Umfangreiche Systemarchitektur Mensch-Planet-Demokratie",
    fileName: "Systemmodell-der-Wirkungsökonomie.pdf",
    filePath: "public/downloads/originals/Systemmodell-der-Wirkungsökonomie.pdf",
    documentType: "konzept",
    status: "fachoeffentlich",
    visibility: "expert_public",
    audience: ["Wissenschaft", "Methodik", "Pilotierung"],
    level: "expert",
    summaryShort: "Umfangreiches Systemmodell und Ordnungskarte Mensch-Planet-Demokratie.",
    whatToExpect: "Eine dichte Systemarchitektur mit vielen Querverbindungen, nicht als Einstieg gedacht.",
    keyQuestions: ["Wie ist die Wirkungsökonomie als Gesamtsystem aufgebaut?"],
    topics: ["Systemmodell", "Mensch-Planet-Demokratie", "Wirkungsarchitektur"],
    methods: ["Wirkungsarchitektur", "Evaluation"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "standardwerk-neue-ordnung-wohlstands-2026"],
    version: "v1.0",
    date: "2026-05",
    editorialNote: "Eigene Landingpage mit Legende und Warnung umfangreiche Systemarchitektur.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Methoden & Werkzeuge",
    order: 120
  },
  {
    id: "wstg-oktober-2025",
    slug: "wstg-oktober-2025",
    title: "WStG Oktober 2025",
    subtitle: "Zitierfähiger historischer Entwicklungsstand vor der Gesamtneufassung 3.0",
    fileName: "WStG_Oktober2025.pdf",
    filePath: "public/downloads/originals/WStG_Oktober2025.pdf",
    documentType: "gesetzesentwurf",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Politik", "Verwaltung", "Jurist:innen"],
    level: "juristisch",
    summaryShort: "Historische Diskussionsfassung des Wirkungssteuergesetzes vom Oktober 2025; ersetzt durch die Gesamtneufassung WStG 3.0.",
    whatToExpect: "Die unveränderte, zitierfähige historische Quellenfassung. Für den aktuellen fachlichen Stand gilt die Gesamtneufassung 3.0 vom 17. August 2026.",
    keyQuestions: ["Wie könnte Wirkung steuerlich geregelt werden?", "Welche Schutzlinien braucht ein Gesetz?"],
    topics: ["WStG", "Recht", "Steuerung"],
    methods: ["Wirkungssteuerung", "Wirkungsrat"],
    impactFields: ["Staat & Demokratie"],
    relatedDocuments: ["wirkungssteuer-wstg-3-0", "wirkungsrat-konzept", "technische-leitlinien-wustg"],
    version: "Oktober 2025",
    date: "2025-10",
    replacedBy: "wirkungssteuer-wstg-3-0",
    successorUrl: "bibliothek/wirkungssteuer-wstg-3-0/",
    successorLabel: "WStG 3.0 öffnen",
    historicalNotice: "Diese Fassung dokumentiert den Entwicklungsstand von 2025. Sie ist durch die modulare Gesamtneufassung 3.0 ersetzt.",
    editorialNote: "Historische Originalfassung; nicht still überschrieben.",
    legalNotice: "Historische Diskussionsfassung. Nicht amtlich. Keine Rechts-, Steuer- oder Anlageberatung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Recht & Steuerung",
    order: 205
  },
  {
    id: "wirkungssteuer-wstg-3-0",
    slug: "wirkungssteuer-wstg-3-0",
    title: "Wirkungssteuer 3.0 und Wirkungssteuergesetz (WStG) 3.0",
    subtitle: "Gesamtneufassung 2026: Systemarchitektur, Gesetzesentwurf, Kommentierung, Steuerartenatlas und Umsetzungspfad",
    author: "Natalie Weber",
    publicationLabel: "Führender Referenz- und Gesetzesentwurf",
    fileName: "Wirkungssteuer_WStG_3.0_Gesamtneufassung_2026.pdf",
    filePath: "public/downloads/originals/Wirkungssteuer_WStG_3.0_Gesamtneufassung_2026.pdf",
    contentHtmlPath: "content/documents/online/wirkungssteuer-wstg-3-0.inc",
    documentType: "gesetzesentwurf",
    status: "führend",
    visibility: "public",
    audience: ["Politik", "Verwaltung", "Steuerrecht", "Wissenschaft", "Fachöffentlichkeit"],
    level: "juristisch",
    summaryShort: "Die Gesamtneufassung 3.0 ordnet Wirkungssteuer als modulare Rückkopplungsarchitektur über bestehende Steuerarten: Scorecards liefern Evidenz, der Gesetzgeber bleibt Tarifgeber.",
    whatToExpect: "47 Seiten mit 125 vollständig kommentierten Paragrafen, Steuerartenatlas, Daten- und Registerarchitektur, Wirkungsnachweiskonto, Governance, Rechtsschutz, KI, EU-Pfad, Digitalem Produktpass und Umsetzungshorizont bis 2040.",
    keyQuestions: [
      "Wie kann Wirkung rechtsstaatlich und modular an bestehende Steuerarten rückgekoppelt werden, ohne eine universelle Supersteuer zu schaffen?",
      "Welche Rollen haben Gesetzgeber, Scorecards, Wirkungsrat, WÖk-IDs, Produkt-IDs und Wirkungsnachweiskonto?",
      "Welche nationalen und europäischen Entwicklungspfade sind insbesondere für Umsatzsteuer, Produktdaten und Digitalen Produktpass realistisch?"
    ],
    topics: ["Wirkungssteuer", "WStG 3.0", "Steuerartenatlas", "Wirkungsnachweiskonto", "EU-Steuerrecht", "Digitaler Produktpass", "Governance", "Rechtsschutz"],
    methods: ["Wirkungsrückkopplung", "Scorecards", "Nichtkompensation", "Reverse Merit Order", "WÖk-IDs", "Evaluation"],
    impactFields: ["Mensch", "Planet", "Demokratie", "Staat & Recht", "Wirtschaft & Kapital"],
    relatedDocuments: ["wstg-oktober-2025", "wirkungsrat-konzept", "technische-leitlinien-wustg", "woek-begriffsleitfaden-fuehrend", "woek-master-items-register"],
    version: "3.0 · Gesamtneufassung 2026",
    date: "2026-08-17",
    isLeadingReference: true,
    replaces: ["wstg-oktober-2025"],
    legalNotice: "Referenz- und Diskussionsentwurf. Kein geltendes Recht und keine Rechts-, Steuer-, Finanz- oder Anlageberatung. Tarife, Schwellen und Module sind, soweit nicht ausdrücklich anders bezeichnet, WÖk-Entwurfs- oder Simulationsparameter.",
    editorialNote: "Echte Gesamtneufassung. Die Fassung 2.0 und das Working Paper vom Oktober 2025 bleiben unverändert und zitierfähig archiviert.",
    downloadAllowed: true,
    previewAllowed: true,
    includeInFullKnowledgeLibrary: true,
    section: "Recht & Steuerung",
    order: 108
  },
  {
    id: "wp-produkte",
    slug: "wp-produkte",
    title: "WP Produkte",
    subtitle: "Arbeitspapier zur Produktbesteuerung durch Wirkung",
    fileName: "WP_Produkte.pdf",
    filePath: "content/internal-documents/originals/WP_Produkte.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Produktteams", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Arbeitspapier zur Produktbesteuerung durch Wirkung.",
    whatToExpect: "Ein wichtiges Arbeitspapier, das vor Veröffentlichung bereinigt werden muss.",
    keyQuestions: ["Wie kann Produktwirkung in Preis- und Steuerlogik übersetzt werden?"],
    topics: ["Produktwirkung", "Wirkungssteuer", "Digitale Produktpässe"],
    methods: ["Scorecards", "WÖk-IDs"],
    impactFields: ["Wirtschaft & Kapital", "Planet & Resilienz"],
    relatedDocuments: ["wirkungsoekonomie-lieferkette"],
    version: "v1.0",
    date: "2025",
    internalNote: "Kritischer Cleanup: sichtbaren Satz „Soll ich jetzt den nächsten Abschnitt schreiben ...“ entfernen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 900
  },
  {
    id: "wp-einkommen",
    slug: "wp-einkommen",
    title: "WP Einkommen",
    subtitle: "Arbeitspapier zur Wirkungseinkommensteuer",
    fileName: "WP_Einkommen.pdf",
    filePath: "content/internal-documents/originals/WP_Einkommen.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Politik", "Soziales", "Fachöffentlichkeit"],
    level: "juristisch",
    summaryShort: "Arbeitspapier zur Wirkungseinkommensteuer.",
    whatToExpect: "Ein fachliches Arbeitspapier, das redaktionelle Prüfung und rechtlichen Disclaimer braucht.",
    keyQuestions: ["Wie könnten Einkommen, Automatisierung und Wirkung gekoppelt werden?"],
    topics: ["Wirkungseinkommen", "Soziale Sicherung", "Recht"],
    methods: ["Wirkungssteuerung"],
    impactFields: ["Alltag & Grundbedürfnisse", "Staat & Demokratie"],
    relatedDocuments: ["wstg-oktober-2025"],
    version: "v1.0",
    date: "2025",
    legalNotice: "Entwurf. Keine Rechts-, Steuer- oder Sozialberatung.",
    internalNote: "Redaktionelle Prüfung und rechtlicher Disclaimer erforderlich.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 901
  },
  {
    id: "wp-wohnungsmarkt",
    slug: "wp-wohnungsmarkt",
    title: "WP Wohnungsmarkt",
    subtitle: "Working Paper zum Wohnungsmarkt aus Wirkungsperspektive",
    fileName: "WP_Wohnungsmarkt_.pdf",
    filePath: "content/internal-documents/originals/WP_Wohnungsmarkt_.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Wohnungswirtschaft", "Politik", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Working Paper zum Wohnungsmarkt aus Wirkungsperspektive.",
    whatToExpect: "Ein Arbeitspapier, dessen Quellen, Zahlen und Status vor Veröffentlichung geprüft werden müssen.",
    keyQuestions: ["Wie wird Wohnwirkung sichtbar?"],
    topics: ["Wohnen", "Stadt", "Wohnwirkung"],
    methods: ["Wirkungsbewertung"],
    impactFields: ["Alltag & Grundbedürfnisse"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie"],
    version: "v1.0",
    date: "2025",
    internalNote: "Quellen, Zahlen und Status prüfen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 902
  },
  {
    id: "wenn-maschinen-arbeiten",
    slug: "wenn-maschinen-arbeiten",
    title: "Wenn Maschinen arbeiten",
    subtitle: "Arbeitspapier zu Automatisierung und Wirkungseinkommen",
    fileName: "Wenn Maschinen arbeiten.pdf",
    filePath: "content/internal-documents/originals/Wenn Maschinen arbeiten.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Politik", "Arbeit", "Soziales"],
    level: "fortgeschritten",
    summaryShort: "Arbeitspapier zu Automatisierung, Wirkungseinkommen und gesellschaftlicher Sicherung.",
    whatToExpect: "Ein Arbeitspapier, das vor Veröffentlichung sichtbare Arbeitsprozess-Sätze bereinigen muss.",
    keyQuestions: ["Was passiert, wenn Maschinen Wertschöpfung übernehmen?"],
    topics: ["Automatisierung", "Wirkungseinkommen", "Arbeit"],
    methods: ["Automatisierungsdividende"],
    impactFields: ["Alltag & Grundbedürfnisse", "Wirtschaft & Kapital"],
    relatedDocuments: ["wp-einkommen"],
    version: "v1.0",
    date: "2025",
    internalNote: "Kritischer Cleanup: sichtbaren Satz „Möchtest du, dass ich jetzt Abschnitt ... schreibe“ entfernen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 903
  },
  {
    id: "nats-woek-allgemein",
    slug: "nats-woek-allgemein",
    title: "NATS WÖk allgemein",
    subtitle: "Foliensatz zur Einführung in die Wirkungsökonomie",
    fileName: "NATS_WÖk@allgemein.pdf",
    filePath: "content/internal-documents/originals/NATS_WÖk@allgemein.pdf",
    documentType: "vortrag",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Einsteiger:innen", "Akademie"],
    level: "einsteiger",
    summaryShort: "Foliensatz zur Einführung in die Wirkungsökonomie.",
    whatToExpect: "Eine Präsentation, die nur nach visueller und redaktioneller Prüfung veröffentlicht werden sollte.",
    keyQuestions: ["Wie kann die WÖk vorgestellt werden?"],
    topics: ["Einführung", "Vortrag", "Akademie"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["minifest-wirkungsoekonomie"],
    version: "v1.0",
    date: "2026-05",
    internalNote: "Nur veröffentlichen, wenn als Vortrag/Folienseite kuratiert und visuell geprüft.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 904
  },
  {
    id: "woek-master-items-register",
    slug: "woek-master-items-register",
    title: "WÖk-Masterregister v1.5",
    subtitle: "Führendes MasterItems-Register mit Zwei-Ebenen-, Quellen- und Prüfarchitektur",
    fileName: "WOeK_Masterregister_v1.5_2026-08-21.xlsx",
    filePath: "assets/downloads/woek-register/v1.5/WOeK_Masterregister_v1.5_2026-08-21.xlsx",
    documentType: "datenregister",
    status: "führend",
    visibility: "expert_public",
    audience: ["Methodik", "Daten", "Wissenschaft"],
    level: "technisch",
    summaryShort: "Führendes Register mit 621 stabilen MasterItems, getrennter Messontologie, staatlichen Referenzquellen und sichtbaren offenen Mappingstatus.",
    whatToExpect: "Ein technisches Register mit Wirkungsobjekten, Mappingstatus, Regeln, Systemgrenzen, Quellenfunktion, Kalibrierungsstatus und Assurance.",
    keyQuestions: ["Welche MasterItems und Prüfpfade liegen der WÖk zugrunde?", "Welche Zustands- und Indikatorzuordnungen sind noch offen?"],
    topics: ["WÖk-IDs", "MasterItems", "Wirkindikatorenregister", "Registerarchitektur"],
    methods: ["MasterItem → StateVariable → Indicator → Observation", "Datenqualität & Assurance"],
    impactFields: ["Daten & Infrastruktur"],
    relatedDocuments: ["technische-leitlinien-wustg"],
    version: "v1.5",
    date: "2026-08-21",
    legalNotice: "Arbeits- und Governance-Modell. Keine amtliche Klassifikation und keine automatische Entscheidung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Technische Anlagen",
    order: 420
  },
  {
    id: "woek-master-items-register-v1-4",
    slug: "woek-master-items-register-v1-4",
    title: "WÖk-Masterregister v1.4 (historische Fassung)",
    subtitle: "Ersetzte technische Registerfassung vom 16. August 2026",
    fileName: "WOeK_Masterregister_v1.4_FINAL_2026-08-16.xlsx",
    filePath: "assets/downloads/woek-register/v1.4/WOeK_Masterregister_v1.4_FINAL_2026-08-16.xlsx",
    documentType: "datenregister",
    status: "ersetzt",
    visibility: "expert_public",
    audience: ["Methodik", "Daten", "Wissenschaft"],
    level: "technisch",
    summaryShort: "Historische v1.4-Fassung mit 621 WÖk-IDs; für aktuelle Anwendungen gilt v1.5.",
    whatToExpect: "Unveränderte historische Registerdatei zur Nachvollziehbarkeit des v1.4-Standes.",
    keyQuestions: ["Wie sah das Register vor der expliziten Zwei-Ebenen-Architektur aus?"],
    topics: ["WÖk-IDs", "Register", "Versionierung"],
    methods: ["WÖk-IDs", "Datenqualität & Assurance"],
    impactFields: ["Daten & Infrastruktur"],
    relatedDocuments: ["woek-master-items-register"],
    version: "v1.4",
    date: "2026-08-16",
    legalNotice: "Historische Arbeits- und Governance-Fassung. Keine amtliche Klassifikation und keine automatische Entscheidung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 421
  },
  {
    id: "woek-master-items-xlsx",
    slug: "woek-master-items-xlsx",
    title: "WÖk Master Items final v1.2 XLSX",
    subtitle: "Interne technische Arbeits- und Datenfassung",
    fileName: "WOeK_Master_Items_final_v1.2.xlsx",
    filePath: "content/internal-documents/originals/WOeK_Master_Items_final_v1.2.xlsx",
    documentType: "datenregister",
    status: "intern",
    visibility: "internal",
    audience: ["Intern", "Methodik"],
    level: "technisch",
    summaryShort: "Interne technische Arbeits-/Datenfassung des WÖk-ID-Registers.",
    whatToExpect: "Interne Quelle für Datenimport und Methodik, nicht als öffentlicher Download.",
    keyQuestions: ["Welche Rohdaten liegen intern zugrunde?"],
    topics: ["WÖk-IDs", "Datenregister"],
    methods: ["WÖk-IDs"],
    impactFields: ["Daten & Infrastruktur"],
    relatedDocuments: ["woek-master-items-register"],
    version: "v1.2",
    date: "2025",
    internalNote: "Nicht öffentlich bereitstellen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 905
  },
  {
    id: "woek-begriffsleitfaden-fuehrend",
    slug: "woek-begriffsleitfaden-fuehrend",
    title: "WÖk-Begriffsleitfaden führend v1.8",
    subtitle: "Maßgebliche Sprachreferenz der Wirkungsökonomie",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.8.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.8.pdf",
    contentHtmlPath: "content/documents/online/woek-begriffsleitfaden-fuehrend.inc",
    documentType: "grundlagenpapier",
    status: "führend",
    visibility: "public",
    audience: ["Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Begriffs- und Methodenreferenz v1.8: Wirkung, Evidenz, sieben Blickwinkel, optionale IOOI-Methode, getrennte Registerrollen, SDG+ und objektspezifische staatliche Prüfarchitektur.",
    whatToExpect: "Ein verbindlicher Referenzrahmen für konsistente WÖk-Sprache mit DNS/GGO/GFA/eNAP, § 7 BHO/VV-BHO, anwendbaren Fachrahmen, Problem Review, Goal Review, Wirkpfad, Gegenfaktum, Attribution, Zwei-Ebenen-Registerarchitektur, Nichtkompensation und Reality Check.",
    keyQuestions: ["Welcher staatliche Prüfrahmen gilt für welchen Gegenstand?", "Was leisten DNS, GGO/GFA/eNAP und BHO/VV-BHO bereits?", "Was ergänzt die WÖk spezifisch?", "Wie werden MasterItem, Indikator, Beobachtung, Wirkung und Attribution getrennt?"],
    topics: ["Begriffe", "Glossar", "Sprachregelwerk", "DNS", "GFA", "eNAP", "BHO", "VV-BHO", "Wirkungsrelevanz", "Objektspezifische Prüfarchitektur", "Problem Review", "Goal Review", "Masterregister", "Wirkindikatorenregister", "Reality Check"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "leitbild-mensch-planet-demokratie"],
    version: "v1.8",
    date: "2026-10-01",
    author: "Natalie Weber",
    pageCount: 39,
    publicationLabel: "Lesefassung vom 12. Oktober 2026",
    editorialNote: "",
    downloadAllowed: true,
    previewAllowed: true,
    isLeadingReference: true,
    section: "Führende Referenzen",
    order: 430
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-6",
    slug: "woek-begriffsleitfaden-fuehrend-v1-6",
    title: "WÖk-Begriffsleitfaden führend v1.6",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.6.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.6.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.6 mit der staatlichen Nachhaltigkeits- und Folgenprüfungsarchitektur sowie der Zwei-Ebenen-Registerlogik.",
    whatToExpect: "Die frühere, zitierfähige Fassung. Für Wirkungsrelevanz, § 7 BHO/VV-BHO und die objektspezifische staatliche Prüfarchitektur gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.6?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv", "DNS", "GFA", "eNAP", "Masterregister", "Wirkindikatorenregister"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.6",
    date: "2026-08-21",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 434
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-5",
    slug: "woek-begriffsleitfaden-fuehrend-v1-5",
    title: "WÖk-Begriffsleitfaden führend v1.5",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.5.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.5.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.5 des Begriffsleitfadens mit der IOOI- und Wirkungsarchitektur-Präzisierung vom 15. August 2026.",
    whatToExpect: "Die frühere, zitierfähige Fassung. Für den aktuellen Begriffsstand gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.5?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv", "IOOI", "Wirkungsarchitektur"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.5",
    date: "2026-08-15",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 432
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-4",
    slug: "woek-begriffsleitfaden-fuehrend-v1-4",
    title: "WÖk-Begriffsleitfaden führend v1.4",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.4.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.4.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.4 des Begriffsleitfadens; sie dokumentiert den vorherigen IOOI-Stand und bleibt für frühere Zitate unverändert erhalten.",
    whatToExpect: "Die frühere, zitierfähige Fassung der WÖk-Sprachreferenz. Für den aktuellen Begriffsstand gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.4?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv", "IOOI", "Wirkungsarchitektur"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.4",
    date: "2026-08-14",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 433
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-3",
    slug: "woek-begriffsleitfaden-fuehrend-v1-3",
    title: "WÖk-Begriffsleitfaden führend v1.3",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.3.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.3.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.3 des Begriffsleitfadens mit der damals führenden Resilienzsystematik.",
    whatToExpect: "Die frühere, zitierfähige Fassung der WÖk-Sprachreferenz. Für den aktuellen Begriffsstand gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.3?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv", "Wirkungsresilienz"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.3",
    date: "2026-07-30",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 435
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-2",
    slug: "woek-begriffsleitfaden-fuehrend-v1-2",
    title: "WÖk-Begriffsleitfaden führend v1.2",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.2.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.2.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.2 des Begriffsleitfadens; für frühere Zitate unverändert erhalten.",
    whatToExpect: "Die frühere, zitierfähige Fassung der WÖk-Sprachreferenz. Für den aktuellen Begriffsstand gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.2?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.2",
    date: "2026-07-30",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 436
  },
  {
    id: "woek-begriffsleitfaden-fuehrend-v1-0",
    slug: "woek-begriffsleitfaden-fuehrend-v1-0",
    title: "WÖk-Begriffsleitfaden führend v1.0",
    subtitle: "Zitierfähige Archivfassung der maßgeblichen Sprachreferenz",
    fileName: "WOeK_Begriffsleitfaden_fuehrend_v1.0.pdf",
    filePath: "public/downloads/originals/WOeK_Begriffsleitfaden_fuehrend_v1.0.pdf",
    documentType: "redaktionsgrundlage",
    status: "archiviert",
    visibility: "archive",
    audience: ["Redaktion", "Fachöffentlichkeit", "Akademie"],
    level: "fortgeschritten",
    summaryShort: "Archivierte Fassung v1.0 des Begriffsleitfadens; für frühere Zitate unverändert erhalten.",
    whatToExpect: "Die frühere, zitierfähige Fassung der WÖk-Sprachreferenz. Für den aktuellen Begriffsstand gilt v1.7.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.0?", "Wo ist die aktuelle Fassung v1.7?"],
    topics: ["Begriffe", "Glossar", "Archiv"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend"],
    version: "v1.0",
    date: "2026-05-21",
    replacedBy: "woek-begriffsleitfaden-fuehrend",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.7.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 431
  },
  {
    id: "sexarbeit-als-soziale-infrastruktur",
    slug: "sexarbeit-als-soziale-infrastruktur",
    title: "Sexarbeit als soziale Infrastruktur",
    subtitle: "Grundlagen für eine funktionale und realitätsnahe Regulierung",
    fileName: "Sexarbeit als soziale Infrastruktur.docx",
    filePath: "Sexarbeit als soziale Infrastruktur.docx",
    documentType: "konzept",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Politik", "Verwaltung", "Wissenschaft", "Sozialpolitik", "Gesundheit", "Recht", "Zivilgesellschaft"],
    level: "fortgeschritten / sensibel",
    summaryShort: "Reviewpflichtige interne Konzeptquelle zur funktionalen Perspektive auf Sexarbeit als ambivalente soziale Infrastruktur beziehungsweise soziale Versorgungsstruktur.",
    whatToExpect: "Executive Summary, Ausgangslage, Analyse, zentrale These, politische Konsequenzen und Fazit zur realitätsnahen Regulierung von Sexarbeit.",
    keyQuestions: ["Welche soziale Funktion kann Sexarbeit unter bestimmten Bedingungen erfüllen?", "Wie lassen sich Schutz vor Ausbeutung und Selbstbestimmung zugleich denken?", "Welche gesellschaftlichen Ursachen wie Einsamkeit, Isolation und ökonomische Ungleichheit müssen mitbetrachtet werden?"],
    topics: ["Sexarbeit", "soziale Infrastruktur", "soziale Versorgungsstruktur", "Nähe", "Intimität", "Einsamkeit", "Selbstbestimmung", "Schutz", "Regulierung"],
    methods: ["funktionale Wirkungsanalyse", "Schutzlinien", "Nichtkompensation"],
    impactFields: ["Mensch", "Demokratie", "Soziale Infrastruktur", "Arbeit, Körper & Selbstbestimmung"],
    relatedDocuments: ["standardwerk-neue-ordnung-wohlstands-2026", "systemmodell-wirkungsoekonomie"],
    version: "Reviewfassung",
    date: "2026-06-01",
    legalNotice: "Keine Rechts-, Sozial- oder Gesundheitsberatung.",
    editorialNote: "Nicht als roher DOCX-Download veröffentlichen. Vor öffentlicher Sichtbarkeit Metadaten, Status, Autorin, Stand, redaktionelle Freigabe und PDF/HTML-Fassung prüfen.",
    internalNote: "Primäre interne Konzeptquelle für die Erweiterung des Glossarbegriffs Sexarbeit.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Reviewpflichtige Konzepte",
    order: 431
  },
  {
    id: "illusionmaschine-buerokratieabbau",
    slug: "illusionmaschine-buerokratieabbau",
    title: "IllusionMaschine Bürokratieabbau",
    subtitle: "Projektgrundlage zu Bürokratie, Automatisierung und Steuerungslogik",
    fileName: "IllusionMaschine-Bürokratieabbau.pdf",
    filePath: "content/internal-documents/originals/IllusionMaschine-Bürokratieabbau.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Verwaltung", "Politik", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Projektgrundlage zu Bürokratieabbau und Wirkungssteuerung.",
    whatToExpect: "Ein Alt-/Projektgrundlagen-Dokument, das vor Veröffentlichung fachlich und redaktionell geprüft werden muss.",
    keyQuestions: ["Welche Verwaltungslogik soll vereinfacht werden?", "Welche Schutzlinien braucht Automatisierung?"],
    topics: ["Bürokratie", "Verwaltung", "Automatisierung"],
    methods: ["Wirkungsrat", "Evaluation"],
    impactFields: ["Staat & Demokratie", "Öffentlichkeit & Wissen"],
    relatedDocuments: ["wirkungsrat-konzept", "systemmodell-wirkungsoekonomie"],
    version: "",
    date: "",
    internalNote: "Im Release-/Fachbibliotheksregister genannt, aber nicht als freigegebene öffentliche Datei gefunden.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 908
  },
  {
    id: "wp-rente",
    slug: "wp-rente",
    title: "WP Rente",
    subtitle: "Arbeitspapier zu Rente und sozialer Sicherung",
    fileName: "WP_Rente.pdf",
    filePath: "content/internal-documents/originals/WP_Rente.pdf",
    documentType: "working-paper",
    status: "review-erforderlich",
    visibility: "review_required",
    audience: ["Politik", "Soziales", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Arbeitspapier zur wirkungsökonomischen Einordnung von Rente und sozialer Sicherung.",
    whatToExpect: "Ein größeres Arbeitspapier, dessen Quellen, Status und Schutzlinien vor Veröffentlichung geprüft werden müssen.",
    keyQuestions: ["Wie können Rente, Automatisierung und Wirkung zusammen gedacht werden?"],
    topics: ["Rente", "Soziale Sicherung", "Wirkungseinkommen"],
    methods: ["Wirkungsrente", "Wirkungseinkommen"],
    impactFields: ["Alltag & Grundbedürfnisse", "Staat & Demokratie"],
    relatedDocuments: ["wp-einkommen", "wstg-oktober-2025"],
    version: "",
    date: "",
    legalNotice: "Keine Rechts-, Steuer-, Förder- oder Anlageberatung.",
    internalNote: "Im Release-/Fachbibliotheksregister genannt, aber nicht als freigegebene öffentliche Datei gefunden.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 909
  },
  {
    id: "nachhaltigkeit-systemarchitektur",
    slug: "nachhaltigkeit-systemarchitektur",
    title: "Nachhaltigkeit ist keine Strategie. Sie ist eine Systemarchitektur.",
    subtitle: "Warum Nachhaltigkeit im kapitalszentrierten Steuerungsmodell strukturell unterbestimmt bleibt",
    fileName: "Nachhaltigkeit-Systemarchitektur-v1.2.pdf",
    filePath: "public/downloads/originals/Nachhaltigkeit-Systemarchitektur-v1.2.pdf",
    contentHtmlPath: "content/documents/online/nachhaltigkeit-systemarchitektur-v1.2.inc",
    documentType: "working-paper",
    status: "aktuell",
    visibility: "public",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Methodik"],
    level: "expert",
    summaryShort: "Version 1.2 des Grundlagenpapiers: Nachhaltigkeit als langfristig gesicherte Wirkungsresilienz des gekoppelten Systems Mensch-Planet-Demokratie.",
    whatToExpect: "Eine fachlich dichte Herleitung von Systemarchitektur und Systemresilienz mit Rückstell- und Regenerationsmechanismen, acht Analysebausteinen, Nichtkompensation und Regimeresilienz-Abgrenzung.",
    keyQuestions: ["Warum bleibt Nachhaltigkeit im kapitalszentrierten Steuerungsmodell strukturell unterbestimmt?", "Wie unterscheiden sich Systemarchitektur, Systemresilienz und langfristige Wirkungsresilienz?", "Wie machen Rückstellungen, Regeneration, Lernen und Nicht-Externalisierung ein System nachhaltig?"],
    topics: ["Nachhaltigkeit", "Systemarchitektur", "Systemresilienz", "Wirkungsresilienz", "Transformation"],
    methods: ["Wirkungsarchitektur", "Systemresilienz", "SDGs & SDG+", "Reverse Merit Order", "Nichtkompensation"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["systemmodell-wirkungsoekonomie", "grundlagenpapier-wirkungsoekonomie", "woek-begriffsleitfaden-fuehrend", "standardwerk-neue-ordnung-wohlstands-2026"],
    version: "1.2 · 2026.1",
    date: "2026-07-30",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Version 1.2 · 2026.1 präzisiert Nachhaltigkeit als langfristig gesicherte Wirkungsresilienz und trennt die acht Analysebausteine sauber. Die PDF-Versionen 1.0 und 1.1 bleiben unter ihren ursprünglichen Downloadpfaden als zitierfähige historische Fassungen erhalten.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Grundlagen & Leitbild",
    order: 206
  },
  {
    id: "nachhaltigkeit-systemarchitektur-v1-1",
    slug: "nachhaltigkeit-systemarchitektur-v1-1",
    title: "Nachhaltigkeit ist keine Strategie. Sie ist eine Systemarchitektur. v1.1",
    subtitle: "Zitierfähige Archivfassung der Resilienzpräzisierung",
    fileName: "Nachhaltigkeit-Systemarchitektur-v1.1.pdf",
    filePath: "public/downloads/originals/Nachhaltigkeit-Systemarchitektur-v1.1.pdf",
    documentType: "working-paper",
    status: "archiviert",
    visibility: "archive",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Methodik"],
    level: "expert",
    summaryShort: "Archivierte Fassung v1.1 des Grundlagenpapiers; für frühere Zitate unverändert erhalten.",
    whatToExpect: "Die frühere, zitierfähige Resilienzpräzisierung. Für den aktuellen Begriffsstand gilt Version 1.2 · 2026.1.",
    keyQuestions: ["Wie lautete der dokumentierte Begriffsstand v1.1?", "Wo ist die aktuelle Fassung?"],
    topics: ["Nachhaltigkeit", "Systemarchitektur", "Systemresilienz", "Archiv"],
    methods: ["Wirkungsarchitektur", "Systemresilienz", "Nichtkompensation"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["nachhaltigkeit-systemarchitektur"],
    version: "1.1",
    date: "2026-07-30",
    replacedBy: "nachhaltigkeit-systemarchitektur",
    editorialNote: "Archivierte Originalfassung. Nicht still überschrieben; für den aktuellen Begriffsstand siehe Version 1.2 · 2026.1.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Archiv",
    order: 207
  },
  {
    id: "nachhaltigkeit-als-systemresilienz-definition-und-klimamodell",
    slug: "nachhaltigkeit-als-systemresilienz-definition-und-klimamodell",
    title: "Nachhaltigkeit als Systemresilienz",
    subtitle: "Resilienzdefinition, Kugelmodell, Klima-Beispiel und mathematische Herleitung",
    fileName: "Nachhaltigkeit_als_Systemresilienz_Definition_und_Klimamodell_v1.1.pdf",
    filePath: "public/downloads/originals/Nachhaltigkeit_als_Systemresilienz_Definition_und_Klimamodell_v1.1.pdf",
    contentHtmlPath: "content/documents/online/nachhaltigkeit-als-systemresilienz-definition-und-klimamodell-v1.1.inc",
    documentType: "grundlagenpapier",
    status: "aktuell",
    visibility: "public",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Methodik", "Akademie"],
    level: "expert",
    summaryShort: "Fachveröffentlichung zur langfristig gesicherten Wirkungsresilienz mit Kugel-Becken-Modell, Klimaformeln und MPD-Herleitung.",
    whatToExpect: "Eine nachvollziehbare Verbindung von allgemeiner Resilienzdefinition, Stabilitätslandschaft, Rückstellung, Dämpfung, Anpassung, Transformation, Klimasystem und Nichtkompensation im MPD-Referenzrahmen.",
    keyQuestions: ["Wie unterscheiden sich Resilienz, Systemresilienz, Wirkungsresilienz und Nachhaltigkeit?", "Was erklären die acht Analysebausteine?", "Warum genügt Rückkehr in den alten Zustand nicht immer?"],
    topics: ["Nachhaltigkeit", "Resilienz", "Systemresilienz", "Wirkungsresilienz", "Klima", "Stabilitätslandschaft"],
    methods: ["Systemresilienz", "Wirkungsarchitektur", "Nichtkompensation", "SDGs & SDG+"],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["woek-begriffsleitfaden-fuehrend", "nachhaltigkeit-systemarchitektur", "systemmodell-wirkungsoekonomie", "grundlagenpapier-wirkungsoekonomie"],
    version: "1.1",
    date: "2026-07-30",
    legalNotice: "Keine Rechts-, Steuer-, Anlage-, Kredit-, Versicherungs-, Förder- oder Unternehmensberatung.",
    editorialNote: "Vollständige Fachfassung mit gesetzten Formeln und Abbildungen. Die frühere v1.0-PDF bleibt als erste Online-Ausgabe zitierfähig erhalten; v1.1 ist die führende Fassung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Grundlagen & Leitbild",
    order: 205,
    fileSize: "662 KB",
    pageCount: 13,
    estimatedReadingTime: "24 Min.",
    replaces: ["nachhaltigkeit-als-systemresilienz-definition-und-klimamodell-v1-0"]
  },
  {
    id: "wirkungsbasiertes-value-pricing",
    slug: "wirkungsbasiertes-value-pricing",
    title: "Wirkungsbasiertes Value Pricing",
    subtitle: "Vom Stundenhonorar zur Vergütung nach erzeugtem Kundenwert und positiver Netto-Wirkung",
    author: "Natalie Weber",
    publicationLabel: "Dossier und fachliches Detailkonzept",
    fileName: "Wirkungsbasiertes_Value_Pricing_v1.2.pdf",
    filePath: "public/downloads/originals/Wirkungsbasiertes_Value_Pricing_v1.2.pdf",
    contentHtmlPath: "content/documents/online/wirkungsbasiertes-value-pricing-v1.2.inc",
    documentType: "dossier",
    status: "aktuell",
    visibility: "public",
    audience: ["Unternehmen", "Beratung", "Einkauf", "Controlling", "Fachöffentlichkeit"],
    level: "expert",
    summaryShort: "Dossier v1.2 zur Vergütung nach zurechenbarem Kundenwert: Es verbindet Value-based Pricing mit einer getrennten Prüfung positiver Netto-Wirkung für Mensch, Planet und Demokratie.",
    whatToExpect: "Ein fachliches Arbeitsmodell für Leistungen und Angebote: Kundenwert, Attribution, Wirkungsrisiken, Nichtkompensation, Wirkungsgrenzen, Erschwinglichkeit und faire Lastenverteilung werden getrennt ausgewiesen und in einen verantworteten Preis-Korridor überführt.",
    keyQuestions: [
      "Wie wird der ökonomische Kundenwert einer Leistung von Aufwand und Umsatz unterschieden?",
      "Wie werden Kundenwert und Netto-Wirkung getrennt geprüft, ohne sie zu einer Euro-Summe zu verrechnen?",
      "Welche Rolle spielen Attribution, Datenqualität, Wirkungsgrenzen und faire Risikoteilung bei einem Preis-Korridor?"
    ],
    topics: ["Value-based Pricing", "Kundenwert", "Wirkungscontrolling", "Scorecards", "Nichtkompensation", "Preis-Korridor"],
    methods: ["Wirkungscontrolling", "Wirkpfad", "Wirkungszurechnung", "Scorecards", "T-SROI"],
    impactFields: ["Mensch", "Planet", "Demokratie", "Ökonomie"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "whitepaper-t-sroi", "woek-begriffsleitfaden-fuehrend"],
    version: "v1.2 · Erstveröffentlichung 4. Mai 2026 · aktualisierte Fassung August 2026",
    date: "2026-05-04",
    legalNotice: "Fachliches Arbeitsmodell, kein allgemein anerkannter Norm-, Prüf- oder Vertragsstandard. Keine Rechts-, Steuer-, Finanz-, Preis-, Unternehmens- oder Vertragsberatung. Keine automatische Preisformel und keine Personenbewertung.",
    downloadAllowed: true,
    previewAllowed: true,
    includeInFullKnowledgeLibrary: true,
    section: "Wirtschaft & Unternehmen",
    order: 125
  },
  {
    id: "woek-partei",
    slug: "woek-partei",
    title: "WÖK-Partei",
    subtitle: "Politisches Programm, nicht Teil der neutralen Bibliothek",
    fileName: "WÖK-Partei.pdf",
    filePath: "content/internal-documents/originals/WÖK-Partei.pdf",
    documentType: "intern",
    status: "intern",
    visibility: "hidden",
    audience: ["Intern"],
    level: "fortgeschritten",
    summaryShort: "Grundsatzprogramm einer Partei.",
    whatToExpect: "Nicht in der neutralen Bibliothek der Wirkungsökonomie anzeigen.",
    keyQuestions: ["Nur separater politischer Kontext, falls gewollt."],
    topics: ["Politischer Kontext"],
    methods: [],
    impactFields: ["Staat & Demokratie"],
    relatedDocuments: [],
    version: "v1.0",
    date: "2026-05",
    internalNote: "Nicht in der neutralen Bibliothek anzeigen.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 906
  },
  {
    id: "faz-beitrag",
    slug: "faz-beitrag",
    title: "FAZ-Beitrag",
    subtitle: "Artikelentwurf Wirkung statt Kapital",
    fileName: "FAZ-Beitrag.docx",
    filePath: "content/internal-documents/originals/FAZ-Beitrag.docx",
    documentType: "essay",
    status: "intern",
    visibility: "internal",
    audience: ["Intern", "Redaktion"],
    level: "fortgeschritten",
    summaryShort: "Artikelentwurf „Wirkung statt Kapital“.",
    whatToExpect: "Interner Entwurf, nicht als DOCX-Download veröffentlichen.",
    keyQuestions: ["Soll später ein öffentlicher Journalartikel entstehen?"],
    topics: ["Debatte", "Essay"],
    methods: ["Begriffliche Orientierung"],
    impactFields: ["Öffentlichkeit & Wissen"],
    relatedDocuments: ["woek-manifest"],
    version: "Entwurf",
    date: "2026-05",
    internalNote: "Bei Freigabe als Journalartikel in HTML oder PDF finalisieren.",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 907
  },
  {
    id: "folgencheck-wirkungspolitische-sprache",
    slug: "folgencheck-wirkungspolitische-sprache",
    title: "Folgencheck statt Faktencheck",
    subtitle: "Wirkungsökonomische Analyse politischer Sprache am Beispiel des AfD-Regierungsprogramms Sachsen-Anhalt",
    fileName: "arbeitspapier_folgencheck_wirkungspolitische_sprache_v0_1.pdf",
    filePath: "assets/downloads/arbeitspapier_folgencheck_wirkungspolitische_sprache_v0_1.pdf",
    contentHtmlPath: "content/documents/online/folgencheck-wirkungspolitische-sprache.inc",
    documentType: "working-paper",
    status: "arbeitsfassung",
    visibility: "public",
    audience: ["Journalismus", "Politik", "Bildung", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Arbeitspapier zum Folgencheck politischer Sprache: Es zeigt, warum Faktenprüfung durch eine vorsorgende Wirkungsprüfung von Frames, Narrativen und Resonanzräumen ergänzt werden muss.",
    whatToExpect: "Eine ausführliche Online- und PDF-Fassung mit Methode, Pilotkorpus, Frame-Analyse, Wirkungskarte, Gegenstrategien, Forschungsprogramm und Schutzlinien.",
    keyQuestions: [
      "Warum reicht ein Faktencheck bei politischer Sprache nicht aus?",
      "Welche Wirkungspotenziale öffnen Frames, Narrative und Feindbildkommunikation?",
      "Wie kann demokratische Sprache wirken, ohne problematische Frames zu spiegeln?"
    ],
    topics: ["Folgencheck", "Faktencheck", "Politische Sprache", "Frames", "Narrative", "AfD-Regierungsprogramm Sachsen-Anhalt", "Medien & Demokratie", "SDG+"],
    methods: ["Folgencheck", "Wirkungsanalyse", "Resonanzraumanalyse", "Wirkungspfad-Analyse"],
    impactFields: ["Demokratie", "Öffentlichkeit & Wissen", "Mensch"],
    relatedDocuments: ["faktencheck-folgencheck-v1-1", "grundlagenpapier-wirkungsoekonomie", "leitbild-mensch-planet-demokratie"],
    version: "v0.1",
    date: "2026-06-01",
    isLeadingReference: true,
    legalNotice: "Keine Wahlempfehlung, kein Rechtsgutachten, keine psychologische Diagnose und keine Bewertung einzelner Wähler:innen, Parteimitglieder oder Personen.",
    editorialNote: "Arbeitsfassung; Wirkungspotenziale politischer Sprache werden modellhaft und vorsorgend geprüft.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Essays & Debatte",
    order: 805
  },
  {
    id: "fuenf-wellen-oeffentlicher-wirkung",
    slug: "fuenf-wellen-oeffentlicher-wirkung",
    title: "Die fünf Wellen öffentlicher Wirkung",
    subtitle: "Das wirkungsökonomische Modell öffentlicher Kommunikation und Debattenführung",
    fileName: "woek_dossier_fuenf_wellen_oeffentlicher_wirkung_v0_1.pdf",
    filePath: "assets/downloads/woek_dossier_fuenf_wellen_oeffentlicher_wirkung_v0_1.pdf",
    contentHtmlPath: "content/documents/online/fuenf-wellen-oeffentlicher-wirkung.inc",
    documentType: "dossier",
    status: "arbeitsfassung",
    visibility: "public",
    audience: ["Journalismus", "Politik", "Bildung", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Dossier zum Wellen-Tiefen-Modell öffentlicher Wirkung: Es erklärt, wie Aufmerksamkeit, Emotion, Deutung, Resonanz und Verschiebung öffentliche Debatten prägen.",
    whatToExpect: "Eine ausführliche Online- und PDF-Fassung mit Modelllogik, Debattenkarten, Resonanz-Kompass, Schutzlinien und redaktioneller Website-Architektur für den öffentlichen Wirkungsraum.",
    keyQuestions: [
      "Warum greifen Faktenchecks oft zu spät, wenn Debatten bereits Wirkung entfaltet haben?",
      "Wie entstehen aus Aufmerksamkeit, Emotion und Deutung gesellschaftliche Resonanzräume?",
      "Wie kann demokratische Kommunikation Wirkung prüfen, ohne Menschen zu bewerten oder Frames unkritisch zu spiegeln?"
    ],
    topics: ["Öffentlicher Wirkungsraum", "Wellen-Tiefen-Modell", "Debattenkarten", "Resonanz", "Frames", "Narrative", "Folgencheck", "Medien & Demokratie", "SDG+"],
    methods: ["Wellen-Tiefen-Modell", "Wirkungsanalyse", "Resonanzraumanalyse", "Wirkungspfad-Analyse"],
    impactFields: ["Demokratie", "Öffentlichkeit & Wissen", "Mensch"],
    relatedDocuments: ["folgencheck-wirkungspolitische-sprache", "grundlagenpapier-wirkungsoekonomie", "leitbild-mensch-planet-demokratie", "systemmodell-wirkungsoekonomie"],
    version: "v0.1",
    date: "2026-06-08",
    legalNotice: "Keine Wahlempfehlung, kein Rechtsgutachten, keine psychologische Diagnose und keine Bewertung einzelner Personen, Wähler:innen oder Gruppen.",
    editorialNote: "Arbeitsfassung; Wirkungspotenziale öffentlicher Kommunikation werden modellhaft und vorsorgend geprüft.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Essays & Debatte",
    order: 806
  },
  {
    id: "fuenf-wellen-wirkungsentfaltung",
    slug: "fuenf-wellen-wirkungsentfaltung",
    title: "Die fünf Wellen der Wirkungsentfaltung",
    subtitle: "Das Wellen-Tiefen-Modell als allgemeines wirkungsökonomisches Grundmuster",
    fileName: "woek_dossier_fuenf_wellen_wirkungsentfaltung_v0_1.pdf",
    filePath: "assets/downloads/woek_dossier_fuenf_wellen_wirkungsentfaltung_v0_1.pdf",
    contentHtmlPath: "content/documents/online/fuenf-wellen-wirkungsentfaltung.inc",
    documentType: "dossier",
    status: "arbeitsfassung",
    visibility: "public",
    audience: ["Fachöffentlichkeit", "Wissenschaft", "Strategie", "Methodik"],
    level: "expert",
    summaryShort: "Dossier zur allgemeinen Wirkungsentfaltung: Es überträgt die Wellen-Tiefen-Logik von öffentlicher Kommunikation auf Produkte, Märkte, Kapital, Politik und Institutionen.",
    whatToExpect: "Eine ausführliche Online- und PDF-Fassung mit allgemeiner Modellarchitektur, Abgrenzung zum Wirkungsrad, Übertragungen auf Wirkungsräume und methodischen Schutzlinien.",
    keyQuestions: [
      "Warum lässt sich die Wellen-Tiefen-Logik über öffentliche Kommunikation hinaus verallgemeinern?",
      "Wie unterscheiden sich Sichtbarkeit, Betroffenheit, Bewertung, Resonanz und Struktur von klassischen Output-Logiken?",
      "Wie hilft das Modell, Wirkungsräume zu lesen, bevor sie vollständig messbar sind?"
    ],
    topics: ["Wirkungsentfaltung", "Wellen-Tiefen-Modell", "Wirkungsräume", "Wirkungsrad", "Rückkopplung", "Systemwirkung", "Resilienz", "Methodik"],
    methods: ["Wellen-Tiefen-Modell", "Wirkungsraumanalyse", "Wirkungspfad-Analyse", "Systemanalyse"],
    impactFields: ["Mensch", "Planet", "Demokratie", "Wirtschaft & Unternehmen"],
    relatedDocuments: ["fuenf-wellen-oeffentlicher-wirkung", "grundlagenpapier-wirkungsoekonomie", "leitbild-mensch-planet-demokratie", "systemmodell-wirkungsoekonomie"],
    version: "v0.1",
    date: "2026-06-08",
    legalNotice: "Keine amtliche Bewertungsmethode, keine automatische Entscheidung, keine Personenbewertung und keine Rechts-, Steuer-, Förder- oder Anlageberatung.",
    editorialNote: "Arbeitsfassung; allgemeines Grundmuster der Wirkungsökonomie zur fachlichen Weiterentwicklung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Methoden & Werkzeuge",
    order: 407
  },
  {
    id: "klimawandel-finanzmarkt",
    slug: "klimawandel-finanzmarkt",
    title: "Klimawandel und der Finanzmarkt",
    subtitle: "Versicherbarkeit, Sustainable Finance, Stranded Assets und die stille Neubewertung von Vermögen",
    fileName: "woek_dossier_klimawandel_finanzmarkt_v1_0.pdf",
    filePath: "assets/downloads/woek_dossier_klimawandel_finanzmarkt_v1_0.pdf",
    contentHtmlPath: "content/documents/online/klimawandel-finanzmarkt.inc",
    documentType: "dossier",
    status: "aktuell",
    visibility: "public",
    audience: ["Bürger:innen", "Unternehmen", "Investor:innen", "Politik", "Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Dossier zur stillen Neubewertung von Klimarisiken im Finanzmarkt: Versicherbarkeit, Kreditwürdigkeit, Sustainable Finance, Stranded Assets und Wirkungskapital.",
    whatToExpect: "Eine umfassende Online- und PDF-Fassung mit verständlicher Einführung, Versicherungs- und Kreditlogik, Sustainable-Finance-Kontext, Stranded-Asset-Risiken, Checklisten, Glossar und Quellenapparat.",
    keyQuestions: [
      "Wie wird aus Klimawandel ein Versicherungs-, Kredit- und Vermögensrisiko?",
      "Warum ist Reichweite oder Reporting noch keine Wirkung, solange Rückkopplung fehlt?",
      "Welche Schutzlinien helfen privaten Haushalten, Unternehmen, Kapital und Politik, Klimarisiken früher und gerechter zu bearbeiten?"
    ],
    topics: ["Klimawandel", "Finanzmarkt", "Versicherbarkeit", "Kreditwürdigkeit", "Sustainable Finance", "Stranded Assets", "Klimarisiko", "Wirkungskapital", "Positive Netto-Wirkung"],
    methods: ["Wirkungsanalyse", "Wirkungsrisiko", "Wirkungspfad-Analyse", "Wirkungsrückkopplung", "Nichtkompensation"],
    impactFields: ["Planet", "Mensch", "Demokratie", "Finanzsystem & Kapital", "Wirtschaft & Unternehmen"],
    relatedDocuments: ["grundlagenpapier-wirkungsoekonomie", "nachhaltigkeit-systemarchitektur", "systemmodell-wirkungsoekonomie", "fuenf-wellen-wirkungsentfaltung", "wirkungsoekonomie-lieferkette"],
    version: "v1.0",
    date: "2026-06-29",
    legalNotice: "Keine Rechts-, Versicherungs-, Kredit-, Förder-, Steuer- oder Anlageberatung; keine Bewertung einzelner Anbieter, Produkte, Personen oder Portfolios; keine amtliche Bewertungsmethode.",
    editorialNote: "Umfassende Dossierfassung zum Zusammenhang von Klimawandel, Versicherbarkeit, Kapitalmärkten und wirkungsökonomischer Rückkopplung.",
    downloadAllowed: true,
    previewAllowed: true,
    section: "Wirkungsfelder",
    order: 332
  }
];

const EXTRA_ARCHIVE = [
  {
    id: "die-neue-ordnung-des-wohlstands-2",
    slug: "die-neue-ordnung-des-wohlstands-2",
    title: "Die neue Ordnung des Wohlstands 2",
    subtitle: "Ältere Fassung des Standardwerks",
    fileName: "Die neue Ordnung des Wohlstands_2.pdf",
    filePath: "content/internal-documents/originals/Die neue Ordnung des Wohlstands_2.pdf",
    documentType: "standardwerk",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Fachöffentlichkeit"],
    level: "expert",
    summaryShort: "Ältere Fassung, ersetzt durch die Fassung 2026.",
    whatToExpect: "Archivhinweis, nicht Hauptbibliothek.",
    keyQuestions: ["Welche ältere Fassung wurde ersetzt?"],
    topics: ["Archiv", "Standardwerk"],
    methods: [],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["standardwerk-neue-ordnung-wohlstands-2026"],
    version: "alt",
    date: "",
    replaces: [],
    replacedBy: "standardwerk-neue-ordnung-wohlstands-2026",
    legalNotice: "",
    editorialNote: "Nicht in Hauptbibliothek zeigen.",
    internalNote: "",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 950
  },
  {
    id: "whitepaper20",
    slug: "whitepaper20",
    title: "Whitepaper20",
    subtitle: "Ältere oder ersetzte Leitbild-/Whitepaper-Fassung",
    fileName: "Whitepaper20.pdf",
    filePath: "content/internal-documents/originals/Whitepaper20.pdf",
    documentType: "whitepaper",
    status: "ersetzt",
    visibility: "archive",
    audience: ["Fachöffentlichkeit"],
    level: "fortgeschritten",
    summaryShort: "Ältere Fassung, vermutlich durch aktuelles Leitbild ersetzt.",
    whatToExpect: "Archivhinweis, nicht Hauptbibliothek.",
    keyQuestions: ["Welche ältere Fassung wurde ersetzt?"],
    topics: ["Archiv", "Leitbild"],
    methods: [],
    impactFields: ["Mensch", "Planet", "Demokratie"],
    relatedDocuments: ["leitbild-mensch-planet-demokratie"],
    version: "alt",
    date: "",
    replaces: [],
    replacedBy: "leitbild-mensch-planet-demokratie",
    legalNotice: "",
    editorialNote: "Prüfen, ob durch aktuelles Leitbild ersetzt.",
    internalNote: "",
    downloadAllowed: false,
    previewAllowed: false,
    section: "Archiv",
    order: 951
  }
];

function ensureFields(doc) {
  const normalized = { ...doc };
  normalized.fileType = normalized.fileType || path.extname(normalized.fileName || normalized.filePath).replace(".", "").toLowerCase();
  normalized.fileSize = normalized.fileSize || "";
  normalized.pageCount = normalized.pageCount ?? null;
  normalized.estimatedReadingTime = normalized.estimatedReadingTime || "";
  normalized.replaces = normalized.replaces || [];
  normalized.replacedBy = normalized.replacedBy || "";
  normalized.legalNotice = normalized.legalNotice || "";
  normalized.editorialNote = normalized.editorialNote || "";
  normalized.internalNote = normalized.internalNote || "";
  for (const field of REQUIRED_FIELDS) {
    if (!(field in normalized)) {
      normalized[field] = Array.isArray(DOCUMENTS[0]?.[field]) ? [] : "";
    }
  }
  return normalized;
}

function rel(abs) {
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

function exists(relPath) {
  return fs.existsSync(path.join(ROOT, relPath));
}

function mkdir(fileOrDir) {
  fs.mkdirSync(fileOrDir, { recursive: true });
}

function write(file, content) {
  mkdir(path.dirname(file));
  fs.writeFileSync(file, content.replace(/[ \t]+$/gm, ""));
}

function read(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

function escapeHtml(input = "") {
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slugify(input) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const relative = rel(abs);
    if (SKIP_PARTS.some((part) => `${relative}/`.includes(part))) continue;
    if (entry.isDirectory()) walk(abs, acc);
    if (entry.isFile() && DOCUMENT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) acc.push(abs);
  }
  return acc;
}

function fileSize(relPath) {
  const abs = path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) return "";
  const bytes = fs.statSync(abs).size;
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function pdfPageCount(relPath) {
  if (!relPath.toLowerCase().endsWith(".pdf") || !exists(relPath)) return null;
  try {
    const buffer = fs.readFileSync(path.join(ROOT, relPath));
    const text = buffer.toString("latin1");
    const matches = text.match(/\/Type\s*\/Page\b/g);
    return matches ? matches.length : null;
  } catch {
    return null;
  }
}

function readingTime(pageCount, fileType) {
  if (!pageCount) return fileType === "xlsx" ? "technisches Register" : "";
  const minutes = Math.max(5, Math.round(pageCount * 1.7));
  return `${minutes} Min.`;
}

function titleFromPath(relPath) {
  return path.basename(relPath, path.extname(relPath)).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function inferType(relPath) {
  const s = relPath.toLowerCase();
  if (/manifest|minifest/.test(s)) return "manifest";
  if (/leitbild/.test(s)) return "leitbild";
  if (/gesetz|wstg|wustg|westg/.test(s)) return "gesetzesentwurf";
  if (/whitepaper/.test(s)) return "whitepaper";
  if (/register|master_items|master-items|xlsx|items/.test(s)) return "datenregister";
  if (/beispiel|fall/.test(s)) return "fallbeispiel";
  if (/leitlinie|method|scorecard|indikator|datenqualitaet|assurance/.test(s)) return "technische-leitlinie";
  if (/grundlagen|wohlstand|systemmodell/.test(s)) return "grundlagenpapier";
  if (/vortrag|folie|nats|pptx/.test(s)) return "vortrag";
  if (/essay|beitrag/.test(s)) return "essay";
  return "working-paper";
}

function inferStatus(relPath) {
  const s = relPath.toLowerCase();
  if (/intern/.test(s)) return "intern";
  if (/ersetzt|alt|archive|archiv|index 2| 2\.| 3\./.test(s)) return "archiv";
  if (/arbeitsfassung|entwurf|draft|v0/.test(s)) return "arbeitsfassung";
  if (/gesetz|wstg|wustg|westg/.test(s)) return "diskussionsfassung";
  return "review-erforderlich";
}

function inferVisibility(relPath, status) {
  if (/content\/internal-documents\//.test(relPath)) return "internal";
  if (status === "archiv" || status === "ersetzt") return "archive";
  if (status === "intern") return "internal";
  if (status === "arbeitsfassung" || status === "review-erforderlich") return "review_required";
  return "review_required";
}

function collectAllDocuments() {
  const files = walk(ROOT).map(rel).sort((a, b) => a.localeCompare(b, "de"));
  const curatedByFile = new Map([...DOCUMENTS, ...EXTRA_ARCHIVE].map((doc) => [doc.filePath, doc]));
  return files.map((relative) => {
    const curated = curatedByFile.get(relative);
    const fileType = path.extname(relative).replace(".", "").toLowerCase();
    const pageCount = pdfPageCount(relative);
    const base = curated ? ensureFields(curated) : {
      id: slugify(relative),
      slug: slugify(relative),
      title: titleFromPath(relative),
      subtitle: "",
      fileName: path.basename(relative),
      filePath: relative,
      fileType,
      fileSize: fileSize(relative),
      pageCount,
      estimatedReadingTime: readingTime(pageCount, fileType),
      documentType: inferType(relative),
      status: inferStatus(relative),
      visibility: inferVisibility(relative, inferStatus(relative)),
      audience: [],
      level: "fortgeschritten",
      summaryShort: "Inventarisierte Datei ohne redaktionelle Freigabe.",
      whatToExpect: "",
      keyQuestions: [],
      topics: [],
      methods: [],
      impactFields: [],
      relatedDocuments: [],
      version: "",
      date: "",
      replaces: [],
      replacedBy: "",
      legalNotice: "",
      editorialNote: "",
      internalNote: "Automatisch inventarisiert; redaktionelle Metadatenkarte fehlt.",
      downloadAllowed: false,
      previewAllowed: false
    };
    base.fileSize = fileSize(relative);
    base.pageCount = base.pageCount || pageCount;
    base.estimatedReadingTime = base.estimatedReadingTime || readingTime(base.pageCount, base.fileType);
    return base;
  });
}

function collectLinkRefs(paths) {
  const curatedPaths = new Set(model.map((doc) => doc.filePath));
  const pathsToCheck = paths.filter((p) =>
    curatedPaths.has(p) ||
    p.startsWith("public/downloads/originals/") ||
    p.startsWith("assets/pdf/")
  );
  const wanted = new Map(paths.map((p) => [p, []]));
  const basenameToPaths = new Map();
  for (const p of pathsToCheck) {
    const base = path.basename(p);
    if (!basenameToPaths.has(base)) basenameToPaths.set(base, []);
    basenameToPaths.get(base).push(p);
  }
  const scanExts = new Set([".html", ".md", ".js", ".mjs", ".json", ".yml", ".yaml"]);
  const scanFiles = [];
  function walkScan(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const relative = rel(abs);
      if (SKIP_PARTS.some((part) => `${relative}/`.includes(part))) continue;
      if (relative.startsWith("assets/search/") || relative.startsWith("public/data/") || relative === "docs/site-inventory.md") continue;
      if (entry.isDirectory()) walkScan(abs);
      if (entry.isFile() && scanExts.has(path.extname(entry.name).toLowerCase())) scanFiles.push(abs);
    }
  }
  walkScan(ROOT);
  for (const abs of scanFiles) {
    const relative = rel(abs);
    const text = read(abs);
    for (const [base, matchingPaths] of basenameToPaths.entries()) {
      if (!text.includes(base) && !text.includes(encodeURI(base))) continue;
      for (const p of matchingPaths) {
        if (text.includes(base) || text.includes(p) || text.includes(encodeURI(p))) {
          const refs = wanted.get(p);
          if (refs.length < 12) refs.push(relative);
        }
      }
    }
  }
  return wanted;
}

function extractText(relPath) {
  if (!exists(relPath)) return "";
  const abs = path.join(ROOT, relPath);
  const ext = path.extname(relPath).toLowerCase();
  try {
    if (ext === ".md" || ext === ".html" || ext === ".json" || ext === ".txt") return read(abs);
    if (ext === ".docx") {
      return execFileSync("unzip", ["-p", abs, "word/document.xml"], { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 })
        .replace(/<[^>]+>/g, " ");
    }
    if (ext === ".pdf") {
      return execFileSync("strings", [abs], { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
    }
  } catch {
    return "";
  }
  return "";
}

function auditDocuments(curatedDocs) {
  const findings = [];
  for (const doc of curatedDocs) {
    if (!PUBLIC_VISIBILITIES.has(doc.visibility) && !ARCHIVE_VISIBILITIES.has(doc.visibility)) continue;
    const text = extractText(doc.filePath);
    const haystack = `${doc.title}\n${doc.subtitle}\n${doc.summaryShort}\n${doc.whatToExpect}\n${doc.status}\n${doc.version}\n${doc.date}\n${doc.editorialNote}\n${doc.legalNotice}\n${text}`;
    for (const rule of AUDIT_PATTERNS) {
      const match = haystack.match(rule.pattern);
      if (match) {
        findings.push({
          documentId: doc.id,
          title: doc.title,
          filePath: doc.filePath,
          issue: rule.label,
          excerpt: haystack.slice(Math.max(0, match.index - 60), match.index + 140).replace(/\s+/g, " ").trim()
        });
      }
    }
    if (!/Natalie Weber|Autorin|Weber, Natalie/i.test(haystack)) {
      findings.push({ documentId: doc.id, title: doc.title, filePath: doc.filePath, issue: "fehlende Autorin", excerpt: "Keine Autorin-Angabe im extrahierten Text/Metadaten gefunden." });
    }
    if (!/(Stand|Datum|202[0-9]|Version|v\d)/i.test(haystack)) {
      findings.push({ documentId: doc.id, title: doc.title, filePath: doc.filePath, issue: "fehlender Stand / Datum", excerpt: "Kein Stand, Datum oder Version im extrahierten Text/Metadaten gefunden." });
    }
    if (!/(Status|aktuell|führend|fuehrend|fachoeffentlich|Diskussionsfassung|Arbeitsfassung)/i.test(haystack)) {
      findings.push({ documentId: doc.id, title: doc.title, filePath: doc.filePath, issue: "fehlender Status", excerpt: "Kein Statushinweis im extrahierten Text/Metadaten gefunden." });
    }
    const needsDisclaimer = doc.documentType === "gesetzesentwurf" || /(steuer|recht|kredit|anlage|finanz|versicherung|förder|foerder)/i.test(`${doc.title} ${doc.topics.join(" ")} ${doc.methods.join(" ")}`);
    if (needsDisclaimer && !/Keine Rechts-|Keine Steuer|Nicht amtlich|keine Anlageberatung|Keine .*beratung/i.test(haystack)) {
      findings.push({ documentId: doc.id, title: doc.title, filePath: doc.filePath, issue: "fehlender Disclaimer bei Rechts-/Steuer-/Finanzthema", excerpt: "Erforderlicher Disclaimer fehlt oder ist nicht eindeutig auffindbar." });
    }
  }
  return findings;
}

function applyAuditGate(curatedDocs, findings) {
  const blockingIssues = new Set([
    "Arbeitsprozess-Satz: Soll ich",
    "Arbeitsprozess-Satz: Möchtest du",
    "ChatGPT-Hinweis",
    "Tracking-URL chatgpt",
    "Interne Dokumentation",
    "Interner Entwurf",
    "TODO",
    "TBD",
    "Platzhalter",
    "Genauer Stand offen",
    "Nicht final",
    "Direkter Hinweis auf interne Quellen",
    "fehlender Disclaimer bei Rechts-/Steuer-/Finanzthema"
  ]);
  const affected = new Set(findings.filter((finding) => blockingIssues.has(finding.issue)).map((finding) => finding.documentId));
  return curatedDocs.map((doc) => {
    const next = ensureFields(doc);
    if (next.id === "standardwerk-neue-ordnung-wohlstands-2026") {
      next.status = "führend";
      next.visibility = "public";
      next.downloadAllowed = true;
      next.previewAllowed = true;
      next.onlinePath = next.onlinePath || "referenz/";
      return next;
    }
    if (RESTORED_PUBLIC_BOOK_IDS.has(next.id)) {
      next.status = next.status || "aktuell";
      next.visibility = "public";
      next.downloadAllowed = true;
      next.previewAllowed = true;
      return next;
    }
    if (affected.has(next.id) && next.visibility !== "archive") {
      next.status = "review-erforderlich";
      next.visibility = "review_required";
      next.downloadAllowed = false;
      next.previewAllowed = next.id === "standardwerk-neue-ordnung-wohlstands-2026";
      next.editorialNote = `${next.editorialNote ? `${next.editorialNote} ` : ""}Automatischer Red-Flag-Audit verlangt Review vor Download-Freigabe.`.trim();
    }
    return next;
  });
}

function chips(items, limit = 4) {
  return (items || []).slice(0, limit).map((item) => `<span>${escapeHtml(item)}</span>`).join("");
}

function badge(value, prefix = "") {
  return `<span class="status-badge status-badge--${slugify(value)}">${escapeHtml(prefix ? `${prefix}: ${value}` : value)}</span>`;
}

function displayType(doc) {
  return doc.publicationLabel || doc.documentType;
}

function documentUrl(doc, prefix = "") {
  return `${prefix}bibliothek/${doc.slug}/`;
}

function downloadHref(doc, prefix = "") {
  if (!doc.downloadAllowed || !PUBLIC_VISIBILITIES.has(doc.visibility)) return "";
  const ext = path.extname(doc.filePath || doc.fileName || "").toLowerCase();
  if (NON_PUBLIC_FILE_EXTENSIONS.has(ext)) return "";
  return `${prefix}${doc.filePath}`;
}

function onlineHref(doc, prefix = "") {
  if (doc.suppressHistoricalText) return "";
  if (doc.contentHtmlPath && fs.existsSync(path.join(ROOT, doc.contentHtmlPath))) return "#onlinefassung";
  if (doc.onlinePath) return `${prefix}${doc.onlinePath}`;
  const candidate = path.join(ROOT, "dokumente", doc.slug || "", "index.html");
  if (fs.existsSync(candidate)) return `${prefix}dokumente/${doc.slug}/`;
  return "";
}

function foundationHref(doc, prefix = "") {
  if (!doc.foundationPath) return "";
  return `${prefix}${doc.foundationPath}`;
}

function card(doc, prefix = "") {
  return `<article class="document-card" data-document-card data-type="${escapeHtml(doc.documentType)}" data-author="${escapeHtml(doc.author || "")}" data-status="${escapeHtml(doc.status)}" data-level="${escapeHtml(doc.level)}" data-audience="${escapeHtml(doc.audience.join(" "))}" data-topics="${escapeHtml(doc.topics.join(" "))}" data-methods="${escapeHtml(doc.methods.join(" "))}" data-fields="${escapeHtml(doc.impactFields.join(" "))}" data-order="${Number(doc.order || 999)}" data-date="${escapeHtml(doc.date || "")}" data-pages="${Number(doc.pageCount || 0)}">
    <div class="document-card-badges">${badge(displayType(doc))}${badge(doc.status)}${badge(doc.level, "Niveau")}</div>
    <h3>${escapeHtml(doc.title)}</h3>
    <p>${escapeHtml(doc.summaryShort)}</p>
    <dl class="document-card-meta"><dt>Umfang</dt><dd>${escapeHtml([doc.pageCount ? `${doc.pageCount} Seiten` : "", doc.estimatedReadingTime, doc.fileType?.toUpperCase()].filter(Boolean).join(" · ") || "Umfang offen")}</dd></dl>
    <div class="document-chip-row">${chips(doc.audience, 4)}</div>
    <div class="document-chip-row muted">${chips(doc.topics, 4)}</div>
    <a class="btn btn-primary" href="${documentUrl(doc, prefix)}">Dokument ansehen</a>
  </article>`;
}

function layout({ title, description, body, prefix = "", robots = "", canonicalPath = "", author = "" }) {
  const canonical = canonicalPath ? `https://wirkungsoekonomie.de${canonicalPath}` : "";
  return `<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ""}
    ${canonical ? `<meta property="og:type" content="article">
    <meta property="og:locale" content="de_DE">
    <meta property="og:site_name" content="Wirkungsökonomie">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:url" content="${escapeHtml(canonical)}">` : ""}
    ${author ? `<meta name="author" content="${escapeHtml(author)}">` : ""}
    <meta name="search_title" content="${escapeHtml(title)}">
    <meta name="search_description" content="${escapeHtml(description)}">
    <meta name="search_section" content="Bibliothek">
    <meta name="search_type" content="Dokument">
    ${robots ? `<meta name="robots" content="${escapeHtml(robots)}">` : ""}
    <link rel="stylesheet" href="${prefix}assets/css/style.css?v=20260612-mobile-table-fix">
  </head>
  <body>
    ${renderSiteHeader(prefix, 'de')}
    <main data-pagefind-body>
${body}
    </main>
    <script src="${prefix}assets/js/main.js"></script>
  </body>
</html>
`;
}

function libraryPage(publicDocs, archiveDocs, prefix = "") {
  const sections = [
    "Empfohlener Einstieg",
    "Grundlagen & Leitbild",
    "Methoden & Werkzeuge",
    "Recht & Steuerung",
    "Anwendungen & Fallbeispiele",
    "Wirkungsfelder",
    "Essays & Debatte",
    "Technische Anlagen"
  ];
  const options = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "de")).map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("");
  const allTopics = publicDocs.flatMap((doc) => doc.topics);
  const allMethods = publicDocs.flatMap((doc) => doc.methods);
  const allFields = publicDocs.flatMap((doc) => doc.impactFields);
  const sectionHtml = sections.map((section) => {
    const docs = publicDocs.filter((doc) => doc.section === section);
    if (!docs.length) return "";
    return `<section class="section document-library-section" id="${slugify(section)}">
      <div class="section-header">
        <p class="hero-kicker">${escapeHtml(section)}</p>
        <h2>${escapeHtml(section)}</h2>
      </div>
      <div class="document-card-grid">${docs.map((doc) => card(doc, prefix)).join("\n")}</div>
    </section>`;
  }).join("\n");
  const path = (title, summary, ids) => {
    const docs = ids.map((id) => publicDocs.find((doc) => doc.id === id)).filter(Boolean);
    return `<article class="document-reading-path"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(summary)}</p><ol>${docs.map((doc) => `<li><a href="${documentUrl(doc, prefix)}">${escapeHtml(doc.title)}</a></li>`).join("")}</ol></article>`;
  };
  const body = `
      <section class="hero compact-hero document-library-hero">
        <p class="hero-kicker">Geführte Wissensbibliothek</p>
        <h1>Dokumente nach Art, Status und Reifegrad</h1>
        <p class="hero-subtitle">Jede Kachel sagt vor dem Klick, ob du eine Kurzfassung, ein Manifest, ein Whitepaper, ein Working Paper, ein technisches Register, ein Fallbeispiel oder einen Gesetzesentwurf öffnest und welchen Veröffentlichungsstatus das Dokument hat.</p>
      </section>
      <section class="section document-library-controls" data-search-exclude>
        <div class="document-filter-grid">
          <label class="document-search-field">Suche<input type="search" data-document-search placeholder="Titel, Abstract, Thema oder Zielgruppe"></label>
          <label>Dokumentart<select data-document-filter="type"><option value="">Alle</option>${options(publicDocs.map((doc) => doc.documentType))}</select></label>
          <label>Status<select data-document-filter="status"><option value="">Alle</option>${options(publicDocs.map((doc) => doc.status))}</select></label>
          <label>Zielgruppe<select data-document-filter="audience"><option value="">Alle</option>${options(publicDocs.flatMap((doc) => doc.audience))}</select></label>
          <label>Niveau<select data-document-filter="level"><option value="">Alle</option>${options(publicDocs.map((doc) => doc.level))}</select></label>
          <label>Thema<select data-document-filter="topic"><option value="">Alle</option>${options(allTopics)}</select></label>
          <label>Methode<select data-document-filter="method"><option value="">Alle</option>${options(allMethods)}</select></label>
          <label>Wirkungsfeld<select data-document-filter="field"><option value="">Alle</option>${options(allFields)}</select></label>
          <label>Sortierung<select data-document-sort><option value="editorial">Redaktionelle Reihenfolge</option><option value="date">Datum</option><option value="pages">Umfang</option><option value="level">Niveau</option></select></label>
        </div>
        <p class="document-filter-status" data-document-filter-status aria-live="polite"></p>
      </section>
      <section class="section section-muted">
        <div class="section-header">
          <p class="hero-kicker">Lesepfade</p>
          <h2>Kuratierte Wege statt Dateiablage</h2>
        </div>
        <div class="document-reading-path-grid">
          ${path("Einstieg in 30 Minuten", "Vom schnellen Einstieg zum Leitbild und Grundmodell.", ["minifest-wirkungsoekonomie", "leitbild-mensch-planet-demokratie", "grundlagenpapier-wirkungsoekonomie"])}
          ${path("Für Unternehmen", "Von Grundlagen über T-SROI und Lieferketten zu konkreter Einkaufssteuerung.", ["grundlagenpapier-wirkungsoekonomie", "whitepaper-t-sroi", "wirkungsoekonomie-lieferkette", "impact-strategie-controlling-marketing-management-einkauf-chemieindustrie", "technische-leitlinien-wustg"])}
          ${path("Für Politik und Verwaltung", "Recht, Wirkungshaushalt, Wirkungsrat und Schutzlinien.", ["grundlagenpapier-wirkungsoekonomie", "wirkungssteuer-wstg-3-0", "wirkungsrat-konzept"])}
          ${path("Für Wissenschaft und Methodik", "Systemarchitektur, T-SROI und technische Leitlinien.", ["systemmodell-wirkungsoekonomie", "whitepaper-t-sroi", "technische-leitlinien-wustg"])}
          ${path("Für Bürger:innen", "Kurz und verständlich starten.", ["minifest-wirkungsoekonomie", "leitbild-mensch-planet-demokratie", "woek-manifest"])}
        </div>
      </section>
      ${sectionHtml}
      <section class="section document-library-section" id="archiv">
        <div class="section-header">
          <p class="hero-kicker">Archiv</p>
          <h2>Ältere und ersetzte Fassungen</h2>
          <p>Archivdokumente werden nicht in der Hauptbibliothek beworben. Sie bleiben als Statusnachweis eingeordnet, aber nicht als aktueller Einstieg.</p>
        </div>
        <div class="document-card-grid">${archiveDocs.map((doc) => card(doc, prefix)).join("\n")}</div>
      </section>`;
  const script = `<script data-search-exclude>
(() => {
  const cards = Array.from(document.querySelectorAll("[data-document-card]"));
  const filters = Array.from(document.querySelectorAll("[data-document-filter]"));
  const sort = document.querySelector("[data-document-sort]");
  const search = document.querySelector("[data-document-search]");
  const status = document.querySelector("[data-document-filter-status]");
  const matches = (card, key, value) => {
    if (!value) return true;
    if (key === "type") return card.dataset.type === value;
    if (key === "status") return card.dataset.status === value;
    if (key === "level") return card.dataset.level === value;
    if (key === "audience") return (card.dataset.audience || "").includes(value);
    if (key === "topic") return (card.dataset.topics || "").includes(value);
    if (key === "method") return (card.dataset.methods || "").includes(value);
    if (key === "field") return (card.dataset.fields || "").includes(value);
    return true;
  };
  const apply = () => {
    const active = Object.fromEntries(filters.map((input) => [input.dataset.documentFilter, input.value]));
    const query = (search?.value || "").trim().toLowerCase();
    let visibleCount = 0;
    cards.forEach((card) => {
      const filterMatch = Object.entries(active).every(([key, value]) => matches(card, key, value));
      const searchMatch = !query || [
        card.textContent,
        card.dataset.type,
        card.dataset.author,
        card.dataset.status,
        card.dataset.level,
        card.dataset.audience,
        card.dataset.topics,
        card.dataset.methods,
        card.dataset.fields,
      ].join(" ").toLowerCase().includes(query);
      card.hidden = !(filterMatch && searchMatch);
      if (!card.hidden) visibleCount += 1;
    });
    const sorter = sort?.value || "editorial";
    document.querySelectorAll(".document-card-grid").forEach((grid) => {
      const local = Array.from(grid.querySelectorAll("[data-document-card]"));
      local.sort((a, b) => {
        if (sorter === "date") return (b.dataset.date || "").localeCompare(a.dataset.date || "");
        if (sorter === "pages") return Number(a.dataset.pages || 0) - Number(b.dataset.pages || 0);
        if (sorter === "level") return (a.dataset.level || "").localeCompare(b.dataset.level || "");
        return Number(a.dataset.order || 999) - Number(b.dataset.order || 999);
      }).forEach((card) => grid.appendChild(card));
    });
    if (status) status.textContent = visibleCount + " Dokumente gefunden.";
  };
  filters.forEach((input) => input.addEventListener("change", apply));
  search?.addEventListener("input", apply);
  sort?.addEventListener("change", apply);
  apply();
})();
</script>`;
  return layout({
    title: "Bibliothek | Geführte Wissensbibliothek der Wirkungsökonomie",
    description: "Kuratierte Dokumentenbibliothek der Wirkungsökonomie mit Dokumentart, Status, Niveau, Zielgruppe, Lesepfaden und Schutzlinien.",
    body: `${body}${script}`,
    prefix
  });
}

function detailPage(doc, prefix = "../../") {
  const href = downloadHref(doc, prefix);
  const online = onlineHref(doc, prefix);
  const foundation = foundationHref(doc, prefix);
  const related = (doc.relatedDocuments || []).map((id) => model.find((item) => item.id === id)).filter(Boolean);
  const onlineContent = !doc.suppressHistoricalText && doc.contentHtmlPath && fs.existsSync(path.join(ROOT, doc.contentHtmlPath))
    ? read(path.join(ROOT, doc.contentHtmlPath))
    : "";
  const sourceIndexContent = doc.sourceIndexHtmlPath ? read(path.join(ROOT, doc.sourceIndexHtmlPath)) : "";
  const isHistorical = ["ersetzt", "archiv", "archiviert"].includes(String(doc.status || "").toLocaleLowerCase("de-DE"));
  const statusNotice = isHistorical
    ? `<div class="callout warning"><strong>Historischer Status:</strong> Diese Fassung ist ersetzt. Sie bleibt als nachvollziehbare Quellenfassung erhalten, ist aber kein aktueller fachlicher Maßstab.</div>`
    : ["diskussionsfassung", "arbeitsfassung"].includes(doc.status)
    ? `<div class="callout"><strong>Statushinweis:</strong> Dieses Dokument ist eine Arbeits- bzw. Diskussionsfassung und kann sich ändern.</div>`
    : "";
  const expertNotice = doc.level === "expert"
    ? `<div class="callout"><strong>Hinweis:</strong> Dieses Dokument ist fachlich dicht und nicht als Einstieg gedacht.</div>`
    : "";
  const legalNotice = doc.legalNotice
    ? `<div class="callout warning"><strong>Schutzlinie:</strong> ${escapeHtml(doc.legalNotice)}</div>`
    : "";
  const leadingNotice = doc.id === "folgencheck-wirkungspolitische-sprache"
    ? `<div class="callout"><strong>Führende Dokumentseite:</strong> Diese Bibliotheksseite ist die vollständige Arbeitsfassung zum Folgencheck politischer Sprache. Die ältere Seite <a class="text-link" href="../../werkstatt/arbeitsbibliothek/whitepaper/faktencheck-folgencheck/">Faktencheck und Folgencheck - Methodenseite</a> dient als methodischer Kurzüberblick und verweist hierher.</div>`
    : "";
  const successor = doc.successorUrl ? `${prefix}${doc.successorUrl}` : "";
  const successorNotice = successor
    ? `<div class="callout"><strong>${doc.historicalNotice ? "Fachliche Korrektur" : "Fachliche Einordnung"}:</strong> ${escapeHtml(doc.historicalNotice || "Für die aktuelle fachliche Einordnung gilt die verlinkte Nachfolgefassung.")} <a class="text-link" href="${successor}">${escapeHtml(doc.successorLabel || "Aktuelle Fassung öffnen")}</a>.</div>`
    : "";
  const actionLinks = [
    successor ? `<a class="btn btn-primary" href="${successor}">${escapeHtml(doc.successorLabel || "Aktuelle Fassung öffnen")}</a>` : "",
    foundation ? `<a class="btn btn-secondary" href="${foundation}">Grundlagenpfad</a>` : "",
    online ? `<a class="btn btn-secondary" href="${online}">Onlinefassung lesen</a>` : "",
    sourceIndexContent ? `<a class="btn btn-secondary" href="#quellen">Quellen des Dossiers</a>` : "",
    href ? `<a class="btn btn-primary" href="${href}">${doc.fileType === "xlsx" ? "XLSX herunterladen" : "PDF öffnen"}</a>` : "",
    onlineContent ? `<button class="btn btn-secondary" type="button" data-print-page onclick="window.print()">Onlinefassung drucken</button>` : ""
  ].filter(Boolean);
  const downloadBlock = actionLinks.length
    ? `<div class="document-action-row">${actionLinks.join("")}</div>`
    : `<p class="document-restricted">Kein öffentlicher Download: Dieses Dokument ist ${escapeHtml(doc.status)} und wird nicht direkt verlinkt.</p>`;
  const metaAside = `
        <aside class="document-detail-aside" data-search-exclude>
          <dl>
            <dt>Dokumentart</dt><dd>${escapeHtml(displayType(doc))}</dd>
            ${doc.author ? `<dt>Autorin</dt><dd>${escapeHtml(doc.author)}</dd>` : ""}
            <dt>Status</dt><dd>${escapeHtml(doc.status)}</dd>
            <dt>Umfang</dt><dd>${escapeHtml([doc.pageCount ? `${doc.pageCount} Seiten` : "", doc.estimatedReadingTime, doc.fileType?.toUpperCase()].filter(Boolean).join(" · ") || "offen")}</dd>
            <dt>Stand / Version</dt><dd>${escapeHtml([doc.date, doc.version].filter(Boolean).join(" · ") || "offen")}</dd>
            <dt>Zielgruppe</dt><dd>${escapeHtml((doc.audience || []).join(", "))}</dd>
            <dt>Niveau</dt><dd>${escapeHtml(doc.level)}</dd>
          </dl>
          <div class="document-chip-row">${chips(doc.topics, 8)}</div>
          ${downloadBlock}
          <a class="text-link" href="../">Zur Bibliothek</a>
        </aside>`;
  const body = `
      <section class="hero compact-hero document-detail-hero">
        <p class="hero-kicker">${doc.isLeadingReference ? "führende dokumentseite · " : ""}${escapeHtml(displayType(doc))} · ${escapeHtml(doc.status)}</p>
        <h1>${escapeHtml(doc.title)}</h1>
        <p class="hero-subtitle">${escapeHtml(doc.subtitle)}</p>
        ${doc.author ? `<p class="document-author">Von ${escapeHtml(doc.author)}</p>` : ""}
        <div class="document-card-badges">${badge(displayType(doc))}${badge(doc.status)}${badge(doc.level, "Niveau")}</div>
      </section>
      <section class="section document-detail-grid">
        ${metaAside}
        <article class="document-detail-main">
          ${statusNotice}
          ${successorNotice}
          ${expertNotice}
          ${leadingNotice}
          ${legalNotice}
          <h2>Kurz gesagt</h2>
          <p>${escapeHtml(doc.summaryShort)}</p>
          <h2>Was dich erwartet</h2>
          <p>${escapeHtml(doc.whatToExpect || "Redaktionelle Einordnung folgt.")}</p>
          ${foundation ? `<div class="callout"><strong>Grundlagenpfad:</strong> Für den schnellen Einstieg gibt es die Verstehen-Seite <a class="text-link" href="${foundation}">Von der Wissensgesellschaft zur Wirkungsgesellschaft</a>.</div>` : ""}
          <h2>Welche Fragen beantwortet das Dokument?</h2>
          <ul>${(doc.keyQuestions || []).map((q) => `<li>${escapeHtml(q)}</li>`).join("")}</ul>
          <h2>Für wen geeignet?</h2>
          <p>${escapeHtml((doc.audience || []).join(", ") || "Fachöffentlichkeit")}</p>
          <h2>Was dieses Dokument nicht ist</h2>
          <p>Dieses Dokument ist keine Personenbewertung, keine automatische Entscheidung und keine Rechts-, Steuer-, Kredit-, Förder-, Versicherungs- oder Anlageberatung. Modellhafte Aussagen sind nicht amtlich.</p>
          <h2>Inhaltsüberblick</h2>
          <p>${escapeHtml((doc.topics || []).join(", ") || "Inhaltsüberblick in Vorbereitung.")}</p>
          ${onlineContent ? `<section id="onlinefassung" class="document-online-section"><h2>Onlinefassung</h2><div class="readable-prose document-online-text">${onlineContent}</div></section>` : ""}
          ${sourceIndexContent ? `<section id="quellen" class="document-online-section"><h2>Quellen des Dossiers</h2><p>Die Quellenkarten benennen den Quellentyp, die Fundstelle und die Grenzen der Aussagekraft. Die Seitenangabe verweist auf den Eintrag im Literatur- oder Rechtsquellenverzeichnis der PDF.</p><div class="readable-prose document-online-text">${sourceIndexContent}</div></section>` : ""}
          <h2>Verwandte Inhalte</h2>
          <ul>${related.map((item) => `<li><a href="../${item.slug}/">${escapeHtml(item.title)}</a></li>`).join("") || "<li>Keine verwandten Dokumente hinterlegt.</li>"}</ul>
        </article>
      </section>`;
  return layout({
    title: `${doc.title} | Bibliothek der Wirkungsökonomie`,
    description: doc.summaryShort,
    body,
    prefix,
    robots: isHistorical ? "noindex,follow" : "",
    canonicalPath: `/bibliothek/${doc.slug}/`,
    author: doc.author || ""
  });
}

function sanitizePublicPages(curatedDocs) {
  const nonPublic = curatedDocs.filter((doc) => NON_PUBLIC_VISIBILITIES.has(doc.visibility) || !doc.downloadAllowed);
  const files = [];
  function walkHtml(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const relative = rel(abs);
      if (SKIP_PARTS.some((part) => `${relative}/`.includes(part))) continue;
      if (entry.isDirectory()) walkHtml(abs);
      if (entry.isFile() && /\.(html|json)$/i.test(entry.name) && /^(public\/data|assets\/data|dokumente|referenz|downloads|bibliothek)\//.test(relative)) files.push(abs);
    }
  }
  walkHtml(ROOT);
  const replacements = [];
  for (const abs of files) {
    let html = read(abs);
    const before = html;
    for (const doc of nonPublic) {
      const publicOriginal = `public/downloads/originals/${doc.fileName}`;
      const escaped = publicOriginal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const encoded = encodeURI(publicOriginal).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const replacement = `/bibliothek/${doc.slug}/`;
      html = html
        .replace(new RegExp(`(\\.\\./)*${escaped}`, "g"), replacement)
        .replace(new RegExp(`(\\.\\./)*${encoded}`, "g"), replacement);
    }
    if (html !== before) {
      fs.writeFileSync(abs, html);
      replacements.push(rel(abs));
    }
  }
  return replacements;
}

function writeInventory(allDocs, linkRefs) {
  const rows = allDocs.map((doc) => {
    const refs = linkRefs.get(doc.filePath) || [];
    const publicPath = /^(assets|public|dokumente)\//.test(doc.filePath) ? doc.filePath : "";
    const cleanup = doc.downloadAllowed ? "Keine unmittelbare Cleanup-Maßnahme." : (doc.internalNote || "Redaktionelle Metadatenkarte und Sichtbarkeitsentscheidung erforderlich.");
    return `| ${escapeHtml(doc.fileName)} | ${escapeHtml(doc.title)} | ${escapeHtml(doc.fileType)} | ${escapeHtml(doc.pageCount || doc.estimatedReadingTime || "offen")} | ${escapeHtml(doc.fileSize)} | ${escapeHtml(publicPath || "-")} | ${escapeHtml(refs.slice(0, 6).join("<br>") || "-")} | ${escapeHtml(doc.documentType)} | ${escapeHtml(doc.status)} | ${escapeHtml(doc.visibility)} | ${escapeHtml(doc.editorialNote || doc.internalNote || "automatisch eingeordnet")} | ${escapeHtml(cleanup)} |`;
  }).join("\n");
  write(INVENTORY_DOC, `# Dokumenteninventar

Stand: automatisch erzeugt durch \`scripts/audit-documents-for-publication.mjs\`

Dieses Inventar listet Dokumentdateien aus dem Repository mit redaktioneller Ersteinstufung. Eine Datei ist noch kein öffentliches Dokument; öffentliche Sichtbarkeit entsteht erst durch Metadatenkarte, Status und Freigabe.

| Dateiname | Dokumenttitel | Dateityp | Seitenzahl / Umfang | Dateigröße | Aktueller öffentlicher Pfad | Website-Verlinkungen | Vorgeschlagene Dokumentart | Vorgeschlagener Status | Sichtbarkeit | Begründung | Erforderliche Cleanup-Maßnahmen |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows}
`);
}

function writeAudit(findings, gatedDocs, replacements) {
  const blockingIssues = new Set([
    "Arbeitsprozess-Satz: Soll ich",
    "Arbeitsprozess-Satz: Möchtest du",
    "ChatGPT-Hinweis",
    "Tracking-URL chatgpt",
    "Interne Dokumentation",
    "Interner Entwurf",
    "TODO",
    "TBD",
    "Platzhalter",
    "Genauer Stand offen",
    "Nicht final",
    "Direkter Hinweis auf interne Quellen",
    "fehlender Disclaimer bei Rechts-/Steuer-/Finanzthema"
  ]);
  const rows = findings.map((finding) => {
    const recommendation = blockingIssues.has(finding.issue)
      ? "review-erforderlich, nicht downloadbar"
      : "Metadaten/Datei bei nächster redaktioneller Prüfung ergänzen";
    return `| ${escapeHtml(finding.title)} | ${escapeHtml(finding.filePath)} | ${escapeHtml(finding.issue)} | ${escapeHtml(finding.excerpt)} | ${escapeHtml(recommendation)} |`;
  }).join("\n");
  const nonPublic = gatedDocs.filter((doc) => NON_PUBLIC_VISIBILITIES.has(doc.visibility));
  write(AUDIT_DOC, `# Dokumenten-Publikationsaudit

Stand: automatisch erzeugt durch \`scripts/audit-documents-for-publication.mjs\`

## Ergebnis

- Kuratierte Metadatenkarten: ${gatedDocs.length}
- Öffentliche / fachöffentliche Dokumente in normaler Bibliothek: ${gatedDocs.filter((doc) => PUBLIC_VISIBILITIES.has(doc.visibility)).length}
- Archivdokumente nur im Archiv: ${gatedDocs.filter((doc) => doc.visibility === "archive").length}
- Review/interne/hidden Dokumente nicht als Kachel und nicht als Download: ${nonPublic.length}
- Red-Flag-Treffer: ${findings.length}
- Sanitized HTML-Dateien mit entfernten direkten Non-Public-Downloadlinks: ${replacements.length}

## Red-Flag-Treffer

| Dokument | Datei | Fund | Fundstelle | Empfehlung |
| --- | --- | --- | --- | --- |
${rows || "| - | - | Keine Treffer in freigegebenen öffentlichen Dokumenten. | - | - |"}

## Nicht öffentliche Dokumente

${nonPublic.map((doc) => `- \`${doc.id}\`: ${doc.status}, ${doc.visibility}, downloadAllowed=${doc.downloadAllowed}`).join("\n")}

## Sanitized HTML

${replacements.length ? replacements.map((file) => `- ${file}`).join("\n") : "- Keine direkten Non-Public-Downloadlinks in HTML ersetzt."}
`);
}

function writeModel(gatedDocs) {
  write(DOC_MODEL, `${JSON.stringify({
    schemaVersion: "2026-05-document-library-redesign",
    allowedValues: {
      documentType: ["kurzfassung", "manifest", "leitbild", "grundlagenpapier", "standardwerk", "buch", "whitepaper", "working-paper", "paper", "konzept", "dossier", "fallbeispiel", "technische-leitlinie", "gesetzesentwurf", "datenregister", "essay", "vortrag", "redaktionsgrundlage", "intern"],
      status: ["fuehrend", "aktuell", "fachoeffentlich", "diskussionsfassung", "arbeitsfassung", "in-pruefung", "archiv", "ersetzt", "intern", "review-erforderlich"],
      visibility: ["public", "expert_public", "archive", "review_required", "internal", "hidden"]
    },
    visibilityRule: "Nur public und expert_public erscheinen in der normalen Bibliothek. Archive erscheint nur im Archiv. review_required, internal und hidden erscheinen nicht als Kachel und nicht als direkter Download.",
    documents: gatedDocs
  }, null, 2)}\n`);
  write(PUBLIC_DATA, `${JSON.stringify({
    generatedAt: new Date().toISOString(),
    documents: gatedDocs.filter((doc) => PUBLIC_VISIBILITIES.has(doc.visibility) || ARCHIVE_VISIBILITIES.has(doc.visibility)).map((doc) => ({
      id: doc.id,
      slug: doc.slug,
      title: doc.title,
      subtitle: doc.subtitle,
      author: doc.author || "",
      publicationLabel: doc.publicationLabel || "",
      documentType: doc.documentType,
      status: doc.status,
      visibility: doc.visibility,
      audience: doc.audience,
      level: doc.level,
      summaryShort: doc.summaryShort,
      topics: doc.topics,
      methods: doc.methods,
      impactFields: doc.impactFields,
      pageCount: doc.pageCount,
      estimatedReadingTime: doc.estimatedReadingTime,
      version: doc.version,
      date: doc.date,
      downloadAllowed: doc.downloadAllowed,
      includeInFullKnowledgeLibrary: doc.includeInFullKnowledgeLibrary === true,
      url: `/bibliothek/${doc.slug}/`
    }))
  }, null, 2)}\n`);
}

function writePages(gatedDocs) {
  const publicDocs = gatedDocs
    .filter((doc) => PUBLIC_VISIBILITIES.has(doc.visibility))
    .sort((a, b) => (a.order || 999) - (b.order || 999));
  const archiveDocs = gatedDocs
    .filter((doc) => ARCHIVE_VISIBILITIES.has(doc.visibility))
    .sort((a, b) => (a.order || 999) - (b.order || 999));
  write(DOWNLOADS_PAGE, libraryPage(publicDocs, archiveDocs, ""));
  write(BIB_INDEX, libraryPage(publicDocs, archiveDocs, "../"));
  for (const doc of [...publicDocs, ...archiveDocs, ...gatedDocs.filter((item) => item.id === "standardwerk-neue-ordnung-wohlstands-2026")]) {
    const dir = path.join(BIB_DIR, doc.slug);
    write(path.join(dir, "index.html"), detailPage(doc, "../../"));
  }
}

function moveNonPublicOriginals(gatedDocs) {
  const moved = [];
  const targetDir = path.join(ROOT, "content/internal-documents/originals");
  mkdir(targetDir);
  for (const doc of gatedDocs) {
    if (!NON_PUBLIC_VISIBILITIES.has(doc.visibility)) continue;
    const publicPath = `public/downloads/originals/${doc.fileName}`;
    const from = path.join(ROOT, publicPath);
    const to = path.join(targetDir, doc.fileName);
    if (fs.existsSync(from) && !fs.existsSync(to)) {
      fs.renameSync(from, to);
      moved.push(`${publicPath} -> content/internal-documents/originals/${doc.fileName}`);
    }
  }
  return moved;
}

const initialModel = [...DOCUMENTS, ...EXTRA_ARCHIVE].map((doc) => ensureFields(applyReviewReleaseOverrides(doc)));
for (const doc of initialModel) {
  const existing = EXISTING_DOCUMENT_META.get(doc.id) || {};
  doc.fileSize = fileSize(doc.filePath) || doc.fileSize || existing.fileSize || "";
  doc.pageCount = doc.pageCount || pdfPageCount(doc.filePath) || existing.pageCount || null;
  doc.estimatedReadingTime = doc.estimatedReadingTime || readingTime(doc.pageCount, doc.fileType) || existing.estimatedReadingTime || "";
}

const preliminaryFindings = auditDocuments(initialModel);
const model = applyAuditGate(initialModel, preliminaryFindings);
const moved = moveNonPublicOriginals(model);
for (const doc of model) {
  if (doc.filePath.startsWith("content/internal-documents/")) {
    const existing = EXISTING_DOCUMENT_META.get(doc.id) || {};
    doc.fileSize = fileSize(doc.filePath) || doc.fileSize || existing.fileSize || "";
    doc.pageCount = doc.pageCount || pdfPageCount(doc.filePath) || existing.pageCount || null;
    doc.estimatedReadingTime = doc.estimatedReadingTime || readingTime(doc.pageCount, doc.fileType) || existing.estimatedReadingTime || "";
  }
}
const finalFindings = auditDocuments(model);
const replacements = sanitizePublicPages(model);
const allDocs = collectAllDocuments();
const linkRefs = collectLinkRefs(allDocs.map((doc) => doc.filePath));
writeInventory(allDocs, linkRefs);
writeAudit(finalFindings, model, replacements);
writeModel(model);
writePages(model);

console.log(JSON.stringify({
  curatedDocuments: model.length,
  inventoryDocuments: allDocs.length,
  findings: finalFindings.length,
  movedNonPublicOriginals: moved.length,
  sanitizedHtmlFiles: replacements.length,
  publicCards: model.filter((doc) => PUBLIC_VISIBILITIES.has(doc.visibility)).length,
  archiveCards: model.filter((doc) => doc.visibility === "archive").length
}, null, 2));
