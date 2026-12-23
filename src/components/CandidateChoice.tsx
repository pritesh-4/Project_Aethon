import { FactList } from '@/components/FactList.tsx';
import { PriorityTag, ReviewStatus } from '@/components/tags.tsx';
import { LinkButton } from '@/components/ui/Button.tsx';
import { candidateFacts, factRows, formatDrift, formatMHz, formatSnr } from '@/lib/candidates.ts';
import { cn } from '@/lib/utils.ts';
import type { Candidate } from '@/types/schemas.ts';

/** The candidates of one run: a list to pick from, and the measurements of the picked one. */
export function CandidateChoice({
  candidates,
  selected,
  onSelect,
}: {
  candidates: Candidate[];
  selected: Candidate;
  onSelect: (id: string) => void;
}) {
  const facts = candidateFacts(selected);
  return (
    <>
      <ul className="-mx-2 mb-3 max-h-64 overflow-y-auto">
        {candidates.map((candidate) => {
          const { frequencyMHz, driftRateHzPerSec, snr, priority } = candidateFacts(candidate);
          const isSelected = candidate === selected;
          return (
            <li key={candidate.candidate_id}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(candidate.candidate_id)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2 text-left transition-colors duration-150',
                  isSelected ? 'bg-scientific-subtle' : 'hover:bg-surface'
                )}
              >
                <span>
                  <span className="block font-mono text-[13px] font-medium">
                    {formatMHz(frequencyMHz, candidate.candidate_id)}
                  </span>
                  <span className="block font-mono text-xs text-ink-secondary">
                    {formatDrift(driftRateHzPerSec, 'no drift')}, {formatSnr(snr, 'no SNR')}
                  </span>
                </span>
                <PriorityTag priority={priority} />
              </button>
            </li>
          );
        })}
      </ul>
      <FactList
        rows={[
          ...factRows(facts),
          [
            'Review',
            <span key="review" className="font-sans">
              <ReviewStatus status={selected.status} />
            </span>,
          ],
        ]}
      />
      {facts.matchesInterference && facts.interferenceNote && (
        <p className="mt-2 text-[13px] text-attention-ink">{facts.interferenceNote}</p>
      )}
      {selected.current_assessment?.warnings.map((warning) => (
        <p key={warning} className="mt-2 text-[13px] text-attention-ink">
          {warning}
        </p>
      ))}
      <LinkButton
        variant="primary"
        to={`/analysis/${selected.candidate_id}`}
        className="mt-4 w-full"
      >
        Open the analysis
      </LinkButton>
    </>
  );
}
