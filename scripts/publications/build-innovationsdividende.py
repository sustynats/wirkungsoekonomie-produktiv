#!/usr/bin/env python3
"""Render the versioned innovation addenda from the project's approved inputs."""
import argparse
from collections import defaultdict
from html import escape, unescape
import json
from pathlib import Path
import re

DATA_DIR = Path('content/publications/innovationsdividende')
BOOK_ROUTE = '/referenz/aktualisierung/#innovationsdividende-2026-11-29'
CONCEPT_ROUTE = '/referenz/innovationsdividende/'
DOSSIER_ROUTE = '/blog/gesellschaftliche-innovationsdividende.html'
TITLE = 'Die gesellschaftliche Innovationsdividende'
SUBTITLE = 'Von Schumpeters Innovationsdynamik zum Wirkungswohlstand'
DESCRIPTION = ('Wie aus realisiertem Innovationsnutzen gesellschaftlicher Wohlstand entstehen kann. '
               'Mit Abgrenzung zur Automatisierungsdividende und Prüfung der tatsächlichen Wirkung.')


def read(path):
    return path.read_text(encoding='utf-8')


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8')


def json_file(path):
    return json.loads(read(path))


def page_path(route):
    path = route.strip('/')
    if route.endswith('/'):
        return Path(path) / 'index.html'
    return Path(path)


def href(url, text):
    return f'<a href="{escape(url, quote=True)}">{escape(text)}</a>'


def blocks(page, name):
    start, end = f'<!-- {name}:start -->', f'<!-- {name}:end -->'
    return re.sub(r'\n?' + re.escape(start) + r'[\s\S]*?' + re.escape(end) + r'\n?', '', page)


def marked(name, content):
    return f'\n<!-- {name}:start -->\n{content}\n<!-- {name}:end -->\n'


def insert_main(path, name, content):
    text = blocks(read(path), name)
    ends = list(re.finditer(r'</main\s*>', text, re.I))
    if len(ends) != 1:
        raise ValueError(f'Expected one main container in {path.as_posix()}')
    at = ends[0].start()
    write(path, text[:at] + marked(name, content) + text[at:])


def after_title(path, name, content):
    text = blocks(read(path), name)
    main = re.search(r'<main\b[^>]*>', text, re.I)
    title = re.search(r'</h1\s*>', text[main.end():], re.I) if main else None
    if not title:
        raise ValueError(f'Expected a main heading in {path.as_posix()}')
    at = main.end() + title.end()
    write(path, text[:at] + marked(name, content) + text[at:])


def chapter_bodies(site, chapters):
    by_route = defaultdict(list)
    for row in chapters:
        by_route[row['route']].append(row)
    chapter_routes = {
        int(match[1]): '/' + child.relative_to(site).as_posix() + '/'
        for child in (site / 'referenz').glob('kapitel-*')
        if child.is_dir() and (match := re.match(r'kapitel-(\d+)-', child.name))
        and (child / 'index.html').exists()
    }
    for route, additions in by_route.items():
        path = site / page_path(route)
        original = blocks(read(path), 'innovation-chapter-anchors')
        for row in additions:
            original = blocks(original, row['anchor'])
        text = original
        for parent in dict.fromkeys(row['afterHeading'] for row in additions):
            headings = list(re.finditer(r'<h([2-4])\b[^>]*>(.*?)</h\1>', text, re.I | re.S))
            same = [i for i, match in enumerate(headings)
                    if re.match(re.escape(parent) + r'\s', unescape(re.sub(r'<[^>]*>', '', match[2])).strip())]
            if len(same) != 1:
                raise ValueError(f'Unexpected parent section count for {path.name} {parent}')
            index = same[0]
            level = int(headings[index][1])
            next_heading = next((match for match in headings[index+1:] if int(match[1]) <= level), None)
            if next_heading is None:
                raise ValueError(f'Missing boundary for book section {parent}')
            html = []
            for row in (r for r in additions if r['afterHeading'] == parent):
                ref_items = [
                    '<li>' + (href(ref['url'], ref['label']) if ref.get('url') else escape(ref['label'])) + '</li>'
                    for ref in row['references']
                ]
                cross = ', '.join(href(chapter_routes[n], f'Kapitel {n}') for n in row['relatedChapters'])
                content = (f'<section class="term-section-card" aria-labelledby="{row["anchor"]}">'
                           f'<p class="section-eyebrow">Ergänzte Lesefassung · v2026.11.1 · 29.11.2026</p>'
                           f'<h{min(level+1,5)} id="{row["anchor"]}">{escape(row["heading"])}</h{min(level+1,5)}>'
                           + ''.join(f'<p>{escape(p)}</p>' for p in row['paragraphs'])
                           + '<h5>Quellen und Querverweise</h5><ul>' + ''.join(ref_items) + '</ul>'
                           + f'<p>{cross}. {href(CONCEPT_ROUTE, "Fachliche Abgrenzungsmatrix")}.</p></section>')
                html.append(marked(row['anchor'], content))
            at = next_heading.start()
            text = text[:at] + ''.join(html) + text[at:]
        navigation = re.search(r'(<div class="chapter-mini-map-list"[^>]*>)([\s\S]*?)(</div>)', text)
        if navigation:
            links = ''.join(href('#' + row['anchor'], row['heading']) for row in additions)
            at = navigation.start(3)
            at -= len(re.search(r"[ \t]*$", text[:at])[0])
            text = text[:at] + marked('innovation-chapter-anchors', links) + text[at:]
        write(path, text)


def shell(site, sample, canonical, title, description, body, *, journal):
    model = read(site / sample)
    first = re.search(r'<header class="site-header"[^>]*>.*?</header>', model, re.S)
    last = re.search(r'<footer class="footer"[^>]*>.*?</footer>', model, re.S)
    if not first or not last:
        raise ValueError('Navigation template missing from published source')
    depth = '../' * canonical.strip('/').count('/') if not canonical.endswith('/') else '../' * len(canonical.strip('/').split('/'))
    depth = depth or '../'
    def rooted(text):
        return re.sub(r'(href|src)="\.\./', r'\1="/', text)
    meta = [f'<title>{escape(title)} | Wirkungsökonomie</title>',
            f'<meta name="description" content="{escape(description,quote=True)}">',
            f'<meta name="search_title" content="{escape(title,quote=True)}">',
            f'<meta name="search_description" content="{escape(description,quote=True)}">',
            f'<meta name="search_section" content="{"Journal" if journal else "Referenz"}">',
            '<meta name="search_type" content="Wissenschaftliches Diskussionspapier">',
            '<meta name="search_tags" content="Innovationsdividende, Automatisierungsdividende, Schumpeter, Wirkungswohlstand">',
            f'<link rel="canonical" href="https://wirkungsoekonomie.de{canonical}">',
            f'<meta property="og:title" content="{escape(title,quote=True)}">',
            f'<meta property="og:description" content="{escape(description,quote=True)}">']
    if journal:
        meta += ['<meta property="og:type" content="article">',
                 '<meta name="author" content="Natalie Weber">',
                 '<meta property="article:published_time" content="2026-11-29">',
                 '<meta property="article:section" content="Wirtschaft &amp; Gesellschaft">',
                 '<meta property="article:tag" content="Innovationsdividende">',
                 '<meta property="article:tag" content="Automatisierungsdividende">',
                 '<meta property="article:tag" content="Schumpeter">']
    responsive_table = (
        '<style>.article-body .table-wrap{overflow-x:auto;margin:1.5rem 0}'
        '.article-body table{width:100%;border-collapse:collapse}'
        '.article-body th,.article-body td{padding:.65rem;border:1px solid var(--line,#d9d9d9);vertical-align:top}'
        '.article-body img{display:block;max-width:100%;height:auto}'
        '@media(max-width:600px){.article-body table{min-width:34rem}}</style>'
    ) if journal else ''
    return ('<!doctype html>\n<html lang="de">\n<head>\n<meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            + '\n'.join(meta) + f'\n<link rel="icon" href="{depth}assets/img/brand/favicon.svg" type="image/svg+xml">'
            f'<link rel="stylesheet" href="{depth}assets/css/style.css">\n{responsive_table}\n</head>\n<body>\n'
            + rooted(first[0]) + '\n' + body + '\n' + rooted(last[0])
            + f'\n<script src="{depth}assets/js/main.js"></script>\n</body>\n</html>\n')


def concept_page(site, additions, terms):
    details = []
    for t in terms:
        status = {
            'ARBEITSDEFINITION': 'Arbeitsdefinition',
            'BEAUFTRAGTE_THEORIEERWEITERUNG': 'Theoretische Weiterentwicklung',
            'BESTEHENDER_WOEK_MODELLBEGRIFF': 'Bestehender WÖk-Modellbegriff',
            'SUCHALIAS_EIGENDEFINITION_NICHT_BELEGT': 'Eigenständige Fachdefinition offen',
            'FUEHRENDER_BEGRIFFSLEITFADEN': 'Führender Begriffsleitfaden',
        }.get(t['fachstatus'], t['fachstatus'].lower().replace('_',' '))
        title = t['bezeichnung']
        details += [f'<dt>{escape(title)}</dt><dd>{escape(t["definition"])}'
                    f'<br><strong>Funktion</strong> {escape(t["rolle"])} · {escape(status)}'
                    f'<br>{escape(t["anwendung"])}</dd>']
    teaching = read(site / DATA_DIR / 'lehraddendum.inc')
    chapter_links = '\n'.join(
        f'<li>{href(row["route"]+"#"+row["anchor"],row["heading"])}</li>' for row in additions
    )
    body = (f'''<main class="section" data-pagefind-body><article class="article-shell">
<nav class="breadcrumb" aria-label="Pfadnavigation">{href('/bibliothek/','Bibliothek')} / {href('/referenz/','Buch')}</nav>
<p class="hero-kicker">Fachliche Ergänzung · v1.0 · 29.11.2026</p>
<h1>Innovationsdividende und gesellschaftliche Innovationsdividende</h1>
<p class="lead">{escape(DESCRIPTION)}</p>
<p>Das Begriffsaddendum ergänzt den führenden Leitfaden in seiner fachlich einschlägigen Fassung. Die theoretische Erweiterung führt keine neue Kennzahl, Steuer oder pauschale Innovationsabgabe ein. Bestehende Rückführungs- und Finanzierungsinstrumente gehören weiterhin zur WÖk-Architektur.</p>
<h2>Begriffe und Funktionen</h2>
<dl>{''.join(details)}</dl>
<h2>Nutzen einmal zählen</h2>
<p>Eine beobachtete Zeit- oder Kostenersparnis erhält eine gemeinsame Fallkennung. Verteilung, Fondsfluss, Auszahlung und Zustandsänderung werden jeweils ausgewiesen. Dasselbe Nutzenereignis kann an mehreren Stellen desselben Wirkpfads erscheinen. Eine Summe enthält es höchstens einmal. Geldflüsse und Zustandsänderungen werden getrennt geprüft.</p>
<h2>Quellen und aktualisierte Buchabschnitte</h2>
<p>Die Erweiterung folgt dem {href('/bibliothek/woek-begriffsleitfaden-fuehrend/','führenden Begriffsleitfaden')}, der {href('/verstehen/sdgs-sdgplus/#sdgplus','SDG+-Referenz v1.0')} und der {href('/referenz/','bestehenden Bucharchitektur')}. {href(DOSSIER_ROUTE,'Wissenschaftliches Dossier lesen')} · {href('/api/v1/innovationsdividende.json','Begriffs- und Abgrenzungsmatrix als JSON')}</p>
<ul>{chapter_links}</ul>
<section id="lehraddendum" aria-label="Lehraddendum">{teaching}</section>
</article></main>''')
    write(site / page_path(CONCEPT_ROUTE),
          shell(site, 'blog/lernfaehige-demokratie.html', CONCEPT_ROUTE,
                'Innovationsdividende und gesellschaftliche Innovationsdividende', DESCRIPTION, body, journal=False))


def render_journal(site):
    content = read(site / DATA_DIR / 'dossier.inc')
    body = f'''<main data-pagefind-body data-pdf-figures="embed">
<article class="hero"><div class="hero-copy">
<nav class="breadcrumb journal-breadcrumb" aria-label="Pfadnavigation">{href('/','Start')} / {href('/blog.html','Journal')}</nav>
<p class="hero-kicker">Wissenschaftliches Diskussionspapier · 29. November 2026</p>
<h1 class="hero-title">{TITLE}</h1><p class="hero-subtitle">{SUBTITLE}</p>
<p class="meta">Natalie Weber · Version 0.1 · Wissenschaftliche Diskussionsfassung</p>
<p class="journal-pdf-download-row no-print" data-search-exclude><a class="btn btn-secondary journal-pdf-download" data-journal-pdf-download href="../assets/pdf/journal/gesellschaftliche-innovationsdividende.pdf" download>Dossier als PDF</a></p>
</div></article>
<section class="article-page"><div class="article-body">
{content}
<p>{href(CONCEPT_ROUTE,"Fachliche Abgrenzungsmatrix und Buchergänzungen")}</p>
</div></section></main>'''
    write(site / page_path(DOSSIER_ROUTE), shell(site, 'blog/lernfaehige-demokratie.html', DOSSIER_ROUTE,
                                               TITLE, DESCRIPTION, body, journal=True))


def build(site, phase):
    base = site / DATA_DIR
    delta = json_file(base / 'buch-kapiteldelta.json')
    terms = json_file(base / 'begriffe.json')
    additions = delta['chapters']
    if phase in ('all','journal'):
        render_journal(site)
    if phase in ('all','reference'):
        chapter_bodies(site, additions)
        concept_page(site, additions, terms['begriffe'])
        write(site / 'api/v1/innovationsdividende.json', read(base / 'begriffe.json'))
        index = f'<section class="section section-soft" id="innovationsdividende-2026-11-29"><h2>Innovationsdividende und Wirkungswohlstand</h2><p>Ergänzte Lesefassung v2026.11.1 vom 29.11.2026. Kapitel 55 führt den neuen Begriffsrahmen aus. Das Addendum erschließt zehn aktualisierte Kapitel.</p><p>{href(CONCEPT_ROUTE, "Abgrenzungsmatrix und Kapitelergänzungen")} · {href(DOSSIER_ROUTE, "Wissenschaftliches Dossier")}</p></section>'
        insert_main(site / 'referenz/aktualisierung/index.html', 'innovation-book-v2026-11-1', index)
        for record in json_file(base / 'lesehinweise.json'):
            note = ('<aside class="meta-box" aria-label="Fachlicher Standhinweis">'
                    '<p><strong>Fachliche Ergänzung vom 29.11.2026.</strong> '
                    + escape(record['text']) + f' {href(record.get("link",CONCEPT_ROUTE), "Ergänzung lesen")}.</p></aside>')
            after_title(site / record['path'], 'innovation-reference-v1', note)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--site', type=Path, default=Path.cwd())
    parser.add_argument('--phase', choices=['all','journal','reference'], default='all')
    options = parser.parse_args()
    build(options.site, options.phase)
