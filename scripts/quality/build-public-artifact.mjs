import {stripEditorialHtmlNotes, stripAiTrackingParameters} from "../lib/public-editorial-cleanup.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { refreshNatalieProjection } from "./refresh-natalie-projection.mjs";
import { loadSdgPlus } from "../portal/sdgplus-publication.mjs";
import { DSV_PUBLIC_PAGE, isPublicDsvPackageFile, isPublicDsvPrompt, isPublicDsvPromptLink } from "./public-dsv-downloads.mjs";
import {
  normalizeHistoricalMethodRobots,
  synchronizeSitemapIndexability,
} from "../lib/method-version-indexability.mjs";

const root = process.cwd();
const artifactDir = path.join(root, "_site");
const publicReleaseAssetsFile = path.join(root, "assets", "data", "public-release-assets.json");

const excludedTopLevelDirs = new Set([
  ".git",
  ".github",
  ".claude",
  ".next",
  ".codex-backup",
  "_internal",
  "_site",
  "components",
  "content",
  "data",
  "docs",
  "en",
  "export",
  "lib",
  "manifest",
  "node_modules",
  "outputs",
  "ops",
  "public",
  "reports",
  "scripts",
  "source-assets",
  "src",
  "templates",
  "tests",
  "tiktok_archive",
  "tiktok_library",
  "tools",
  "woek-akademie-app",
  "woek-institut-app",
  "woek-parlament-app",
]);

const excludedTopLevelFiles = new Set([
  ".git",
  ".gitignore",
  "AGENTS.md",
  "BLOG-WORKFLOW.md",
  "BRAND-GUIDE.md",
  "README.md",
  "SITE-INVENTORY.md",
  "begruenderin-integration-audit.md",
  "blog-audit.md",
  "glossar-integration-audit.md",
  "linkedin-co2-preis-warum-wir-ihn-ohnehin-zahlen-entwurf.md",
  "linkedin-warum-billig-oft-teuer-ist-entwurf.md",
  "package.json",
  "performance-audit.md",
  "qa-report.md",
  "redirect-map.md",
  "sprach-audit.md",
]);

const allowedRootFileExtensions = new Set([
  ".html",
  ".txt",
  ".xml",
  ".ico",
  ".png",
  ".jpg",
  ".jpeg",
  ".webmanifest",
]);

const allowedRootFiles = new Set([
  "CNAME",
  "sw.js",
]);

const legacyRedirectFiles = [
  "docs/wirtschaft-unternehmen/source-html/detail_impact_controlling_im_unternehmen.html",
];
const LEGACY_TOOLS_ROUTE = "tools/index.html";
const CANONICAL_TOOLS_ROUTE = "/werkzeuge/";
const excludedArtifactRelativeFiles = new Set([
  "api/kwi.py",
  "api/v1/production.json",
  "assets/data/production-workflow-manifest.json",
  "assets/data/public-release-assets.json",
  "assets/data/term-registry.json",
]);

function removeArtifact() {
  fs.rmSync(artifactDir, { recursive: true, force: true });
  fs.mkdirSync(artifactDir, { recursive: true });
}

function loadPublicReleaseAssets() {
  if (!fs.existsSync(publicReleaseAssetsFile)) return new Map();
  const data = JSON.parse(fs.readFileSync(publicReleaseAssetsFile, "utf8"));
  return new Map(Object.entries(data.assets || {}));
}

const publicReleaseAssets = loadPublicReleaseAssets();

function releaseAssetReferenceVariants(relative) {
  const variants = new Set([
    relative,
    `/${relative}`,
    `https://wirkungsoekonomie.de/${relative}`,
  ]);
  const encoded = relative
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  variants.add(encoded);
  variants.add(`/${encoded}`);
  variants.add(`https://wirkungsoekonomie.de/${encoded}`);
  for (let depth = 1; depth <= 8; depth += 1) {
    variants.add(`${"../".repeat(depth)}${relative}`);
    variants.add(`${"../".repeat(depth)}${encoded}`);
  }
  return [...variants].sort((a, b) => b.length - a.length);
}

const publicReleaseAssetRewrites = [...publicReleaseAssets.entries()].flatMap(([relative, url]) =>
  releaseAssetReferenceVariants(relative).map((variant) => [variant, url]),
);
const publicReleaseAssetRewriteMap = new Map(publicReleaseAssetRewrites);
const publicReleaseAssetPattern = /(?:https:\/\/wirkungsoekonomie\.de\/|\/|(?:\.\.\/){1,8})?(?:(?:assets\/audio|assets\/video|assets\/pdf|assets\/downloads|assets\/img\/blog|content\/governance|public\/downloads|docs)\/[^"'<>\\]+?\.(?:docx|mp3|mp4|pdf|png|xlsx|zip)|debattenraum\/assets\/graffiti-(?:sharepic-4zu5|story-9zu16|wand-16zu9)\.jpg)(?=[?#"'<>\\\s]|$)/gi;

function rewritePublicReleaseAssetReferences(content) {
  if (!publicReleaseAssets.size) return content;
  if (
    !content.includes("assets/") &&
    !content.includes("content/governance/") &&
    !content.includes("public/downloads/") &&
    !content.includes("docs/") &&
    !content.includes("wirkungsoekonomie.de/")
  ) {
    return content;
  }

  return content.replace(publicReleaseAssetPattern, (match) => {
    const direct = publicReleaseAssetRewriteMap.get(match);
    if (direct) return direct;

    const normalized = match
      .replace(/^https:\/\/wirkungsoekonomie\.de\//, "")
      .replace(/^\/+/, "")
      .replace(/^(?:\.\.\/)+/, "");
    const normalizedUrl = publicReleaseAssets.get(normalized);
    if (normalizedUrl) return normalizedUrl;

    try {
      const decoded = decodeURI(normalized);
      return publicReleaseAssets.get(decoded) || match;
    } catch {
      return match;
    }
  });
}

function shouldCopyRootFile(name) {
  if (excludedTopLevelFiles.has(name)) return false;
  if (allowedRootFiles.has(name)) return true;
  return allowedRootFileExtensions.has(path.extname(name).toLowerCase());
}

function copyEntry(entry) {
  const source = path.join(root, entry.name);
  const destination = path.join(artifactDir, entry.name);

  if (entry.isDirectory()) {
    if (excludedTopLevelDirs.has(entry.name)) return false;
    fs.cpSync(source, destination, {
      recursive: true,
      preserveTimestamps: true,
      filter: (candidate) => {
        const relative = path.relative(root, candidate).split(path.sep).join("/");
        return !excludedArtifactRelativeFiles.has(relative);
      },
    });
    return true;
  }

  if (entry.isFile() && shouldCopyRootFile(entry.name)) {
    fs.copyFileSync(source, destination);
    return true;
  }

  return false;
}

function collectSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += collectSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function walkFiles(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, files);
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function toPosixRelative(file) {
  return path.relative(artifactDir, file).split(path.sep).join("/");
}

function removeFile(file, reason) {
  fs.rmSync(file, { force: true });
  console.log(`Pruned ${toPosixRelative(file)} (${reason}).`);
}

function decodeReference(value) {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

function addPublicDocumentDownloadReferences(references) {
  const manifestPath = path.join(root, "content/documents/documents.json");
  if (!fs.existsSync(manifestPath)) return;

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    return;
  }

  const publicVisibilities = new Set(["public", "expert_public", "archive"]);
  for (const document of manifest.documents || []) {
    const filePath = String(document.filePath || "");
    if (!document.downloadAllowed) continue;
    if (!publicVisibilities.has(String(document.visibility || ""))) continue;
    if (!filePath.startsWith("public/downloads/")) continue;
    references.add(filePath);
  }
}

function collectArtifactReferences() {
  const searchableExtensions = new Set([
    ".css",
    ".html",
    ".js",
    ".json",
    ".md",
    ".txt",
    ".xml",
  ]);
  const references = new Set();
  for (const file of walkFiles(artifactDir)) {
    if (!searchableExtensions.has(path.extname(file).toLowerCase())) continue;
    const relative = toPosixRelative(file);
    if (
      relative.startsWith("assets/search/") ||
      relative === "assets/data/term-registry.json"
    ) {
      continue;
    }
    const content = fs.readFileSync(file, "utf8");
    for (const match of content.matchAll(/(?:href|src|poster|contentUrl|url)=(?:"|')([^"']+)(?:"|')|https?:\/\/wirkungsoekonomie\.de\/([^"'\s<>]+)|(?:\.\.\/|\.\/)?(?:assets|data|downloads|dokumente|public)\/[^\s"'<>),]+/g)) {
      const raw = match[1] || match[2] || match[0];
      const withoutOrigin = raw.replace(/^https?:\/\/wirkungsoekonomie\.de\//, "");
      const withoutQuery = withoutOrigin.split("#")[0].split("?")[0];
      if (!withoutQuery || withoutQuery.startsWith("http")) continue;
      const normalized = withoutQuery.replace(/^\.?\//, "").replace(/^(\.\.\/)+/, "");
      references.add(decodeReference(normalized));
    }
  }
  addPublicDocumentDownloadReferences(references);
  return references;
}

function copyReferencedPublicFiles() {
  const references = collectArtifactReferences();
  const copyableExtensions = new Set([
    ".avif",
    ".csv",
    ".gif",
    ".jpeg",
    ".jpg",
    ".json",
    ".mp3",
    ".pdf",
    ".png",
    ".svg",
    ".webp",
    ".xlsx",
  ]);
  let copied = 0;

  for (const relative of references) {
    const ext = path.extname(relative).toLowerCase();
    if (!copyableExtensions.has(ext)) continue;

    const source = path.join(root, relative);
    const destination = path.join(artifactDir, relative);
    if (!fs.existsSync(source) || fs.existsSync(destination)) continue;

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    copied += 1;
  }

  if (copied) console.log(`Copied ${copied} referenced public support files.`);
}

function copySnapshotManifestFiles() {
  const manifestPath = path.join(artifactDir, "data/wirkungskompass/snapshot-manifest.json");
  if (!fs.existsSync(manifestPath)) return;

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    return;
  }

  let copied = 0;
  for (const snapshot of manifest.snapshots || []) {
    if (!snapshot.path || typeof snapshot.path !== "string") continue;
    const normalized = snapshot.path.replace(/^\/+/, "");
    if (!normalized.startsWith("data/wirkungskompass/snapshots/")) continue;
    const source = path.join(root, normalized);
    const destination = path.join(artifactDir, normalized);
    if (!fs.existsSync(source) || fs.existsSync(destination)) continue;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    copied += 1;
  }

  if (copied) console.log(`Copied ${copied} Wirkungskompass snapshot files from manifest.`);
}

function copyPublicRuntimeContentData() {
  const publicJsonFiles = [
    ...["compass-answer-templates.json", "compass-questions.json", "compass-topics.json", "impact-paths.json"]
      .map((fileName) => path.join("content/kompass", fileName)),
    path.join("content/wissen", "wissenskarten.json"),
    path.join("public/data", "woek-g-curriculum.json"),
    path.join("public/data", "woems-canvas.json"),
    path.join("public/data", "woems-methoden.json"),
  ];

  let copied = 0;

  for (const relative of publicJsonFiles) {
    const source = path.join(root, relative);
    const destination = path.join(artifactDir, relative);
    if (!fs.existsSync(source)) continue;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    copied += 1;
  }

  if (copied) console.log(`Copied ${copied} public runtime content data files.`);
}

// The bilingual SDG+ edition has its own author approval. Keep the rest of
// the deferred English site outside the public artifact.
const englishSdgPlusRoutes = new Set([
  "/en/sdg-plus/", "/en/sdg-plus/matrix/", "/en/sdg-plus/toolkit/", "/en/sdg-plus/glossary/",
  ...loadSdgPlus(root).reference.goals.flatMap(goal => [
    `/en/sdg-plus/goals/${goal.id}/`, `/en/sdg-plus/glossary/${goal.id}/`,
  ]),
]);
const deferredEnglishData = [
  "public/data/en-asset-text-inventory.json",
  "public/data/en-document-translation-manifest.json",
  "public/data/en-route-coverage.json",
];
const englishPath = /^(?:https:\/\/wirkungsoekonomie\.de\/|(?:\.\.\/)*|\/)?en(?:\/|[?#]|$)/iu;
const urlAttribute = tag => /\bhref=["']([^"']+)["']/iu.exec(tag)?.[1] || "";

function approvedEnglishRoute(url) {
  const pathname = "/" + url.replace(/^https:\/\/wirkungsoekonomie\.de\//iu, "")
    .replace(/^(?:\.\.\/)+/u, "").replace(/^\//u, "").split(/[?#]/u)[0].replace(/index\.html$/u, "");
  return englishSdgPlusRoutes.has(pathname);
}

function copyApprovedEnglishSdgPlus() {
  for (const route of englishSdgPlusRoutes) {
    const relative = path.join(route, "index.html");
    const source = path.join(root, relative);
    const destination = path.join(artifactDir, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
}

function removeOfflineEnglishSurface() {
  for (const relative of deferredEnglishData) {
    fs.rmSync(path.join(artifactDir, relative), { force: true });
  }

  let cleanedHtml = 0;
  for (const file of walkFiles(artifactDir)) {
    if (!/\.html?$/iu.test(file)) continue;
    const before = fs.readFileSync(file, "utf8");
    const after = before
      .replace(/<link\b(?=[^>]*\brel=["']alternate["'])(?=[^>]*\bhreflang=["']en["'])[^>]*>/giu,
        tag => approvedEnglishRoute(urlAttribute(tag)) ? tag : "")
      .replace(/<a\b[^>]*>[^]*?<\/a>/giu, tag => {
        const url = urlAttribute(tag);
        return englishPath.test(url) && !approvedEnglishRoute(url) ? "" : tag;
      });
    if (after !== before) {
      fs.writeFileSync(file, after, "utf8");
      cleanedHtml += 1;
    }
  }

  const searchIndexPath = path.join(artifactDir, "assets/search/search-index.json");
  let removedSearchEntries = 0;
  if (fs.existsSync(searchIndexPath)) {
    const entries = JSON.parse(fs.readFileSync(searchIndexPath, "utf8"));
    const publicEntries = entries.filter(entry => {
      const url = String(entry?.url || "");
      return !englishPath.test(url) || approvedEnglishRoute(url);
    });
    removedSearchEntries = entries.length - publicEntries.length;
    fs.writeFileSync(searchIndexPath, JSON.stringify(publicEntries), "utf8");
  }

  const sitemapPath = path.join(artifactDir, "sitemap.xml");
  let removedSitemapEntries = 0;
  if (fs.existsSync(sitemapPath)) {
    const before = fs.readFileSync(sitemapPath, "utf8");
    const after = before.replace(/<url\b[^>]*>[^]*?<\/url>/giu, entry => {
      const url = /<loc>\s*([^<]+)<\/loc>/iu.exec(entry)?.[1].trim() || "";
      if (!englishPath.test(url) || approvedEnglishRoute(url)) return entry;
      removedSitemapEntries += 1;
      return "";
    });
    fs.writeFileSync(sitemapPath, after, "utf8");
  }

  console.log(`English SDG+ scope: ${englishSdgPlusRoutes.size} routes allowed, ${cleanedHtml} pages, ${removedSearchEntries} search entries and ${removedSitemapEntries} sitemap entries cleaned.`);
}

function copyLegacyRedirectFiles() {
  let copied = 0;
  for (const relative of legacyRedirectFiles) {
    const source = path.join(root, relative);
    const destination = path.join(artifactDir, relative);
    if (!fs.existsSync(source)) continue;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    copied += 1;
  }
  if (copied) console.log(`Copied ${copied} legacy redirect files.`);
}

function writeLegacyToolsRedirect() {
  const destination = path.join(artifactDir, LEGACY_TOOLS_ROUTE);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,follow">
    <meta http-equiv="refresh" content="0; url=${CANONICAL_TOOLS_ROUTE}">
    <link rel="canonical" href="https://wirkungsoekonomie.de${CANONICAL_TOOLS_ROUTE}">
    <title>Weiterleitung zu den Werkzeugen | Wirkungsökonomie</title>
  </head>
  <body>
    <p>Die Werkzeuge sind umgezogen. <a href="${CANONICAL_TOOLS_ROUTE}">Zu den Werkzeugen</a></p>
    <script>location.replace(${JSON.stringify(CANONICAL_TOOLS_ROUTE)} + location.search + location.hash);</script>
  </body>
</html>
`, "utf8");
  console.log(`Created legacy compatibility redirect: /tools/ → ${CANONICAL_TOOLS_ROUTE}`);
}

function removeNonCanonicalSitemapEntries() {
  const sitemapPath = path.join(artifactDir, "sitemap.xml");
  if (!fs.existsSync(sitemapPath)) return;
  const result = synchronizeSitemapIndexability({
    siteRoot: artifactDir,
    sitemapPath,
    excludedRoutes: ["/tools/"],
  });
  console.log(
    `Synchronized public sitemap: ${result.removedNoindex.length} noindex, ${result.removedDuplicates.length} duplicate, ${result.removedExcluded.length} legacy route(s) removed; ${result.added.length} current method route(s) added.`,
  );
}

function normalizeHistoricalMethodSeo() {
  const result = normalizeHistoricalMethodRobots(artifactDir);
  if (result.missingPrefixes.length || result.unresolved.length) {
    throw new Error(
      `Historical method SEO is incomplete in the public artifact:\n${[
        ...result.missingPrefixes.map((route) => `missing ${route}`),
        ...result.unresolved.map((route) => `robots metadata unresolved on ${route}`),
      ].join("\n")}`,
    );
  }
  console.log(`Normalized noindex,follow on ${result.files.length} historical method page(s) in the public artifact.`);
}

function validateLegacyToolsRedirect() {
  const file = path.join(artifactDir, LEGACY_TOOLS_ROUTE);
  if (!fs.existsSync(file)) throw new Error("Legacy /tools/ compatibility redirect is missing from public artifact.");
  const content = fs.readFileSync(file, "utf8");
  const sitemap = fs.existsSync(path.join(artifactDir, "sitemap.xml"))
    ? fs.readFileSync(path.join(artifactDir, "sitemap.xml"), "utf8")
    : "";
  if (!content.includes(`href=\"${CANONICAL_TOOLS_ROUTE}\"`) || !content.includes('name="robots" content="noindex,follow"')) {
    throw new Error("Legacy /tools/ redirect is not marked noindex or does not point to /werkzeuge/.");
  }
  if (sitemap.includes("https://wirkungsoekonomie.de/tools/")) {
    throw new Error("Public sitemap must not contain the non-canonical /tools/ route.");
  }
  console.log("Legacy /tools/ redirect and sitemap exclusion passed.");
}

function validateOfflineEnglishSurface() {
  const failures = [];
  for (const file of walkFiles(path.join(artifactDir, "en"))) {
    const relative = toPosixRelative(file);
    if (!approvedEnglishRoute(relative)) failures.push(relative);
  }
  for (const route of englishSdgPlusRoutes) {
    if (!fs.existsSync(path.join(artifactDir, route, "index.html"))) failures.push(`${route}: missing approved SDG+ route`);
  }
  for (const relative of deferredEnglishData) {
    if (fs.existsSync(path.join(artifactDir, relative))) failures.push(relative);
  }
  const sitemapPath = path.join(artifactDir, "sitemap.xml");
  if (fs.existsSync(sitemapPath)) {
    const locs = [...fs.readFileSync(sitemapPath, "utf8").matchAll(/<loc>\s*([^<]+)<\/loc>/giu)];
    if (locs.some(([, url]) => englishPath.test(url) && !approvedEnglishRoute(url.trim()))) failures.push("English sitemap route");
  }
  const searchIndexPath = path.join(artifactDir, "assets/search/search-index.json");
  if (fs.existsSync(searchIndexPath)) {
    const entries = JSON.parse(fs.readFileSync(searchIndexPath, "utf8"));
    if (entries.some(entry => englishPath.test(entry.url) && !approvedEnglishRoute(entry.url))) failures.push("English search entry");
  }
  for (const file of walkFiles(artifactDir)) {
    if (!/\.html?$/iu.test(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    const alternateLinks = [...html.matchAll(/<link\b(?=[^>]*\bhreflang=["']en["'])[^>]*>/giu)];
    if (alternateLinks.some(([tag]) => !approvedEnglishRoute(urlAttribute(tag)))) failures.push(`${toPosixRelative(file)}: English alternate`);
    const links = [...html.matchAll(/<a\b[^>]*>/giu)].map(([tag]) => urlAttribute(tag));
    if (links.some(url => englishPath.test(url) && !approvedEnglishRoute(url))) failures.push(`${toPosixRelative(file)}: English navigation link`);
    if (failures.length >= 20) break;
  }
  if (failures.length) throw new Error(`English routes outside the approved SDG+ edition:\n${failures.join("\n")}`);
  console.log("Only the approved English SDG+ edition is present in routes and navigation.");
}

function sanitizePublicDataString(value) {
  return String(value || "")
    .replace(/\b(\d+\.\d+)-live-reference\b/gi, "$1")
    .replace(/https?:\/\/[^"'\s<>]+\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[?#][^"'\s<>]*)?/gi, "")
    .replace(/\/(?:assets|downloads|docs|content|public)\/[^"'\s<>]+\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[?#][^"'\s<>]*)?/gi, "")
    .replace(/\b[\wÄÖÜäöüß.+() -]+\.(?:md|docx?|rtf)\b/giu, "")
    .replace(/\b(?:Source-Hash|Source-Version|Import-Version|Live-Reference-Version|partially-delta-reviewed|needs-human-review|delta-reviewed)\b/gi, "")
    .replace(/\b(?:Live-Reference|Delta-Review|Changelog)\b/gi, "")
    .replace(/technischer Volltextimport|Abschnitts- und Absatz-IDs sind vorbereitet/gi, "")
    .replace(/Auszug aus der umfangreichen Korrekturfassung\.?/gi, "")
    .replace(/PDF-Fassung in Produktion\.?/gi, "")
    .replace(/Codex-Anweisung\.?/gi, "")
    .replace(/(?:ChatGPT|OpenAI)-?(?:Bild|Image)\s*/gi, "Bilddatei ")
    .replace(/(?:^|\n)\s*(?:updated_by|updatedBy)\s*:\s*(?:codex|claude|chatgpt|openai)\s*(?=\n|$)/gim, "")
    .replace(/Aktualisiert durch:\s*(?:codex|claude|chatgpt|openai)\.?/gi, "")
    .replace(/(?:fachlich\s+)?finale\s+Codex(?:-Fassung)?[^.]*\.?/gi, "")
    .replace(/Claude(?:-CI\/CD)?[^.]*\.?/gi, "")
    .replace(/CI\/CD(?:-Satzfreigabe|-Freigabe)?[^.]*\.?/gi, "")
    .replace(/(?:Quell-)?Dokument\s+für\s+(?:Claude|Codex)[^.]*\.?/gi, "")
    .replace(/Erstellt nach\s+[`_]?[^.\n]*Vorlesung-Template[^.\n]*\.?/gi, "")
    .replace(/Claude\/Codex\/Hintergrundprozesse schreiben gleichzeitig in dieselben Bereiche\./gi, "Parallel laufende Arbeitsprozesse können gleichzeitig in dieselben Bereiche schreiben.")
    .replace(/\bReviewstatus\b/gi, "Prüfstatus")
    .replace(/\bReview-Status\b/gi, "Prüfstatus")
    .replace(/ergänzende\s+ergänzende/gi, "ergänzende")
    .replace(/Originaldatei\s*:/gi, "Ausgangsdokument:")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function sanitizePublicJsonValue(value) {
  if (typeof value === "string") return sanitizePublicDataString(value);
  if (Array.isArray(value)) return value.map(sanitizePublicJsonValue);
  if (value && typeof value === "object") {
    const nonPublicMetadata = new Set([
      "internalnote",
      "internalnotes",
      "editorialnote",
      "editorialnotes",
      "updated_by",
      "updatedby",
      "reviewed_by",
      "reviewedby",
      "claudereviewdigest",
    ]);
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !nonPublicMetadata.has(String(key).toLowerCase()))
        .map(([key, item]) => [key, sanitizePublicJsonValue(item)]),
    );
  }
  return value;
}

function stripPrivateDocumentLinks(content, relative) {
  // An extension prefix is not a workfile: .mdr hosts and .documents paths
  // are ordinary sources. Keep actual document links blocked as before.
  return content.replace(
    /<a\b([^>]*?)\shref=(["'])([^"']*\.(?:md|docx?|rtf)(?![a-z0-9_-])[^"']*)\2([^>]*)>([\s\S]*?)<\/a>/gi,
    (match, before, quote, href, after, label) => isPublicDsvPromptLink(relative, href)
      ? match : `<span${before}${after}>${label}</span>`,
  );
}


function normalizePublicArtifactLinksAndText() {
  const textExtensions = new Set([
    ".css",
    ".csv",
    ".html",
    ".htm",
    ".js",
    ".json",
    ".md",
    ".txt",
    ".xml",
  ]);
  let changed = 0;

  for (const file of walkFiles(artifactDir)) {
    const ext = path.extname(file).toLowerCase();
    if (!textExtensions.has(ext)) continue;
    let content = fs.readFileSync(file, "utf8");
    const before = content;
    const relative = toPosixRelative(file);
    if (isPublicDsvPackageFile(relative)) continue;

    content = stripAiTrackingParameters(stripEditorialHtmlNotes(stripPrivateDocumentLinks(rewritePublicReleaseAssetReferences(content), relative)))
      // Repair one legacy source-link typo that must never reach the public
      // artifact; the canonical bibliographic URL is word-history.
      .replaceAll("PDF-history-witch-hunt", "word-history-witch-hunt")
      .replace(/Claude\/Codex\/Hintergrundprozesse schreiben gleichzeitig in dieselben Bereiche\./gi, "Parallel laufende Arbeitsprozesse können gleichzeitig in dieselben Bereiche schreiben.")
      .replaceAll(
        "docs/go2-produktionsreihenfolge/source/woek_go2_produktionsreihenfolge_detailkonzepte_v1_0.xlsx",
        "assets/downloads/go2-produktionsreihenfolge/woek_go2_produktionsreihenfolge_detailkonzepte_v1_0.xlsx",
      );

    if (ext === ".css") {
      content = content
        .replace(/\blive-reference-notice\b/gi, "onlinefassung-hinweis")
        .replace(/\blive-reference-addendum\b/gi, "onlinefassung-aktualisierung")
        .replace(/\blive-reference-patch\b/gi, "onlinefassung-nachtrag")
        .replace(/\/\*[\s\S]*?\*\//g, (comment) => (/\b(?:Codex|Claude)\b/i.test(comment) ? "" : comment));
      if (content !== before) {
        fs.writeFileSync(file, content, "utf8");
        changed += 1;
      }
      continue;
    }

    if (ext === ".json") {
      try {
        content = `${JSON.stringify(sanitizePublicJsonValue(JSON.parse(content)), null, 2)}\n`;
      } catch {
        content = sanitizePublicDataString(content);
      }
      if (content !== before) {
        fs.writeFileSync(file, content, "utf8");
        changed += 1;
      }
      continue;
    }

    if (ext === ".js") {
      content = content
        .replace(/(["'])([^"']*\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[^"']*)?)\1/gi, (match, quote, value) => {
          if (!/(?:^|\/|\\)(?:assets|downloads|docs|public|content|src|rang\d+|woek_|WOeK_|WÖk_|README|[0-9]{2}_)/.test(value)) return match;
          return `${quote}${quote}`;
        })
        .replace(/\b([\w-]*(?:Download|Url|File|Document|Target|path|file_name)\w*)\s*:\s*(["'])[^"']*\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[^"']*)?\2/gi, "$1: \"\"");
      if (content !== before) {
        fs.writeFileSync(file, content, "utf8");
        changed += 1;
      }
      continue;
    }

    {
      content = content
        .replace(/<section class="meta-box">\s*<h2>Metadaten<\/h2>[\s\S]*?<\/section>/gi, "")
        .replace(/<section class="callout live-reference-notice">[\s\S]*?<\/section>/gi, "")
        .replace(/<section class="callout">\s*<h2>Importstatus<\/h2>[\s\S]*?<\/section>/gi, "")
        .replace(/<dt>(?:Source-Hash|Source-Version|Import-Version|Live-Reference-Version|Web-Version|Reviewstatus|Originaldatei|Absätze\/Textblöcke)<\/dt><dd>[\s\S]*?<\/dd>/gi, "")
        .replace(/<dt>Onlinefassung-(?:Version|Stand)<\/dt><dd>[\s\S]*?<\/dd>/gi, "")
        .replace(/\bReviewstatus\b/gi, "Prüfstatus")
        .replace(/\bReview-Status\b/gi, "Prüfstatus")
        .replace(/\blive-reference-notice\b/gi, "onlinefassung-hinweis")
        .replace(/\blive-reference-addendum\b/gi, "onlinefassung-aktualisierung")
        .replace(/\blive-reference-patch\b/gi, "onlinefassung-nachtrag")
        .replace(/\b(\d+\.\d+)-live-reference\b/gi, "$1")
        .replace(/Webfassung und Originaldatei:/gi, "Öffentliche Webfassung:")
        .replace(/Webfassung eines Arbeitspapiers der Wirkungsökonomie mit Originaldatei\./gi, "Öffentliche Webfassung eines Arbeitspapiers der Wirkungsökonomie.")
        .replace(/Webfassung aus der gelieferten Originaldatei\.[^<]*/gi, "Öffentliche Webfassung.")
        .replace(/Originaldatei/gi, "Ausgangsdokument")
        .replace(/(["'])([^"']*\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[^"']*)?)\1/gi, (match, quote, value) => {
          if (!/(?:^|\/|\\)(?:assets|downloads|docs|public|content|src|rang\d+|woek_|WOeK_|WÖk_|README|[0-9]{2}_)/.test(value)) return match;
          return `${quote}${quote}`;
        })
        .replace(/\b([\w-]*(?:Download|Url|File|Document|Target|path|file_name)\w*)\s*:\s*(["'])[^"']*\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[^"']*)?\2/gi, "$1: \"\"")
        .replace(/"((?:docxUrl|detailDownload|dossierDownload|downloadUrl|sourceDocument|online_target|path|file_name|source|expected|originalName|name))"\s*:\s*"[^"]*\.(?:md|docx?|rtf)(?![a-z0-9_-])(?:[^"]*)?"/gi, '"$1": ""');
    }

    // Inline application code must not be treated as prose: the generic
    // workfile scrubber would misread document.documentElement as a .doc filename.
    if (ext !== ".js" && relative !== "werkzeuge/wirkungswahl-kompass/index.html" && relative !== DSV_PUBLIC_PAGE) {
      content = content.replace(/(?:^|[\s"'>(])[\p{L}\p{N}_ .+()/-]+\.(?:md|docx?|rtf)(?![a-z0-9_-])/giu, (match) => {
        const prefix = /^[\s"'>(]/u.test(match) ? match[0] : "";
        return `${prefix}Arbeitsdatei entfernt`;
      });
    }

    if (/^portale\/migration-vielfalt\/[^/]+\/index\.html$/.test(relative)) {
      content = content.replaceAll(
        "../../assets/downloads/rang-15-migration-vielfalt/",
        "../../../assets/downloads/rang-15-migration-vielfalt/",
      );
    }

    if (content !== before) {
      fs.writeFileSync(file, content, "utf8");
      changed += 1;
    }
  }

  if (changed) console.log(`Normalized public artifact links/text in ${changed} files.`);
}

function validateNoCorruptedHtmlAttributes() {
  const corruptAttributePatterns = [
    /data-version="<[^"]*/g,
    /data-content-hash="<[^"]*/g,
    /data-section-id="<[^"]*/g,
    /data-document-id="<[^"]*/g,
    /data-paragraph-id="<[^"]*/g,
  ];
  const failures = [];

  for (const file of walkFiles(artifactDir)) {
    if (path.extname(file).toLowerCase() !== ".html") continue;
    const content = fs.readFileSync(file, "utf8");
    const relative = toPosixRelative(file);
    const matches = corruptAttributePatterns.flatMap((pattern) => [...content.matchAll(pattern)]);
    if (matches.length) failures.push(`${relative}: ${matches.length} corrupted data attribute(s)`);
  }

  if (failures.length) {
    throw new Error(`Public HTML artifact validation failed:\n\n${failures.join("\n")}`);
  }

  console.log("Public HTML data-attribute validation passed.");
}

function validateNoTemplatePlaceholders() {
  const failures = [];

  for (const file of walkFiles(artifactDir)) {
    const ext = path.extname(file).toLowerCase();
    if (![".html", ".js", ".json", ".xml", ".txt"].includes(ext)) continue;
    const content = fs.readFileSync(file, "utf8");
    const matches = [...content.matchAll(/\{\{[A-Z][A-Z0-9_]*\}\}/g)];
    if (matches.length) failures.push(`${toPosixRelative(file)}: ${matches.length} unresolved template placeholder(s)`);
  }

  if (failures.length) {
    throw new Error(`Public artifact contains unresolved template placeholders:\n\n${failures.join("\n")}`);
  }

  console.log("Public template placeholder validation passed.");
}

function validateMainworkFulltextArtifact() {
  const file = path.join(artifactDir, "referenz/volltext/index.html");
  if (!fs.existsSync(file)) {
    throw new Error("Reference fulltext artifact is missing: referenz/volltext/index.html");
  }

  const content = fs.readFileSync(file, "utf8");
  const chapterLinks = [...content.matchAll(/href="#woek-main-2026-k\d{3}"/g)].length;
  const chapterAnchors = [...content.matchAll(/id="woek-main-2026-k\d{3}"/g)].length;
  const failures = [];

  if (content.includes('data-version="<')) failures.push('corrupted data-version attributes');
  if (!content.includes("Abstract / Meta-These")) failures.push("missing opening fulltext content");
  if (!content.includes("Die neue Ordnung des Wohlstands beginnt dort")) failures.push("missing readable paragraph text");
  if (!content.includes('id="fulltext-chapter-map"')) failures.push("missing chapter anchor map");
  if (chapterAnchors < 100) failures.push(`too few chapter anchors (${chapterAnchors})`);
  if (chapterLinks < 100) failures.push(`too few chapter jump links (${chapterLinks})`);

  if (failures.length) {
    throw new Error(`Reference fulltext artifact validation failed: ${failures.join(", ")}`);
  }

  console.log(`Reference fulltext artifact passed (${chapterAnchors} chapter anchors, ${chapterLinks} jump links).`);
}

function validatePublicScripts() {
  const failures = [];
  for (const file of walkFiles(artifactDir)) {
    if (path.extname(file).toLowerCase() !== ".js") continue;
    const check = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (check.status !== 0) {
      failures.push(`${toPosixRelative(file)}\n${check.stderr || check.stdout}`.trim());
    }
  }

  if (failures.length) {
    throw new Error(`Public JavaScript syntax check failed:\n\n${failures.join("\n\n")}`);
  }
  console.log("Public JavaScript syntax check passed.");
}

function validatePublicJson() {
  const failures = [];
  for (const file of walkFiles(artifactDir)) {
    if (path.extname(file).toLowerCase() !== ".json") continue;
    try {
      JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      failures.push(`${toPosixRelative(file)}: ${error.message}`);
    }
  }

  if (failures.length) {
    throw new Error(`Public JSON validation failed:\n\n${failures.join("\n")}`);
  }
  console.log("Public JSON validation passed.");
}

function validatePublicArtifactSafety() {
  const forbiddenExtensions = new Set([".env", ".mjs", ".py", ".sh", ".sql", ".ts", ".yaml", ".yml"]);
  const forbiddenPaths = new Set([
    "api/kwi.py",
    "api/v1/production.json",
    "assets/data/production-workflow-manifest.json",
    // This is build-time routing data for release-hosted files. Public pages
    // already contain the resolved URLs; publishing the manifest would expose
    // raw editorial document paths and is not part of the public interface.
    "assets/data/public-release-assets.json",
  ]);
  // `/intern/` contains intentionally unlinked application pages. They are
  // accessed through their direct URLs and must remain in every deployment.
  const forbiddenPrefixes = ["api/v1/production/"];
  const publicTextExtensions = new Set([".css", ".html", ".htm", ".js", ".json", ".txt", ".xml"]);
  const editorialMarkers = [
    /\bImport-Version\b/i,
    /\bReviewstatus\b/i,
    /\bLive-Reference(?:-|\b)/i,
    /\bSource-Hash\b/i,
    /\bPDF-Fassung in Produktion\b/i,
    /\bCodex-Anweisung\b/i,
    /\b(?:Claude|Codex)(?:-CI\/CD|-Fassung|-Anweisung)\b/i,
    /\bCI\/CD(?:-Satzfreigabe|-Freigabe)?\b/i,
    /\b(?:internalNotes?|editorialNotes?)\b/i,
    /\bdata-public-link-removed\b/i,
    /href=(["'])#\1/i,
    /Auszug aus der umfangreichen Korrekturfassung/i,
    /ergänzende\s+ergänzende/i,
  ];
  const failures = [];

  for (const file of walkFiles(artifactDir)) {
    const relative = toPosixRelative(file);
    const ext = path.extname(file).toLowerCase();
    if (forbiddenExtensions.has(ext) || forbiddenPaths.has(relative) || forbiddenPrefixes.some((prefix) => relative.startsWith(prefix))) {
      failures.push(`${relative}: non-public source or workflow file`);
      continue;
    }
    if (!publicTextExtensions.has(ext)) continue;
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of editorialMarkers) {
      if (pattern.test(content)) failures.push(`${relative}: contains ${pattern}`);
    }
  }

  if (failures.length) {
    throw new Error(`Public artifact safety validation failed:\n\n${failures.join("\n")}`);
  }
  console.log("Public artifact safety validation passed.");
}

function prunePublicArtifact() {
  const references = collectArtifactReferences();
  // Raster sources for print and video belong in the site only when referenced.
  const debateRenderVariants = /^debattenraum\/assets\/igel-(?:(wer|was|wie|trio)(_(rund|figur|schild|sticker))?|graffiti-(?:(?:wer|was|wie)_rund|trio))\.png$/;
  const prunableAssetPrefixes = [
    "assets/audio/",
    "assets/downloads/",
    "assets/img/",
    "assets/pdf/",
    "assets/video/",
    "public/assets/",
    "public/downloads/",
  ];
  const prunableAssetExtensions = new Set([
    ".avif",
    ".csv",
    ".gif",
    ".jpeg",
    ".jpg",
    ".json",
    ".mp3",
    ".mp4",
    ".pdf",
    ".png",
    ".svg",
    ".webp",
    ".xlsx",
    ".zip",
  ]);
  const forbiddenExtensions = new Set([".env", ".mjs", ".py", ".sh", ".sql", ".ts", ".yaml", ".yml"]);
  const forbiddenPaths = new Set([
    "api/kwi.py",
    "api/v1/production.json",
    "assets/data/production-workflow-manifest.json",
    "assets/data/public-release-assets.json",
  ]);
  // Keep intentionally unlinked application pages under `/intern/` live.
  const forbiddenPrefixes = ["api/v1/production/"];
  let pruned = 0;

  for (const file of walkFiles(artifactDir)) {
    const ext = path.extname(file).toLowerCase();
    const relative = toPosixRelative(file);

    // These are explicitly rejected drafts, not public embedding assets.
    // Fail closed on an actual public reference instead of creating a broken
    // page. Only the generated artifact is pruned; source originals remain.
    if (relative.startsWith("assets/visuals/rejected/")) {
      if (references.has(relative)) throw new Error(`REJECTED_VISUAL_PUBLIC_REFERENCE:${relative}`);
      removeFile(file, "rejected visual draft is not for public embedding");
      pruned += 1;
      continue;
    }

    if (forbiddenExtensions.has(ext) || forbiddenPaths.has(relative) || forbiddenPrefixes.some((prefix) => relative.startsWith(prefix))) {
      removeFile(file, "non-public source or workflow file");
      pruned += 1;
      continue;
    }

    if (publicReleaseAssets.has(relative)) {
      removeFile(file, "large public asset is served from GitHub Releases");
      pruned += 1;
      continue;
    }

    if (ext === ".wav") {
      removeFile(file, "source audio is kept locally; public pages use mp3");
      pruned += 1;
      continue;
    }

    if (
      prunableAssetExtensions.has(ext) &&
      (prunableAssetPrefixes.some((prefix) => relative.startsWith(prefix)) || debateRenderVariants.test(relative)) &&
      !references.has(relative)
    ) {
      removeFile(file, "unreferenced public asset");
      pruned += 1;
      continue;
    }

    if (
      relative.startsWith("public/data/") &&
      ![
        "public/data/relationship-manifest.json",
        "public/data/woek-g-curriculum.json",
        "public/data/woems-canvas.json",
        "public/data/woems-methoden.json",
      ].includes(relative)
    ) {
      removeFile(file, "internal data export is not public");
      pruned += 1;
      continue;
    }

    if (relative === "assets/data/term-registry.json") {
      removeFile(file, "internal term registry is not loaded by public pages");
      pruned += 1;
      continue;
    }

    // The DSV-KI assistant intentionally offers these text-only prompt downloads.
    const dsvPromptDownload = isPublicDsvPrompt(relative) && references.has(relative);
    if ([".md", ".doc", ".docx", ".rtf"].includes(ext) && !dsvPromptDownload) {
      removeFile(file, "editorial/source file is not public");
      pruned += 1;
      continue;
    }

    if (ext === ".zip" && !references.has(relative)) {
      removeFile(file, "unreferenced editorial/source download");
      pruned += 1;
    }
  }

  if (pruned) console.log(`Pruned ${pruned} non-public artifact files.`);
}

// Every release path must project canonical booking rules before copying HTML.
refreshNatalieProjection(root);
removeArtifact();

let copied = 0;
for (const entry of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (copyEntry(entry)) copied += 1;
}

copyApprovedEnglishSdgPlus();
removeOfflineEnglishSurface();
normalizePublicArtifactLinksAndText();
copyReferencedPublicFiles();
copySnapshotManifestFiles();
copyPublicRuntimeContentData();
copyLegacyRedirectFiles();
writeLegacyToolsRedirect();
normalizeHistoricalMethodSeo();
removeNonCanonicalSitemapEntries();
// Referenzierte Runtime-Dateien werden erst nach dem ersten Durchlauf kopiert.
// Deshalb braucht das fertige Artefakt einen zweiten, abschließenden Durchlauf.
normalizePublicArtifactLinksAndText();
removeOfflineEnglishSurface();
prunePublicArtifact();
// Small raster previews are first-party web assets, built on the existing
// GitHub Pages runner. No provider, paid service or workstation is required.
const { buildArticleShareImages } = await import("../news/share-image.mjs");
await buildArticleShareImages(artifactDir);
if (fs.existsSync(path.join(root, 'data/news/sdg/ticker-mode.json'))) {
  const { loadSdgTickerPresentation } = await import('../news/sdg/release-catalog.mjs');
  const { applySdgAppDescription } = await import('../news/sdg/presentation.mjs');
  if (loadSdgTickerPresentation(root)) applySdgAppDescription(artifactDir);
}
validateNoCorruptedHtmlAttributes();
validateNoTemplatePlaceholders();
validateMainworkFulltextArtifact();
validatePublicScripts();
validatePublicJson();
validateLegacyToolsRedirect();
validateOfflineEnglishSurface();
validatePublicArtifactSafety();

const mb = collectSize(artifactDir) / 1024 / 1024;
console.log(`Built _site with ${copied} top-level entries (${mb.toFixed(1)} MB).`);
