import type { ReactNode } from 'react';
import { CircleAlert, RefreshCw } from 'lucide-react';

import { cn } from '@/lib/utils.ts';
import { Button } from './Button.tsx';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-sm bg-surface motion-reduce:animate-none', className)}
    />
  );
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-px">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-11 rounded-none" />
      ))}
    </div>
  );
}

/** Says why there is nothing here and what to do about it. */
export function EmptyState({
  title,
  children,
  actions,
  className,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-1 py-10', className)}>
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <div className="max-w-prose text-ink-secondary">{children}</div>}
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <EmptyState
      title={title}
      actions={
        onRetry && (
          <Button icon={<RefreshCw />} onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      <p role="alert">{message}</p>
    </EmptyState>
  );
}

const TONES = {
  error: 'border-error-border bg-error-subtle text-error-ink',
  attention: 'border-attention-border bg-attention-subtle text-attention-ink',
  info: 'border-scientific-border bg-scientific-subtle text-scientific-ink',
};

export function Notice({
  tone = 'attention',
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'flex items-start gap-2 rounded-sm border px-3 py-2 text-[13px]',
        TONES[tone],
        className
      )}
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
