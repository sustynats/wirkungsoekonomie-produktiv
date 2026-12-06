"""Render the Debattenraum print and social assets. Run from repository root."""
from io import BytesIO
import json
from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageFont, ImageOps
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, A6
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Image as PDFImage, SimpleDocTemplate, Paragraph, Spacer
from xml.sax.saxutils import escape

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--serif", required=True, help="Local serif TTF, e.g. Source Serif 4")
parser.add_argument("--sans", required=True, help="Local sans-serif TTF, e.g. Source Sans 3")
args = parser.parse_args()
out = Path("debattenraum/assets")
data = json.loads(Path("content/debattenraum/praxis.json").read_text())
ink, petrol, cream, mint = "#17292d", "#143b43", "#f7f5f0", "#c5e8d9"
url = "wirkungsoekonomie.de/debattenraum"
areas = data["schutzbereiche"]
labels = "   ".join(area["label"] + " - " + area["topic"] for area in areas)


def text(draw, xy, message, size, fill=ink, serif=False, space=10, width=None):
    font = ImageFont.truetype(args.serif if serif else args.sans, size)
    if width is not None:
        fitted = []
        for paragraph in message.splitlines():
            line = ""
            for word in paragraph.split():
                candidate = f"{line} {word}".strip()
                if line and font.getlength(candidate) > width:
                    fitted.append(line)
                    line = word
                else:
                    line = candidate
            fitted.append(line)
        message = "\n".join(fitted)
    draw.multiline_text(xy, message, font=font, fill=fill, spacing=space)


def hedgehogs(image, center, size, gap):
    x, y = center
    for i, area in enumerate(areas):
        path = out / ("igel-pop-" + area["id"] + "_rund.png")
        with Image.open(path) as original:
            badge = ImageOps.contain(original.convert("RGBA"), (size, size))
        image.paste(badge, (x + (i - 1) * (size + gap) - size // 2, y - size // 2), badge)


def trio(image, center, width):
    x, y = center
    with Image.open(out / "igel-pop-trio.png") as original:
        art = ImageOps.contain(original, (width, width // 3))
    image.paste(art, (x - art.width // 2, y - art.height // 2))


def save(image, file):
    image.save(out / file, optimize=True)


def pdf(file, size, heading, subtitle, entries, closing):
    compact = size == A6
    m = 21 if compact else 52
    title = ParagraphStyle("heading", fontName="Times-Bold", fontSize=20 if compact else 36, leading=23 if compact else 41, textColor=colors.HexColor(petrol), spaceAfter=12 if compact else 23)
    note = ParagraphStyle("label", fontName="Helvetica-Bold", fontSize=8 if compact else 11, leading=11 if compact else 14, textColor=colors.HexColor("#226b61"), spaceAfter=7 if compact else 15)
    body = ParagraphStyle("copy", fontName="Helvetica", fontSize=9.6 if compact else 15, leading=13 if compact else 21, textColor=colors.HexColor(ink), spaceAfter=4 if compact else 13)
    doc = SimpleDocTemplate(str(out / file), pagesize=size, rightMargin=m, leftMargin=m, topMargin=m, bottomMargin=m, title=heading, author="Wirkungsökonomie", creator="Bündnis für demokratische Debattenräume", invariant=True, lang="de")
    strip = Image.new("RGB", (348, 110), "#ffffff")
    hedgehogs(strip, (174, 55), 102, 14)
    art = BytesIO()
    strip.save(art, format="PNG")
    art.seek(0)
    strip_width = 77 if compact else 120
    story = [Paragraph(escape(subtitle), note), Paragraph(escape(heading), title),
             PDFImage(art, width=strip_width, height=strip_width * 110 / 348, hAlign="LEFT"),
             Spacer(1, 8 if compact else 16)]
    for label, copy in entries:
        area = next((area for area in areas if label.startswith(area["label"])), None)
        badge = ""
        if area:
            size = 10 if compact else 16
            file = out / ("igel-pop-" + area["id"] + "_rund.png")
            badge = f'<img src="{escape(str(file))}" width="{size}" height="{size}" valign="middle"/> '
        story.append(Paragraph(badge + "<b>" + escape(label) + "</b> " + escape(copy), body))
    story.extend([Spacer(1, 4 if compact else 12), Paragraph(escape(closing), body), Paragraph('<link href="https://' + url + '/">' + url + "</link>", note)])
    doc.build(story)


host_copy = data["host"] + data["antworten"]
closing = "Hey, denk an die Igelz!"
claim = "Hart in der Sache. Respektvoll zum Menschen."
pdf("host-karte-a4.pdf", A4, claim, "HOST-KARTE · DEMOKRATISCHE DEBATTENRÄUME", host_copy, closing)
pdf("host-karte-kompakt.pdf", A6, claim, "HOST-KARTE", host_copy, closing)
pdf("moderator-karte.pdf", A4, "Für das Moderationsteam", "MODERATOR-KARTE", data["moderation"], "Wende dieselben Regeln auf Gäste, Hosts, das Moderationsteam und die eigene Community an.")
pdf("beispiel-agenda.pdf", A4, "Ein Live in 30 Minuten", "BEISPIEL-AGENDA", data["agenda"], "Passe die Zeiten an dein Live an.")

image = Image.new("RGB", (1200, 630), petrol)
draw = ImageDraw.Draw(image)
trio(image, (910, 315), 485)
text(draw, (66, 94), "BÜNDNIS FÜR DEMOKRATISCHE\nDEBATTENRÄUME", 26, mint)
text(draw, (65, 231), "Drei Brandmauern.\nEine offene Debatte.", 63, cream, True, 9)
text(draw, (68, 445), labels, 23, mint)
text(draw, (68, 534), url, 25, mint)
save(image, "vorschau.png")

image = Image.new("RGB", (1080, 1080), cream)
draw = ImageDraw.Draw(image)
draw.rectangle((0, 0, 1080, 470), fill=petrol)
trio(image, (868, 254), 335)
text(draw, (65, 60), "DENK AN DIE DREI IGEL!", 26, mint)
text(draw, (65, 150), "Drei Brandmauern.\nEine offene Debatte.", 57, cream, True)
for i, (label, _) in enumerate(data["host"]):
    y = 520 + i*139
    with Image.open(out / ("igel-pop-" + areas[i]["id"] + "_rund.png")) as original:
        badge = ImageOps.contain(original.convert("RGBA"), (102, 102))
    image.paste(badge, (64, y), badge)
    text(draw, (197,y), label, 44, petrol, True)
    text(draw, (197,y+56), areas[i]["claim"], 30, width=800)
text(draw, (64, 996), url, 25, petrol)
save(image, "info-karte.png")

image = Image.new("RGB", (1080, 1920), cream)
draw = ImageDraw.Draw(image)
draw.rectangle((0, 0, 1080, 490), fill=petrol)
text(draw, (65, 80), "HOST-KARTE", 38, mint)
text(draw, (65, 171), "Hart in der Sache.\nRespektvoll zum Menschen.", 57, cream, True)
hedgehogs(image, (524, 400), 94, 14)
for i, (label, copy) in enumerate(data["host"]):
    y = 575 + i*176
    text(draw, (68, y), label, 52, petrol, True)
    text(draw, (68, y+67), copy, 34, width=935)
draw.line((69, 1112, 1011, 1112), fill="#a9beb4", width=3)
for i, (label, copy) in enumerate(data["antworten"]):
    text(draw, (68, 1165 + i*69), label + " " + copy, 33, petrol, space=3, width=935)
text(draw, (68, 1745), "Hey, denk an die Igelz!", 39, petrol, True)
text(draw, (68, 1820), url, 31, petrol)
save(image, "host-karte-handy.png")

image = Image.new("RGB", (1080, 520), "#e7efe9")
draw = ImageDraw.Draw(image)
trio(image, (207, 253), 338)
text(draw, (403, 98), "Faire Debatte", 67, petrol, True)
text(draw, (403, 215), "Ich halte mich an die Charta", 38, petrol)
text(draw, (403, 278), "Hey, denk an die Igelz!", 27, petrol)
text(draw, (403, 332), labels, 23, petrol)
text(draw, (403, 402), url, 26, petrol)
save(image, "badge.png")
