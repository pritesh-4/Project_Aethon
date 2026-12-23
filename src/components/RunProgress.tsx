import type { RunStage } from '@/lib/runs.ts';
import { Check, CircleX, LoaderCircle } from 'lucide-react';

import { cn } from '@/lib/utils.ts';

export interface RunProgressProps {
  stage: RunStage;
  /** Overall progress from 0 to 1, as reported by the server. */
  progress: number;
  hasFailed?: boolean;
}

const STEPS: { id: RunStage; name: string; detail: string }[] = [
  { id: 'queued', name: 'Queue', detail: 'Runs go one at a time' },
  { id: 'scanning', name: 'Scan', detail: 'Tracks and bursts in the whole file' },
  { id: 'measuring', name: 'Measure', detail: 'Drift rate, persistence, data quality' },
  { id: 'scoring', name: 'Score', detail: 'Interference rules, priority, save' },
];

export function RunProgress({ stage, progress, hasFailed = false }: RunProgressProps) {
  const current = stage === 'complete' ? STEPS.length : STEPS.findIndex((s) => s.id === stage);
  const percent = Math.round(progress * 100);

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[13px]">
        <span className="font-medium">
          {hasFailed
            ? `The run stopped at “${STEPS[current]?.name ?? stage}”`
            : stage === 'complete'
              ? 'Run finished'
              : 'Analysis run'}
        </span>
        <span className="font-mono">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1 overflow-hidden rounded-full bg-surface-hover"
      >
        <div
          className={cn(
            'h-full origin-left transition-transform duration-500 ease-out',
            hasFailed ? 'bg-error' : 'bg-scientific'
          )}
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {STEPS.map((step, index) => {
          const isDone = index < current;
          const isCurrent = index === current;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="text-[13px] text-ink-secondary"
            >
              <span
                className={cn(
                  'flex items-center gap-1.5 font-medium',
                  isDone && 'text-ink',
                  isCurrent && (hasFailed ? 'text-error-ink' : 'text-scientific-ink')
                )}
              >
                {step.name}
                {isDone && <Check aria-label="done" className="size-3.5 text-verified" />}
                {isCurrent &&
                  (hasFailed ? (
                    <CircleX aria-label="failed" className="size-3.5" />
                  ) : (
                    <LoaderCircle aria-label="running" className="size-3.5 animate-spin" />
                  ))}
              </span>
              {step.detail}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
