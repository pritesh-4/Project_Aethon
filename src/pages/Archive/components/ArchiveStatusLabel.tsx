import { CircleDashed, CircleSlash2, Clock3, ListChecks, type LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils.ts';

import { STATUS_LABELS, type ArchiveStatus } from '../archive.ts';

const LOOK: Record<ArchiveStatus, { icon: LucideIcon; className: string }> = {
  review: { icon: Clock3, className: 'text-attention-ink' },
  candidate: { icon: ListChecks, className: 'text-scientific-ink' },
  analyzed: { icon: CircleSlash2, className: 'text-ink-secondary' },
  stored: { icon: CircleDashed, className: 'text-ink-secondary' },
};

export function ArchiveStatusLabel({ status }: { status: ArchiveStatus }) {
  const { icon: Icon, className } = LOOK[status];
  return (
    <span className={cn('inline-flex items-baseline gap-1.5 whitespace-nowrap', className)}>
      <Icon aria-hidden className="size-3.5 self-center" />
      {STATUS_LABELS[status]}
    </span>
  );
}
