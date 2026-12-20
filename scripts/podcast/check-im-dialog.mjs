import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { episodeIdentity, loadDialog, validateEpisode } from "./im-dialog.mjs";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function inspect(command, args) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    throw new Error(`${command}: Fehler bei der Medienprüfung.`);
  }
}

function takeSection(sections, name) {
  const section = sections.get(name);
  check(section, `Shownotes: Abschnitt „${name}“ fehlt.`);
  return section;
}

const excludedNotice = "Redaktionell gestalteter Dialog mit digital erzeugten Stimmen. " +
  "Die Stimme von Natalie Weber und die anonyme Männerstimme werden mit ihrer Freigabe verwendet.";

function readNotes(file) {
  const markdown = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const headings = [...markdown.matchAll(/^## (.+)$/gm)];
  const sections = new Map(headings.map(([line, heading], index) => [
    heading, markdown.slice(headings[index].index + line.length, headings[index + 1]?.index).trim(),
  ]));
  check(sections.size === headings.length, "Shownotes: Wiederholte Überschrift.");
  const match = takeSection(sections, "Laufzeit").match(/^(?:(\d+):)?(\d+):([0-5]\d)$/);
  check(match && (!match[1] || Number(match[2]) < 60), "Shownotes: Laufzeit im Format MM:SS oder H:MM:SS erwartet.");
  const sources = takeSection(sections, "Quellen").split("\n").filter((line) => line.trim()).map((line) => {
    const source = line.match(/^- \[(.+)\]\((https?:\/\/\S+)\)$/);
    check(source, "Shownotes: Je Quellenzeile einen Markdown-Link verwenden.");
    return { label: source[1], url: source[2] };
  });
  const explicit = takeSection(sections, "Explizite Inhalte");
  check(["ja", "nein"].includes(explicit), "Shownotes: Explizite Inhalte mit ja oder nein kennzeichnen.");
  return {
    seasonTitle: takeSection(sections, "Staffel"),
    title: takeSection(sections, "Titel"),
    subtitle: takeSection(sections, "Untertitel"),
    description: takeSection(sections, "Folgenbeschreibung").split("\n\n")
      .filter((paragraph) => paragraph.trim().replace(/^„|“$/g, "") !== excludedNotice)
      .join("\n\n"),
    duration: Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]),
    sources,
    explicit: explicit === "ja",
  };
}

async function digest(chunks) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of chunks) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { sha256: hash.digest("hex"), bytes };
}

function checkMp3(file, episode) {
  const { streams, chapters, format } = JSON.parse(inspect("ffprobe", [
    "-v", "error", "-show_format", "-show_streams", "-show_chapters", "-of", "json", file,
  ]));
  check(format.format_name === "mp3" && streams.length === 1 && streams[0].codec_name === "mp3" && !chapters.length,
    "MP3: Unerwartetes Containerformat, Zusatzstream oder Kapitel. Claude muss die Veröffentlichungsfassung prüfen.");
  check(Math.round(Number(format.duration)) === episode.duration,
    "MP3: Laufzeit stimmt auf die nächste Sekunde gerundet nicht mit den Shownotes überein.");
  const allowed = new Map([
    ["title", [episode.title]], ["artist", ["Natalie Weber", "Wirkungsinstitut"]],
    ["album", ["Der neue Kompass – Im Dialog"]], ["track", [String(episodeIdentity(episode.id).number)]],
  ]);
  for (const tags of [format.tags, streams[0].tags]) {
    for (const [key, value] of Object.entries(tags || {})) {
      const field = key.toLowerCase();
      check(allowed.get(field)?.includes(value) || (field === "encoder" && /^(Lavf|LAME)[\d.]+$/.test(value)),
        "MP3: Ungeprüfte Metadaten. Die Prüfung mit Claude klären und bei Identifikationsmerkmalen eine korrigierte Fassung anfordern.");
    }
  }
  inspect("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-i", file, "-map", "0:a:0", "-f", "null", "-"]);
  return Number(format.duration);
}

async function checkSource({ url }, index) {
  try {
    let response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      response = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15000) });
      await response.body?.cancel();
    }
    check(response.ok, "Quelle nicht erreichbar");
  } catch {
    throw new Error(`Quellenlink ${index + 1} konnte nicht automatisch bestätigt werden. Original manuell prüfen.`);
  }
}

async function prepare(id, input, output) {
  const { filename } = episodeIdentity(id);
  const catalog = loadDialog(process.cwd());
  check(!catalog.episodes.some((episode) => episode.id === id), "Folgenkennung bereits im Veröffentlichungskatalog.");
  const names = [filename, filename.replace(/\.mp3$/, ".wav"), `SHOWNOTES_${filename.replace(/\.mp3$/, ".md")}`];
  for (const name of names) {
    check(fs.statSync(path.join(input, name), { throwIfNoEntry: false })?.size > 0, `Übergabe fehlt oder ist leer: ${name}`);
  }
  const file = path.join(input, filename);
  const original = fs.statSync(file, { bigint: true });
  const notes = readNotes(path.join(input, names[2]));
  const durationExact = checkMp3(file, { id, ...notes });
  const measured = await digest(fs.createReadStream(file));
  const now = fs.statSync(file, { bigint: true });
  check(original.ino === now.ino && original.mtimeNs === now.mtimeNs && original.size === now.size,
    "MP3 wurde während der Prüfung verändert. Übergabe erneut prüfen.");
  const episode = { id, ...notes, ...measured };
  validateEpisode(episode);
  check(!catalog.episodes.some((published) => published.sha256 === episode.sha256), "Audiodatei bereits im Veröffentlichungskatalog.");
  await Promise.all(episode.sources.map(checkSource));
  const folder = fs.realpathSync(path.dirname(output));
  check(folder !== process.cwd() && !folder.startsWith(process.cwd() + path.sep),
    "Kandidatendatei außerhalb des Repositorys ablegen.");
  const json = JSON.stringify(episode, null, 2) + "\n";
  try {
    fs.writeFileSync(output, json, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST" || fs.readFileSync(output, "utf8") !== json) {
      throw new Error("Kandidatendatei konnte nicht exklusiv geschrieben werden. Abweichenden Stand separat prüfen.");
    }
  }
  console.log(`${id}: MP3 dekodierbar, ${durationExact.toFixed(3)} s, ${episode.bytes} Bytes, SHA-256 ${episode.sha256}. ${episode.sources.length} Quellen-URLs erreichbar.`);
}

async function verifyAudio(id) {
  const episode = loadDialog(process.cwd()).episodes.find((item) => item.id === id);
  check(episode, "Folge fehlt im Veröffentlichungskatalog.");
  const range = await fetch(episode.audio, { headers: { Range: "bytes=0-1" }, signal: AbortSignal.timeout(30000) });
  await range.body?.cancel();
  check(range.status === 206 && range.headers.get("content-range") === `bytes 0-1/${episode.bytes}`,
    "Ausgelieferte MP3 unterstützt die erwartete Bereichsabfrage nicht.");
  const response = await fetch(episode.audio, { signal: AbortSignal.timeout(120000) });
  check(response.ok && response.body, "Ausgelieferte MP3 ist nicht abrufbar.");
  check(response.headers.get("content-type")?.split(";")[0] === "audio/mpeg",
    "Ausgelieferte MP3 wird nicht als audio/mpeg ausgeliefert.");
  const delivered = await digest(response.body);
  check(delivered.bytes === episode.bytes && delivered.sha256 === episode.sha256,
    "Ausgelieferte MP3 weicht bei Größe oder SHA-256 von der geprüften MP3 ab.");
  console.log(`${id}: Bereichsabfrage, MIME-Type, Dateigröße und SHA-256 geprüft.`);
}

const [mode, id, input, output] = process.argv.slice(2);
try {
  if (mode === "prepare" && id && input && output) await prepare(id, input, output);
  else if (mode === "verify-audio" && id && !input) await verifyAudio(id);
  else throw new Error("Aufruf: check-im-dialog.mjs prepare SxxEyy EINGABE KANDIDAT.json | verify-audio SxxEyy");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
