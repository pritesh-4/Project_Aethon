import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { apiClient, fetchAllPages, getHealth, getRun, startRun } from '../src/lib/api.ts';
import {
  candidateFacts,
  formatDrift,
  NEXT_STATUSES,
  regionBox,
  viewAround,
} from '../src/lib/candidates.ts';
import { groupProblem, hitState, pointingRows } from '../src/lib/cadence.ts';
import { followRun, stageOf } from '../src/lib/runs.ts';
import { intensityRange } from '../src/lib/spectrogram.ts';
import { toRunConfig } from '../src/pages/Discover/utils.ts';
import {
  CandidateSchema,
  type AnalysisRun,
  type ApiErrorPayload,
  type CadenceHit,
  type CadencePointing,
  type Candidate,
} from '../src/types/schemas.ts';

const originalAdapter = apiClient.defaults.adapter;
afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
});

/** Answers requests from a list; a number is an HTTP error, null a broken connection. */
function answerWith(replies: unknown[]) {
  const requests: InternalAxiosRequestConfig[] = [];
  apiClient.defaults.adapter = async (config) => {
    requests.push(config);
    const reply = replies.length > 1 ? replies.shift() : replies[0];
    if (reply === null) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const status = typeof reply === 'number' ? reply : 200;
    const response = { data: reply, status, statusText: '', headers: {}, config };
    if (status >= 400) throw new AxiosError('failed', undefined, config, undefined, response);
    return response;
  };
  return requests;
}

const HEALTH = {
  status: 'healthy',
  service: 'aethon-backend',
  version: '1',
  environment: 'test',
  timestamp: '2026-01-01T00:00:00Z',
};

const RUN: AnalysisRun = {
  run_id: 'run_1',
  observation_id: 'obs_1',
  status: 'running',
  stage: 'scanning',
  progress_fraction: 0.2,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  config: {},
  candidate_ids: [],
  warnings: [],
};

const REGION = { time_start: 0, time_stop: 16, freq_start: 1000, freq_stop: 1010 };

function candidateWith(evidence: Partial<Candidate['evidence_items'][number]>[]): Candidate {
  return CandidateSchema.parse({
    candidate_id: 'cand_1',
    created_at_utc: '',
    updated_at_utc: '',
    source_observation_ids: ['obs_1'],
    target_region: REGION,
    physical_coordinates: { freq_center_hz: 1.42e9, bandwidth_hz: 28 },
    scientific_disclaimer: '',
    evidence_items: evidence.map((item, i) => ({
      evidence_id: `ev_${i}`,
      source_observation_id: 'obs_1',
      producing_module: 'test',
      method_and_version: 'test',
      created_at_utc: '',
      ...item,
    })),
  });
}

test('reads are retried after a lost connection, writes are not', async () => {
  const reads = answerWith([null, 503, HEALTH]);
  assert.equal((await getHealth()).status, 'healthy');
  assert.equal(reads.length, 3);

  const writes = answerWith([null]);
  await assert.rejects(startRun('obs_1'), { code: 'NETWORK_DISCONNECTED' });
  assert.equal(writes.length, 1);
});

test('a refused read is not retried', async () => {
  const requests = answerWith([404]);
  await assert.rejects(getHealth(), { status: 404 });
  assert.equal(requests.length, 1);
});

test('a reply that does not match its schema is an error', async () => {
  answerWith([{ ...RUN, progress_fraction: 'half' }]);
  await assert.rejects(getRun('obs_1', 'run_1'), { code: 'INVALID_RESPONSE' });
});

test('every page of a list is read', async () => {
  const data = Array.from({ length: 230 }, (_, i) => i);
  const pages: number[] = [];
  const all = await fetchAllPages(async ({ limit, offset }) => {
    pages.push(offset);
    return { items: data.slice(offset, offset + limit), total: data.length };
  });
  assert.deepEqual(all, data);
  assert.deepEqual(pages, [0, 100, 200]);
});

test('a run is followed to its end and reports real progress', async () => {
  answerWith([
    { ...RUN, progress_fraction: 0.5 },
    { ...RUN, stage: 'completed', status: 'completed', progress_fraction: 1 },
  ]);
  const seen: number[] = [];
  const finished = await followRun(
    RUN,
    (run) => seen.push(run.progress_fraction),
    new AbortController().signal,
    1
  );
  assert.equal(finished.status, 'completed');
  assert.deepEqual(seen, [0.5, 1]);
});

test('following stops when the run no longer exists', async () => {
  answerWith([404]);
  await assert.rejects(
    followRun(RUN, () => {}, new AbortController().signal, 1),
    (error: ApiErrorPayload) => error.status === 404
  );
});

test('run stages map to the progress steps', () => {
  assert.equal(stageOf(null, false), 'idle');
  assert.equal(stageOf(null, true), 'queued');
  assert.equal(stageOf(RUN, true), 'scanning');
  assert.equal(stageOf({ ...RUN, status: 'completed_with_warnings' }, false), 'complete');
});

test('search settings become the run configuration', () => {
  assert.deepEqual(toRunConfig({ sensitivity: 'standard', rejectTerrestrialRfi: false }), {
    apply_rfi_rules: false,
  });
  const high = toRunConfig({ sensitivity: 'high', rejectTerrestrialRfi: true });
  assert.equal(high.detection?.drift_integration?.min_snr, 5);
});

test('candidate facts come from the evidence, and missing ones stay null', () => {
  const empty = candidateFacts(candidateWith([]));
  assert.equal(empty.frequencyMHz, 1420);
  assert.equal(empty.score, null);
  assert.equal(empty.driftRateHzPerSec, null);
  assert.equal(empty.persistence, null);
  assert.equal(empty.matchesInterference, null);
  assert.equal(formatDrift(null), 'Not measured');

  const facts = candidateFacts(
    candidateWith([
      { evidence_type: 'drift', scores_or_parameters: { drift_rate_hz_per_s: 9 } },
      {
        evidence_type: 'drift',
        scores_or_parameters: { drift_rate_hz_per_s: 0, integrated_snr: 12 },
      },
      { evidence_type: 'rfi_rule', is_supportive: false, quality_or_limitations: 'GPS L1' },
    ])
  );
  assert.equal(facts.driftRateHzPerSec, 0, 'the latest run counts, and zero is a measurement');
  assert.equal(facts.snr, 12);
  assert.equal(facts.matchesInterference, true);
  assert.equal(facts.interferenceNote, 'GPS L1');
});

test('the interface never offers to go straight from unreviewed to interesting', () => {
  assert.ok(!NEXT_STATUSES.unreviewed.includes('interesting'));
  assert.ok(NEXT_STATUSES.under_review.includes('interesting'));
});

test('the view surrounds the region, stays inside the file and below the cell limit', () => {
  const view = viewAround(REGION, 16, 1_000_000);
  assert.deepEqual([view.time_start, view.time_stop], [0, 16]);
  assert.ok(view.frequency_start < 1000 && view.frequency_stop > 1010);

  const edge = viewAround({ ...REGION, freq_start: 0, freq_stop: 4 }, 16, 100);
  assert.deepEqual([edge.frequency_start, edge.frequency_stop], [0, 100]);

  const wide = viewAround(
    { time_start: 0, time_stop: 9000, freq_start: 0, freq_stop: 9000 },
    9000,
    9000
  );
  const cells = (wide.time_stop - wide.time_start) * (wide.frequency_stop - wide.frequency_start);
  assert.ok(cells <= 250_000);
});

test('the outline follows the region, with high frequencies on top', () => {
  const range = { time_start: 0, time_stop: 16, frequency_start: 1000, frequency_stop: 1100 };
  assert.deepEqual(regionBox(REGION, range), { left: 0, top: 0.9, width: 1, height: 0.1 });
  assert.equal(regionBox({ ...REGION, freq_start: 0, freq_stop: 5 }, range), null);
});

test('one bright spike does not set the colour scale', () => {
  const values = Array.from({ length: 50 }, (_, t) =>
    Array.from({ length: 50 }, (_, f): number | null => (t * 50 + f) % 10)
  );
  values[3][3] = 1e9;
  values[4][4] = null;
  assert.deepEqual(intensityRange(values), { low: 0, high: 9 });
  assert.equal(intensityRange([[null]]), null);
});

const HIT: CadenceHit = {
  observation_id: 'a',
  is_detected: false,
  snr: null,
  drift_rate_hz_per_s: null,
  center_freq_hz: null,
  expected_snr: 9,
  snr_threshold: 5,
  unusable_reason: null,
};
const POINTINGS: CadencePointing[] = (['ON', 'OFF'] as const).map((pointing_type, i) => ({
  observation_id: 'ab'[i],
  pointing_type,
  source_name: `S${i}`,
  start_mjd: 59000 + i,
  start_time_utc: null,
}));

test('a pointing that could not show the signal is not reported as an absence', () => {
  const unusable = { ...HIT, observation_id: 'b', unusable_reason: 'Outside the band.' };
  assert.equal(hitState(HIT), 'absent');
  assert.equal(hitState({ ...HIT, is_detected: true }), 'seen');
  assert.equal(hitState(unusable), 'not_counted');
  assert.deepEqual(pointingRows(POINTINGS, [HIT, unusable]), [
    ['1. ON S0', 'Not seen (expected 9.0 σ)'],
    ['2. OFF S1', 'Not counted. Outside the band.'],
  ]);
});

test('only an analysed ON observation and an OFF observation can be compared', () => {
  const observations: { id: string; last_analyzed_at?: string | null }[] = [
    { id: 'a', last_analyzed_at: null },
    { id: 'b' },
  ];
  assert.match(groupProblem({ a: 'ON' }, observations) ?? '', /one ON and one OFF/);
  assert.match(groupProblem({ a: 'ON', b: 'OFF' }, observations) ?? '', /not been analysed/);
  observations[0] = { id: 'a', last_analyzed_at: '2026-01-01T00:00:00Z' };
  assert.equal(groupProblem({ a: 'ON', b: 'OFF' }, observations), null);
});

test('the ON/OFF result is read from the evidence, and is null when the test was not made', () => {
  assert.equal(candidateFacts(candidateWith([])).cadence, null);
  const { cadence } = candidateFacts(
    candidateWith([
      {
        evidence_type: 'cadence',
        scores_or_parameters: {
          disposition_recommendation: 'LIKELY_RFI',
          pointings: POINTINGS,
          hits: [HIT],
        },
      },
    ])
  );
  assert.equal(cadence?.result.disposition_recommendation, 'LIKELY_RFI');
  assert.equal(cadence?.hits.length, 1);
});
