import type { Candidate, ObservationRecordResponse } from '../types/schemas.ts';

export const nameOf = (observation: ObservationRecordResponse): string =>
  observation.metadata.source_name || observation.original_filename;

/** Null when the file does not say how long it is. */
export function durationSeconds({ metadata }: ObservationRecordResponse): number | null {
  const { time_sample_count: samples, time_step_seconds: step } = metadata;
  return samples == null || step == null ? null : samples * step;
}

export function formatDuration(seconds: number | null, missing = 'Not recorded'): string {
  if (seconds == null) return missing;
  if (seconds < 60) return `${Number(seconds.toPrecision(3))} s`;
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
}

export const formatUtc = (iso: string): string => `${iso.replace('T', ' ').slice(0, 16)} UTC`;

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The band a file covers. Null when its header does not say. */
export function bandOf({
  metadata,
}: ObservationRecordResponse): [low: number, high: number] | null {
  const { frequency_min_mhz: low, frequency_max_mhz: high } = metadata;
  return low == null || high == null || high < low ? null : [low, high];
}

export const byScore = (a: Candidate, b: Candidate): number =>
  (b.current_assessment?.overall_score ?? -1) - (a.current_assessment?.overall_score ?? -1);

export function candidatesByObservation(candidates: Candidate[]): Map<string, Candidate[]> {
  const linked = new Map<string, Candidate[]>();
  for (const candidate of [...candidates].sort(byScore)) {
    for (const id of candidate.source_observation_ids) {
      linked.set(id, [...(linked.get(id) ?? []), candidate]);
    }
  }
  return linked;
}

export const hasPosition = ({ metadata }: ObservationRecordResponse): boolean =>
  metadata.ra_deg != null && metadata.dec_deg != null;
