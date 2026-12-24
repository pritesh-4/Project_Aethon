import type { ReactNode } from 'react';

import { pointingRows, VERDICT_LABELS } from '@/lib/cadence.ts';
import {
  candidateFacts,
  factRows,
  formatDrift,
  formatMHz,
  formatPercent,
} from '@/lib/candidates.ts';
import { durationSeconds, formatDuration } from '@/lib/observations.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

export type StageId = 'observation' | 'signal' | 'interference' | 'score';

export const STAGES: { value: StageId; label: string }[] = [
  { value: 'observation', label: 'Observation' },
  { value: 'signal', label: 'Signal' },
  { value: 'interference', label: 'Interference' },
  { value: 'score', label: 'Score' },
];

export interface StageContent {
  question: string;
  summary: string;
  rows: [string, ReactNode][];
  notes: string[];
}

function observationStage(
  observation: ObservationRecordResponse,
  hasCandidate: boolean
): StageContent {
  const meta = observation.metadata;
  return {
    question: 'What was observed?',
    summary: hasCandidate
      ? 'The recorded power around the signal, without any marks or processing.'
      : 'The recorded power at the start of the observation.',
    rows: [
      ['Source', meta.source_name ?? 'Not recorded'],
      ['Telescope', meta.telescope_name ?? 'Not recorded'],
      ['Data', observation.is_synthetic ? 'Synthetic' : 'Observed'],
      ['First channel', formatMHz(meta.frequency_reference_mhz ?? null, 'Not recorded')],
      [
        'Channel width',
        meta.channel_spacing_mhz != null
          ? `${Number((Math.abs(meta.channel_spacing_mhz) * 1e6).toPrecision(4))} Hz`
          : 'Not recorded',
      ],
      ['Length', formatDuration(durationSeconds(observation))],
      ['File', observation.original_filename],
    ],
    notes: observation.warnings,
  };
}

/** Null when the stage needs a candidate and there is none. */
export function stageContent(
  stage: StageId,
  observation: ObservationRecordResponse,
  candidate: Candidate | null
): StageContent | null {
  if (stage === 'observation') return observationStage(observation, candidate != null);
  if (!candidate) return null;

  const facts = candidateFacts(candidate);
  if (stage === 'signal') {
    const warnings = candidate.current_assessment?.warnings ?? [];
    const summary =
      facts.driftRateHzPerSec != null
        ? `Power adds up along a straight path that drifts by ${formatDrift(facts.driftRateHzPerSec)}. The dashed line shows that path.`
        : 'The region stands out from the noise, but no drifting track was found in it.';
    return {
      question: 'What was measured?',
      summary: warnings.length
        ? `${summary} This is not a clean result: read the cautions below.`
        : summary,
      rows: factRows(facts).slice(1, 7),
      notes: warnings,
    };
  }
  if (stage === 'interference') {
    const matches = facts.matchesInterference;
    return {
      question: 'Could it come from Earth?',
      summary:
        matches == null
          ? 'The interference rules were switched off for this run.'
          : matches
            ? 'At least one interference rule matches, which lowers the score.'
            : 'No interference rule matches. That does not rule out an unknown transmitter.',
      rows: [
        ['Interference rules', matches == null ? 'Not applied' : matches ? 'Match' : 'No match'],
        ['Drift rate', formatDrift(facts.driftRateHzPerSec)],
        ['Flagged samples', formatPercent(facts.flaggedFraction)],
        [
          'ON/OFF test',
          facts.cadence
            ? VERDICT_LABELS[facts.cadence.result.disposition_recommendation]
            : 'Not made',
        ],
        ...(facts.cadence ? pointingRows(facts.cadence.pointings, facts.cadence.hits) : []),
      ],
      notes: [
        ...(matches && facts.interferenceNote ? [facts.interferenceNote] : []),
        ...(facts.cadence?.result.explanations ?? []),
      ],
    };
  }
  const assessment = candidate.current_assessment;
  return {
    question: 'Why this score?',
    summary: assessment?.explanation ?? 'This candidate has not been scored.',
    rows: [['Scoring policy', assessment?.policy_version ?? 'None']],
    notes: assessment?.warnings ?? [],
  };
}
