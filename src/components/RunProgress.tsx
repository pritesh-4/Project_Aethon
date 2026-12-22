import type { RunStage } from '@/lib/runs.ts';
import { Check, Loader2, Circle, AlertCircle } from 'lucide-react';

export interface RunProgressProps {
  stage: RunStage;
  /** Overall progress from 0 to 1, as reported by the server. */
  progress: number;
  hasFailed?: boolean;
}

const STEPS: { id: RunStage; name: string; desc: string }[] = [
  { id: 'queued', name: 'Queue', desc: 'Runs are processed one at a time' },
  { id: 'scanning', name: 'Scan', desc: 'Search the whole file for tracks and bursts' },
  { id: 'measuring', name: 'Measure', desc: 'Drift rate, persistence and data quality' },
  { id: 'scoring', name: 'Score', desc: 'Interference rules, priority score, save' },
];

export function RunProgress({ stage, progress, hasFailed }: RunProgressProps) {
  const currentIdx = stage === 'complete' ? STEPS.length : STEPS.findIndex((s) => s.id === stage);
  const percent = Math.round(progress * 100);

  return (
    <div className="select-none font-sans border border-[#D6D2C9] bg-[#FAF8F5] rounded-[2px] p-4 my-2 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-[#D6D2C9] text-xs">
        <span className="font-mono text-[11px] text-[#76828D]">Analysis run</span>
        <span className="text-[11px] font-mono text-[#56616A]">
          {hasFailed
            ? `Stopped at stage ${stage}`
            : stage === 'complete'
              ? 'Execution completed'
              : `${percent}%`}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1 bg-[#EAE7E0] overflow-hidden"
      >
        <div
          className={`h-full transition-[width] duration-500 ease-out ${
            hasFailed ? 'bg-[#C93B2B]' : 'bg-[#376A9B]'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#D6D2C9] pt-3">
        {STEPS.map((step, idx) => {
          const isComplete = idx < currentIdx;
          const isActive = idx === currentIdx && !hasFailed;
          const isFailed = idx === currentIdx && Boolean(hasFailed);

          return (
            <div
              key={step.id}
              className="py-2 sm:py-0 px-0 sm:px-4 first:sm:pl-0 last:sm:pr-0 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] text-[#76828D] font-mono">0{idx + 1}</span>
                  {isFailed ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C93B2B] font-mono">
                      <AlertCircle className="h-3 w-3" />
                      Failed
                    </span>
                  ) : isComplete ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#3D7D54] font-mono">
                      <Check className="h-3 w-3" />
                      Complete
                    </span>
                  ) : isActive ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#376A9B] font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#76828D] font-mono">
                      <Circle className="h-2 w-2" />
                      Waiting
                    </span>
                  )}
                </div>

                <div
                  className={`text-xs font-medium tracking-normal ${
                    isFailed
                      ? 'text-[#C93B2B]'
                      : isActive
                        ? 'text-[#376A9B]'
                        : isComplete
                          ? 'text-[#17202A]'
                          : 'text-[#76828D]'
                  }`}
                >
                  {step.name}
                </div>
              </div>

              <p className="mt-1 text-[11px] text-[#56616A] leading-snug">{step.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
