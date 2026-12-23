import {
  Ban,
  CircleDashed,
  CircleHelp,
  Clock3,
  RadioTower,
  Star,
  type LucideIcon,
} from 'lucide-react';

import { REVIEW_LABELS, type CandidatePriority } from '@/lib/candidates.ts';
import { cn } from '@/lib/utils.ts';
import type { CandidateStatus } from '@/types/schemas.ts';

const REVIEW: Record<CandidateStatus, { icon: LucideIcon; className: string }> = {
  unreviewed: { icon: CircleDashed, className: 'text-ink-secondary' },
  under_review: { icon: Clock3, className: 'text-attention-ink' },
  needs_more_data: { icon: CircleHelp, className: 'text-scientific-ink' },
  likely_interference: { icon: RadioTower, className: 'text-error-ink' },
  interesting: { icon: Star, className: 'text-verified-ink' },
  dismissed: { icon: Ban, className: 'text-ink-secondary' },
};

export function ReviewStatus({ status }: { status: CandidateStatus }) {
  const { icon: Icon, className } = REVIEW[status];
  return (
    <span className={cn('inline-flex items-baseline gap-1.5 whitespace-nowrap', className)}>
      <Icon aria-hidden className="size-3.5 self-center" />
      {REVIEW_LABELS[status]}
    </span>
  );
}

const TAG = 'inline-flex h-5.5 items-center rounded-sm border px-1.5 text-xs whitespace-nowrap';

const PRIORITY: Record<CandidatePriority, { label: string; className: string }> = {
  HIGH: {
    label: 'High',
    className: 'border-attention-border bg-attention-subtle font-medium text-attention-ink',
  },
  MEDIUM: { label: 'Medium', className: 'border-border-default bg-surface-card text-ink' },
  LOW: { label: 'Low', className: 'border-border-default text-ink-secondary' },
};

export function PriorityTag({ priority }: { priority: CandidatePriority }) {
  const { label, className } = PRIORITY[priority];
  return <span className={cn(TAG, className)}>{label}</span>;
}

/** Generated data must never pass for an observation. */
export function SyntheticTag() {
  return (
    <span
      className={cn(TAG, 'border-dashed border-attention text-attention-ink')}
      title="Generated for testing; not recorded by a telescope"
    >
      Synthetic
    </span>
  );
}
