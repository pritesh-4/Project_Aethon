import { candidateFacts, REVIEW_LABELS } from '../../lib/candidates.ts';
import type { Candidate } from '../../types/schemas.ts';

type Cell = string | number | boolean | null;

/** Text from a file header must not run as a formula when a spreadsheet opens the export. */
function cell(value: Cell): string {
  if (value == null) return '';
  if (typeof value !== 'string') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One line per candidate. What was not measured stays empty. */
export function candidatesCsv(
  candidates: Candidate[],
  targetOf: (candidate: Candidate) => string | null
): string {
  const rows = candidates.map((candidate): Record<string, Cell> => {
    const facts = candidateFacts(candidate);
    return {
      candidate_id: candidate.candidate_id,
      target: targetOf(candidate),
      observation_id: candidate.source_observation_ids[0] ?? null,
      synthetic: candidate.is_synthetic,
      priority_score: facts.score,
      priority: facts.priority.toLowerCase(),
      review_status: REVIEW_LABELS[candidate.status],
      frequency_mhz: facts.frequencyMHz,
      bandwidth_khz: facts.bandwidthKHz,
      duration_s: facts.durationSeconds,
      drift_rate_hz_per_s: facts.driftRateHzPerSec,
      drift_uncertainty_hz_per_s: facts.driftUncertaintyHzPerSec,
      snr_sigma: facts.snr,
      persistence: facts.persistence,
      flagged_fraction: facts.flaggedFraction,
      matches_interference_rule: facts.matchesInterference,
    };
  });
  if (rows.length === 0) return '';
  const lines = [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))];
  return lines.map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}
