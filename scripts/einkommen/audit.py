#!/usr/bin/env python3
"""Inventory candidate references without writing private source text into the repository."""

import argparse
import csv
import html
import json
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile

PRIORITY = r"Wirkungseinkommen(?:steuer)?|Grunddividende|Grundeinkommen|Bürgereinkommen|2[.  ]?000\s*(?:Euro|€)|Geburt bis (?:zum )?Tod|Wirkungsbonus|Wirkungsrente|Wirkungsdividende|Automatisierungsdividende|Maschinenwertschöpfungsbeitrag|Kapitalwirkungsbeitrag|\bWEstG\b|Wirkungsfonds|Wirkungsumsatzsteuer|\bWUStG\b|Wirkungskonto"
RELATED = r"Kaufkraft|Sozialfinanzierung|Einkommensarchitektur|Preisstabilität|Wirkungswohlstand|Care[- ]Arbeit|Innovationsdividende"
PATTERN = PRIORITY + "|" + RELATED
TERMS = re.compile(PATTERN, re.I)
CORE = re.compile(PRIORITY, re.I)
DERIVED = re.compile(r"(?:^|/)(?:search[^/]*index|woek-search|glossary\.terms|term-registry|glossaryTerms|szenarien\.|i18n-manifest)", re.I)
HTML_TAG = re.compile('<[^>]+>')
MEDIA_NAME = re.compile(r"einkommen|grunddividende|rente|wohlstand|studienskript|arbeit|fonds|wstg|westg|maschinen|automatisier|preis|care|fach|vision|woek-ai-masterreference", re.I)


def run(command, root):
    return subprocess.run(command, cwd=root, text=True, capture_output=True, check=False)


def text_files(root):
    command = ["rg", "-i", "-l", "--null", "--hidden", "-g", "*.{md,txt,srt,html,inc,js,mjs,ts,tsx,json,csv,yaml,yml,py,xml,tex}"]
    for mask in ["!.git/", "!node_modules/", "!_site/", "!.next/", "!__pycache__/", "!.obsidian/", "!build/", "!qa/", "!package-lock.json"]:
        command.extend(["-g", mask])
    result = run([*command, PATTERN, "."], root)
    if result.returncode not in (0, 1):
        raise ValueError(f"rg exit {result.returncode} für den angegebenen Quellbestand")
    return sorted(set(Path(item) for item in result.stdout.split("\0") if item))


def media_files(root, masks):
    result = run(["rg", "--files", "-g", "*.{pdf,docx,pptx}", *masks], root)
    return sorted(Path(line) for line in result.stdout.splitlines() if MEDIA_NAME.search(line))


def office_or_pdf(file):
    if file.suffix.lower() == ".pdf":
        return subprocess.run(["pdftotext", "-layout", str(file), "-"], text=True, capture_output=True, check=True, timeout=25).stdout.split("\f")
    with zipfile.ZipFile(file) as package:
        members = [name for name in package.namelist() if name == "word/document.xml" or re.fullmatch(r"ppt/slides/slide\d+\.xml", name)]
        return ["\n".join(" ".join(node.text or "" for node in para.iter() if node.tag.endswith("}t"))
                for para in ET.fromstring(package.read(name)).iter() if para.tag.endswith("}p")) for name in members]


def locator_and_matches(content, paged=False):
    for number, line in enumerate(content.splitlines(), 1):
        normalized = html.unescape(HTML_TAG.sub(" ", line))
        for match in TERMS.finditer(normalized):
            nearby = normalized[max(0, match.start()-115):match.end()+165]
            snippet = " ".join(nearby.split())
            yield ("Absatz " if paged else "Zeile ")+str(number), match.group(), snippet, bool(CORE.search(match.group()))


def url_for(file):
    if file == "index.html":
        return "https://wirkungsoekonomie.de/"
    if file.endswith("/index.html"):
        return "https://wirkungsoekonomie.de/"+file.removesuffix("index.html")
    if file.endswith(".html") and not file.startswith(("content/", "docs/", "tests/", "scripts/")):
        return "https://wirkungsoekonomie.de/"+file
    return ""


def status(repo, file, historical, migrated, core, other_pdf):
    if repo == "Website" and file in historical:
        return "Historisch mit sichtbarem Standhinweis", "Edition zitierfähig lassen", "Eingebunden"
    if repo == "Website" and file in migrated:
        return "Aktualisiert oder durch Fachstand eingeordnet", "Stelle gegen freigegebene Fassung prüfen", "Bearbeitet auf Dateiebene"
    if file.endswith((".pdf", ".docx", ".pptx")) and other_pdf:
        return "Edition oder Manuskript prüfen", "Bei erschienenen Fassungen Addendum. Sonst neue Fassung nach Quellenabgleich.", "Offen"
    if DERIVED.search(file):
        return "Abgeleitete Datei", "Aus geprüfter Primärquelle neu erzeugen", "Generator prüfen"
    return ("Direkter Bezug" if core else "Mögliche fachliche Abhängigkeit", "Quellstand und konkrete Aussage fachlich prüfen", "Offen")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--root", nargs=2, action="append", metavar=("BEZEICHNUNG", "VERZEICHNIS"), required=True)
    options = parser.parse_args()
    root = Path.cwd()
    settings = json.loads((root / "content/publications/einkommensrevision/hinweise.json").read_text())
    history = set(settings["archive"])
    for name in settings["archiveReaderPrefixes"]:
        history.update(str(item.relative_to(root)) for item in (root / "bibliothek/eintraege" / name).rglob("index.html"))
    edited = set(settings["active"]) | {row[0] for row in settings["routedCalculators"]}
    for chapter in settings["chapterNotes"]:
        edited.update(str(item.relative_to(root)) for item in (root / "referenz").glob(f"kapitel-{chapter}-*/index.html"))
    diff = run(["git", "diff", "--name-only", "HEAD"], root)
    edited.update(diff.stdout.splitlines())
    counts = {}
    with options.output.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["Bestand", "Datei", "URL", "Abschnitt", "Suchtreffer", "Belegauszug", "Fachlicher Status", "Erforderliche Änderung", "Abhängigkeit", "Umsetzungsstatus"])
        for label, directory in options.root:
            base = Path(directory).expanduser().resolve()
            counts[label] = {"gefundene_dateien": 0, "treffer": 0, "nicht_lesbar": []}
            if not base.is_dir():
                counts[label]["nicht_lesbar"].append("Quellbestand fehlt")
                continue
            candidates = [(file,False) for file in text_files(base)]
            if label == "Website":
                # Restrict generated site content to tracked files and active release inputs.
                tracked = run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], base).stdout.split("\0")
                candidates = [candidate for candidate in candidates if candidate[0].as_posix() in tracked]
            media_filter = ["-g", "!node_modules/", "-g", "!_site/", "-g", "!.next/", "-g", "!build/", "-g", "!qa/"]
            candidates.extend((file,True) for file in media_files(base, media_filter))
            for file,paged in candidates:
                relative = file.as_posix()
                try:
                    sections = office_or_pdf(base/file) if paged else [(base/file).read_text(encoding="utf-8", errors="replace")]
                except (OSError, ValueError, zipfile.BadZipFile, ET.ParseError, subprocess.SubprocessError):
                    counts[label]["nicht_lesbar"].append(relative)
                    continue
                count = 0
                for page, section in enumerate(sections, 1):
                    for location, key, snippet, direct in locator_and_matches(section,paged):
                        phase,action,implementation=status(label,relative,history,edited,direct,paged)
                        paragraph = f"Seite/Teil {page}, {location}" if paged else location
                        writer.writerow([label,relative,url_for(relative) if label=="Website" else "",paragraph,key,snippet,phase,action,"Einkommensrevision 2026.12.1",implementation])
                        count += 1
                if count:
                    counts[label]["gefundene_dateien"] += 1
                    counts[label]["treffer"] += count
    options.metadata.write_text(json.dumps(counts,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

if __name__ == "__main__":
    main()
