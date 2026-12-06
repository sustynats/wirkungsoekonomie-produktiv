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
accents = ["#96c7e5", "#9adbc2", "#f3bf80"]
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


def mark(draw, center, size, strokes=accents):
    x, y = center
    for radius, color in zip((.48, .355, .23), strokes):
        r = size * radius
        draw.arc((x-r, y-r, x+r, y+r), start=46, end=329, fill=color, width=max(4, round(size * .024)))
    weight = max(4, round(size * .022))
    draw.line([(x-size*.16, y+size*.14), (x-size*.21, y+size*.24), (x-size*.05, y+size*.19)], fill=strokes[2], width=weight, joint="curve")
    draw.line([(x-size*.07,y),(x+size*.07,y)], fill=strokes[2], width=weight)


def hedgehogs(image, center, size, gap):
    x, y = center
    mask = Image.new("L", (size, size))
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    for i, area in enumerate(areas):
        with Image.open(out / area["image"]) as original:
            badge = ImageOps.fit(original.convert("RGB"), (size, size))
        image.paste(badge, (x + (i - 1) * (size + gap) - size // 2, y - size // 2), mask)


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
    story.extend(Paragraph("<b>" + escape(label) + "</b> " + escape(copy), body) for label, copy in entries)
    story.extend([Spacer(1, 4 if compact else 12), Paragraph(escape(closing), body), Paragraph('<link href="https://' + url + '/">' + url + "</link>", note)])
    doc.build(story)


host_copy = data["host"] + data["antworten"]
closing = "Welche Lösung könnte bei eurem Thema helfen?"
claim = "Hart in der Sache. Respektvoll zum Menschen."
pdf("host-karte-a4.pdf", A4, claim, "HOST-KARTE · DEMOKRATISCHE DEBATTENRÄUME", host_copy, closing)
pdf("host-karte-kompakt.pdf", A6, claim, "HOST-KARTE", host_copy, closing)
pdf("moderator-karte.pdf", A4, "Für das Moderationsteam", "MODERATOR-KARTE", data["moderation"], "Wende dieselben Regeln auf Gäste, Hosts, das Moderationsteam und die eigene Community an.")
pdf("beispiel-agenda.pdf", A4, "Ein Live in 30 Minuten", "BEISPIEL-AGENDA", data["agenda"], "Passe die Zeiten an dein Live an.")

image = Image.new("RGB", (1200, 630), petrol)
draw = ImageDraw.Draw(image)
hedgehogs(image, (904, 315), 139, 17)
text(draw, (66, 94), "BÜNDNIS FÜR DEMOKRATISCHE\nDEBATTENRÄUME", 26, mint)
text(draw, (65, 231), "Drei Brandmauern.\nEine offene Debatte.", 63, cream, True, 9)
text(draw, (68, 445), labels, 23, mint)
text(draw, (68, 534), url, 25, mint)
save(image, "vorschau.png")

image = Image.new("RGB", (1080, 1080), cream)
draw = ImageDraw.Draw(image)
draw.rectangle((0, 0, 1080, 470), fill=petrol)
hedgehogs(image, (875, 254), 100, 12)
text(draw, (65, 60), "DENK AN DIE DREI IGEL!", 26, mint)
text(draw, (65, 150), "Drei Brandmauern.\nEine offene Debatte.", 57, cream, True)
for i, (label, _) in enumerate(data["host"]):
    y = 520 + i*139
    draw.rounded_rectangle((64, y+7, 85, y+65), 8, fill=accents[i])
    text(draw, (112,y), label, 44, petrol, True)
    text(draw, (112,y+56), areas[i]["claim"], 30, width=900)
text(draw, (64, 996), url, 25, petrol)
save(image, "info-karte.png")

image = Image.new("RGB", (1080, 1920), petrol)
draw = ImageDraw.Draw(image)
text(draw, (92, 175), "BÜNDNIS FÜR DEMOKRATISCHE\nDEBATTENRÄUME", 38, mint)
hedgehogs(image, (540, 770), 274, 24)
text(draw, (91, 1235), "Drei Brandmauern.\nEine offene Debatte.", 81, cream, True)
text(draw, (94, 1510), labels, 35, cream)
text(draw, (94, 1630), url, 38, mint)
save(image, "story-teaser.png")

image = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((48, 132, 1032, 315), 28, fill=petrol)
text(draw, (80, 155), "Drei Brandmauern. Eine offene Debatte.", 42, cream, True)
text(draw, (80, 233), labels, 30, mint)
hedgehogs(image, (925, 251), 48, 6)
draw.rounded_rectangle((48, 1560, 1032, 1740), 28, fill=petrol)
text(draw, (80, 1581), "Hart in der Sache. Respektvoll zum Menschen.", 38, cream)
text(draw, (80, 1661), url, 33, mint)
save(image, "live-overlay.png")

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
text(draw, (68, 1745), "Was könnte bei diesem Problem helfen?", 35, petrol, True)
text(draw, (68, 1820), url, 31, petrol)
save(image, "host-karte-handy.png")

image = Image.new("RGB", (1080, 520), "#e7efe9")
draw = ImageDraw.Draw(image)
mark(draw, (210, 253), 288, ["#286882","#226b61","#8f511a"])
text(draw, (403, 98), "Faire Debatte", 67, petrol, True)
text(draw, (403, 235), "Ich halte mich an die Charta", 38, petrol)
text(draw, (403, 308), labels, 23, petrol)
text(draw, (403, 386), url, 26, petrol)
save(image, "badge.png")
