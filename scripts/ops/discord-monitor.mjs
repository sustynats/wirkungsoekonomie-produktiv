import { readRepositoryJson } from '../news/newsroom-store.mjs';
import {guardGitHubContentUpdate} from '../news/check-api-storage.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildCaseFiles } from '../news/case-files.mjs';
import { reportOperationallyHealthy, sourceCoverageDegraded } from '../news/check-run-health.mjs';
import { summarizeSourceFunnel } from '../news/source-funnel.mjs';
import { operatingCostSummary, isImmediateNewsCostRun, usageCostStartedAt } from '../news/operating-cost.mjs';
import { bridgeSession } from '../news/bridge/remote.mjs';
import { OPS_STATUS_KEY, operationalStatus } from './betriebsstatus.mjs';
import { PARKED_KEY, EXHAUSTED_ORDERS_KEY } from '../news/bridge/observation-keys.mjs';
import { feedDate } from '../news/feed-order.mjs';
import { berlinInstant, LAGEN, lageId } from '../news/lage.mjs';
import { loadSdgTickerPresentation, SDG_HASH } from '../news/sdg/release-catalog.mjs';
import { observeLiveNews, workflowChecks, planRecovery, recoverDelivery, RECOVERY_WORKFLOWS } from './news-recovery.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MINUTE = 60_000;
export const STATE_BRANCH = 'codex/ops-monitor-state';
export async function guardMonitorStateWrite({api,state,statePath = 'monitor-state.json'}) {
  const content = Buffer.from(`${JSON.stringify(state,null,2)}\n`);
  await guardGitHubContentUpdate({file:statePath,content,readRepository:()=>api('')});
  return content;
}
export async function writeMonitorState({api,state,sha,statePath = 'monitor-state.json'}) {
  const content = await guardMonitorStateWrite({api,state,statePath});
  const result = await api(`contents/${statePath}`, {method:'PUT',body:JSON.stringify({
    branch:STATE_BRANCH,message:'Persist operations monitor delivery state',
    content:content.toString('base64'),...(sha ? {sha} : {}),
  })});
  if (!/^[a-f0-9]{40,64}$/.test(result?.content?.sha || '')) throw Error('MONITOR_STATE_WRITE_ACK_INVALID');
  return result.content.sha;
}
export function monitorErrorCode(error) {
  const code = String(error?.message || '').split(':',1)[0];
  return /^(?:MONITOR|GIT_STORAGE)_[A-Z0-9_]+$/.test(code) ? code : 'MONITOR_EXECUTION_FAILED';
}

export const TARGETS = [
  { id: 'main', name: 'Hauptseite', url: 'https://wirkungsoekonomie.de/', marker: /Wirkungsökonomie/i },
  { id: 'news', name: 'Wirkungsticker', url: 'https://wirkungsoekonomie.de/wirkungsticker/', marker: /Wirkungsticker/i },
  { id: 'rss', name: 'Ticker-RSS', url: 'https://wirkungsoekonomie.de/wirkungsticker/feed.xml', marker: /<rss[\s>]/ },
  { id: 'academy', name: 'Akademie', url: 'https://akademie.wirkungsoekonomie.de/', marker: /Akademie/i },
  { id: 'parliament', name: 'Parlament', url: 'https://parlament.wirkungsoekonomie.de/', marker: /Parlament/i },
  { id: 'institute', name: 'Institut', url: 'https://institut.wirkungsoekonomie.de/', marker: /Institut/i },
  { id: 'api', name: 'Oracle-API', url: 'https://130.162.217.58.sslip.io/healthz', json: body => body.ok === true },
  { id: 'push', name: 'Push-Konfiguration', url: 'https://130.162.217.58.sslip.io/api/news-push/config', json: body => body.ok === true && body.enabled === true },
];

export function berlinParts(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}
const age = (value, now) => value && Number.isFinite(Date.parse(value)) ? (Date.parse(now) - Date.parse(value)) / MINUTE : Infinity;
const uniqueRuns = usage => [...new Map((usage?.runs || []).map(run => [run.run_id, run])).values()];
const money = value => Number.isFinite(value) ? value.toFixed(2) : 'nicht verfügbar';
const merged = story => story.retirement?.reason_code === 'MERGED_INTO_LIVING_FILE';

// The authenticated bridge still requires lane ownership for observations.
// Reading without it used to fail and then turn an unknown queue into zero
// parked/exhausted orders. Keep this short and never hold the lane over probes,
// Discord delivery or GitHub calls. No expiry/lock stealing is involved.
async function withMonitorLane(session, now, env, suffix, action, wait) {
  const acquire = () => session.store.acquire(now, 'import', {
    manualRunId: `${env.GITHUB_RUN_ID}:${env.GITHUB_RUN_ATTEMPT || '1'}${suffix}`,
  });
  try {
    await acquire();
  } catch (error) {
    // These rejections precede acquisition. The remote already retries busy
    // calls, so allow one additional attempt at this boundary.
    if (!['BRIDGE_RUN_LOCKED', 'BRIDGE_OPERATION_BUSY'].includes(error?.message)) throw error;
    await wait(2000);
    await acquire();
  }
  let succeeded = false;
  try { const result = await action(); succeeded = true; return result; }
  finally { await session.store.release(succeeded); }
}

export async function readEditorialMonitorStatus({ session, now, env = process.env, wait = sleep }) {
  try {
    return await withMonitorLane(session, now, env, '7', async () => {
      const exhausted = await session.store.observation(EXHAUSTED_ORDERS_KEY);
      const delivery = await session.store.observation(PARKED_KEY);
      return { available: true, exhaustedOrders: exhausted?.orders || [], parked: delivery?.parked || [],
        awaitingReceipt: Number(delivery?.awaiting) || 0, awaitingSince: delivery?.awaiting_since || null };
    }, wait);
  } catch (error) {
    const code = /^[A-Z_0-9:.-]+$/.test(error?.message || '') ? error.message : 'EDITORIAL_STATUS_UNAVAILABLE';
    return { available: false, error: code };
  }
}

export async function writeEditorialMonitorStatus({ session, now, status, env = process.env, wait = sleep }) {
  return withMonitorLane(session, now, env, '8', () => session.store.observe(OPS_STATUS_KEY, status), wait);
}

export function publicationFlow(usage, report, now) {
  // Background enrichments and deep dives cannot prove that the immediate
  // news queue is progressing. Ordinary news updates/rejections still can.
  const rows = uniqueRuns(usage).filter(run => isImmediateNewsCostRun(run)
    && !String(run.run_id).startsWith('media-backfill-') && age(run.started_at, now) >= 0
    && age(run.started_at, now) <= 180 && age(run.completed_at, now) >= 0
    && Number.isFinite(Date.parse(run.completed_at))).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  const observedMinutes = rows.length ? (Date.parse(rows.at(-1).completed_at) - Date.parse(rows[0].started_at)) / MINUTE : 0;
  const actions = rows.reduce((sum, run) => sum + Number(run.counts?.published_stories || 0) + Number(run.counts?.updated_stories || 0), 0);
  // Closing a queued candidate with a valid rejection/merge is progress too.
  // Older reports have no per-ID completion count; a shrinking queue is evidence.
  const completions = rows.reduce((sum, run) => sum + Math.max(Number(run.counts?.queue_completed || 0),
    Math.max(0, Number(run.queue?.before || 0) - Number(run.queue?.after ?? run.queue?.before ?? 0))), 0);
  const capacity = Number(report?.queue?.capacity || 0);
  const oldest = Number(report?.queue?.oldest_minutes || 0);
  const stalled = rows.length >= 3 && observedMinutes >= 120 && capacity > 0 && oldest >= 120
    && actions === 0 && completions === 0;
  return { stalled, observed_runs: rows.length, observed_minutes: observedMinutes, publication_actions: actions, queue_completed: completions, capacity };
}

export function summarizeNews({ report, usage, stories, liveFeed, publicDelivery, sdg }, now) {
  const today = berlinParts(now).date;
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const rows = uniqueRuns(usage);
  const period = prefix => rows.filter(r => Number.isFinite(Date.parse(usageCostStartedAt(r))) && berlinParts(usageCostStartedAt(r)).date.startsWith(prefix));
  const costs = list => list.reduce((sum, r) => sum + (Number.isFinite(r.ai?.estimated_cost_usd) ? r.ai.estimated_cost_usd : 0), 0);
  const published = (date) => stories.filter(s => s.published_at && berlinParts(s.published_at).date === date).length;
  const todayRuns = period(today);
  const newsTodayRuns = todayRuns.filter(isImmediateNewsCostRun);
  const monthRuns = period(today.slice(0, 7));
  const fx = report?.budget_policy?.fx;
  const fxValid = Number.isFinite(fx?.rate_usd_per_eur) && fx.rate_usd_per_eur > 0 && age(fx.rate_date, now) >= 0 && age(fx.rate_date, now) <= 7 * 1440;
  // Display the worker's actual authorization, not a second budget policy.
  // A report from a previous UTC billing month cannot extend an exception.
  const sameBudgetMonth = Number.isFinite(Date.parse(report?.completed_at))
    && age(report.completed_at, now) >= 0
    && new Date(report.completed_at).toISOString().slice(0, 7) === new Date(now).toISOString().slice(0, 7);
  const authorizedBudgetEur = sameBudgetMonth && Number.isFinite(report?.budget_policy?.authorized_eur)
    && report.budget_policy.authorized_eur >= 0 ? report.budget_policy.authorized_eur : null;
  const underlyingActive = stories.filter(s => s.published && s.listed !== false && !merged(s));
  const caseState = buildCaseFiles(underlyingActive);
  // The public feeds intentionally expose only the current representative of
  // a multi-story case. Older members remain public on their detail URLs and
  // in the case timeline, so they are not publication failures.
  const active = underlyingActive.filter(story => {
    const caseFile = caseState.caseByStory.get(story.story_id);
    return !caseFile || caseFile.representative_id === story.story_id;
  });
  let pendingPublication = 0;
  // Only legacy publishing mode expects these stories in the feed. The SDG
  // feed lists editions, while historical stories remain at their own URLs.
  if (!sdg || sdg.status === 'legacy') {
    const items = Array.isArray(liveFeed?.items) ? liveFeed.items : [];
    const live = new Map(items.map(item => [item.url, item.date_modified || item.date_published]));
    pendingPublication = active.filter(s => {
      const modified = s.last_updated || s.published_at;
      if (age(modified, now) < 45) return false;
      const url = `https://wirkungsoekonomie.de/wirkungsticker/${s.slug}/`;
      // The public feed keeps the source/event date, even after an MPD correction.
      return !live.has(url) || Date.parse(live.get(url)) < Date.parse(feedDate(s));
    }).length;
  }
  const updatesToday = todayRuns.reduce((n, r) => n + Number(r.counts?.updated_stories || 0), 0);
  const newToday = published(today);
  const usdToday = costs(todayRuns);
  const newsActionsToday = newToday + newsTodayRuns.reduce((n, r) => n + Number(r.counts?.updated_stories || 0), 0);
  const pendingTotal = stories.filter(s => !merged(s) && (s.pending_update || (!s.published && s.listed !== false))).length;
  const legacyHolds = report?.quality_holds || [];
  const legacyCapacity = legacyHolds.filter(hold => /BUDGET|LIMIT|DISABLED|RUN_TIME/.test(hold.reason || '')).length;
  const legacyTechnical = (report?.input_holds?.length || 0) + legacyHolds.filter(hold => /PROVIDER_UNAVAILABLE|OUTPUT_INVALID/.test(hold.reason || '')).length;
  const legacyEditorial = legacyHolds.length - legacyCapacity - legacyHolds.filter(hold => /PROVIDER_UNAVAILABLE|OUTPUT_INVALID/.test(hold.reason || '')).length + (report?.source_integrity_holds?.length || 0);
  const queue = report?.queue ? { ...report.queue, total: report.queue.total ?? report.queue.after ?? pendingTotal } : {
    status: legacyTechnical ? 'draining' : pendingTotal ? 'draining' : legacyEditorial ? 'editorial_holds' : 'clear',
    total: pendingTotal,
    capacity: legacyCapacity + Math.max(0, pendingTotal - legacyCapacity - legacyTechnical - legacyEditorial),
    technical: legacyTechnical,
    editorial: legacyEditorial,
    oldest_minutes: null,
    oldest_technical_minutes: null,
  };
  // Older reports called every retryable queue "draining", even when the
  // authenticated service had refused all further budget reservations.
  if ((report?.budget_blocked || report?.budget_stage >= 3)
    && Number(queue.capacity || 0) + Number(queue.technical || 0) > 0) {
    queue.status = 'budget_blocked';
    queue.budget_blocked = true;
  }
  const dailySourceFunnel = summarizeSourceFunnel(newsTodayRuns.flatMap(run => run.source_funnel || []));
  const latestSourceFunnel = summarizeSourceFunnel(report?.source_funnel || []);
  const dailyPipeline = newsTodayRuns.reduce((total, run) => {
    const counts = run.counts || {};
    total.feedItems += Number(counts.feed_entries_fetched || 0);
    total.changedItems += Number(counts.feed_entries_new || 0) + Number(counts.feed_entries_updated || 0) + Number(counts.feed_entries_backfilled || 0);
    total.candidates += Number(counts.story_clusters || 0);
    if (Number.isFinite(counts.eligible_stories)) {
      total.eligibleKnown = true;
      total.eligible += Number(counts.eligible_stories);
    }
    total.aiSelected += Number(counts.ai_stories || 0);
    total.localRejections += Number(counts.locally_rejected || 0);
    total.publicationActions += Number(counts.published_stories || 0) + Number(counts.updated_stories || 0);
    return total;
  }, { feedItems: 0, changedItems: 0, candidates: 0, eligible: 0, eligibleKnown: false, aiSelected: 0, localRejections: 0, publicationActions: 0 });
  return {
    today, yesterday, active: active.length, underlyingActive: underlyingActive.length,
    caseCount: caseState.cases.length, live: liveFeed?.items?.length ?? null,
    newToday, newYesterday: published(yesterday), updatesToday, newsActionsToday,
    usdToday, usdYesterday: costs(period(yesterday)), usdMonth: costs(monthRuns),
    usdPerNewsAction: newsActionsToday ? costs(newsTodayRuns) / newsActionsToday : null,
    authorizedBudgetEur,
    eurMonthWithTaxReserve: fxValid ? costs(monthRuns) / fx.rate_usd_per_eur * 1.19 : null,
    missingCostRuns: monthRuns.filter(r => Number(r.counts?.ai_requests ?? r.counts?.ai_stories ?? 0) > 0 && !Number.isFinite(r.ai?.estimated_cost_usd)).length,
    runCompleted: report?.completed_at || null, runAgeMinutes: age(report?.completed_at, now),
    pendingCount: stories.filter(s => !merged(s) && (s.pending_update || (!s.published && s.listed !== false))).length,
    pendingPublication,
    sourceFailures: Number(report?.source_failures || 0),
    activeSources: (report?.source_health || []).filter(s => s.status === 'active').length,
    queue,
    publicationFlow: publicationFlow(usage, report, now),
    operatingCosts: operatingCostSummary(usage, report?.cost_monitoring?.started_at, fx, now),
    dailyPipeline,
    dailySourceFunnel,
    latestSourceFunnel,
    coverageAudit: report?.event_coverage || null,
    publicDelivery: publicDelivery || null,
  };
}

export function aiFailureReason(report = {}) {
  const error = String(report.ai_error || '');
  const http = /^AI_PROVIDER_ERROR:(\d{3})(?:\b|$)/.exec(error);
  let reason = error === 'AI_BUDGET_EXHAUSTED'
    ? 'Die freigegebene KI-Budgetgrenze ist erreicht. Keine weitere Anbieteranfrage; Nachrichten bleiben vorgemerkt. Kein Anbieterausfall.'
    : error === 'AI_INPUT_TOO_LARGE'
    ? 'Eine Akte überschreitet das lokale KI-Eingabelimit; dafür wurde keine KI-Anfrage gesendet. Dies belegt keinen Anbieterausfall.'
    : http
      ? `Die KI-Schnittstelle antwortete mit HTTP ${http[1]}; die Ursache ist noch nicht bestimmt.`
      : 'Die KI-Verarbeitung meldet einen Fehler; ein Anbieterausfall ist damit nicht nachgewiesen.';
  if (Number.isFinite(Date.parse(report.completed_at))) reason += ` Laufbericht: ${new Date(report.completed_at).toISOString()}.`;
  return reason;
}

// Sind alle heute faelligen Lagen kanonisch vorhanden? OHNE Import aus scripts/news: der
// Monitor laeuft mit einer engen Sparse-Liste, und lage.mjs wuerde lib.mjs mit
// ihrem ganzen Abhaengigkeitsbaum nachziehen (dieselbe Falle wie am 16.09. mit
// personal-publication.mjs). Eine juengere Ausgabe ersetzt keine fehlende ID.
// Der Bestand belegt weder ein erfolgreiches Deployment noch oeffentliche Lieferung.
//
// Der Lage-Schritt im Ticker-Lauf bricht den Lauf absichtlich nicht ab, damit
// eine bereits bezahlte Analyse nie verloren geht. Stumm darf sein Ausfall
// deshalb nicht bleiben.
export function lageCheck({ lagen, now } = {}) {
  const check = { id: 'lage', name: 'Kanonischer Lagenbestand', immediate: false, public_delivery: 'not_checked' };
  const unknown = () => ({ ...check, ok: false, status: 'invalid',
    reason: 'Die Lagen-Datei oder ihre Zeitbindung ist nicht lesbar oder ungültig; der kanonische Bestand ist nicht verlässlich prüfbar. Öffentliche Auslieferung ungeprüft.' });
  const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
  const readTimestamp = (value) => {
    const match = typeof value === 'string' && timestamp.exec(value);
    if (!match) return NaN;
    // Date.parse normalizes e.g. 30 February; that is not valid evidence.
    const day = Date.parse(`${match[1]}T00:00:00Z`);
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== match[1]) return NaN;
    return Date.parse(value);
  };
  const nowMs = readTimestamp(now);
  if (!Number.isFinite(nowMs) || !Array.isArray(lagen)) return unknown();
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
    minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const parts = (ms) => Object.fromEntries(formatter.formatToParts(new Date(ms)).map(({ type, value }) => [type, value]));
  const dateOf = (value) => `${value.year}-${value.month}-${value.day}`;
  const current = parts(nowMs), date = dateOf(current);
  const slots = [['morgenlage', 6], ['mittagslage', 12], ['abendlage', 18]];
  const ids = new Set();
  for (const lage of lagen) {
    const hour = slots.find(([slot]) => slot === lage?.slot)?.[1];
    if (!lage || !hour || typeof lage.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lage.date)
      || lage.lage_id !== `${lage.date}-${lage.slot}` || ids.has(lage.lage_id)) return unknown();
    const stand = readTimestamp(lage.stand);
    if (!Number.isFinite(stand) || stand > nowMs || stand % 1000 !== 0) return unknown();
    const local = parts(stand);
    if (dateOf(local) !== lage.date || Number(local.hour) !== hour
      || local.minute !== '00' || local.second !== '00') return unknown();
    ids.add(lage.lage_id);
  }
  const due_ids = slots.filter(([, hour]) => Number(current.hour) >= hour).map(([slot]) => `${date}-${slot}`);
  const missing_ids = due_ids.filter(id => !ids.has(id));
  return { ...check, ok: missing_ids.length === 0, status: !due_ids.length ? 'not_due' : missing_ids.length ? 'missing' : 'complete',
    date, due_ids, missing_ids,
    reason: !due_ids.length ? 'Vor 06:00 Berliner Zeit ist keine neue Lage fällig. Öffentliche Auslieferung ungeprüft.'
      : missing_ids.length ? `Im kanonischen Bestand fehlen fällige Ausgaben: ${missing_ids.join(', ')}. Öffentliche Auslieferung ungeprüft.`
        : 'Alle heute fälligen Ausgaben sind im kanonischen Bestand vorhanden. Öffentliche Auslieferung ungeprüft.' };
}

const awaitingSince = (data) => Number.isFinite(Date.parse(data?.awaitingSince || '')) ? data.awaitingSince : null;

const legacyTickerChecks = new Set([
  'run', 'provider', 'queue', 'publication-flow', 'sources', 'editorial-coverage',
  'budget', 'lage', 'bridge-publication-flow',
]);
const sdgMonitorChecks = [
  { id: 'sdg-catalog', name: 'SDG-Ausgabenkatalog', immediate: false },
  { id: 'sdg-schedule', name: 'Fällige SDG-Ausgaben', immediate: false },
  { id: 'sdg-delivery', name: 'Öffentliche SDG-Auslieferung', immediate: false },
];
// Operational alert grace, separate from the 06/12/18 publication schedule.
// The importer wakes every 15 min, has a 40 min limit, and Pages runs afterward.
const SDG_CATALOG_GRACE = 45;
const SDG_DELIVERY_GRACE = 65;

export function readSdgMonitorSchedule(root, now) {
  try {
    const catalog = loadSdgTickerPresentation(root);
    if (!catalog) return { status: 'legacy' };
    const { anchor } = JSON.parse(fs.readFileSync(path.join(root, 'data/news/sdg/ticker-mode.json'), 'utf8'));
    const opening = catalog.releases.find(entry => entry.edition_id === anchor.edition_id && entry.sha256 === anchor.sha256);
    if (!opening) return { status: 'invalid' };
    const releases = new Map(catalog.releases.map(entry => [entry.edition_id, entry.sha256]));
    const first = opening.manifest.scheduled_at;
    const lastDate = berlinParts(now).date;
    const due = [];
    for (const day = new Date(first.slice(0, 10) + 'T12:00:00Z');
      day.toISOString().slice(0, 10) <= lastDate; day.setUTCDate(day.getUTCDate() + 1)) {
      const date = day.toISOString().slice(0, 10);
      for (const { slot, hour } of LAGEN) {
        const scheduledAt = berlinInstant(date, hour);
        if (scheduledAt < first || Date.parse(scheduledAt) > Date.parse(now)) continue;
        const id = lageId(date, slot);
        due.push({ id, scheduledAt, sha256: releases.get(id) });
      }
    }
    return { status: 'active', due, catalogHash: catalog.sha256 };
  } catch {
    return { status: 'invalid' };
  }
}

async function readPublicSdgBytes(route, maxBytes, fetchImpl) {
  const response = await fetchImpl(`https://wirkungsoekonomie.de/wirkungsticker/sdg/${route}`, {
    redirect: 'error', signal: AbortSignal.timeout(12_000), cache: 'no-store',
  });
  if (response.status !== 200 || !response.body) throw Error('MONITOR_SDG_OBSERVATION_UNAVAILABLE');
  const chunks = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.byteLength;
    if (size > maxBytes) throw Error('MONITOR_SDG_OBSERVATION_UNAVAILABLE');
    chunks.push(part);
  }
  return Buffer.concat(chunks, size);
}

export async function observeSdgDelivery({ due, catalogHash }, { sourceCommit, fetchImpl = fetch } = {}) {
  try {
    const bytes = await readPublicSdgBytes('release.json', 8 * 1024 ** 2, fetchImpl);
    const release = JSON.parse(bytes);
    if (release?.schema_version !== 1 || release.kind !== 'sdg_pages_release'
      || release.repository !== 'sustynats/wirkungsoekonomie-produktiv'
      || !/^[a-f0-9]{40}$/.test(release.source_commit)
      || !SDG_HASH.test(release.catalog_sha256) || !Array.isArray(release.editions)
      || (release.source_commit === sourceCommit && release.catalog_sha256 !== catalogHash)) {
      return { status: 'unavailable' };
    }
    const editions = new Map();
    for (const entry of release.editions) {
      if (!entry || !/^\d{4}-\d{2}-\d{2}-(morgenlage|mittagslage|abendlage)$/.test(entry.edition_id)
        || editions.has(entry.edition_id) || !SDG_HASH.test(entry.edition_sha256) || !SDG_HASH.test(entry.html_sha256)) {
        return { status: 'unavailable' };
      }
      editions.set(entry.edition_id, entry);
    }
    // A previous release may still be serving while a newer catalog is built.
    // The matching edition digests determine whether individual slots are served.
    const bound = new Set(due.filter(row => row.sha256 && editions.get(row.id)?.edition_sha256 === row.sha256).map(row => row.id));
    const latest = due.findLast(row => bound.has(row.id));
    if (!latest) return { status: 'observed', bound, latest: null };
    const html = await readPublicSdgBytes(`ausgabe/${latest.id}/`, 32 * 1024 ** 2, fetchImpl);
    const main = (html.toString('utf8').match(/<main\b[^>]*>/gi) ?? []).filter(tag => tag.includes(' id="main-content"'));
    if (main.length !== 1 || !main[0].includes(` data-sdg-edition-sha256="${latest.sha256}"`)
      || createHash('sha256').update(html).digest('hex') !== editions.get(latest.id).html_sha256) {
      return { status: 'mismatch' };
    }
    return { status: 'observed', bound, latest: latest.id };
  } catch {
    return { status: 'unavailable' };
  }
}

export function evaluateChecks(data, now) {
  // Eine Fassung, deren Veroeffentlichung gescheitert ist, liegt geparkt in der
  // privaten Freigabeliste. Sie stand in keiner Pruefung - Natalie fand sie am
  // 17.09. selbst, waehrend der Monitor 19 von 20 gruen meldete. main() legt den
  // Vermerk in data.parked, damit diese Pruefung synchron bleibt.
  const parked = Array.isArray(data.parked) ? data.parked : [];
  const summary = summarizeNews(data, now);
  const legacyFeed = !data.sdg || data.sdg.status === 'legacy';
  const bridgeMode = data.processing_mode === 'dropbox_chatgpt_bridge' || data.report?.processing_mode === 'dropbox_chatgpt_bridge';
  const checks = (data.probes || []).map(p => ({ id: p.id, name: p.name, ok: p.ok, reason: p.ok ? 'erreichbar' : p.error, immediate: false }));
  if (data.editorialStatus) checks.push({ id: 'editorial-status', name: 'Private Redaktionsverarbeitung',
    ok: data.editorialStatus.available === true, immediate: false,
    reason: data.editorialStatus.available === true ? 'Redaktionsjournal mit eigener kurzer Sperre gelesen.'
      : `Redaktionsjournal nicht pruefbar (${data.editorialStatus.error}). Fehlende Entwuerfe und Publikationsquittungen duerfen nicht als erledigt gelten.` });
  const runOk = summary.runAgeMinutes >= 0 && summary.runAgeMinutes <= 45 && reportOperationallyHealthy(data.report);
  checks.push({ id: 'run', name: 'Automatische Nachrichtenläufe', ok: runOk, reason: runOk ? 'letzter Lauf betrieblich gesund' : summary.runAgeMinutes > 45 ? 'Seit über 45 Minuten kein abgeschlossener Laufbericht.' : 'Letzter Lauf meldet einen Betriebsfehler oder einen ungültigen Zeitstempel.', immediate: true });
  const providerDegraded = Boolean(data.report?.ai_provider_degraded || data.report?.ai_error);
  checks.push({ id: 'provider', name: 'KI-Verarbeitung', ok: !providerDegraded, reason: providerDegraded ? aiFailureReason(data.report) : 'kein Anbieterfehler im letzten Lauf', immediate: false });
  const technicalQueueDelay = summary.queue.status === 'technical_delay'
    || (Number(summary.queue.technical) > 0 && Number(summary.queue.oldest_technical_minutes) >= 90);
  const queueBudgetBlocked = summary.queue.status === 'budget_blocked' || Boolean(data.report?.budget_blocked || data.report?.budget_stage >= 3);
  checks.push({ id: 'queue', name: 'Nachrichten-Warteschlange', ok: !technicalQueueDelay, reason: technicalQueueDelay ? `${summary.queue.technical || 0} technisch blockierte Akte(n); älteste technische Blockade seit ${Math.round(summary.queue.oldest_technical_minutes || 0)} Minuten. Kapazitätswarteschlange: ${summary.queue.capacity || 0}; redaktionelle Ablehnungen: ${summary.queue.editorial || 0}.` : queueBudgetBlocked ? 'Die KI-Verarbeitung wartet auf Budgetfreigabe; ein laufender Abbau ist nicht nachgewiesen. Vorgemerkte Nachrichten bleiben erhalten.' : 'Keine überfällige technische Blockade; der tatsächliche Abbau wird separat geprüft.', immediate: false });
  const flow = summary.publicationFlow;
  checks.push({ id: 'publication-flow', name: 'Fortschritt der Nachrichtenverarbeitung', ok: !flow.stalled, reason: flow.stalled
    ? `${flow.observed_runs} gespeicherte Läufe über mindestens zwei Stunden ohne Veröffentlichung, Aktualisierung oder abgeschlossene Warteschlangenprüfung; ${flow.capacity} Kandidaten warten auf Verarbeitung. Budget- und Auswahlsteuerung prüfen; dies belegt keinen Anbieterausfall.`
    : 'Kein belegter Stillstand einer wartenden Nachrichtenverarbeitung.', immediate: false });
  // Natalies Entscheidung (15.09.): kein generisches KI-Titelfoto, sondern
  // Wirkungskarte oder gekennzeichnetes Editorial-Motiv, und nie blockierend.
  // Seither war ein nicht eingerichteter Bildanbieter der gewollte Zustand, die
  // Prüfung meldete ihn aber als technischen Fehler (16.09.: vier
  // veröffentlichte Meldungen rot, alle vier mit vollständiger Karte). Gemessen
  // wird jetzt, was die Leserin sieht: hat eine veröffentlichte Meldung ein
  // nutzbares Titelbild? Der Anbieterhinweis bleibt als Beifang im Text.
  const usableTitleImage = (story) => Boolean(story?.title_image?.og?.url && story.title_image?.square?.url);
  // SDG editions have their own impact visuals. Keep the story-image check
  // for individually approved news and the old automatic stream in legacy mode.
  const livePublished = data.stories.filter(s => s.published && s.listed !== false
    && (legacyFeed || s.editorial_approval_hash));
  const missingImages = livePublished.filter((s) => !usableTitleImage(s)).length;
  const providerFallbacks = livePublished.filter((s) => usableTitleImage(s)
    && /^HIGGSFIELD_/.test(s.title_image?.refresh_failure || s.title_image?.fallback_reason || '')).length;
  checks.push({ id: 'images', name: legacyFeed ? 'Titelbilder' : 'Titelbilder freigegebener Meldungen',
    ok: missingImages === 0, immediate: false,
    // "gewollter Zustand" stand hier, als der Bilddienst nach dem Umbau vom
    // 15.09.2026 gar nicht mehr angebunden war - so blieb unbemerkt, dass seit
    // dem 12.09. keine Meldung mehr ein Symbolmotiv bekam. Ein Kartenfallback
    // nach Anbieterhinweis ist erlaubt, aber ein Befund, kein Normalzustand.
    reason: `${missingImages} veröffentlichte Meldung(en) ohne nutzbares Titelbild; ${providerFallbacks} mit Kartenfallback, weil der Bilddienst nicht lieferte.` });
  if (data.editorialStatus?.available !== false) {
    checks.push({ id: 'parked-editions', name: 'Geparkte Fassungen', ok: parked.length === 0, immediate: false,
      reason: parked.length
        ? `${parked.length} freigegebene Fassung(en) konnten nicht veroeffentlicht werden und warten in der privaten Freigabeliste: ${parked.map((entry) => entry.code).filter(Boolean).slice(0, 3).join(', ')}. Dort fehlt der Freigeben-Knopf; die App nennt den Grund.`
        : 'Keine freigegebene Fassung haengt nach einem Veroeffentlichungsfehler.' });
    // Die Gegenprobe zur geparkten Fassung: hier steht die Freigabe live, gilt auf
    // dem Schreibtisch aber weiter als offen, weil die Quittung fehlt. Genau das
    // lief am 17.09.2026 dauerhaft (BRIDGE_OWNER_MISMATCH, die Quittung holte die
    // Importspur nicht). Zwei Stunden Toleranz: die Bestaetigung gehoert
    // planmaessig einem spaeteren Lauf, der die ausgelieferte Seite sieht.
    const awaiting = Number(data.awaitingReceipt) || 0;
    const awaitingHours = age(data.awaitingSince, now) / 60;
    const receiptStuck = awaiting > 0 && awaitingSince(data) && awaitingHours >= 2;
    checks.push({ id: 'freigabe-quittung', name: 'Quittung freigegebener Fassungen', ok: !receiptStuck, immediate: false,
      reason: receiptStuck
        ? `${awaiting} freigegebene Fassung(en) stehen veroeffentlicht, gelten in der Redaktions-App seit ${Math.round(awaitingHours)} Stunden aber weiter als offen. Die Quittung an den Schreibtisch greift nicht.`
        : awaiting > 0 ? `${awaiting} Fassung(en) warten auf die Quittung des naechsten Laufs - im Plan.` : 'Keine Freigabe wartet auf eine Quittung.' });
    // Ein Auftrag, dessen einziger bezahlter Versuch nichts abgeliefert hat,
    // kehrt erst mit einer Vertragskorrektur zurueck. Bis dahin wartet Natalie
    // auf eine Analyse, die niemand mehr schreibt (17.09.2026: zwei Auftraege
    // vom Morgen, dazu der Befund vom 16.09. mit einem seit dem 13.09.).
    const erschoepft = Array.isArray(data.exhaustedOrders) ? data.exhaustedOrders : [];
    checks.push({ id: 'liegengebliebene-auftraege', name: 'Liegengebliebene Redaktionsauftraege', ok: erschoepft.length === 0, immediate: false,
      reason: erschoepft.length
        ? `${erschoepft.length} Auftrag/Auftraege haben ihren bezahlten Versuch verbraucht, ohne einen Entwurf abzuliefern (aeltester seit ${erschoepft.map((order) => order.seit).filter(Boolean).sort()[0] || 'unbekannt'}; Grund: ${[...new Set(erschoepft.map((order) => order.grund).filter(Boolean))].slice(0, 3).join(', ') || 'nicht vermerkt'}). Sie kehren erst mit einer Vertragskorrektur zurueck und stehen bis dahin in keiner Freigabeliste.`
        : 'Kein Auftrag hat seinen Versuch ohne Entwurf verbraucht.' });
  }
  checks.push({ id: 'sources', name: 'Quellenabruf', ok: !sourceCoverageDegraded(data.report), reason: `${summary.sourceFailures} fehlgeschlagene Quellenabrufe im letzten Lauf.`, immediate: false });
  const gaps = (summary.coverageAudit?.alerts || []).filter(item => item.severity === 'warning' && /CATEGORY_COVERAGE_GAP|BREAKING_PUBLICATION_GAP/.test(item.code));
  const freshCoverage = age(summary.coverageAudit?.checked_at, now) >= 0 && age(summary.coverageAudit?.checked_at, now) <= 45;
  checks.push({ id: 'editorial-coverage', name: 'Redaktionelle Themenabdeckung', ok: !freshCoverage || !gaps.length, kind: 'editorial',
    reason: gaps.length ? `${gaps.length} Hinweise auf überfällige Themen-/Ereignislücken im beobachteten Quellenbestand. Nachprüfungen laufen in der bestehenden Queue; hohe Relevanz ersetzt keine Belege. Kein Nachweis eines KI-Ausfalls.` : 'Keine belegte überfällige Abdeckungslücke im aktuellen Beobachtungsausschnitt.', immediate: false });
  const feedAvailable = Array.isArray(data.liveFeed?.items);
  checks.push({ id: 'publication', name: legacyFeed ? 'Veröffentlichung' : 'Öffentlicher Ticker-Feed',
    ok: feedAvailable && summary.pendingPublication === 0, immediate: false,
    reason: !feedAvailable ? 'Live-Feed nicht lesbar.' : legacyFeed
      ? `${summary.pendingPublication} sichtbare Lagen oder Einzelakten seit über 45 Minuten nicht im Live-Feed.`
      : 'Ticker-Feed ist lesbar. SDG-Auslieferung und Redaktionsquittungen werden separat geprüft.' });
  const budgetBlocked = Boolean(data.report?.budget_blocked || data.report?.budget_stage >= 3 || data.report?.budget_policy?.status !== 'ok' || summary.usdMonth >= Number(data.report?.monthly_budget_usd));
  checks.push({ id: 'budget', name: 'KI-Monatsbudget', ok: !budgetBlocked, reason: budgetBlocked ? 'Monatslimit oder Wechselkurs-Sicherheitsgate hält neue KI-Anfragen an; die Warteschlange bleibt erhalten.' : 'innerhalb der technischen Budgetgrenze', immediate: false });
  if (bridgeMode) {
    summary.processing_mode = 'dropbox_chatgpt_bridge'; summary.bridge = data.bridge;
    // Retire obsolete API incidents silently, including pending old notifications.
    for (const check of checks) if (['run','provider','queue','publication-flow','images','sources','editorial-coverage','budget'].includes(check.id)) Object.assign(check,{ok:true,retired:true});
    const b=data.bridge || {}, paused=data.discovery_enabled===false;
    const health=b.processor_health || {};
    const api=b.api_processor_health || {}, apiEnabled=api.actor==='oracle_api' && api.enabled===true;
    const apiAvailable=apiEnabled && age(api.at,now)<=30 && api.preflight?.status==='PASS'
      && api.preflight.write_ok===true && ['98_CONFIG','00_INBOX','10_CLAIMED','20_OUTPUT_READY','30_ACK'].every(k=>api.preflight.reads?.[k]===true);
    const apiCoversWork=apiAvailable && (!api.news_only || b.open_personal_count===0);
    const chatAvailable=health.processor_available===true && age(health.checked_at,now)<=45;
    const currentNewsWaiting=Number(health.current_news_open)>0
      || health.current_news_open==null && Number(b.open_count)>0 && Number(health.incoming_jobs_last_hour)>0;
    const delivery = data.publicDelivery;
    const noPublicProgress=currentNewsWaiting && !paused && (!delivery?.verified
      || age(delivery.last_current_new_at,now)>120
        && (age(delivery.observed_since,now)>120 || age(delivery.latest_source_at,now)>120));
    summary.queue={total:Number(b.open_count||0),capacity:0,technical:Number(b.errors||0),editorial:0,status:b.status||'unbekannt'};
    summary.runCompleted=b.poll_at||null;
    checks.push(
      {id:'bridge-access',name:'Dropbox-Bridge',ok:b.reachable===true,reason:'Der private Oracle-Bridge-Dienst ist nicht erreichbar.',immediate:false},
      {id:'bridge-poll',name:'Dropbox-Ausgabeprüfung',ok:b.reachable!==true || age(b.poll_at,now)<=15 && !(b.poll_error?.consecutive_failures>=2),reason:'Seit über 15 Minuten keine erfolgreiche Ausgabeprüfung oder wiederholter Dropbox-Verbindungsfehler.',immediate:false},
      {id:'bridge-discovery',name:'Bridge-Quellenlauf',ok:paused || b.reachable!==true || age(b.discovery_last_success,now)<=120,reason:'Seit über zwei Stunden kein erfolgreicher Bridge-Quellenlauf.',immediate:false},
      {id:'bridge-sources',name:'Bridge-Quellenabdeckung',ok:paused || !sourceCoverageDegraded({...b.discovery,sources_scheduled:Number(b.discovery?.source_successes||0)+Number(b.discovery?.source_failures||0)}),reason:'Der aktuelle Discovery-Lauf meldet erhebliche Ausfälle beim Quellenabruf.',immediate:false},
      {id:'bridge-queue',name:'Bridge-Verarbeitung',ok:b.reachable!==true || Number(b.oldest_claim_minutes||0)<=120,reason:'Ein tatsächlich übernommener Bridge-Auftrag wartet seit über zwei Stunden auf Rückgabe.',immediate:false},
      {id:'bridge-queue-size',name:'Redaktionsrückstau',ok:b.reachable!==true || Number(b.open_count||0)<=10,reason:`${Number(b.open_count||0)>20?'QUEUE_CRITICAL':'QUEUE_WARNING'}: ${Number(b.open_count||0)} offene Bridge-Aufträge. Historischen Backfill zurückstellen; aktuelle Meldungen und Updates weiter erfassen.`,immediate:false},
      {id:'bridge-processor',name:'Redaktionsworker',ok:b.reachable!==true || !Number(b.open_count||0) || apiCoversWork || chatAvailable,reason:'Offene Aufträge ohne passenden frischen Lese-/Schreibnachweis. Der API-Nachrichtenworker ersetzt keinen fehlenden Bearbeiter persönlicher Aufträge.',immediate:false},
      {id:'bridge-shards',name:'Vollständigkeit der Redaktionsworker',ok:b.reachable!==true || !Number(b.open_count||0) || apiCoversWork || health.all_shards_available===true,reason:'Die offenen Auftragsarten sind nicht vollständig durch nachgewiesene Worker abgedeckt. Ein Nachrichtenworker allein belegt keine Verarbeitung persönlicher Beiträge.',immediate:false},
      {id:'bridge-api-results',name:'API-Redaktionsverarbeitung',ok:!apiEnabled || api.status==='RUN_COMPLETED',reason:'Der Oracle-API-Worker meldet unvollständige oder ungewisse Ergebnisse beziehungsweise ein Budgetproblem. Gelieferte Entwürfe sind noch keine Veröffentlichungen.',immediate:false},
      {id:'bridge-publication-flow',name:'Aktuelle Nachrichten tatsächlich veröffentlicht',ok:b.reachable!==true || !noPublicProgress,reason:'Aktuelle Nachrichten warten, aber seit über zwei Stunden ist keine Veröffentlichung nachgewiesen. Erfolgreiche Verbindungsprüfungen, private Entwürfe und abgeschlossene Fachprüfjobs ersetzen keine veröffentlichte Nachricht.',immediate:false},
      {id:'bridge-throughput',name:'Redaktionsdurchsatz',ok:b.reachable!==true || !b.processor_health?.alerts?.includes('PROCESSING_CAPACITY_INSUFFICIENT'),reason:'In zwei vollständig beobachteten Stunden kamen mehr Aufträge hinzu als abgeschlossen wurden.',immediate:false},
      {id:'bridge-review',name:'Fachliche Nachprüfung',ok:b.reachable!==true || !Number(b.review_required_count||0),reason:`${Number(b.review_required_count||0)} Wirkungsanalyse(n) benötigen nach dem zweiten Prüfpass redaktionelle Klärung. Die anderen Aufträge laufen weiter.`,immediate:false},
      {id:'bridge-import',name:'Übernahme fertiger Meldungen',ok:b.reachable!==true || Number(b.output_wait_minutes||0)<=10,reason:'Ein bereits erkanntes Ergebnis wartet seit über zehn Minuten auf Übernahme.',immediate:false},
      {id:'bridge-errors',name:'Bridge-Quarantäne',ok:!Number(b.errors||0),reason:`${Number(b.errors||0)} Bridge-Auftrag/Aufträge benötigen Prüfung. Keine erneute automatische KI-Verarbeitung.`,immediate:false},
      {id:'bridge-cost',name:'Bridge-Kostenschutz',ok:data.report?.processing_mode!=='dropbox_chatgpt_bridge' || Number(data.report.ai_calls||0)===0,reason:'Ein Bridge-Lauf meldet entgegen der Sperre einen KI-API-Aufruf.',immediate:true}
    );
  }
  if (data.sdg?.status === 'active') {
    for (const check of checks) {
      if (legacyTickerChecks.has(check.id)) Object.assign(check, { ok: true, retired: true });
    }
    checks.push({ id: 'lage', name: 'Kanonischer Lagenbestand', ok: true, retired: true });
    const { due } = data.sdg;
    const latestDue = due.at(-1)?.id ?? null;
    const missing = due.find(row => !row.sha256 && age(row.scheduledAt, now) >= SDG_CATALOG_GRACE);
    const observed = data.sdgDelivery?.status === 'observed';
    const undelivered = observed && due.find(row =>
      age(row.scheduledAt, now) >= SDG_DELIVERY_GRACE && !data.sdgDelivery.bound.has(row.id));
    const latestLive = observed ? data.sdgDelivery.latest : null;
    summary.sdg = { latestDue, latestLive };
    checks.push(
      { ...sdgMonitorChecks[0], ok: true, reason: 'Der aktive Katalog und die Eröffnungsausgabe sind gebunden.' },
      { ...sdgMonitorChecks[1], ok: !missing, reason: missing ? `Fällige SDG-Ausgabe fehlt im Katalog: ${missing.id}.`
        : latestDue ? `Letzte fällige SDG-Ausgabe: ${latestDue}.` : 'Seit dem Start der SDG-Ausgaben ist noch kein Termin fällig.' },
      { ...sdgMonitorChecks[2], ok: observed && !undelivered, reason: !observed
        ? 'Öffentliches SDG-Manifest oder Ausgabe derzeit nicht mit passenden Bytes prüfbar.'
        : undelivered ? `Fällige SDG-Ausgabe öffentlich nicht gebunden: ${undelivered.id}.`
          : latestLive ? `Jüngste öffentlich bytegeprüfte SDG-Ausgabe: ${latestLive}.` : 'Für die erste fällige SDG-Ausgabe läuft die Auslieferungsfrist.' },
    );
  } else {
    if (Object.hasOwn(data, 'lagen')) checks.push(lageCheck({ lagen: data.lagen, now }));
    if (data.sdg?.status === 'invalid') {
      checks.push({ ...sdgMonitorChecks[0], ok: false, reason: 'Die SDG-Aktivierung oder ihr Katalog ist ungültig.' });
    } else if (data.sdg?.status === 'legacy') {
      checks.push(...sdgMonitorChecks.map(check => ({ ...check, ok: true, retired: true })));
    }
  }
  return { checks, summary };
}

export function dailyReport(summary, checks) {
  const funnel = summary.dailyPipeline || {};
  const sourceTotals = summary.dailySourceFunnel?.totals || {};
  const productive = (summary.latestSourceFunnel?.productive || []).map(source => source.name).join(', ') || 'keine im letzten Lauf';
  const operating = summary.operatingCosts;
  const unit = operating?.news?.cost_per_first_publication_eur;
  return [
    `WÖk Tagesbericht · ${summary.today} · Europe/Berlin`,
    ...(summary.processing_mode==='dropbox_chatgpt_bridge' ? [summary.bridge?.api_processor_health?.enabled ? 'Betrieb: begrenzter Oracle-API-Redaktionsworker mit bestehender Dropbox-Bridge und unabhängiger Fachprüfung. Persönliche Beiträge benötigen die finale Freigabe in der Redaktionsapp. Worker-Verfügbarkeit, Entwürfe und echte Veröffentlichungen werden getrennt geprüft.' : 'Betrieb: ChatGPT-Dropbox-Bridge für Redaktion und Analyse; Higgsfield ausschließlich für freigegebene Bilder. Keine Text-KI-API. Verfügbarkeit, redaktionelle Abschlüsse und Veröffentlichungen werden getrennt geprüft.',`Bridge: ${summary.bridge?.status||'Status nicht verfügbar'}; Quellenlauf ${summary.bridge?.discovery_last_success||'noch nicht gestartet'}.`,
      `Zuletzt erstmals im Live-Feed gesehen: ${summary.publicDelivery?.last_new_at||'seit Beobachtungsbeginn noch nicht nachgewiesen'}. Neue sichtbare Nachrichten im beobachteten Stundenfenster: ${summary.publicDelivery?.verified ? summary.publicDelivery.new_visible_last_hour : 'nicht prüfbar'}; davon aus den letzten sechs Stunden: ${summary.publicDelivery?.verified ? summary.publicDelivery.current_new_visible_last_hour : 'nicht prüfbar'}. Beobachtungsbeginn: ${summary.publicDelivery?.observed_since||'nicht verfügbar'}.`,
      `Letzte Importbestätigung: ${summary.bridge?.metrics?.last_publication_at||'nicht nachgewiesen'} (kein Live-Nachweis). Abgeschlossene Arbeitsaufträge in der letzten Stunde: ${summary.bridge?.processor_health?.completed_jobs_last_hour??'nicht verfügbar'} (einschließlich Prüfungen und Ablehnungen; keine Artikelzahl).`,
      `Aktuelle Nachrichtenaufträge: ${summary.bridge?.processor_health?.current_news_open??'noch nicht getrennt erfasst'}; davon ohne vollständige Ausgabe ${summary.bridge?.processor_health?.current_news_stages?.awaiting_output??'unbekannt'}, in Zweitprüfung ${summary.bridge?.processor_health?.current_news_stages?.awaiting_second_pass??'unbekannt'}, mit Korrekturbedarf ${summary.bridge?.processor_health?.current_news_stages?.needs_editorial_repair??'unbekannt'}, zur Übernahme ${summary.bridge?.processor_health?.current_news_stages?.awaiting_import??'unbekannt'}.`] : []),
    ...checks.filter(c => TARGETS.some(t => t.id === c.id)).map(c => `${c.ok ? '✓' : '⚠'} ${c.name}: ${c.ok ? 'erreichbar' : c.reason}`),
    summary.sdg ? `SDG-Ausgaben · zuletzt fällig: ${summary.sdg.latestDue ?? 'kein Termin'} · zuletzt öffentlich bytegeprüft: ${summary.sdg.latestLive ?? 'noch nicht nachgewiesen'}.`
      : `Ticker: ${summary.live ?? 'nicht verfügbar'} live · ${summary.active} aktuelle Lagen und Einzelakten aus ${summary.underlyingActive} aktiven Wirkungsakten${summary.caseCount ? ` · ${summary.caseCount} ${summary.caseCount === 1 ? 'Lageakte' : 'Lageakten'}` : ''}.`,
    ...(summary.sdg ? ['Die folgenden Nachrichtenkennzahlen beziehen sich auf den bisherigen Ticker und die Redaktion.'] : []),
    `Im Redaktionsbestand als veröffentlicht vermerkt: gestern (${summary.yesterday}) ${summary.newYesterday}; heute bisher ${summary.newToday} (inkl. später archivierter/zusammengeführter Akten; Live-Nachweis separat).`,
    `Letzter Lauf: ${summary.runCompleted || 'nicht verfügbar'}; ${summary.pendingCount} offene Prüfungen, ${summary.activeSources} aktive Quellen.`,
    `Queue: ${summary.queue.total || 0} offen (${summary.queue.capacity || 0} Kapazität · ${summary.queue.technical || 0} technisch · ${summary.queue.editorial || 0} redaktionell); Status ${summary.queue.status || 'unbekannt'}.`,
    `Quellen-Funnel heute: ${funnel.feedItems || 0} Feed-Einträge → ${funnel.changedItems || 0} neu/aktualisiert → ${funnel.candidates || 0} Story-Kandidaten → ${funnel.eligibleKnown ? funnel.eligible : 'noch nicht historisch erfasst'} geeignet → ${funnel.aiSelected || 0} KI → ${funnel.publicationActions || 0} Veröffentlichungen/Aktualisierungen. Lokal verworfen: ${funnel.localRejections || 0}; redaktionelle Quellenbeiträge: ${sourceTotals.editorial_rejections || 0}.`,
    `Produktive Quellen im letzten Lauf: ${productive}.`,
    ...(summary.coverageAudit ? [`Ereignischeck (begrenzter Quellenbestand): ${summary.coverageAudit.counts.clustered_major} größere Ereignisse · ${summary.coverageAudit.counts.published} mit Veröffentlichung · ${summary.coverageAudit.counts.potential_missed} nachzuprüfen (einschließlich berechtigter Qualitätsvorbehalte).`] : []),
    `KI-Gesamtschätzung inkl. offener Reserven: gestern $${money(summary.usdYesterday)} · heute $${money(summary.usdToday)} · Monat $${money(summary.usdMonth)}.`,
    ...(operating ? [
      `Direkte Nachrichtenverarbeitung seit ${operating.started_at}: ${operating.news.first_publications} Erstveröffentlichungen · ${operating.news.updates} Aktualisierungen · ${operating.news.ai_requests} KI-Anfragen, inklusive Ablehnungen und Wiederholungen.`,
      unit !== null ? `KI-Kosten je Erstveröffentlichung inkl. Prüf-/Updateaufwand: geschätzt ${(unit * 100).toFixed(2)} Cent inkl. Steuerreserve; Ziel unter 4 Cent. ${operating.news.fallback_estimate_runs} Läufe mit Ersatzschätzung.` : 'KI-Kosten je Erstveröffentlichung noch nicht bestimmbar: keine Erstveröffentlichung oder unvollständige Kostendaten.',
      `WÖk-Analysen separat: ${operating.editorial.first_publications} neu · ${operating.editorial.updates} aktualisiert · $${money(operating.editorial.estimated_cost_usd)} geschätzter KI-Aufwand. Keine Anbieterabrechnung; Einrichtungsverbrauch bleibt im Monatsbudget enthalten.`,
      ...(operating.batch ? [`Batch-Hintergrundjobs separat im Messfenster: ${operating.batch.settled_jobs} abgeglichen · ${operating.batch.applied_jobs} angewendet · $${operating.batch.settled_cost_usd.toFixed(3)} nach Anbieter-Nutzungsdaten; $${operating.batch.reserved_cost_usd.toFixed(3)} für ${operating.batch.reserved_jobs} Aufträge reserviert. Enthält auch bezahlte Qualitätsablehnungen; keine neuen Nachrichten durch reine Nachprüfungen.`] : []),
    ] : []),
    summary.usdPerNewsAction !== null ? `Direkte Nachrichtenverarbeitung: geschätzte KI-Kosten je heutiger Erstveröffentlichung/Aktualisierung $${summary.usdPerNewsAction.toFixed(3)}; WÖk-Analysen und Batch separat.` : 'Heute noch keine veröffentlichte oder aktualisierte Akte für eine Kostenquote.',
    summary.eurMonthWithTaxReserve !== null ? `Monat umgerechnet inkl. 19 % Steuerreserve: ca. €${money(summary.eurMonthWithTaxReserve)} (${Number.isFinite(summary.authorizedBudgetEur) ? `Limit €${money(summary.authorizedBudgetEur)}` : 'Limit im aktuellen Monatsbericht nicht verfügbar'}).` : 'Euro-Umrechnung: kein ausreichend aktueller Kurs verfügbar.',
    `Kosten ohne Higgsfield-Abo/Bildcredits und Hosting; ${summary.missingCostRuns} KI-Läufe ohne verwertbaren Kostenwert. Keine Abrechnung.`,
    'Besucher/Besuche, Installationen, aktive Push-Nutzer und RSS-Nutzung: noch nicht in diesen Bericht integriert; nicht als null gezählt.',
    ...checks.filter(c => !c.ok && !TARGETS.some(t => t.id === c.id)).map(c => `⚠ ${c.name}: ${c.reason}`),
    'https://wirkungsoekonomie.de/wirkungsticker/',
  ].join('\n');
}

const eventId = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
function enqueue(state, key, content) {
  const id = eventId(key);
  if (!state.outbox.some(e => e.id === id)) state.outbox.push({ id, content });
}

export function monitorRepository(repository = 'sustynats/wirkungsoekonomie-produktiv') {
  if (!['sustynats/wirkungsoekonomie.de', 'sustynats/wirkungsoekonomie-produktiv'].includes(repository)) {
    throw new Error('MONITOR_REPOSITORY_NOT_ALLOWED');
  }
  return repository;
}

export function advanceState(previous, checks, summary, now, { reportNow = false, repository = 'sustynats/wirkungsoekonomie-produktiv' } = {}) {
  repository = monitorRepository(repository);
  const state = structuredClone(previous || { schema: 1, incidents: {}, outbox: [], dailyDate: null });
  if (state.schema !== 1 || !state.incidents || !Array.isArray(state.outbox)) throw new Error('MONITOR_STATE_INVALID');
  const stamp = new Date(now).toISOString();
  for (const check of checks) {
    let incident = state.incidents[check.id];
    if (check.retired) {
      if (incident) {
        const obsolete=new Set(['failed','recovered'].map(kind=>eventId(`${check.id}:${incident.firstSeen}:${kind}`)));
        state.outbox=state.outbox.filter(event=>!obsolete.has(event.id));
      }
      delete state.incidents[check.id]; continue;
    }
    if (check.ok) {
      if (incident?.active) enqueue(state, `${check.id}:${incident.firstSeen}:recovered`, `✓ WÖk-Störung behoben\n${check.name}\nPrüfung: ${stamp}`);
      delete state.incidents[check.id];
      continue;
    }
    if (!incident) incident = state.incidents[check.id] = { firstSeen: stamp, active: false };
    // A second independent observation (at least 5 min apart), or already aged run/budget failure.
    if (!incident.active && (check.immediate || age(incident.firstSeen, stamp) >= 5)) {
      incident.active = true;
      enqueue(state, `${check.id}:${incident.firstSeen}:failed`, `⚠ ${check.kind === 'editorial' ? 'WÖk-Abdeckungshinweis' : 'WÖk-Betriebsstörung'}\n${check.name}: ${check.reason}\nSeit: ${incident.firstSeen}\nhttps://github.com/${repository}/actions/workflows/ops-discord-monitor.yml`);
    }
  }
  const date = berlinParts(now);
  if ((date.hour >= 8 || reportNow) && state.dailyDate !== date.date) {
    enqueue(state, `daily:${date.date}`, dailyReport(summary, checks));
    state.dailyDate = date.date;
  }
  return state;
}

export async function probe(target, fetchImpl = fetch) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchImpl(target.url, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'WOeK-Operations-Monitor/1.0', 'cache-control': 'no-cache' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const valid = target.json ? target.json(await response.json()) : target.marker.test(await response.text());
      if (!valid) throw new Error('Erwarteter Seiteninhalt fehlt');
      return { id: target.id, name: target.name, ok: true };
    } catch (error) {
      if (attempt === 1) return { id: target.id, name: target.name, ok: false, error: /^HTTP \d+$/.test(error.message) || error.message === 'Erwarteter Seiteninhalt fehlt' ? error.message : 'Zeitüberschreitung oder Verbindungsfehler' };
    }
  }
}

function discordParts(content) {
  if (typeof content !== 'string' || !content.length) throw new Error('MONITOR_DM_CONTENT_MISSING');
  const parts = [];
  let remaining = content;
  while (remaining.length > 1950) {
    let end = remaining.lastIndexOf('\n', 1949) + 1 || 1950;
    // A long individual line may need splitting, but never through an icon.
    if (/[\uD800-\uDBFF]/u.test(remaining[end - 1]) && /[\uDC00-\uDFFF]/u.test(remaining[end])) end--;
    parts.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }
  if (remaining) parts.push(remaining);
  return parts;
}

function prepareDiscordParts(event) {
  if (event.attachment && (!/^[a-z0-9][a-z0-9._-]{0,119}\.txt$/.test(event.attachment.filename || '')
    || typeof event.attachment.content !== 'string'
    || Buffer.byteLength(event.attachment.content) > 65536)) throw new Error('MONITOR_DM_ATTACHMENT_INVALID');
  return discordParts(event.content);
}

export async function sendDiscord(event, { token, recipient, fetchImpl = fetch }) {
  if (!token || !/^\d{15,22}$/.test(recipient || '')) throw new Error('MONITOR_DM_CONFIGURATION_MISSING');
  const parts = prepareDiscordParts(event);
  const headers = { authorization: `Bot ${token}`, 'content-type': 'application/json' };
  const channelResponse = await fetchImpl('https://discord.com/api/v10/users/@me/channels', { method: 'POST', headers, body: JSON.stringify({ recipient_id: recipient }), signal: AbortSignal.timeout(12_000) });
  if (!channelResponse.ok) throw new Error(`MONITOR_DM_CHANNEL_HTTP_${channelResponse.status}`);
  const channel = await channelResponse.json();
  if (!/^\d{15,22}$/.test(channel.id || '')) throw new Error('MONITOR_DM_CHANNEL_INVALID');
  await postDiscordParts(event, parts, { url: `https://discord.com/api/v10/channels/${channel.id}`,
    headers, fetchImpl, sendError: 'MONITOR_DM_SEND' });
}

export async function openPrivateDiscordDelivery({ token, target, fetchImpl = fetch }) {
  const match = /^(\d{15,22})\/(\d{15,22})$/.exec(target || '');
  if (!token || !match) throw new Error('MONITOR_DISCORD_CHANNEL_CONFIGURATION_MISSING');
  const [, guildId, channelId] = match;
  const url = `https://discord.com/api/v10/channels/${channelId}`;
  const headers = { authorization: `Bot ${token}`, 'content-type': 'application/json' };
  const response = await fetchImpl(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`MONITOR_DISCORD_CHANNEL_HTTP_${response.status}`);
  const channel = await response.json();
  if (channel?.id !== channelId || channel.guild_id !== guildId || channel.type !== 0) {
    throw new Error('MONITOR_DISCORD_CHANNEL_MISMATCH');
  }
  const everyone = Array.isArray(channel.permission_overwrites)
    ? channel.permission_overwrites.find(overwrite => overwrite?.id === guildId && overwrite.type === 0)
    : null;
  const viewChannel = 1n << 10n;
  if (!/^\d{1,25}$/.test(everyone?.deny ?? '') || !/^\d{1,25}$/.test(everyone?.allow ?? '')
    || !(BigInt(everyone.deny) & viewChannel) || (BigInt(everyone.allow) & viewChannel)) {
    throw new Error('MONITOR_DISCORD_CHANNEL_NOT_PRIVATE');
  }
  // Reuse the verified channel for this delivery batch. There is no DM fallback.
  return event => postDiscordParts(event, prepareDiscordParts(event), {
    url, headers, fetchImpl, sendError: 'MONITOR_DISCORD_CHANNEL_SEND', receiptChannel: channelId,
  });
}

async function postDiscordParts(event, parts, { url, headers, fetchImpl, sendError, receiptChannel }) {
  // Keep the outbox event until every part succeeds. Stable per-part nonces
  // limit duplicates on retry; do not silently cut off final costs/warnings.
  for (const [index, content] of parts.entries()) {
    const nonce = index === 0 ? event.id : eventId(`${event.id}:part:${index}`);
    const payload={ content, nonce, enforce_nonce: true, allowed_mentions: { parse: [] },...(event.suppressEmbeds?{flags:4}:{}) };
    let body=JSON.stringify(payload),requestHeaders=headers;
    if(index===0&&event.attachment){
      payload.attachments=[{id:0,filename:event.attachment.filename}];
      const form=new FormData();form.set('payload_json',JSON.stringify(payload));form.set('files[0]',new Blob([event.attachment.content],{type:'text/plain;charset=utf-8'}),event.attachment.filename);
      body=form;requestHeaders={authorization:headers.authorization};
    }
    const response = await fetchImpl(`${url}/messages`, { method: 'POST', headers:requestHeaders, body, signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`${sendError}_HTTP_${response.status}`);
    if (receiptChannel) {
      const receipt = await response.json();
      if (receipt?.channel_id !== receiptChannel || !/^\d{15,22}$/.test(receipt.id ?? '')) {
        throw new Error('MONITOR_DISCORD_CHANNEL_RECEIPT_MISMATCH');
      }
    }
  }
}

// Ein Monitor, dessen Selbsttest scheitert, darf nicht schweigen: am
// 17./18.09.2026 brach er 30 Stunden lang vor jeder Meldung ab. Die Pruefungen
// laufen deshalb weiter und nennen den gescheiterten Selbsttest selbst.
export function selbsttestCheck(outcome) {
  const gescheitert = outcome === 'failure';
  return { id: 'monitor-selbsttest', name: 'Selbsttest des Betriebsmonitors', immediate: true, ok: !gescheitert,
    reason: gescheitert
      ? 'Der Selbsttest des Betriebsmonitors ist gescheitert. Die Prüfungen laufen weiter, sind aber nicht abgesichert, bis er behoben ist.'
      : 'Selbsttest bestanden.' };
}

export async function main() {
  const now = new Date().toISOString();
  const read = file => readRepositoryJson(path.join(ROOT, file), 'utf8');
  const repo = monitorRepository(process.env.GITHUB_REPOSITORY || undefined);
  const dryRun = process.argv.includes('--dry-run');
  const api = async (route, options = {}) => {
    const response = await fetch(`https://api.github.com/repos/${repo}${route ? '/' + route : ''}`, { ...options, signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'x-github-api-version': '2022-11-28', ...options.headers } });
    if (options.allow404 && response.status === 404) return null;
    if (!response.ok) throw new Error(`MONITOR_STATE_HTTP_${response.status}`);
    return response.status === 204 ? null : response.json();
  };
  const sdg = readSdgMonitorSchedule(ROOT, now);
  const [probes, sdgDelivery] = await Promise.all([
    Promise.all(TARGETS.map(target => probe(sdg.status === 'active' && target.id === 'news'
      ? { ...target, marker: /<h1>Global SDG Impact Tracker<\/h1>/ }
      : target))),
    sdg.status === 'active' ? observeSdgDelivery(sdg, { sourceCommit: process.env.WOEK_MONITOR_SOURCE_COMMIT }) : null,
  ]);
  let liveFeed = null;
  try {
    const response = await fetch('https://wirkungsoekonomie.de/wirkungsticker/feed.json', { signal: AbortSignal.timeout(12_000), cache: 'no-store' });
    if (response.ok) { const body = await response.json(); if (Array.isArray(body.items)) liveFeed = body; }
  } catch { /* Evaluated explicitly as unavailable, never a zero count. */ }
  const data = { probes, sdg, sdgDelivery, liveFeed, report: read('reports/wirkungsticker-latest-run.json'), usage: read('data/news/usage.json'), stories: read('data/news/stories.json').stories };
  // Der Lage-Schritt im Ticker-Lauf bricht den Lauf absichtlich nicht ab, damit
  // eine bereits bezahlte Analyse nie verloren geht. Stumm darf sein Ausfall
  // deshalb nicht bleiben: hier werden alle heute faelligen kanonischen IDs
  // geprueft. Ihr Vorhandensein belegt keine oeffentliche Auslieferung.
  // Unlesbar ist nicht dasselbe wie leer: am 18.09.2026 fehlte die Datei im
  // Checkout, und die Pruefung meldete "keine einzige Lage", waehrend drei live waren.
  try { data.lagen = read('data/news/lagen.json').lagen; } catch { data.lagen = null; }
  data.processing_mode=process.env.WIRKUNGSTICKER_PROCESSING_MODE || data.report.processing_mode;
  data.discovery_enabled=process.env.WOEK_NEWS_BRIDGE_DISCOVERY_ENABLED!=='false';
  if(data.processing_mode==='dropbox_chatgpt_bridge') {
    try { data.bridge=await bridgeSession().monitor(); }
    catch { data.bridge={reachable:false}; }
  }
  // Geparkte Fassungen: der Vermerk kommt aus derselben Ablage wie der Befund.
  data.parked = [];
  if (!dryRun) {
    try { data.editorialStatus = await readEditorialMonitorStatus({ session: bridgeSession(), now }); }
    catch { data.editorialStatus = { available: false, error: 'EDITORIAL_STATUS_UNAVAILABLE' }; }
    if (data.editorialStatus.available) Object.assign(data, data.editorialStatus);
  }
  if (!dryRun && !process.env.GH_TOKEN) throw new Error('MONITOR_GITHUB_CONFIGURATION_MISSING');
  const statePath = 'monitor-state.json';
  const stored = process.env.GH_TOKEN ? await api(`contents/${statePath}?ref=${STATE_BRANCH}`, { allow404: true }) : null;
  let state = stored ? JSON.parse(Buffer.from(stored.content, 'base64').toString('utf8')) : null;
  const observed = observeLiveNews(state?.public_delivery, liveFeed, now);
  data.publicDelivery = observed.summary;
  const { checks, summary } = evaluateChecks(data, now);
  let snapshot = null;
  if (process.env.GH_TOKEN) {
    try {
      const results = await Promise.all(RECOVERY_WORKFLOWS.map(async workflow => [workflow,
        (await api(`actions/workflows/${workflow}/runs?per_page=100`)).workflow_runs]));
      snapshot = Object.fromEntries(results);
    } catch { /* Unverified workflow state blocks recovery and raises a check. */ }
  }
  checks.push(...workflowChecks(snapshot, now));
  // Eine Selbstheilung, die sich selbst abgeschaltet hat, ist der schlimmste
  // Zustand: es sieht nach Betrieb aus und niemand greift ein. Am 17.09.2026
  // lag die Redaktionsspur zwei Stunden, weil vier abgewiesene Anlaeufe vom
  // Vortag das Tagesbudget verbraucht hatten - unsichtbar.
  const gescheitert = (state?.recovery_attempts || []).filter(attempt => attempt.error && age(attempt.at, now) <= 1440);
  const abgewiesen = gescheitert.filter(attempt => attempt.status === 'dispatch_rejected');
  checks.push({ id: 'self-healing', name: 'Selbstheilung', immediate: true,
    ok: abgewiesen.length === 0 && gescheitert.length < 2,
    reason: abgewiesen.length
      ? `Die Selbstheilung wurde abgewiesen (${[...new Set(abgewiesen.map(a => `${a.workflow}: ${a.error}`))].join(' | ')}). Der Fehler liegt im Aufruf, nicht im Lauf - er wiederholt sich bei jedem Versuch, bis er behoben ist.`
      : gescheitert.length >= 2
        ? `${gescheitert.length} Anlaeufe der letzten 24 Stunden blieben unklar (${[...new Set(gescheitert.map(a => `${a.workflow}: ${a.error}`))].join(' | ')}). Nach vier verbrauchten Anlaeufen greift die Selbstheilung 24 Stunden nicht mehr.`
        : 'Die Selbstheilung kann anlaufen.' });
  checks.push(selbsttestCheck(process.env.WOEK_MONITOR_SELFTEST));
  const recoveryPlan = planRecovery({ head: process.env.WOEK_MONITOR_SOURCE_COMMIT, snapshot,
    pendingPublication: summary.pendingPublication, bridge: data.bridge,
    bridgeMode: data.processing_mode === 'dropbox_chatgpt_bridge', state, now });
  if (dryRun) { console.log(JSON.stringify({ checks, summary, recoveryPlan, report: dailyReport(summary, checks) }, null, 2)); return; }
  let sha = stored?.sha;
  let persisted = JSON.stringify(state);
  const save = async () => {
    if (JSON.stringify(state) === persisted) return;
    sha = await writeMonitorState({api,state,sha,statePath});
    persisted = JSON.stringify(state);
  };
  state = advanceState(state, checks, summary, now, { reportNow: process.argv.includes('--report-now'), repository: repo });
  state.public_delivery = observed.state;
  if (!stored) {
    const branch = await api(`git/ref/heads/${STATE_BRANCH}`, { allow404: true });
    if (!branch) {
      // Dedicated state branch: never write monitor state, user identifiers or secrets to main.
      const head = await api('git/ref/heads/main');
      await guardMonitorStateWrite({api,state,statePath});
      await api('git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${STATE_BRANCH}`, sha: head.object.sha }) });
    }
  }
  await save(); // Persist outbox BEFORE attempting delivery.
  // Recovery does not depend on Discord being available. All entry points
  // retain their existing locks, validation, author approvals and cost gates.
  await recoverDelivery({ state, actions: recoveryPlan, save,
    refresh: async workflow => {
      const [head, runs] = await Promise.all([api('git/ref/heads/main'), api(`actions/workflows/${workflow}/runs?per_page=100`)]);
      return { head: head.object.sha, runs: runs.workflow_runs };
    },
    dispatch: (workflow, body) => api(`actions/workflows/${workflow}/dispatches`, { method: 'POST', body: JSON.stringify(body) }),
  });
  let delivered = 0;
  if (state.outbox.length) {
    const deliver = await openPrivateDiscordDelivery({
      token: process.env.WOEK_MONITOR_DISCORD_BOT_TOKEN,
      target: process.env.WOEK_MONITOR_DISCORD_CHANNEL,
    });
    while (state.outbox.length) {
      await deliver(state.outbox[0]);
      state.outbox.shift();
      await save();
      delivered++;
    }
  }
  // Welche Prüfung rot ist, stand bisher nur in Natalies Discord. Ohne den
  // Namen im Lauf-Protokoll ist ein Hänger von außen nicht auffindbar
  // (16.09.: „ich sehe nichts zum Freigeben"). Nur Kennung und Name, niemals
  // Inhalte: die Läufe eines öffentlichen Repositoriums sind öffentlich.
  // Der Befund gehoert dorthin, wo Natalie ohnehin hinsieht: in die
  // Redaktions-App. Der Monitor legt ihn in die Ablage, die Redaktions-API gibt
  // ihn an ihr Konto heraus (16.09.: „Ich dachte, du hast ein permanentes
  // Monitoring aufgesetzt bei jedem Schritt" - es lief, nur unsichtbar).
  // Nicht in die oeffentliche App: das sind Betriebsdaten.
  const reportedChecks = checks.filter(check => !check.retired || (!summary.sdg && !check.id.startsWith('sdg-')));
  const status = operationalStatus({ checks: reportedChecks, incidents: state.incidents, summary,
    recovery: (state.recovery_attempts || []).filter(attempt => attempt.at === now),
    delivery: observed.summary, report: data.report, at: now });
  if (!dryRun) {
    try { await writeEditorialMonitorStatus({ session: bridgeSession(), now, status }); }
    catch { console.warn('EDITORIAL_STATUS_DELIVERY_FAILED'); }
  }
  console.log(JSON.stringify({ checked: checks.length, healthy: checks.filter(c => c.ok).length, activeIncidents: Object.keys(state.incidents).filter(k => state.incidents[k].active).length, delivered, discord_private_channel_verified: delivered > 0, dailyDate: state.dailyDate,
    failing: checks.filter((check) => !check.ok).map((check) => ({ id: check.id, name: check.name, immediate: Boolean(check.immediate) })),
    publicDelivery: observed.summary, recovery: (state.recovery_attempts || []).filter(attempt => attempt.at === now) }));
  if ((state.recovery_attempts || []).some(attempt => attempt.at === now && attempt.status === 'dispatch_uncertain')) throw new Error('MONITOR_RECOVERY_DISPATCH_UNCERTAIN');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(monitorErrorCode(error)); process.exitCode = 1; });
