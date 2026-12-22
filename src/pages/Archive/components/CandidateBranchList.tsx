import { Link } from 'react-router';

import { PriorityTag } from '@/components/PriorityTag.tsx';
import { formatDrift, formatMHz, formatSnr } from '@/lib/candidates.ts';
import type { ArchivedCandidate } from '../types.ts';

export interface CandidateBranchListProps {
  candidates: ArchivedCandidate[];
  isAnalyzed: boolean;
}

export function CandidateBranchList({ candidates, isAnalyzed }: CandidateBranchListProps) {
  if (candidates.length === 0) {
    return (
      <p className="border border-[#D6D2C9] bg-[#EAE7E0] p-3 text-center text-xs text-[#56616A] rounded-[2px]">
        {isAnalyzed
          ? 'The last run found no signal above the detection threshold.'
          : 'Not analyzed yet. Run it from Discover or the Observatory.'}
      </p>
    );
  }

  return (
    <div className="border border-[#D6D2C9] rounded-[3px] divide-y divide-[#D6D2C9] overflow-hidden">
      {candidates.map(({ id, facts }) => (
        <Link
          key={id}
          to={`/analysis/${id}`}
          className="group flex items-center justify-between gap-2 p-2.5 hover:bg-[#F4F1EA] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#376A9B]"
        >
          <span className="min-w-0">
            <span className="block font-mono text-xs font-semibold text-[#17202A] group-hover:text-[#376A9B] truncate">
              {formatMHz(facts.frequencyMHz, id)}
            </span>
            <span className="block text-[11px] text-[#56616A] font-mono">
              SNR {formatSnr(facts.snr, '—')} · drift {formatDrift(facts.driftRateHzPerSec, '—')}
            </span>
          </span>
          <PriorityTag priority={facts.priority} />
        </Link>
      ))}
    </div>
  );
}
