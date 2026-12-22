import { Link } from 'react-router';
import { motion } from 'motion/react';
import { Radio } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { PriorityTag } from '@/components/PriorityTag.tsx';
import { candidateFacts, formatDrift, formatMHz } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

export interface CandidateAlertProps {
  /** Best score first, at least one. */
  candidates: Candidate[];
}

export function CandidateAlert({ candidates }: CandidateAlertProps) {
  const facts = candidateFacts(candidates[0]);
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      className="rounded-[2px] border border-[#E8D2A3] bg-[#FDF8EE] p-4 font-sans flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Radio className="h-3.5 w-3.5 text-[#9E6E20]" />
          <span className="text-xs font-medium text-[#9E6E20]">
            {candidates.length === 1
              ? '1 candidate saved'
              : `${candidates.length} candidates saved, best one shown`}
          </span>
          <PriorityTag priority={facts.priority} />
        </div>
        <p className="text-xs text-[#17202A] leading-relaxed">
          Signal at {formatMHz(facts.frequencyMHz, 'an unknown frequency')}, drift{' '}
          {formatDrift(facts.driftRateHzPerSec, 'not measured')}
          {facts.matchesInterference && '. It matches an interference rule'}.
        </p>
      </div>
      <Link to={`/analysis/${candidates[0].candidate_id}`} className="shrink-0">
        <Button variant="primary" size="md" withArrow>
          Open detailed analysis
        </Button>
      </Link>
    </motion.div>
  );
}
