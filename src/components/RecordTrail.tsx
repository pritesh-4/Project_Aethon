import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';

import { ReviewStatus } from '@/components/tags.tsx';
import { candidateFacts, formatMHz } from '@/lib/candidates.ts';
import { formatUtc, nameOf } from '@/lib/observations.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

/** From the file to the decision: observation, run, candidate, status. */
export function RecordTrail({
  observation,
  candidate,
}: {
  observation: ObservationRecordResponse;
  candidate?: Candidate | null;
}) {
  const steps: ReactNode[] = [
    <Link key="observation" to={`/archive?id=${observation.id}`} className="link">
      {nameOf(observation)}
    </Link>,
    observation.last_analyzed_at ? (
      <Link key="run" to={`/observatory?id=${observation.id}`} className="link">
        Run of {formatUtc(observation.last_analyzed_at)}
      </Link>
    ) : (
      <Link key="run" to={`/observatory?id=${observation.id}`} className="link">
        Not analysed yet
      </Link>
    ),
  ];
  if (candidate) {
    steps.push(
      <Link key="candidate" to={`/candidates?id=${candidate.candidate_id}`} className="link">
        {formatMHz(candidateFacts(candidate).frequencyMHz, 'Candidate')}
      </Link>,
      <ReviewStatus key="decision" status={candidate.status} />
    );
  }
  return (
    <nav aria-label="Record">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px]">
        {steps.map((step, index) => (
          <li key={index} className="flex items-center gap-1.5">
            {index > 0 && <ChevronRight aria-hidden className="size-3.5 text-ink-muted" />}
            {step}
          </li>
        ))}
      </ol>
    </nav>
  );
}
