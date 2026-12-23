import { ChevronRight } from 'lucide-react';

const CAUTIONS = [
  {
    heading: 'Statistical deviance is not discovery',
    body: 'An anomaly differs from the rest of the observation. That does not prove an artificial origin.',
  },
  {
    heading: 'Model confidence is not empirical proof',
    body: 'An anomaly index reflects statistical deviance in windowed spectral moments and detector scoring. Scientific confirmation requires independent multi-observatory replication and interferometric verification.',
  },
  {
    heading: 'Uncataloged interference sources',
    body: 'Novel satellite constellations, classified military radar, or local receiver anomalies can mimic coherent narrowband signals with non-zero Doppler drift.',
  },
];

export function ScientificCaution() {
  return (
    <details className="group">
      <summary className="flex items-center gap-1.5 rounded-sm py-1 font-medium">
        <ChevronRight
          aria-hidden
          className="size-4 text-ink-secondary transition-transform duration-150 group-open:rotate-90"
        />
        What this analysis cannot show
      </summary>
      <div className="mt-2 max-w-prose space-y-3 pl-5.5 text-[13px]">
        <p>An anomaly is not an answer. It is a reason to look closer.</p>
        {CAUTIONS.map(({ heading, body }) => (
          <div key={heading}>
            <h3 className="font-medium">{heading}</h3>
            <p className="text-ink-secondary">{body}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
