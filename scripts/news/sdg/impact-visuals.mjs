import { IMPACT_KEYS, MAGNITUDE } from '../impact-assessment.mjs';
import { DIMENSIONS } from '../visuals.mjs';

const phaseLabels = {
  ex_ante: 'Vorausschau',
  ongoing: 'Laufende Prüfung',
  ex_post: 'Rückblick',
};
const directionLabels = {
  positive: '+ Potenzial',
  negative: '− Risiko',
  mixed: '± gegenläufig',
  neutral: 'Neutral',
  open: 'Richtung offen',
};
const pathTypes = {
  main_path: 'Hauptpfad',
  counter_path: 'Gegenpfad',
  side_risk: 'Nebenrisiko',
  side_effect: 'Nebenwirkung',
};

const text = value => typeof value === 'string' ? value.trim() : '';
const magnitude = value => Number.isInteger(value) && value >= 0 && value < MAGNITUDE.length ? value : null;
const phase = value => Object.hasOwn(phaseLabels, value) ? phaseLabels[value] : 'Zeitstatus offen';
const direction = value => Object.hasOwn(directionLabels, value) ? value : 'open';

function renderScale(value) {
  const level = magnitude(value);
  const bars = Array.from({ length: 5 }, (_, index) => index < level ? '<i class="is-filled"></i>' : '<i></i>').join('');
  const score = level === null ? '<span>Tragweite offen</span>' : `<span class="sdg-impact__score"><span class="sr-only">Tragweite </span>${level}<span aria-hidden="true">/5</span><span class="sr-only"> von 5</span></span>`;
  return `<div class="sdg-impact__reading">${score}<span class="sdg-impact__bars${level === null ? ' sdg-impact__bars--unknown' : ''}" aria-hidden="true">${bars}</span></div>`;
}

function renderPath(path, esc) {
  if (!text(path?.label) || !text(path.mechanism)) return '';
  const sign = direction(path.direction);
  const level = magnitude(path.magnitude);
  const kind = Object.hasOwn(pathTypes, path.type) ? pathTypes[path.type] : 'Wirkpfad';
  const meta = [phase(path.temporal_status)];
  if (level !== null) meta.push(`Tragweite ${level}/5`);
  if (text(path.evidence_label)) meta.push(`Evidenz ${text(path.evidence_label)}`);
  return `<li class="sdg-impact__path" data-direction="${sign}">
    <p class="sdg-impact__path-kind">${esc(kind)} · ${esc(directionLabels[sign])}</p>
    <strong>${esc(path.label)}</strong>
    <p>${esc(path.mechanism)}</p>
    ${text(path.condition) ? `<p><strong>Bedingung:</strong> ${esc(path.condition)}</p>` : ''}
    <p class="sdg-impact__path-meta">${esc(meta.join(' · '))}</p>
  </li>`;
}

export function renderSdgImpact(impact, { detail = false, esc }) {
  const panels = IMPACT_KEYS.map(key => {
    const part = impact?.[key] ?? {};
    const sign = direction(part.direction);
    const level = magnitude(part.magnitude);
    const paths = detail && Array.isArray(part.paths) ? part.paths.map(path => renderPath(path, esc)).join('') : '';
    const evidence = detail && text(part.evidence_label) ? `<p class="sdg-impact__evidence">Evidenz ${esc(part.evidence_label)}</p>` : '';
    return `<div class="sdg-impact__dimension sdg-impact__dimension--${key}${paths ? ' sdg-impact__dimension--expanded' : ''}" role="listitem" data-direction="${sign}">
      <div class="sdg-impact__summary">
        <strong class="sdg-impact__dimension-name">${DIMENSIONS[key].label}</strong>
        <p class="sdg-impact__phase">${phase(part.temporal_status)}</p>
        ${renderScale(level)}
        <p class="sdg-impact__direction">${esc(text(part.label) || directionLabels[sign])}</p>
        ${detail && level !== null ? `<p class="sdg-impact__magnitude">Tragweite ${esc(MAGNITUDE[level])}</p>` : ''}
        ${evidence}
      </div>
      ${paths ? `<div class="sdg-impact__analysis"><ul class="sdg-impact__paths">${paths}</ul></div>` : ''}
    </div>`;
  }).join('');
  return `<div class="sdg-impact${detail ? ' sdg-impact--detail' : ''}" role="list" aria-label="Mensch, Planet und Demokratie">${panels}</div>`;
}
