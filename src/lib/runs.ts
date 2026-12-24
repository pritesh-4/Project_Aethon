import type { AnalysisRun, ApiErrorPayload, RunSummary } from '../types/schemas.ts';
import { getRun } from './api.ts';

const POLL_INTERVAL_MS = 700;
/** Each read already retries twice, so this rides out a backend restart of about half a minute. */
const MAX_FAILED_POLLS = 10;

export function isRunActive(run: AnalysisRun | null | undefined): boolean {
  return run?.status === 'pending' || run?.status === 'running';
}

/** Polls a run until it finishes. Aborting stops the polling, not the run. */
export async function followRun(
  run: AnalysisRun,
  onUpdate: (run: AnalysisRun) => void,
  signal: AbortSignal,
  intervalMs = POLL_INTERVAL_MS
): Promise<AnalysisRun> {
  let current = run;
  let failures = 0;
  while (isRunActive(current)) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    if (signal.aborted) break;
    try {
      const next = await getRun(current.observation_id, current.run_id);
      if (signal.aborted) break;
      current = next;
      failures = 0;
    } catch (error) {
      const { status } = error as ApiErrorPayload;
      const isRefusal = status != null && status >= 400 && status < 500;
      if (isRefusal || ++failures >= MAX_FAILED_POLLS) throw error;
      continue;
    }
    onUpdate(current);
  }
  return current;
}

/** The drift range a run covered, rounded for reading. Null when the run did not record it. */
export function searchedDrift(summary: RunSummary): { max: string; fullStrength: string } | null {
  const range = summary.drift_range_searched;
  if (!range) return null;
  const text = (rate: number) =>
    `±${rate.toLocaleString('en-US', { maximumSignificantDigits: 3 })} Hz/s`;
  return {
    max: text(range.max_hz_per_s),
    fullStrength: text(range.full_strength_up_to_hz_per_s),
  };
}

/** 'queued' to 'scoring' follow the stages that the server reports for a run. */
export type RunStage = 'idle' | 'queued' | 'scanning' | 'measuring' | 'scoring' | 'complete';

/** The stage to show for a run; a failed run stays at the stage where it stopped. */
export function stageOf(run: AnalysisRun | null, isActive: boolean): RunStage {
  if (!run) return isActive ? 'queued' : 'idle';
  if (run.status === 'completed' || run.status === 'completed_with_warnings') return 'complete';
  if (run.status === 'cancelled') return 'idle';
  const known: RunStage[] = ['scanning', 'measuring', 'scoring'];
  return known.find((stage) => stage === run.stage) ?? 'queued';
}
