import type { CandidatePriority } from '@/lib/candidates.ts';

const STYLES: Record<CandidatePriority, string> = {
  HIGH: 'text-[#9E6E20] bg-[#FDF6E9] border-[#E8CFA0] font-semibold',
  MEDIUM: 'text-[#56616A] bg-[#EAE7E0] border-[#D6D2C9]',
  LOW: 'text-[#76828D] bg-[#F4F1EA] border-[#D6D2C9]',
};

export function PriorityTag({ priority }: { priority: CandidatePriority }) {
  return (
    <span
      className={`font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-[2px] border whitespace-nowrap ${STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}
