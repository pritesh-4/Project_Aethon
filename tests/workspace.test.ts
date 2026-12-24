import test from 'node:test';
import assert from 'node:assert/strict';

import { rolesFromUrl, rolesToUrl } from '../src/lib/cadence.ts';
import { driftAxis } from '../src/lib/earthMotion.ts';
import { guideCandidate, guideFiles, guidePath, searchState } from '../src/lib/guide.ts';
import { cutNote, formatOffset, stripPosition } from '../src/lib/lookAlikes.ts';
import { searchedDrift } from '../src/lib/runs.ts';
import { oncePer, shortcutIndex } from '../src/lib/keys.ts';
import { formatDec, formatRa, galacticToEquatorial, projectSky } from '../src/lib/sky.ts';
import { sortRows } from '../src/lib/sort.ts';
import { flattenBand, profiles } from '../src/lib/spectrogram.ts';
import { candidatesCsv } from '../src/pages/Candidates/csv.ts';
import {
  EarthMotionSchema,
  LookAlikesSchema,
  RunSummarySchema,
  type AnalysisRun,
  type Candidate,
  type DemoSampleInfo,
  type ObservationRecordResponse,
} from '../src/types/schemas.ts';

const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not near ${expected}`);

test('The sky map puts 12 h in the middle and larger right ascension to the left', () => {
  assert.deepEqual(projectSky(180, 0), { x: 0, y: -0 });
  assert.ok(projectSky(200, 0).x < 0 && projectSky(160, 0).x > 0);
  near(projectSky(0, 0).x, 1, 1e-9);
  near(projectSky(180, 90).y, -0.5, 1e-9);
  near(projectSky(40, -90).y, 0.5, 1e-9);
});

test('The Milky Way line passes through the known galactic centre and pole', () => {
  const centre = galacticToEquatorial(0, 0);
  near(centre.ra, 266.405, 0.01);
  near(centre.dec, -28.936, 0.01);
  near(galacticToEquatorial(0, 90).dec, 27.128, 0.01);
  assert.equal(formatRa(359.99), '0 h 00 min');
  assert.equal(formatDec(-28.936), '−28.9°');
});

test('Rows without a value sort last in both directions', () => {
  const rows = [{ v: 2 }, { v: null }, { v: 1 }];
  const columns = [{ key: 'v', sortValue: (row: { v: number | null }) => row.v }];
  const order = (isDescending: boolean) =>
    sortRows(rows, columns, { key: 'v', isDescending }).map((row) => row.v);
  assert.deepEqual(order(false), [1, 2, null]);
  assert.deepEqual(order(true), [2, 1, null]);
  assert.deepEqual(rows[0], { v: 2 }, 'the list that was passed in stays as it is');
});

test('Flattening removes the band slope, keeps a steady line and leaves gaps empty', () => {
  const channels = 64;
  const values = Array.from({ length: 5 }, () =>
    Array.from({ length: channels }, (_, f): number | null => f * 0.1 + (f === 32 ? 10 : 0))
  );
  values[2][7] = null;
  const flat = flattenBand(values);
  near(flat[0][32] as number, 10, 0.2);
  near(flat[0][20] as number, 0, 0.2);
  assert.equal(flat[2][7], null);
  assert.equal(values[0][32], 13.2, 'the loaded data stay unchanged');
});

test('Side profiles average the visible cells and skip missing ones', () => {
  const view = { t0: 1, f0: 0, times: 2, channels: 2 };
  assert.deepEqual(
    profiles(
      [
        [9, 9],
        [1, null],
        [3, null],
      ],
      view
    ),
    { spectrum: [2, null], series: [1, 3] }
  );
});

test('The CSV export leaves missing values empty and defuses formulas', () => {
  const candidate = {
    candidate_id: 'CAND-1',
    source_observation_ids: ['OBS-1'],
    target_region: { time_start: 0, time_stop: 4, freq_start: 0, freq_stop: 8 },
    evidence_items: [],
    physical_coordinates: {},
    status: 'unreviewed',
    is_synthetic: false,
    current_assessment: null,
  } as unknown as Candidate;
  const [head, line] = candidatesCsv([candidate], () => '=1+1,"x"').split('\r\n');
  const cells = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  assert.equal(cells.length, head.split(',').length);
  assert.equal(cells[1], `"'=1+1,""x"""`);
  assert.equal(cells[head.split(',').indexOf('snr_sigma')], '');
  assert.equal(
    candidatesCsv([], () => null),
    ''
  );
});

test('A held or modified number key makes no review decision', () => {
  const press = (key: string, extra = {}) =>
    shortcutIndex({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
  assert.equal(press('1'), 0);
  assert.equal(press('1', { repeat: true }), null);
  assert.equal(press('1', { ctrlKey: true }), null);
  assert.equal(press('5'), null);
});

test('A second save for the same record is dropped until the first one ends', async () => {
  let calls = 0;
  let finish = () => {};
  const task = () => {
    calls++;
    return new Promise<void>((resolve) => (finish = resolve));
  };
  const first = oncePer('a', task);
  await oncePer('a', task);
  assert.equal(calls, 1);
  finish();
  await first;
  const failed = oncePer('a', () => Promise.reject(new Error('offline')));
  await assert.rejects(failed);
  const again = oncePer('a', task);
  assert.equal(calls, 2, 'a failed save does not block the next one');
  finish();
  await again;
});

test('ON/OFF roles survive the address, and equal roles read the same', () => {
  assert.deepEqual(rolesFromUrl('b,a', 'c'), { b: 'ON', a: 'ON', c: 'OFF' });
  assert.deepEqual(rolesToUrl({ b: 'ON', c: 'OFF', a: 'ON' }), { on: 'a,b', off: 'c' });
  assert.deepEqual(rolesFromUrl('', ''), {});
});

test('An Earth-motion reply keeps unknown values as null and refuses a missing one', () => {
  const reply = {
    candidate_id: 'cand_1',
    telescope: null,
    expected_drift_hz_per_s: null,
    rotation_drift_hz_per_s: null,
    orbit_drift_hz_per_s: null,
    measured_drift_hz_per_s: 0,
    measured_uncertainty_hz_per_s: null,
    resolution_hz_per_s: null,
    comparison: 'unavailable',
    explanation: 'The telescope is unknown.',
  };
  assert.equal(EarthMotionSchema.parse(reply).expected_drift_hz_per_s, null);
  const short = { ...reply, orbit_drift_hz_per_s: undefined };
  assert.equal(EarthMotionSchema.safeParse(short).success, false);
  assert.equal(EarthMotionSchema.safeParse({ ...reply, comparison: 'alien' }).success, false);
});

test('The drift axis always holds zero and the expected drift', () => {
  const near = driftAxis(-0.3, -0.35, 0.02);
  assert.equal(near.measured, 'on');
  assert.ok(near.min < -0.37 && near.max > 0);
  assert.equal(near.barIsCut, false);

  const far = driftAxis(0.2, 31_000, 500);
  assert.equal(far.measured, 'above');
  assert.equal(far.bar, null);
  assert.ok(far.max < 1, 'a huge measurement does not squeeze the expected drift');
  assert.equal(driftAxis(0.2, -31_000, null).measured, 'below');

  const vague = driftAxis(0.2, 0.3, 100);
  assert.equal(vague.measured, 'on');
  assert.equal(vague.barIsCut, true);
  assert.ok(vague.max <= 2);

  const still = driftAxis(0, 0, null);
  assert.ok(still.min < 0 && still.max > 0);
});

test('A look-alike reply keeps an unsearched count null and refuses an unknown kind', () => {
  const reply = {
    candidate_id: 'cand_1',
    status: 'not_applicable',
    drift_rate_hz_per_s: 0,
    tolerance_hz_per_s: null,
    searched_from_hz: null,
    searched_to_hz: null,
    total_matches: null,
    matches: [],
    explanation: 'No measurable drift.',
  };
  assert.equal(LookAlikesSchema.parse(reply).total_matches, null);
  const match = {
    frequency_hz: 1.4e9,
    offset_hz: -5,
    drift_rate_hz_per_s: 0.2,
    kind: 'harmonic',
    integrated_snr: 12,
    candidate_id: null,
  };
  assert.equal(LookAlikesSchema.safeParse({ ...reply, matches: [match] }).success, false);
  assert.equal(
    LookAlikesSchema.safeParse({ ...reply, matches: [{ ...match, kind: 'mirrored' }] }).success,
    true
  );
});

test('The frequency strip places only what lies in the searched range', () => {
  assert.equal(stripPosition(150, 100, 200), 0.5);
  assert.equal(stripPosition(200, 100, 200), 1);
  assert.equal(stripPosition(201, 100, 200), null);
  assert.equal(stripPosition(100, 100, 100), null);
  assert.equal(formatOffset(1_250_000), '+1.25 MHz');
  assert.equal(formatOffset(-2500), '-2.5 kHz');
  assert.equal(formatOffset(40), '+40 Hz');
  assert.equal(cutNote(60, 50), 'The list shows the strongest 50 of 60.');
  assert.equal(cutNote(50, 50), null);
  assert.equal(cutNote(null, 0), null);
});

test('The searched drift range is shown only when a run recorded it', () => {
  const summary = {
    tiles_scanned: 1,
    cells_scanned: 2240,
    windows_evaluated: 1,
    windows_flagged: 0,
    hits_found: 0,
    hits_not_promoted: 0,
    candidates_saved: 0,
    is_synthetic: false,
    duration_seconds: 1,
  };
  const range = { max_hz_per_s: 5930.73977, full_strength_up_to_hz_per_s: 2664.535259 };
  const present = RunSummarySchema.parse({ ...summary, drift_range_searched: range });
  assert.deepEqual(searchedDrift(present), { max: '±5,930 Hz/s', fullStrength: '±2,660 Hz/s' });
  const empty = RunSummarySchema.parse({ ...summary, drift_range_searched: null });
  assert.equal(searchedDrift(empty), null);
  assert.equal(searchedDrift(RunSummarySchema.parse(summary)), null);
});

const setFiles = [1, 2, 3, 4, 5, 6].map(
  (n) =>
    ({
      id: `o${n}`,
      original_filename: `synthetic_on_off_set_${n}_${n % 2 ? 'on' : 'off'}.fil`,
      is_synthetic: true,
    }) as ObservationRecordResponse
);
const runOf = (id: string, status: string, extra = {}) =>
  ({ observation_id: id, status, progress_fraction: 0, ...extra }) as AnalysisRun;

test('The guide finds the files of its set and says how many are gone', () => {
  const files = guideFiles([...setFiles].reverse());
  assert.deepEqual(
    [files.on.map((o) => o.id), files.off.map((o) => o.id)],
    [
      ['o1', 'o3', 'o5'],
      ['o2', 'o4', 'o6'],
    ]
  );
  assert.equal(files.missing, 0);
  const none = { a: null, c: null };
  assert.equal(guidePath(1, files, none), '/observatory?id=o1&guide=1');
  assert.equal(guidePath(2, files, none), '/cadence?on=o1%2Co3%2Co5&off=o2%2Co4%2Co6&guide=2');
  assert.equal(guidePath(3, files, none), null, 'signal A does not exist yet');
  const damaged = guideFiles(setFiles.slice(1));
  assert.equal(damaged.missing, 1);
  assert.equal(guidePath(1, damaged, none), null);
  const uploaded = setFiles.map((o) => ({ ...o, is_synthetic: false }));
  assert.equal(guideFiles(uploaded).missing, 6, 'a real file with this name is not the set');
});

test('The guide reports waiting, running, failed and finished searches', () => {
  const { on } = guideFiles(setFiles);
  assert.deepEqual(searchState(on, []), { state: 'open', count: 3 });
  const done = runOf('o1', 'completed', { results_summary: {} });
  assert.deepEqual(
    searchState(on, [
      runOf('o5', 'pending'),
      runOf('o3', 'running', { progress_fraction: 0.456 }),
      done,
    ]),
    { state: 'active', file: 2, percent: 46 }
  );
  const failed = runOf('o3', 'failed', { error_message: 'Disk full.' });
  assert.deepEqual(searchState(on, [failed, done]), {
    state: 'failed',
    file: 2,
    reason: 'Disk full.',
  });
  const analysed = on.map((o) => ({ ...o, last_analyzed_at: '2026-01-01T00:00:00Z' }));
  assert.deepEqual(searchState(analysed, [failed]), { state: 'done' }, 'earlier results count');
});

test('The guide finds a signal in the first file only, near its frequency', () => {
  const sample = { signals: [{ label: 'C', frequency_mhz: 1476.2373 }] } as DemoSampleInfo;
  const candidate = (id: string, observation: string, hz: unknown) =>
    ({
      candidate_id: id,
      source_observation_ids: [observation],
      physical_coordinates: { freq_center_hz: hz },
    }) as unknown as Candidate;
  const found = guideCandidate('C', sample, setFiles[0], [
    candidate('other-file', 'o3', 1476_237_300),
    candidate('no-frequency', 'o1', undefined),
    candidate('look-alike', 'o1', 1476_260_500),
    candidate('c', 'o1', 1476_237_310),
  ]);
  assert.equal(found?.candidate_id, 'c');
  assert.equal(guideCandidate('A', sample, setFiles[0], []), null);
});
