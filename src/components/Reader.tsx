import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { SearchField, Select } from '@/components/ui/controls.tsx';
import { useUrlState } from '@/lib/useUrlState.ts';
import { cn } from '@/lib/utils.ts';

export interface ReaderSection {
  id: string;
  /** In the contents list. */
  label: string;
  /** Above the text, when it says more than the label. */
  title?: string;
  lead?: ReactNode;
  body: ReactNode;
}

/**
 * A long text, one section at a time. All sections stay in the page, so that the search covers
 * every word, including those of the hidden ones.
 */
export function Reader({ sections, aside }: { sections: ReaderSection[]; aside?: ReactNode }) {
  const [{ section }, setUrl] = useUrlState({ section: sections[0].id });
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<string[] | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  const index = Math.max(
    0,
    sections.findIndex(({ id }) => id === section)
  );
  const current = sections[index].id;

  const open = (id: string) => {
    setUrl({ section: id });
    const top = topRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) topRef.current?.scrollIntoView();
  };

  const handleSearch = (text: string) => {
    setQuery(text);
    const wanted = text.trim().toLowerCase();
    const articles = topRef.current?.querySelectorAll<HTMLElement>('[data-section]') ?? [];
    setMatches(
      wanted
        ? [...articles]
            .filter((article) => article.textContent?.toLowerCase().includes(wanted))
            .map((article) => article.dataset.section ?? '')
        : null
    );
  };

  const listed = matches ? sections.filter(({ id }) => matches.includes(id)) : sections;
  const [previous, next] = [sections[index - 1], sections[index + 1]];

  return (
    <div
      ref={topRef}
      className="grid scroll-mt-20 gap-x-10 gap-y-6 border-t border-border-default pt-6 lg:grid-cols-[15rem_minmax(0,1fr)]"
    >
      <div className="space-y-4 lg:sticky lg:top-18 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:-m-1 lg:overflow-y-auto lg:p-1 lg:pr-3 lg:pb-4">
        <SearchField
          label="Search the text"
          placeholder="Search the text"
          value={query}
          onChange={handleSearch}
          className="w-full"
        />
        {matches && (
          <p role="status" className="text-[13px] text-ink-secondary">
            {matches.length === 0
              ? 'No section contains this.'
              : `In ${matches.length} of ${sections.length} sections`}
          </p>
        )}
        <Select
          label="Section"
          value={matches && !matches.includes(current) ? '' : current}
          onChange={(event) => open(event.target.value)}
          className="w-full lg:hidden"
        >
          {matches && !matches.includes(current) && <option value="">Choose a section</option>}
          {listed.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <nav aria-label="Contents" className="hidden lg:block">
          <ol>
            {listed.map(({ id, label }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={id === current ? 'true' : undefined}
                  onClick={() => open(id)}
                  className={cn(
                    'w-full rounded-sm px-2 py-1.5 text-left text-[13px] transition-colors duration-150',
                    id === current
                      ? 'bg-scientific-subtle font-medium text-scientific-ink'
                      : 'text-ink-secondary hover:bg-surface hover:text-ink'
                  )}
                >
                  {label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
        {aside && <div className="hidden lg:block">{aside}</div>}
      </div>

      <div className="min-w-0 max-w-[54rem]">
        {sections.map(({ id, label, title, lead, body }) => (
          <article key={id} data-section={id} hidden={id !== current}>
            <h2 className="text-xl font-semibold tracking-[-0.01em]">{title ?? label}</h2>
            {lead && <p className="mt-1 max-w-[68ch] text-ink-secondary">{lead}</p>}
            <div className="doc mt-5">{body}</div>
          </article>
        ))}
        <div className="mt-10 flex flex-wrap justify-between gap-2 border-t border-border-default pt-4">
          {previous ? (
            <Button variant="ghost" icon={<ChevronLeft />} onClick={() => open(previous.id)}>
              {previous.label}
            </Button>
          ) : (
            <span />
          )}
          {next && (
            <Button onClick={() => open(next.id)}>
              {next.label}
              <ChevronRight aria-hidden className="size-4" />
            </Button>
          )}
        </div>
        {aside && <div className="mt-8 lg:hidden">{aside}</div>}
      </div>
    </div>
  );
}

/** The steps of a process from left to right, or from top to bottom on a phone. */
export function Flow({ label, steps }: { label: string; steps: [string, string][] }) {
  return (
    <ol className="flow" aria-label={label}>
      {steps.map(([name, detail], index) => (
        <li key={name}>
          {index > 0 && <ChevronRight aria-hidden />}
          <strong>{name}</strong>
          <span>{detail}</span>
        </li>
      ))}
    </ol>
  );
}

const STATES = {
  done: 'text-verified-ink',
  partial: 'text-scientific-ink',
  planned: 'text-attention-ink',
  future: 'text-ink-secondary',
};

export function State({ kind, children }: { kind: keyof typeof STATES; children: ReactNode }) {
  return <span className={cn('font-medium whitespace-nowrap', STATES[kind])}>{children}</span>;
}
