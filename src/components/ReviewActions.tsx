import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import { NEXT_STATUSES, REVIEW_LABELS } from '@/lib/candidates.ts';
import type { Candidate, CandidateStatus } from '@/types/schemas.ts';

const ACTION_LABELS: Record<CandidateStatus, string> = {
  unreviewed: 'Reset review',
  under_review: 'Start review',
  needs_more_data: 'Needs more data',
  likely_interference: 'Likely interference',
  interesting: 'Interesting',
  dismissed: 'Dismiss',
};

export interface ReviewActionsProps {
  candidate: Candidate;
  /** Called with the server's copy, after it has stored the decision. */
  onReviewed: (updated: Candidate) => void;
}

/** Offers only the decisions that the server accepts from the current status. */
export function ReviewActions({ candidate, onReviewed }: ReviewActionsProps) {
  const [pending, setPending] = useState<CandidateStatus | null>(null);

  const handleReview = async (status: CandidateStatus) => {
    setPending(status);
    try {
      const { candidate: updated } = await api.reviewCandidate(candidate.candidate_id, {
        new_status: status,
        reviewer_id: 'analyst',
        action: 'status_transition',
      });
      onReviewed(updated);
      toast.success(`${candidate.candidate_id}: ${REVIEW_LABELS[updated.status].toLowerCase()}`);
    } catch (error: unknown) {
      toast.error('The review was not saved', {
        description: api.normalizeApiError(error).message,
      });
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {NEXT_STATUSES[candidate.status].map((status) => (
        <Button
          key={status}
          variant="secondary"
          size="sm"
          disabled={pending != null}
          state={pending === status ? 'loading' : 'idle'}
          loadingText="Saving..."
          onClick={() => void handleReview(status)}
          className="text-xs"
        >
          {status === 'under_review' && candidate.status !== 'unreviewed'
            ? 'Reopen review'
            : ACTION_LABELS[status]}
        </Button>
      ))}
    </div>
  );
}
