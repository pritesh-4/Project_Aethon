import { FactList } from '@/components/FactList.tsx';
import type { CandidateAssessment } from '@/types/schemas.ts';

/** The weights of the default policy in backend/app/candidates/scoring.py; they add up to 100. */
const PARTS = [
  { key: 'anomaly_evidence', label: 'Detection strength', max: 35 },
  { key: 'doppler_drift', label: 'Drift coherence', max: 25 },
  { key: 'temporal_persistence', label: 'Persistence', max: 20 },
  { key: 'data_quality', label: 'Data quality', max: 20 },
];
const ADJUSTMENTS = [
  {
    key: 'cadence_multiplier',
    label: 'ON/OFF comparison',
    show: (v: number) => `× ${v.toFixed(2)}`,
  },
  { key: 'rfi_multiplier', label: 'Interference rules', show: (v: number) => `× ${v.toFixed(2)}` },
  { key: 'recurrence_bonus', label: 'Seen again', show: (v: number) => `+ ${v.toFixed(1)}` },
];

/** One bar of 100 points: each part is as wide as its share and filled by what it earned. */
export function ScoreParts({ assessment }: { assessment: CandidateAssessment }) {
  const points = assessment.component_contributions;
  const parts = PARTS.filter(({ key }) => points[key] != null);
  return (
    <div className="space-y-3">
      <div aria-hidden className="flex gap-0.5">
        {parts.map(({ key, label, max }) => (
          <div
            key={key}
            title={`${label}: ${points[key].toFixed(1)} of ${max}`}
            className="h-3 overflow-hidden rounded-[2px] bg-surface-hover"
            style={{ flex: max }}
          >
            <div
              className="h-full bg-scientific"
              style={{ width: `${Math.min(100, (points[key] / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <FactList
        rows={[
          ...parts.map(({ key, label, max }): [string, string] => [
            label,
            `${points[key].toFixed(1)} of ${max}`,
          ]),
          ...ADJUSTMENTS.filter(({ key }) => points[key] != null).map(
            ({ key, label, show }): [string, string] => [label, show(points[key])]
          ),
          ['Priority score', `${assessment.overall_score.toFixed(1)} / 100`],
        ]}
      />
    </div>
  );
}
