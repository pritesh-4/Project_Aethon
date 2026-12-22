import { PriorityTag } from '@/components/PriorityTag.tsx';
import { ReviewStatus } from '@/components/ReviewStatus.tsx';
import { candidateFacts, formatDrift, formatMHz } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

export interface CandidateRowProps {
  candidate: Candidate;
  isSelected: boolean;
  onSelect: (candidateId: string) => void;
}

export function CandidateRow({ candidate, isSelected, onSelect }: CandidateRowProps) {
  const facts = candidateFacts(candidate);
  const id = candidate.candidate_id;

  return (
    <tr
      onClick={() => onSelect(id)}
      className={`transition-colors cursor-pointer select-none text-xs font-sans ${
        isSelected
          ? 'bg-[#EAE7E0] text-[#17202A] border-l-2 border-l-[#376A9B]'
          : 'hover:bg-[#F4F1EA] text-[#56616A]'
      }`}
    >
      <td className="py-2.5 px-3 sm:px-4">
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onSelect(id)}
          className={`font-mono text-xs font-medium text-left cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B] ${
            isSelected ? 'text-[#376A9B]' : 'text-[#17202A]'
          }`}
        >
          {id}
        </button>
        <span className="block text-[11px] font-mono tabular-nums">
          {formatMHz(facts.frequencyMHz)}
        </span>
      </td>
      <td className="py-2.5 px-3">
        <span className="font-mono text-xs font-semibold text-[#17202A] tabular-nums">
          {facts.score != null ? facts.score.toFixed(1) : '—'}
        </span>
        <span className="block text-[11px]">
          {facts.matchesInterference
            ? 'Matches an interference rule'
            : facts.driftRateHzPerSec != null
              ? `Drift ${formatDrift(facts.driftRateHzPerSec)}`
              : 'No drift measured'}
        </span>
      </td>
      <td className="py-2.5 px-3 text-center">
        <PriorityTag priority={facts.priority} />
      </td>
      <td className="py-2.5 px-3 sm:px-4 text-right">
        <ReviewStatus status={candidate.status} />
      </td>
    </tr>
  );
}
