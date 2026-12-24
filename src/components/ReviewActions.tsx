import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import { NEXT_STATUSES, REVIEW_LABELS } from '@/lib/candidates.ts';
import { isTyping, oncePer, shortcutIndex } from '@/lib/keys.ts';
import { formatUtc } from '@/lib/observations.ts';
import { putCandidate } from '@/lib/records.ts';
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
  onReviewed?: (updated: Candidate) => void;
}

/**
 * Offers only the decisions that the server accepts from the current status, each with a number
 * key. Mount it with key={candidate.candidate_id}, so that a note never moves to another one.
 */
export function ReviewActions({ candidate, onReviewed }: ReviewActionsProps) {
  const [pending, setPending] = useState<CandidateStatus | null>(null);
  const [note, setNote] = useState('');
  const options = NEXT_STATUSES[candidate.status];
  const groupRef = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);

  const handleReview = (status: CandidateStatus) =>
    oncePer(candidate.candidate_id, async () => {
      hadFocus.current = groupRef.current?.contains(document.activeElement) ?? false;
      setPending(status);
      try {
        const { candidate: updated } = await api.reviewCandidate(candidate.candidate_id, {
          new_status: status,
          reviewer_id: 'analyst',
          action: 'status_transition',
          notes: note.trim(),
        });
        setNote('');
        putCandidate(updated);
        onReviewed?.(updated);
        toast.success(`Saved: ${REVIEW_LABELS[updated.status].toLowerCase()}`);
      } catch (error: unknown) {
        toast.error('The review was not saved', {
          description: api.normalizeApiError(error).message,
        });
      } finally {
        setPending(null);
      }
    });

  // A button that saves is disabled and then replaced, which drops the keyboard focus. It goes to
  // the group, not to a new button, so that a held Enter cannot decide again.
  useEffect(() => {
    if (pending || !hadFocus.current) return;
    hadFocus.current = false;
    if (document.activeElement === document.body) groupRef.current?.focus({ preventScroll: true });
  }, [pending]);

  const pressRef = useRef<(index: number) => void>(undefined);
  useEffect(() => {
    pressRef.current = (index) => options[index] && void handleReview(options[index]);
  });
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const index = shortcutIndex(event);
      if (index != null && !isTyping(event.target)) pressRef.current?.(index);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div ref={groupRef} role="group" aria-label="Decision" tabIndex={-1} className="space-y-2.5">
      <label className="block text-[13px]">
        <span className="text-ink-secondary">Note for this decision (optional)</span>
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="field mt-1 h-auto! w-full resize-y py-1.5"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {options.map((status, index) => (
          <Button
            key={status}
            size="sm"
            disabled={pending != null}
            isBusy={pending === status}
            onClick={() => void handleReview(status)}
          >
            {status === 'under_review' && candidate.status !== 'unreviewed'
              ? 'Reopen review'
              : ACTION_LABELS[status]}
            <kbd className="font-mono text-xs text-ink-secondary">{index + 1}</kbd>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Every decision that the server stored for a candidate, the latest first. */
export function ReviewHistory({ candidate }: { candidate: Candidate }) {
  if (candidate.review_history.length === 0) {
    return <p className="text-[13px] text-ink-secondary">No decision has been made yet.</p>;
  }
  return (
    <ol className="divide-y divide-border-subtle text-[13px]">
      {[...candidate.review_history].reverse().map((review) => (
        <li key={review.review_id} className="py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>
              <span className="font-medium">{REVIEW_LABELS[review.new_status]}</span>
              <span className="text-ink-secondary">
                {' '}
                from {REVIEW_LABELS[review.previous_status].toLowerCase()}, by {review.reviewer_id}
              </span>
            </span>
            <time dateTime={review.created_at_utc} className="text-ink-secondary">
              {formatUtc(review.created_at_utc)}
            </time>
          </div>
          {review.notes && <p className="mt-0.5 whitespace-pre-wrap">{review.notes}</p>}
        </li>
      ))}
    </ol>
  );
}
