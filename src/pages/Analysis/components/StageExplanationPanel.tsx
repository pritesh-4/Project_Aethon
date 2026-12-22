import { Link } from 'react-router';

import { FactList } from '@/components/FactList.tsx';
import { pointingRows, VERDICT_LABELS } from '@/lib/cadence.ts';
import {
  candidateFacts,
  factRows,
  formatDrift,
  formatMHz,
  formatPercent,
} from '@/lib/candidates.ts';
import type { AnalysisStageId, AnalysisSubject } from '../types.ts';

export interface StageExplanationPanelProps {
  subject: AnalysisSubject;
  activeStage: AnalysisStageId;
}

interface StageContent {
  question: string;
  summary: string;
  rows: [string, string][];
  notes?: string[];
}

/** Points add up to at most 100; the multipliers then scale the sum. */
const CONTRIBUTION_LABELS: Record<string, string> = {
  anomaly_evidence: 'Detection strength',
  doppler_drift: 'Drift coherence',
  temporal_persistence: 'Persistence',
  data_quality: 'Data quality',
  recurrence_bonus: 'Seen again',
  cadence_multiplier: 'ON/OFF comparison',
  rfi_multiplier: 'Interference rules',
};

function buildContent(
  { observation, candidate }: AnalysisSubject,
  stage: AnalysisStageId
): StageContent | null {
  const meta = observation.metadata;
  if (stage === 'observation') {
    const samples = meta.time_sample_count;
    const step = meta.time_step_seconds;
    return {
      question: 'What was observed?',
      summary: candidate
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
        [
          'Duration',
          samples != null && step != null
            ? `${Number((samples * step).toPrecision(4))} s`
            : 'Not recorded',
        ],
        ['File', observation.original_filename],
      ],
      notes: observation.warnings,
    };
  }
  if (!candidate) return null;

  const facts = candidateFacts(candidate);
  const assessment = candidate.current_assessment;
  if (stage === 'signal') {
    return {
      question: 'What was measured?',
      summary:
        facts.driftRateHzPerSec != null
          ? `Power adds up along a straight path that drifts by ${formatDrift(facts.driftRateHzPerSec)}. The dashed line shows that path.`
          : 'The region stands out from the noise, but no drifting track was found in it.',
      rows: factRows(facts).slice(1, 7),
    };
  }
  if (stage === 'interference') {
    return {
      question: 'Could it come from Earth?',
      summary:
        facts.matchesInterference == null
          ? 'The interference rules were switched off for this run.'
          : facts.matchesInterference
            ? 'At least one interference rule matches, which lowers the score.'
            : 'No interference rule matches. That does not rule out an unknown transmitter.',
      rows: [
        [
          'Interference rules',
          facts.matchesInterference == null
            ? 'Not applied'
            : facts.matchesInterference
              ? 'Match'
              : 'No match',
        ],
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
        ...(facts.matchesInterference && facts.interferenceNote ? [facts.interferenceNote] : []),
        ...(facts.cadence?.result.explanations ?? []),
      ],
    };
  }
  return {
    question: 'Why this score?',
    summary: assessment?.explanation ?? 'This candidate has not been scored.',
    rows: [
      ...Object.entries(assessment?.component_contributions ?? {}).map(
        ([name, value]): [string, string] => [
          CONTRIBUTION_LABELS[name] ?? name,
          name.endsWith('_multiplier') ? `× ${value.toFixed(2)}` : `${value.toFixed(1)} points`,
        ]
      ),
      ['Score', facts.score != null ? `${facts.score.toFixed(1)} / 100` : 'Not scored'],
      ['Scoring policy', assessment?.policy_version ?? 'None'],
    ],
    notes: assessment?.warnings,
  };
}

export function StageExplanationPanel({ subject, activeStage }: StageExplanationPanelProps) {
  const content = buildContent(subject, activeStage);
  if (!content) {
    return (
      <p className="text-xs text-[#56616A] leading-relaxed">
        No candidate was found in this observation yet.{' '}
        <Link to="/discover" className="text-[#376A9B] underline underline-offset-2">
          Run an analysis
        </Link>{' '}
        to search it.
      </p>
    );
  }
  return (
    <div className="font-sans space-y-3">
      <h2 className="text-xl font-normal tracking-tight text-[#17202A] font-serif">
        {content.question}
      </h2>
      <p className="text-xs text-[#56616A] leading-relaxed">{content.summary}</p>
      <FactList rows={content.rows} />
      {content.notes?.map((note) => (
        <p key={note} className="text-xs text-[#8C621E] leading-relaxed">
          {note}
        </p>
      ))}
    </div>
  );
}
