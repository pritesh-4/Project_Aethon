import type { KeyboardEvent, ReactNode, SelectHTMLAttributes } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

import { cn } from '@/lib/utils.ts';

/** Moves focus and selection with the arrow keys, as tabs and radio groups must. */
function handleArrows(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  event.stopPropagation();
  const next = items[(index + step + items.length) % items.length];
  next.focus();
  next.click();
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/** One of a few views or modes. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleArrows}
      className="inline-flex h-9 shrink-0 items-center rounded-sm border border-border-default bg-surface p-0.5"
    >
      {options.map((option) => {
        const isOn = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isOn}
            tabIndex={isOn ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-full items-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium transition-colors duration-150 [&_svg]:size-4',
              isOn ? 'bg-surface-card text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Sections of one record. The panel needs id={`${id}-panel`} and role="tabpanel". */
export function Tabs<T extends string>({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={handleArrows}
      className="flex gap-5 overflow-x-auto border-b border-border-default"
    >
      {options.map((option) => {
        const isOn = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isOn}
            aria-controls={`${id}-panel`}
            tabIndex={isOn ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              '-mb-px h-10 border-b-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 outline-offset-[-2px]',
              isOn
                ? 'border-scientific text-ink'
                : 'border-transparent text-ink-secondary hover:text-ink'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-48 flex-1 sm:max-w-80', className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-secondary"
      />
      <input
        type="text"
        inputMode="search"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="field w-full px-8!"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-ink-secondary hover:text-ink"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function Select({
  label,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <span className={cn('relative inline-block max-w-full', className)}>
      <select aria-label={label} className="field w-full appearance-none pr-8!" {...props}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-secondary"
      />
    </span>
  );
}

/** Filters and view options of a page, in one row. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 pb-4">{children}</div>;
}
