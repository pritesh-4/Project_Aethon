import type {
  AnalysisRun,
  Candidate,
  DemoSampleInfo,
  ObservationRecordResponse,
} from '../types/schemas.ts';
import { loadDemoSample, startRun } from './api.ts';
import { rolesToUrl, type Role } from './cadence.ts';
import { putObservation, refreshRuns } from './records.ts';
import { isRunActive } from './runs.ts';

export const ON_OFF_SET_ID = 'synthetic-on-off-set';
export const GUIDE_STEPS = 5;

/** The server names the files of the set this way (backend/app/datasets/on_off_set.py). */
const FILES = (['on', 'off', 'on', 'off', 'on', 'off'] as const).map((role, index) => ({
  name: `synthetic_on_off_set_${index + 1}_${role}.fil`,
  role: role.toUpperCase() as Role,
}));

export interface GuideFiles {
  on: ObservationRecordResponse[];
  off: ObservationRecordResponse[];
  missing: number;
}

export function guideFiles(observations: ObservationRecordResponse[]): GuideFiles {
  const files = FILES.flatMap(({ name, role }) => {
    const file = observations.find((o) => o.is_synthetic && o.original_filename === name);
    return file ? [{ file, role }] : [];
  });
  const of = (role: Role) => files.filter((f) => f.role === role).map(({ file }) => file);
  return { on: of('ON'), off: of('OFF'), missing: FILES.length - files.length };
}

export type SearchState =
  | { state: 'done' }
  | { state: 'active'; file: number; percent: number }
  | { state: 'failed'; file: number; reason: string }
  | { state: 'open'; count: number };

/** How far the search of the ON files is. Runs come newest first. */
export function searchState(on: ObservationRecordResponse[], runs: AnalysisRun[]): SearchState {
  const files = on.map((o, index) => {
    const run = runs.find((r) => r.observation_id === o.id);
    // The record of the observation can be older than that of the run
    const isSearched = o.last_analyzed_at != null || run?.results_summary != null;
    return { run, isSearched, file: index + 1 };
  });
  const active = files.filter(({ run }) => isRunActive(run));
  const current = active.find(({ run }) => run?.status === 'running') ?? active[0];
  if (current?.run) {
    const percent = Math.round(current.run.progress_fraction * 100);
    return { state: 'active', file: current.file, percent };
  }
  const open = files.filter(({ isSearched }) => !isSearched);
  const failed = open.find(({ run }) => run?.status === 'failed');
  if (failed) {
    const reason = failed.run?.error_message ?? 'The server gave no reason.';
    return { state: 'failed', file: failed.file, reason };
  }
  return open.length > 0 ? { state: 'open', count: open.length } : { state: 'done' };
}

/** The spacing of the planted signals is over 10 kHz, and none moves 1 kHz during the set. */
const TOLERANCE_HZ = 1000;

/** The candidate that the search made of a planted signal in the first ON file. */
export function guideCandidate(
  label: string,
  sample: DemoSampleInfo,
  first: ObservationRecordResponse,
  candidates: Candidate[]
): Candidate | null {
  const signal = sample.signals.find((s) => s.label === label);
  if (!signal) return null;
  const distance = ({ physical_coordinates }: Candidate) =>
    Math.abs(Number(physical_coordinates.freq_center_hz) - signal.frequency_mhz * 1e6);
  return (
    candidates.find(
      (c) => c.source_observation_ids.includes(first.id) && distance(c) < TOLERANCE_HZ
    ) ?? null
  );
}

/** Address of a step, or null while something that it shows does not exist. */
export function guidePath(
  step: number,
  files: GuideFiles,
  signals: { a: Candidate | null; c: Candidate | null }
): string | null {
  if (files.missing > 0) return null;
  if (step === 1) return `/observatory?id=${files.on[0].id}&guide=1`;
  if (step === 2) {
    const roles = Object.fromEntries([
      ...files.on.map((o) => [o.id, 'ON'] as const),
      ...files.off.map((o) => [o.id, 'OFF'] as const),
    ]);
    return `/cadence?${new URLSearchParams({ ...rolesToUrl(roles), guide: '2' }).toString()}`;
  }
  const candidate = step === 3 ? signals.a : signals.c;
  const stage = step === 5 ? 'score' : 'interference';
  return candidate && `/analysis/${candidate.candidate_id}?stage=${stage}&guide=${step}`;
}

/** Queues a search of each observation; the server works through them one by one. */
export async function searchFiles(ids: string[]): Promise<void> {
  try {
    for (const id of ids) await startRun(id);
  } finally {
    await refreshRuns();
  }
}

/** Stores the files that are missing, starts the searches that are, and returns the first step. */
export async function loadGuide(): Promise<string> {
  const { observation, pointings } = await loadDemoSample(ON_OFF_SET_ID);
  pointings.forEach((pointing) => putObservation(pointing.observation));
  await searchFiles(
    pointings
      .filter(({ role, observation: o }) => role === 'ON' && !o.last_analyzed_at)
      .map(({ observation: o }) => o.id)
  );
  return `/observatory?id=${observation.id}&guide=1`;
}
