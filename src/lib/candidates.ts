import type {
  CadenceHit,
  CadencePointing,
  CadenceResult,
  Candidate,
  CandidateStatus,
  EvidenceItem,
  EvidenceType,
} from '../types/schemas.ts';

export type CandidatePriority = 'HIGH' | 'MEDIUM' | 'LOW';

/** What the server measured for a candidate. Null means it was not measured. */
export interface CandidateFacts {
  score: number | null;
  priority: CandidatePriority;
  frequencyMHz: number | null;
  bandwidthKHz: number | null;
  durationSeconds: number | null;
  driftRateHzPerSec: number | null;
  driftUncertaintyHzPerSec: number | null;
  /** Power summed along the drift path, in noise standard deviations (not decibels). */
  snr: number | null;
  persistence: number | null;
  flaggedFraction: number | null;
  /** Null when the interference rules were not applied. */
  matchesInterference: boolean | null;
  interferenceNote: string | null;
  /** Result of the ON/OFF test. Null when it was not made. */
  cadence: { result: CadenceResult; pointings: CadencePointing[]; hits: CadenceHit[] } | null;
}

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const scaled = (value: unknown, divisor: number): number | null => {
  const number = asNumber(value);
  return number == null ? null : number / divisor;
};

function cadenceOf(evidence?: EvidenceItem): CandidateFacts['cadence'] {
  // Evidence values are free-form in the schema; the server writes this item in one piece
  const values = evidence?.scores_or_parameters as unknown as
    (CadenceResult & { pointings?: CadencePointing[]; hits?: CadenceHit[] }) | undefined;
  if (!values?.pointings || !values.hits) return null;
  return { result: values, pointings: values.pointings, hits: values.hits };
}

export function candidateFacts(candidate: Candidate): CandidateFacts {
  // Later runs append evidence, so the last item of a type is the current one
  const latest = (type: EvidenceType) =>
    candidate.evidence_items.filter((e) => e.evidence_type === type).at(-1);
  const drift = latest('drift');
  const driftValues = drift?.is_supportive ? drift.scores_or_parameters : {};
  const rules = latest('rfi_rule');
  const coordinates = candidate.physical_coordinates;
  const band = candidate.current_assessment?.priority_band;

  return {
    score: candidate.current_assessment?.overall_score ?? null,
    priority:
      band === 'high' || band === 'exceptional' ? 'HIGH' : band === 'moderate' ? 'MEDIUM' : 'LOW',
    frequencyMHz: scaled(coordinates.freq_center_hz, 1e6),
    bandwidthKHz: scaled(coordinates.bandwidth_hz, 1e3),
    durationSeconds: asNumber(coordinates.duration_s),
    driftRateHzPerSec: asNumber(driftValues.drift_rate_hz_per_s),
    driftUncertaintyHzPerSec: asNumber(driftValues.uncertainty_hz_per_s),
    snr: asNumber(driftValues.integrated_snr),
    persistence: asNumber(latest('temporal')?.scores_or_parameters.temporal_persistence),
    flaggedFraction: asNumber(latest('quality')?.scores_or_parameters.flagged_fraction),
    matchesInterference: rules ? !rules.is_supportive : null,
    interferenceNote: rules?.quality_or_limitations || null,
    cadence: cadenceOf(latest('cadence')),
  };
}

export function formatMHz(value: number | null, missing = 'Unavailable'): string {
  return value == null ? missing : `${value.toFixed(4)} MHz`;
}

export function formatKHz(value: number | null, missing = 'Unavailable'): string {
  return value == null ? missing : `${Number(value.toPrecision(3))} kHz`;
}

export function formatSnr(value: number | null, missing = 'Not measured'): string {
  return value == null ? missing : `${value.toFixed(1)} σ`;
}

export const REVIEW_LABELS: Record<CandidateStatus, string> = {
  unreviewed: 'Not reviewed',
  under_review: 'In review',
  needs_more_data: 'Needs more data',
  likely_interference: 'Likely interference',
  interesting: 'Interesting',
  dismissed: 'Dismissed',
};

/** Mirrors VALID_TRANSITIONS in backend/app/candidates/review.py. */
export const NEXT_STATUSES: Record<CandidateStatus, CandidateStatus[]> = {
  unreviewed: ['under_review', 'likely_interference', 'dismissed'],
  under_review: ['interesting', 'needs_more_data', 'likely_interference', 'dismissed'],
  needs_more_data: ['interesting', 'under_review', 'likely_interference', 'dismissed'],
  likely_interference: ['under_review', 'interesting', 'dismissed'],
  interesting: ['under_review', 'likely_interference', 'dismissed'],
  dismissed: ['under_review'],
};

/** Three significant digits: drift rates range from millihertz to kilohertz per second. */
export function formatDrift(rate: number | null, missing = 'Not measured'): string {
  if (rate == null) return missing;
  return `${rate > 0 ? '+' : ''}${Number(rate.toPrecision(3))} Hz/s`;
}

export function formatPercent(fraction: number | null, missing = 'Not measured'): string {
  return fraction == null ? missing : `${(fraction * 100).toFixed(1)}%`;
}

/** The measurements of a candidate as label and value, for display. */
export function factRows(facts: CandidateFacts): [string, string][] {
  const { driftUncertaintyHzPerSec: uncertainty, matchesInterference } = facts;
  return [
    ['Priority score', facts.score != null ? `${facts.score.toFixed(1)} / 100` : 'Not scored'],
    ['Frequency', formatMHz(facts.frequencyMHz)],
    ['Bandwidth', formatKHz(facts.bandwidthKHz)],
    ['Drift rate', formatDrift(facts.driftRateHzPerSec)],
    [
      'Drift uncertainty',
      uncertainty != null ? `±${Number(uncertainty.toPrecision(2))} Hz/s` : 'Not measured',
    ],
    ['Integrated SNR', formatSnr(facts.snr)],
    ['Persistence', formatPercent(facts.persistence)],
    ['Flagged samples', formatPercent(facts.flaggedFraction)],
    [
      'Interference rules',
      matchesInterference == null ? 'Not applied' : matchesInterference ? 'Match' : 'No match',
    ],
  ];
}

export type Region = Candidate['target_region'];

interface SliceRange {
  time_start: number;
  time_stop: number;
  frequency_start: number;
  frequency_stop: number;
}

/** The part of the observation to load so that a region is visible with its surroundings. */
export function viewAround(region: Region, timeCount: number, channelCount: number): SliceRange {
  const window = (start: number, stop: number, total: number, min: number, max: number) => {
    const size = Math.min(total, Math.max(min, Math.min(max, Math.ceil((stop - start) * 1.5))));
    const first = Math.round((start + stop - size) / 2);
    const clamped = Math.max(0, Math.min(total - size, first));
    return [clamped, clamped + size];
  };
  // 512 x 384 stays below the server's limit of 250,000 cells per slice
  const [time_start, time_stop] = window(region.time_start, region.time_stop, timeCount, 64, 512);
  const [frequency_start, frequency_stop] = window(
    region.freq_start,
    region.freq_stop,
    channelCount,
    128,
    384
  );
  return { time_start, time_stop, frequency_start, frequency_stop };
}

/**
 * Where a region sits in a plot of the given range, as fractions of the plot area.
 * Time runs to the right and the highest frequency is at the top. Null when out of view.
 */
export function regionBox(
  region: Region,
  range: SliceRange
): { left: number; top: number; width: number; height: number } | null {
  const times = range.time_stop - range.time_start;
  const channels = range.frequency_stop - range.frequency_start;
  const left = Math.max(region.time_start, range.time_start);
  const right = Math.min(region.time_stop, range.time_stop);
  const low = Math.max(region.freq_start, range.frequency_start);
  const high = Math.min(region.freq_stop, range.frequency_stop);
  if (right <= left || high <= low) return null;
  return {
    left: (left - range.time_start) / times,
    top: (range.frequency_stop - high) / channels,
    width: (right - left) / times,
    height: (high - low) / channels,
  };
}
