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
    ...(sections.get("Weitere Angaben") ? { additionalNotes: sections.get("Weitere Angaben") } : {}),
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

function cleanAudio(source, destination, kind, episode, required, permitPlaybackIdentifier) {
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
  const streamTags = Object.entries(after.audio.tags || {});
  const hasPlaybackIdentifier = kind === "mp3" && streamTags.length === 1 &&
    streamTags[0][0] === "encoder" && /^(Lavf|Lavc|LAME)[A-Za-z0-9. ]*$/.test(streamTags[0][1]);
  check(permitPlaybackIdentifier || !hasPlaybackIdentifier,
    "Technische Encoder-Kennung im MP3-Wiedergabeheader. Veröffentlichung zur Prüfung anhalten.");
  check(after.streams.length === 1 && !after.chapters.length && (!streamTags.length || hasPlaybackIdentifier) &&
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
  return { duration: Number(after.format.duration), hasPlaybackIdentifier };
}

function requiredMetadata(file) {
  const review = JSON.parse(fs.readFileSync(file, "utf8"));
  check(review && Object.keys(review).every((key) => ["mp3", "wav", "manuallyVerifiedSources", "approvedMp3PlaybackIdentifierFor"].includes(key)) &&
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

async function checkSource({ url }, index, manual) {
  try {
    let response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      response = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15000) });
      await response.body?.cancel();
    }
    check(response.ok, "Quelle nicht erreichbar");
    return "http";
  } catch {
    if (manual.includes(url)) return "manuell";
    throw new Error(`Quellenlink ${index + 1} konnte nicht automatisch bestätigt werden. Original manuell prüfen.`);
  }
}

async function prepare(id, input, output, reviewFile, previewOnly) {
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
  const mp3Source = path.join(input, names[0]);
  const approvedSourceHash = required.approvedMp3PlaybackIdentifierFor;
  if (approvedSourceHash !== undefined) {
    check(/^[a-f0-9]{64}$/.test(approvedSourceHash) &&
      (await digest(fs.createReadStream(mp3Source))).sha256 === approvedSourceHash,
      "Die Freigabe der technischen Encoder-Kennung gilt für eine andere MP3-Fassung.");
  }
  const manual = required.manuallyVerifiedSources ?? [];
  check(Array.isArray(manual) && manual.every((url) => notes.sources.some((source) => source.url === url)),
    "Manuell bestätigte Quellen müssen mit den Original-URLs aus den Shownotes übereinstimmen.");
  const stage = fs.mkdtempSync(path.join(folder, ".podcast-audio-"));
  try {
    const stagedMp3 = path.join(stage, names[0]);
    const stagedWav = path.join(stage, names[1]);
    const { duration: durationExact, hasPlaybackIdentifier } = cleanAudio(
      mp3Source, stagedMp3, "mp3", { id, ...notes }, required.mp3, previewOnly || Boolean(approvedSourceHash));
    cleanAudio(path.join(input, names[1]), stagedWav, "wav", { id, ...notes }, required.wav, previewOnly);
    check(Math.round(durationExact) === notes.duration,
      "MP3: Laufzeit stimmt auf die nächste Sekunde gerundet nicht mit den Shownotes überein.");
    const measured = await digest(fs.createReadStream(stagedMp3));
    const episode = { id, ...notes, ...measured, ...(previewOnly && { previewOnly: true }) };
    validateEpisode(episode);
    check(!catalog.episodes.some((published) => published.sha256 === episode.sha256), "Audiodatei bereits im Veröffentlichungskatalog.");
    const sourceChecks = await Promise.all(episode.sources.map((source, index) => checkSource(source, index, manual)));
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
    console.log(`${id}: Audioströme und dekodierte Samples der MP3 und WAV identisch mit der Eingabe. MP3 ${durationExact.toFixed(3)} s, ${episode.bytes} Bytes, ${previewOnly ? "Vorschau-" : ""}SHA-256 ${episode.sha256}. ${sourceChecks.length} Quellen geprüft (${sourceChecks.filter((status) => status === "manuell").length} manuell).`);
    if (hasPlaybackIdentifier) {
      console.log(previewOnly ? "Technische Encoder-Kennung in der MP3-Vorschau vorhanden." :
        "Die technische Encoder-Kennung im MP3-Wiedergabeheader ist für diese Datei freigegeben.");
    }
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
  if (["prepare", "prepare-preview"].includes(mode) && id && input && output && reviewFile) {
    await prepare(id, input, output, reviewFile, mode === "prepare-preview");
  }
  else if (mode === "verify-audio" && id && !input) await verifyAudio(id);
  else throw new Error("Aufruf: check-im-dialog.mjs [prepare|prepare-preview] SxxEyy EINGABE KANDIDAT.json METADATENPRÜFUNG.json | verify-audio SxxEyy");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
