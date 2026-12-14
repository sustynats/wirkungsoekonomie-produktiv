import fs from 'node:fs';
import {escapeHtml} from '../lib/explainer-components.mjs';

const file = 'index.html';
const claim = 'Wirkung lenkt Kapital.';
const subtitle = 'Eine neue Ordnung des Wohlstands.';
const intro = 'Die Wirkungsökonomie ist ein umfassendes Wirtschafts-, Gesellschafts- und Steuerungsmodell. Im Modell sollen sich Investitionen und andere Entscheidungen an ihren Folgen für Mensch, Planet und Demokratie orientieren. Vorab werden mögliche Folgen geprüft. Was sich tatsächlich verändert, zeigt sich nach der Umsetzung.';
const hero = `<p class="hero-kicker">Wirkungsökonomie</p><h1 class="hero-title">${escapeHtml(claim)}</h1><p class="hero-subtitle">${escapeHtml(subtitle)}</p><p>${escapeHtml(intro)}</p>`;
const historicalHero = /(<section class="hero home-journey-hero"[^>]*><div class="hero-copy">)<p class="hero-kicker">Was ist Wirkungsökonomie\?<\/p><h1 class="hero-title">[^<]*<\/h1><p class="hero-subtitle">[^<]*<\/p>/;

const original = fs.readFileSync(file, 'utf8');
// This website projection runs after the generator pinned to the dated PDF edition.
if (!historicalHero.test(original) && !original.includes(hero)) {
  throw new Error('The homepage generator did not produce the expected hero.');
}

const shareTitle = escapeHtml(`${claim} | Wirkungsökonomie`);
const updated = original
  .replace(historicalHero, (_, start) => start + hero)
  .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*(")/g, (_, start, end) => start + shareTitle + end)
  .replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (block, json) => {
    const data = JSON.parse(json);
    const organization = (data['@graph'] || [data]).find(item => item['@type'] === 'Organization');
    if (!organization || organization.slogan === claim) return block;
    organization.slogan = claim;
    return '<script type="application/ld+json">' + JSON.stringify(data, null, 2).replaceAll('<', '\\u003c') + '</script>';
  });

if (updated !== original) fs.writeFileSync(file, updated);
console.log('Aktueller Claim der Startseite geprüft.');
