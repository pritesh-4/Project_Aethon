import { SyntheticTag } from '@/components/tags.tsx';
import { formatUtc } from '@/lib/observations.ts';
import { cn } from '@/lib/utils.ts';

import type { ArchiveRow } from '../archive.ts';
import { ArchiveStatusLabel } from './ArchiveStatusLabel.tsx';

/** One group per day of storage, in the order of the rows. */
export function ArchiveTimeline({
  rows,
  selectedId,
  onSelect,
}: {
  rows: ArchiveRow[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const days = [...new Set(rows.map((row) => row.date))].map((date) => ({
    date,
    items: rows.filter((row) => row.date === date),
  }));
  return (
    <ol className="space-y-6">
      {days.map(({ date, items }) => (
        <li
          key={date}
          className="grid gap-x-6 border-t border-border-default pt-3 sm:grid-cols-[9rem_minmax(0,1fr)]"
        >
          <h2 className="pt-2 text-[13px] font-medium">
            <time dateTime={date}>
              {new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </time>
          </h2>
          <ul>
            {items.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  data-row={row.id}
                  aria-pressed={row.id === selectedId}
                  onClick={() => onSelect(row.id)}
                  className={cn(
                    'flex w-full flex-wrap items-center gap-x-4 gap-y-0.5 rounded-sm px-2 py-2 text-left text-[13px] transition-colors duration-150',
                    row.id === selectedId ? 'bg-scientific-subtle' : 'hover:bg-surface-card'
                  )}
                >
                  <span className="w-12 font-mono text-ink-secondary">
                    {formatUtc(row.observation.ingested_at).slice(11, 16)}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate font-medium">{row.name}</span>
                    {row.observation.is_synthetic && <SyntheticTag />}
                  </span>
                  <ArchiveStatusLabel status={row.status} />
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
