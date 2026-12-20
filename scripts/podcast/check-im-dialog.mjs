import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dialogTitle, episodeIdentity, loadDialog, validateEpisode } from "./im-dialog.mjs";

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

function readAudio(file, formatName) {
  const { streams, chapters, format } = JSON.parse(inspect("ffprobe", [
    "-v", "error", "-show_format", "-show_streams", "-show_chapters", "-of", "json", file,
  ]));
  const audio = streams.filter((stream) => stream.codec_type === "audio");
  check(format.format_name === formatName && audio.length === 1 &&
    streams.every((stream) => stream.codec_type === "audio" || stream.disposition?.attached_pic),
    "Unerwartetes Containerformat oder zusätzliche Medienströme. Original prüfen.");
  return { format, streams, chapters, audio: audio[0] };
}

function audioHash(file, codec) {
  return inspect("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-i", file,
    "-map", "0:a:0", "-c:a", codec, "-f", "hash", "-hash", "sha256", "-"]).trim();
}

function cleanAudio(source, destination, kind, episode, required) {
  const original = fs.statSync(source, { bigint: true });
  const before = readAudio(source, kind);
  const approvedFields = new Map([
    ["title", [episode.title]], ["artist", ["Natalie Weber", "Wirkungsinstitut"]],
    ["album", [dialogTitle]], ["track", [String(episodeIdentity(episode.id).number)]],
  ]);
  const originalTags = new Map(Object.entries(before.format.tags || {}).map(([key, value]) => [key.toLowerCase(), value]));
  const keep = new Map([...originalTags].filter(([key, value]) => approvedFields.get(key)?.includes(value)));
  for (const [field, value] of Object.entries(required)) {
    const key = field.toLowerCase();
    check(/^[a-z0-9_. -]+$/.test(key) && typeof value === "string" && value.length && originalTags.get(key) === value,
      "Eine vorgeschriebene Kennzeichnung fehlt im Original oder liegt in einem anderen Metadatenformat vor. Manuell prüfen.");
    keep.set(key, value);
  }

  inspect("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-n", "-i", source, "-map", "0:a:0",
    "-c:a", "copy", "-map_metadata", "-1", "-map_metadata:s:a", "-1", "-map_chapters", "-1",
    "-fflags", "+bitexact", ...[...keep].sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([key, value]) => ["-metadata", `${key}=${value}`]), destination]);
  fs.chmodSync(destination, 0o600);

  const after = readAudio(destination, kind);
  const remaining = Object.entries(after.format.tags || {});
  check(after.streams.length === 1 && !after.chapters.length && !Object.keys(after.audio.tags || {}).length &&
    remaining.length === keep.size && remaining.every(([key, value]) => keep.get(key.toLowerCase()) === value),
    "Bereinigte Datei enthält abweichende Metadaten oder eine vorgeschriebene Kennzeichnung ging verloren.");
  const properties = ["codec_name", "sample_rate", "channels", "channel_layout", "bits_per_sample"];
  check(properties.every((key) => before.audio[key] === after.audio[key]) &&
    audioHash(source, "copy") === audioHash(destination, "copy") &&
    audioHash(source, "pcm_f64le") === audioHash(destination, "pcm_f64le"),
    "Audiostrom oder dekodierte Samples unterscheiden sich. Bereinigte Fassung verwerfen.");
  const now = fs.statSync(source, { bigint: true });
  check(original.ino === now.ino && original.mtimeNs === now.mtimeNs && original.size === now.size,
    "Eingabedatei wurde während der Prüfung verändert. Übergabe erneut prüfen.");
  return Number(after.format.duration);
}

function requiredMetadata(file) {
  const review = JSON.parse(fs.readFileSync(file, "utf8"));
  check(review && Object.keys(review).length === 2 &&
    ["mp3", "wav"].every((key) => review[key] && Object.getPrototypeOf(review[key]) === Object.prototype),
    "Metadatenprüfung: Je ein Objekt für mp3 und wav mit den vorgeschriebenen vorhandenen Feldern angeben.");
  return review;
}

async function installCleanAudio(staged, output) {
  try {
    fs.linkSync(staged, output);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const stagedHash = await digest(fs.createReadStream(staged));
    const existingHash = await digest(fs.createReadStream(output));
    check(stagedHash.sha256 === existingHash.sha256 && stagedHash.bytes === existingHash.bytes,
      "Bereinigte Datei existiert mit abweichendem Inhalt. Separaten Arbeitsstand verwenden.");
  }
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

async function prepare(id, input, output, reviewFile) {
  const { filename } = episodeIdentity(id);
  const catalog = loadDialog(process.cwd());
  check(!catalog.episodes.some((episode) => episode.id === id), "Folgenkennung bereits im Veröffentlichungskatalog.");
  const names = [filename, filename.replace(/\.mp3$/, ".wav"), `SHOWNOTES_${filename.replace(/\.mp3$/, ".md")}`];
  for (const name of names) {
    check(fs.statSync(path.join(input, name), { throwIfNoEntry: false })?.size > 0, `Übergabe fehlt oder ist leer: ${name}`);
  }
  const folder = fs.realpathSync(path.dirname(output));
  check(folder !== process.cwd() && !folder.startsWith(process.cwd() + path.sep),
    "Kandidatendatei außerhalb des Repositorys ablegen.");
  const required = requiredMetadata(reviewFile);
  const notes = readNotes(path.join(input, names[2]));
  const stage = fs.mkdtempSync(path.join(folder, ".podcast-audio-"));
  try {
    const stagedMp3 = path.join(stage, names[0]);
    const stagedWav = path.join(stage, names[1]);
    const durationExact = cleanAudio(path.join(input, names[0]), stagedMp3, "mp3", { id, ...notes }, required.mp3);
    cleanAudio(path.join(input, names[1]), stagedWav, "wav", { id, ...notes }, required.wav);
    check(Math.round(durationExact) === notes.duration,
      "MP3: Laufzeit stimmt auf die nächste Sekunde gerundet nicht mit den Shownotes überein.");
    // The catalog records the hash and size of the cleaned, verified MP3.
    const measured = await digest(fs.createReadStream(stagedMp3));
    const episode = { id, ...notes, ...measured };
    validateEpisode(episode);
    check(!catalog.episodes.some((published) => published.sha256 === episode.sha256), "Audiodatei bereits im Veröffentlichungskatalog.");
    await Promise.all(episode.sources.map(checkSource));
    const json = JSON.stringify(episode, null, 2) + "\n";
    check(!fs.existsSync(output) || fs.readFileSync(output, "utf8") === json,
      "Kandidatendatei existiert mit abweichendem Inhalt. Separaten Arbeitsstand verwenden.");
    const cleaned = path.join(folder, "bereinigt");
    fs.mkdirSync(cleaned, { recursive: true, mode: 0o700 });
    check(fs.realpathSync(cleaned) === cleaned, "Bereinigte Dateien in einem privaten lokalen Ordner ablegen.");
    await installCleanAudio(stagedWav, path.join(cleaned, names[1]));
    await installCleanAudio(stagedMp3, path.join(cleaned, names[0]));
    try {
      fs.writeFileSync(output, json, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST" || fs.readFileSync(output, "utf8") !== json) throw error;
    }
    console.log(`${id}: MP3 und WAV bereinigt, Audioströme und dekodierte Samples identisch. MP3 ${durationExact.toFixed(3)} s, ${episode.bytes} Bytes, SHA-256 ${episode.sha256}. ${episode.sources.length} Quellen-URLs erreichbar.`);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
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

const [mode, id, input, output, reviewFile] = process.argv.slice(2);
try {
  if (mode === "prepare" && id && input && output && reviewFile) await prepare(id, input, output, reviewFile);
  else if (mode === "verify-audio" && id && !input) await verifyAudio(id);
  else throw new Error("Aufruf: check-im-dialog.mjs prepare SxxEyy EINGABE KANDIDAT.json METADATENPRÜFUNG.json | verify-audio SxxEyy");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
