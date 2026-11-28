import fs from 'node:fs';
import path from 'node:path';
import { DIRECTIONS, EVIDENCE, IMPACT_KEYS, MAGNITUDE } from '../impact-assessment.mjs';
import { SDG_HASH } from './release-catalog.mjs';

const detailsPath = 'content/news/sdg-impact-details.json';
const pathTypes = ['main_path', 'counter_path', 'side_effect', 'side_risk'];
const pathFields = ['type', 'label', 'direction', 'magnitude', 'mechanism', 'condition', 'temporal_status', 'evidence_label'];
const observationFields = ['change', 'direction', 'magnitude', 'observed_at', 'temporal_status', 'evidence_label', 'attribution'];

function hasFields(record, fields) {
  return record !== null && typeof record === 'object' && !Array.isArray(record)
    && Object.keys(record).length === fields.length && fields.every(key => Object.hasOwn(record, key));
}

function displayText(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 1200;
}

function validRating(record) {
  return DIRECTIONS.includes(record.direction) && Number.isInteger(record.magnitude)
    && record.magnitude >= 0 && record.magnitude < MAGNITUDE.length
    && Object.values(EVIDENCE).includes(record.evidence_label);
}

function validPath(record) {
  return hasFields(record, pathFields) && validRating(record)
    && pathTypes.includes(record.type) && ['ex_ante', 'ongoing'].includes(record.temporal_status)
    && displayText(record.label) && displayText(record.mechanism) && displayText(record.condition);
}

function validObservation(record) {
  return hasFields(record, observationFields) && validRating(record)
    && ['ongoing', 'ex_post'].includes(record.temporal_status)
    && ['open', 'established'].includes(record.attribution)
    && record.evidence_label !== EVIDENCE.not_assessable
    && displayText(record.change) && displayText(record.observed_at);
}

function validDimension(record) {
  return hasFields(record, ['paths', 'observations'])
    && Array.isArray(record.paths) && record.paths.length > 0 && record.paths.every(validPath)
    && Array.isArray(record.observations) && record.observations.every(validObservation);
}

// Edition packages remain immutable. The optional public detail only applies
// to the exact reviewed case revision in the package that first carried it.
export function loadSdgImpactDetails(root) {
  let bytes;
  try {
    bytes = fs.readFileSync(path.join(root, detailsPath), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }
  const catalog = JSON.parse(bytes);
  const index = new Map();
  if (!hasFields(catalog, ['schema_version', 'revisions']) || catalog.schema_version !== 1
    || !Array.isArray(catalog.revisions)) throw Error('SDG_IMPACT_DETAILS_INVALID');
  for (const entry of catalog.revisions) {
    if (!hasFields(entry, ['edition_sha256', 'case_id', 'revision_id', 'dimensions'])
      || ![entry.edition_sha256, entry.case_id, entry.revision_id].every(id => typeof id === 'string' && SDG_HASH.test(id))
      || index.has(entry.revision_id) || !hasFields(entry.dimensions, IMPACT_KEYS)
      || !Object.values(entry.dimensions).every(validDimension)) throw Error('SDG_IMPACT_DETAILS_INVALID');
    index.set(entry.revision_id, entry);
  }
  return index;
}

export function sdgImpactWithDetails(item, editionHash, index) {
  const entry = index?.get(item.revision_id);
  if (!entry) return item.impact;
  if (entry.edition_sha256 !== editionHash || entry.case_id !== item.case_id
    || !hasFields(item.impact, IMPACT_KEYS)) throw Error('SDG_IMPACT_DETAILS_BINDING_MISMATCH');
  return Object.fromEntries(IMPACT_KEYS.map(key => [key, { ...item.impact[key], ...entry.dimensions[key] }]));
}
