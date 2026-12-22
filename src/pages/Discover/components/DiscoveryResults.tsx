import type { AnalysisRun } from '@/types/schemas.ts';
import { Button } from '@/components/ui/Button.tsx';
import { CheckCircle2, RotateCcw, ArrowDown } from 'lucide-react';

export interface DiscoveryResultsProps {
  run: AnalysisRun;
  candidateCount: number;
  onReset: () => void;
  onViewCandidates: () => void;
}

export function DiscoveryResults({
  run,
  candidateCount,
  onReset,
  onViewCandidates,
}: DiscoveryResultsProps) {
  const summary = run.results_summary;

  return (
    <section className="border border-[#D6D2C9] bg-[#FAF8F5] rounded-[3px] px-5 py-4 select-none font-sans shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#3D7D54]" />
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#3D7D54] font-medium">
              Screening complete
            </span>
            {summary?.is_synthetic && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#9E6E20] bg-[#FDF6E9] px-1.5 py-0.5 rounded-[2px] border border-[#E8CFA0]">
                Synthetic data
              </span>
            )}
          </div>

          <p className="text-base font-semibold tracking-tight text-[#17202A]">
            {candidateCount > 0
              ? `${candidateCount} ${candidateCount === 1 ? 'candidate' : 'candidates'} saved for review`
              : 'No signal exceeded the detection threshold'}
          </p>
          {summary && (
            <p className="text-xs text-[#56616A]">
              Searched {summary.cells_scanned.toLocaleString('en-US')} samples in{' '}
              {summary.duration_seconds.toFixed(1)} s. Found {summary.hits_found}{' '}
              {summary.hits_found === 1 ? 'signal' : 'signals'}.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={onReset}
          >
            Reset
          </Button>

          {candidateCount > 0 && (
            <Button
              variant="primary"
              size="sm"
              icon={<ArrowDown className="h-3.5 w-3.5" />}
              onClick={onViewCandidates}
            >
              Review candidates
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
