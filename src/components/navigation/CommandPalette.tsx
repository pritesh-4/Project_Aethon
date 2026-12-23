import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { Search } from 'lucide-react';

import { MAIN_NAV, REFERENCE_NAV } from '@/app/navigation.ts';
import { candidateFacts, formatMHz, REVIEW_LABELS } from '@/lib/candidates.ts';
import { byScore, formatUtc, nameOf } from '@/lib/observations.ts';
import { useRecords } from '@/lib/records.ts';
import { cn } from '@/lib/utils.ts';

interface Entry {
  group: 'Pages' | 'Observations' | 'Candidates';
  label: string;
  detail: string;
  path: string;
  /** Lower-case text that the query is looked up in. */
  text: string;
}

const PER_GROUP = 6;

/** Mounted only while open. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { observations, candidates } = useRecords();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const names = new Map(observations?.map((o) => [o.id, nameOf(o)]));
    return [
      ...[...MAIN_NAV, ...REFERENCE_NAV].map(({ label, description, path }): Entry => ({
        group: 'Pages',
        label,
        detail: description,
        path,
        text: `${label} ${description}`,
      })),
      ...(observations ?? []).map((o): Entry => ({
        group: 'Observations',
        label: nameOf(o),
        detail: `${o.metadata.telescope_name ?? 'Telescope not recorded'}, ${formatUtc(o.ingested_at)}`,
        path: `/archive?id=${o.id}`,
        text: `${nameOf(o)} ${o.original_filename} ${o.metadata.telescope_name ?? ''} ${o.id}`,
      })),
      ...[...(candidates ?? [])].sort(byScore).map((c): Entry => {
        const name = names.get(c.source_observation_ids[0]) ?? 'deleted observation';
        const label = formatMHz(candidateFacts(c).frequencyMHz, c.candidate_id);
        return {
          group: 'Candidates',
          label: `${label} in ${name}`,
          detail: REVIEW_LABELS[c.status],
          path: `/analysis/${c.candidate_id}`,
          text: `${label} ${name} ${REVIEW_LABELS[c.status]} ${c.candidate_id}`,
        };
      }),
    ].map((entry) => ({ ...entry, text: entry.text.toLowerCase() }));
  }, [observations, candidates]);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const count = { Pages: 0, Observations: 0, Candidates: 0 };
    return entries.filter(
      ({ group, text }) => words.every((word) => text.includes(word)) && ++count[group] <= PER_GROUP
    );
  }, [entries, query]);
  const active = Math.min(index, matches.length - 1);

  const open = (entry: Entry | undefined) => {
    if (!entry) return;
    navigate(entry.path);
    onClose();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // The panel under the dialog also listens for Escape
    if (event.key === 'Escape') event.stopPropagation();
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && matches.length > 0) {
      event.preventDefault();
      const next = (active + step + matches.length) % matches.length;
      setIndex(next);
      document.getElementById(`palette-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      open(matches[active]);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Find"
      onClose={onClose}
      onKeyDown={handleKeyDown}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="mx-auto mt-[12vh] w-[calc(100vw-2rem)] max-w-xl rounded-md bg-surface-card text-ink shadow-xl backdrop:bg-ink/40"
    >
      <div className="flex items-center gap-2.5 border-b border-border-default px-4">
        <Search aria-hidden className="size-4 shrink-0 text-ink-secondary" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={matches.length > 0 ? `palette-${active}` : undefined}
          aria-label="Find an observation, candidate or page"
          placeholder="Target, frequency, file, ID or page"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          className="h-12 min-w-0 flex-1 bg-transparent outline-none"
        />
      </div>
      <div
        id="palette-list"
        role="listbox"
        aria-label="Results"
        className="max-h-[50vh] overflow-y-auto p-2"
      >
        {matches.map((entry, position) => (
          <div key={entry.path}>
            {entry.group !== matches[position - 1]?.group && (
              <div aria-hidden className="px-2 pt-2 pb-1 text-xs text-ink-secondary">
                {entry.group}
              </div>
            )}
            <div
              id={`palette-${position}`}
              role="option"
              aria-selected={position === active}
              onClick={() => open(entry)}
              onPointerMove={() => setIndex(position)}
              className={cn(
                'flex cursor-pointer items-baseline justify-between gap-4 rounded-sm px-2 py-2',
                position === active && 'bg-scientific-subtle'
              )}
            >
              <span className="truncate font-medium">{entry.label}</span>
              <span className="truncate text-[13px] text-ink-secondary">{entry.detail}</span>
            </div>
          </div>
        ))}
        {matches.length === 0 && (
          <p className="px-2 py-6 text-center text-ink-secondary">
            Nothing is called “{query.trim()}”.
          </p>
        )}
      </div>
    </dialog>
  );
}
