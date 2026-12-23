import { useEffect, type ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  /** Browser tab title, when the heading alone would not identify the page. */
  tabTitle?: string;
  description?: ReactNode;
  /** The way back up from a record, above its title. */
  trail?: ReactNode;
  /** Tags beside the title. */
  tags?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({
  title,
  tabTitle = title,
  description,
  trail,
  tags,
  actions,
}: PageHeaderProps) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${tabTitle} | AETHON`;
    return () => {
      document.title = previous;
    };
  }, [tabTitle]);

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-5">
      <div className="min-w-0 flex-1 basis-80">
        {trail && <div className="mb-1.5">{trail}</div>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-[1.375rem] leading-7 font-semibold tracking-[-0.01em] break-words">
            {title}
          </h1>
          {tags}
        </div>
        {description && <div className="mt-0.5 max-w-[70ch] text-ink-secondary">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
