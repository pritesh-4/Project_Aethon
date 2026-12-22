import { REVIEW_LABELS } from '@/lib/candidates.ts';
import type { CandidateStatus } from '@/types/schemas.ts';

const STYLES: Record<CandidateStatus, { text: string; dot: string }> = {
  unreviewed: { text: 'text-[#76828D]', dot: 'bg-[#76828D]' },
  under_review: { text: 'text-[#9E6E20]', dot: 'bg-[#C19348]' },
  needs_more_data: { text: 'text-[#376A9B]', dot: 'bg-[#376A9B]' },
  likely_interference: { text: 'text-[#B64B4B]', dot: 'bg-[#B64B4B]' },
  interesting: { text: 'text-[#3D7D54]', dot: 'bg-[#3D7D54]' },
  dismissed: { text: 'text-[#76828D]', dot: 'bg-[#D6D2C9]' },
};

export function ReviewStatus({ status }: { status: CandidateStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-mono whitespace-nowrap ${STYLES[status].text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${STYLES[status].dot}`} />
      {REVIEW_LABELS[status]}
    </span>
  );
}
