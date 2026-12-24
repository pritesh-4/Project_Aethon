/** Every typed client call against a running backend: a reply that breaks its schema throws. */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';

import { filterbankFile } from './filterbank_file.ts';

process.env.VITE_API_BASE_URL ??= 'http://127.0.0.1:8000/api';
const { api, apiClient } = await import('../src/lib/api.ts');
const { candidateFacts } = await import('../src/lib/candidates.ts');
const { guideFiles, ON_OFF_SET_ID } = await import('../src/lib/guide.ts');
const { followRun } = await import('../src/lib/runs.ts');

// The Node adapter cannot return the PDF as a Blob, as browsers do
apiClient.defaults.adapter = 'fetch';

let isReachable = false;
before(async () => {
  isReachable = await api.getHealth().then(
    () => true,
    () => false
  );
  if (!isReachable && process.env.REQUIRE_BACKEND === 'true') {
    assert.fail(`The backend at ${api.getBaseUrl()} is required but not reachable.`);
  }
});

test('demo, run, candidate, review and dossier replies match the client schemas', async (t) => {
  if (!isReachable) return t.skip('backend not running');

  const samples = await api.getDemoSamples();
  assert.ok(samples.some((s) => s.id === 'synthetic-drifting-beacon'));
  const set = await api.loadDemoSample(ON_OFF_SET_ID);
  const files = guideFiles(set.pointings.map((pointing) => pointing.observation));
  assert.equal(files.missing, 0, 'the guide must know the file names of the server');
  const { observation } = await api.loadDemoSample('synthetic-drifting-beacon');
  assert.equal(observation.is_synthetic, true);

  const stages = new Set<string>();
  const run = await followRun(
    await api.startRun(observation.id),
    (update) => stages.add(update.stage),
    new AbortController().signal,
    50
  );
  assert.match(run.status, /^completed/);
  assert.equal(run.progress_fraction, 1);
  assert.ok(run.candidate_ids.length > 0, 'the demo beacon must be found');
  assert.equal((await api.getRuns(observation.id)).items[0].run_id, run.run_id);
  assert.ok((await api.getAllRuns()).items.some((r) => r.run_id === run.run_id));
  assert.ok((await api.getObservation(observation.id)).last_analyzed_at);

  const candidate = await api.getCandidate(run.candidate_ids[0]);
  const facts = candidateFacts(candidate);
  assert.equal(candidate.is_synthetic, true);
  for (const name of ['score', 'frequencyMHz', 'driftRateHzPerSec', 'snr', 'persistence'] as const)
    assert.equal(typeof facts[name], 'number', `${name} must be measured`);
  assert.notEqual(facts.matchesInterference, null);

  const { items } = await api.getCandidates({ observation_id: observation.id });
  assert.ok(items.some((c) => c.candidate_id === candidate.candidate_id));

  if (candidate.status === 'unreviewed') {
    await assert.rejects(
      api.reviewCandidate(candidate.candidate_id, { new_status: 'interesting' }),
      'an unreviewed candidate cannot be called interesting'
    );
    const { candidate: updated } = await api.reviewCandidate(candidate.candidate_id, {
      new_status: 'under_review',
    });
    assert.equal(updated.status, 'under_review');
  }
  assert.ok((await api.downloadCandidatePdf(candidate.candidate_id)).size > 1000);

  // Another band: the comparison must say that it cannot tell, not that the signal is absent
  const { observation: other } = await api.loadDemoSample('real-gbt-hip35136');
  const report = await api.compareCadence([observation.id], [other.id]);
  assert.ok(report.comparisons.length > 0);
  for (const { result, hits } of report.comparisons) {
    assert.equal(result.disposition_recommendation, 'INCONCLUSIVE');
    assert.ok(hits.find((h) => h.observation_id === other.id)?.unusable_reason);
  }
  const compared = await api.getCandidate(report.comparisons[0].candidate_id);
  assert.ok(candidateFacts(compared).cadence, 'the comparison is stored with the candidate');
});

test('slice and catalogue replies match the client schemas', async (t) => {
  if (!isReachable) return t.skip('backend not running');
  const { observation } = await api.loadDemoSample('synthetic-drifting-beacon');
  const slice = await api.getObservationSlice(observation.id, {
    time_start: 0,
    time_stop: 4,
    frequency_start: 0,
    frequency_stop: 8,
  });
  assert.deepEqual(slice.matrix_shape, [4, 8]);
  await api.getPublicDatasetStatus();
});

test('an uploaded observation can be deleted', async (t) => {
  if (!isReachable) return t.skip('backend not running');
  const bytes = new Uint8Array(filterbankFile('DELETE-ME'));
  const { id } = await api.uploadObservation(new File([bytes], 'delete_me.fil'));
  await api.deleteObservation(id);
  await assert.rejects(api.getObservation(id), { status: 404 });
});

test('the blc1 walkthrough matches its schema and is labelled as simulated', async (t) => {
  if (!isReachable) return t.skip('backend not running');
  const study = await api.getBlc1Walkthrough();
  assert.equal(study.is_simulated, true);
  assert.equal(study.signal_cadence.result.disposition_recommendation, 'ON_TARGET_ONLY');
  assert.equal(study.lookalike_cadence.result.disposition_recommendation, 'LIKELY_RFI');
});
