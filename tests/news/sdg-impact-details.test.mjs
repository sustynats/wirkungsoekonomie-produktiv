import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadSdgImpactDetails, sdgImpactWithDetails } from '../../scripts/news/sdg/impact-details.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const edition = '6cc3322c1acf6dc1d4a70e2505abb7474ced745c8f16e1688e223d61def8adcc';
const item = {
  case_id: '4ca963cb2790331af2de423534499b2c99e7ef393b0c66caa6355bc6e4f37951',
  revision_id: '13c50924a85915bef70258c0861a8bc0ef8e6a62bc718bee18172fce11ca73b4',
  impact: Object.fromEntries(Object.entries({ human: 3, planet: 3, democracy: 2 }).map(([key, magnitude]) => [
    key, { direction: 'mixed', magnitude, label: '± gegenläufig', temporal_status: 'ex_ante', evidence_label: 'gering' },
  ])),
};

test('the reviewed HogarES details preserve compact ratings and distinguish empty observations', () => {
  const impact = sdgImpactWithDetails(item, edition, loadSdgImpactDetails(root));
  for (const [key, count] of Object.entries({ human: 3, planet: 2, democracy: 2 })) {
    const { paths, observations, ...compact } = impact[key];
    assert.deepEqual(compact, item.impact[key]);
    assert.equal(paths.length, count);
    assert.ok(paths.some(path => path.type === 'main_path' && path.direction === 'positive'));
    assert.ok(paths.some(path => path.type === 'counter_path' && path.direction === 'negative'));
    assert.deepEqual(observations, []);
  }
});

test('binding rejects reuse of a matching revision in another case or edition', () => {
  const index = loadSdgImpactDetails(root);
  assert.throws(() => sdgImpactWithDetails(item, 'a'.repeat(64), index), /SDG_IMPACT_DETAILS_BINDING_MISMATCH/);
  assert.throws(() => sdgImpactWithDetails({ ...item, case_id: 'b'.repeat(64) }, edition, index), /SDG_IMPACT_DETAILS_BINDING_MISMATCH/);
  assert.equal(sdgImpactWithDetails({ ...item, revision_id: 'c'.repeat(64) }, edition, index), item.impact);
});

test('older roots have no details and an invalid supplement cannot overwrite a rating', t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'sdg-impact-details-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  assert.equal(sdgImpactWithDetails(item, edition, loadSdgImpactDetails(fixture)), item.impact);
  fs.mkdirSync(path.join(fixture, 'content/news'), { recursive: true });
  const file = 'content/news/sdg-impact-details.json';
  const invalid = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  invalid.revisions[0].dimensions.human.magnitude = 5;
  fs.writeFileSync(path.join(fixture, file), JSON.stringify(invalid));
  assert.throws(() => loadSdgImpactDetails(fixture), /SDG_IMPACT_DETAILS_INVALID/);
  delete invalid.revisions[0].dimensions.human.magnitude;
  invalid.revisions[0].dimensions.human.observations.push({
    change: 'Testbeobachtung', direction: 'positive', magnitude: 3, observed_at: '2026-11-25',
    temporal_status: 'ex_ante', evidence_label: 'gering', attribution: 'open',
  });
  fs.writeFileSync(path.join(fixture, file), JSON.stringify(invalid));
  assert.throws(() => loadSdgImpactDetails(fixture), /SDG_IMPACT_DETAILS_INVALID/);
});
