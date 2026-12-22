import type { ArchiveStatus } from '../types.ts';

const STATUS: Record<ArchiveStatus, { label: string; text: string; dot: string }> = {
  review: { label: 'In review', text: 'text-[#9E6E20]', dot: 'bg-[#C19348]' },
  candidate: { label: 'Candidates', text: 'text-[#376A9B]', dot: 'bg-[#376A9B]' },
  analyzed: { label: 'Nothing found', text: 'text-[#3D7D54]', dot: 'bg-[#3D7D54]' },
  stored: { label: 'Not analyzed', text: 'text-[#76828D]', dot: 'bg-[#D6D2C9]' },
};

export function ArchiveStatusTag({ status }: { status: ArchiveStatus }) {
  const { label, text, dot } = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-mono whitespace-nowrap ${text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
