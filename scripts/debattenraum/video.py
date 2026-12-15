"""Render a captioned campaign clip with original art and CC0 German Piper speech."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--serif", required=True)
parser.add_argument("--sans", required=True)
parser.add_argument("--piper", default="piper")
parser.add_argument("--model", required=True, help="Local Thorsten-Voice CC0 ONNX model")
args = parser.parse_args()
out = Path("debattenraum/assets").resolve()
scenes = json.loads(Path("content/debattenraum/video.json").read_text())
areas = json.loads(Path("content/debattenraum/praxis.json").read_text())["schutzbereiche"]
aubergine = "#3A1A54"
serif = ImageFont.truetype(args.serif, 62)
sans = ImageFont.truetype(args.sans, 32)
small = ImageFont.truetype(args.sans, 25)


def run(*arguments):
    return subprocess.run(arguments, check=True, text=True, capture_output=True).stdout.strip()


def timecode(seconds):
    millis = round(seconds * 1000)
    minutes, rest = divmod(millis, 60_000)
    return f"00:{minutes:02d}:{rest//1000:02d}.{rest%1000:03d}"


def wrap(text, font):
    lines = [""]
    for word in text.split():
        trial = (lines[-1] + " " + word).lstrip()
        if font.getlength(trial) <= 595:
            lines[-1] = trial
        else:
            lines.append(word)
    return "\n".join(lines)


with tempfile.TemporaryDirectory(prefix="debattenraum-clip-") as directory:
    work = Path(directory)
    begin = 0.0
    caption = ["WEBVTT", ""]
    segments = []
    for i, (heading, narration) in enumerate(scenes):
        stem = work / str(i)
        audio = stem.with_suffix(".wav")
        script = stem.with_suffix(".txt")
        script.write_text(narration, encoding="utf-8")
        run(args.piper, "-m", args.model, "-i", str(script), "-f", str(audio), "--length-scale", "1.02", "--sentence-silence", "0.12")
        duration = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(audio)))
        frame = Image.new("RGB", (720, 1280), aubergine)
        draw = ImageDraw.Draw(frame)
        draw.text((64, 86), "BÜNDNIS FÜR DEMOKRATISCHE DEBATTENRÄUME", font=small, fill="#E4D6F3")
        draw.line((64, 146, 656, 146), fill="#B9A2D6", width=2)
        draw.multiline_text((62, 210), wrap(heading, serif), font=serif, spacing=9, fill="#FAF7FC")
        active = areas[i - 1:i] if 1 <= i <= len(areas) else areas
        size = 340 if len(active) == 1 else 180
        for j, area in enumerate(active):
            file = out / ("igel-" + area["id"] + "_rund.png")
            with Image.open(file) as original:
                badge = ImageOps.contain(original.convert("RGBA"), (size, size))
            x = 360 + (j - (len(active) - 1) / 2) * (size + 16) - size / 2
            frame.paste(badge, (int(x), 674 - size // 2), badge)
        if len(active) == 1:
            claim = "Ich schütze die Bühne." if active[0]["id"] == "wer" else active[0]["claim"]
            draw.text((360, 896), claim, font=sans, anchor="mm", fill="#FAF7FC")
        draw.line((64, 1070, 656, 1070), fill="#B9A2D6", width=2)
        draw.text((64, 1128), "wirkungsoekonomie.de/debattenraum", font=sans, fill="#E4D6F3")
        image = stem.with_suffix(".png")
        frame.save(image)
        segment = stem.with_suffix(".mp4")
        run("ffmpeg", "-v", "error", "-loop", "1", "-i", str(image), "-i", str(audio),
            "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "24", "-preset", "fast",
            "-r", "25", "-c:a", "aac", "-b:a", "72k", "-ar", "48000", "-ac", "1", "-shortest", str(segment))
        segment_length = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(segment)))
        spoken = narration.replace("wirkungsoekonomie punkt D E, Schrägstrich Debattenraum", "wirkungsoekonomie.de/debattenraum")
        words = spoken.split()
        groups = [words[j:j+8] for j in range(0, len(words), 8)]
        cursor = begin
        for group in groups:
            finish = cursor + duration * len(group) / len(words)
            caption.extend([f"{timecode(cursor)} --> {timecode(finish)}", " ".join(group), ""])
            cursor = finish
        begin += segment_length
        segments.append("file '" + segment.name + "'")

    concat = work / "concat.txt"
    concat.write_text("\n".join(segments) + "\n")
    run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "1", "-i", str(concat), "-map_metadata", "-1",
        "-c", "copy", "-movflags", "+faststart", str(out / "einfuehrung.mp4"))
    (out / "einfuehrung.vtt").write_text("\n".join(caption), encoding="utf-8")
