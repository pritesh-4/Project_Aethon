import { Radio, Upload, X } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { formatMHz } from '@/lib/candidates.ts';
import type { AnalysisRun, ObservationRecordResponse } from '@/types/schemas.ts';

export interface ObservatoryHeaderProps {
  observation: ObservationRecordResponse;
  observations: ObservationRecordResponse[];
  run: AnalysisRun | null;
  isActive: boolean;
  onSelectObservation: (id: string) => void;
  onStart: () => void;
  onCancel: () => void;
  onOpenUpload: () => void;
}

const nameOf = (obs: ObservationRecordResponse) =>
  obs.metadata.source_name || obs.original_filename;

const COLORS = {
  neutral: { dot: 'bg-[#7E8B96]', color: 'text-[#56616A] bg-[#EAE7E0] border-[#D6D2C9]' },
  active: { dot: 'bg-[#376A9B]', color: 'text-[#376A9B] bg-[#EAF1F8] border-[#B6CDE2]' },
  done: { dot: 'bg-[#3D7D54]', color: 'text-[#3D7D54] bg-[#EFF7F2] border-[#B2D8C0]' },
  failed: { dot: 'bg-[#B64B4B]', color: 'text-[#B64B4B] bg-[#FDF2F2] border-[#F5C2C2]' },
};

function statusOf(run: AnalysisRun | null, isActive: boolean) {
  if (isActive) {
    return {
      label: `Analyzing, ${Math.round((run?.progress_fraction ?? 0) * 100)}%`,
      ...COLORS.active,
    };
  }
  if (!run) return { label: 'Not analyzed', ...COLORS.neutral };
  if (run.status === 'failed') return { label: 'Run failed', ...COLORS.failed };
  if (run.status === 'cancelled') return { label: 'Run cancelled', ...COLORS.neutral };
  return { label: 'Analyzed', ...COLORS.done };
}

export function ObservatoryHeader({
  observation,
  observations,
  run,
  isActive,
  onSelectObservation,
  onStart,
  onCancel,
  onOpenUpload,
}: ObservatoryHeaderProps) {
  const statusInfo = statusOf(run, isActive);

  return (
    <header className="border-b border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 py-5 sm:py-6 select-none font-sans">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Top: Page Identity & Description */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-[#7E8B96]">
              <span>Aethon</span>
              <span>/</span>
              <span>Observation</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#17202A]">
              Observatory
            </h1>
            <p className="text-sm text-[#56616A] leading-relaxed max-w-xl">
              Inspect one stored observation, search it for signals and see where they sit in the
              data.
            </p>
          </div>

          {/* Status Display */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-end pb-1 font-mono text-xs">
            {observation.is_synthetic && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[#E8D2A3] bg-[#FDF8EE] text-[10px] font-mono text-[#9E6E20] font-medium">
                Synthetic data
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border ${statusInfo.color}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`} />
              <span className="text-[11px] font-sans font-medium">{statusInfo.label}</span>
            </span>
          </div>
        </div>

        {/* Observation Target & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-4 border-t border-[#D6D2C9]">
          {/* Active Target Information */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-[#376A9B]" />
              <span className="font-mono text-[11px] text-[#7E8B96]">Target:</span>
            </div>

            {/* Target Selector Control */}
            <div className="relative">
              <select
                aria-label="Load Observation Record"
                value={observation.id}
                onChange={(e) => onSelectObservation(e.target.value)}
                disabled={isActive}
                className="h-8 rounded-[2px] border border-[#D6D2C9] bg-[#FAF8F5] px-2.5 pr-8 text-xs font-mono text-[#17202A] focus:border-[#376A9B] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B] transition-colors cursor-pointer max-w-[280px]"
              >
                {observations.map((obs) => (
                  <option key={obs.id} value={obs.id}>
                    {nameOf(obs)} ({obs.id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onOpenUpload}
              title="Upload an observation file (.fil, .h5, .fits)"
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-[2px] border border-[#B6CDE2] bg-[#EAF1F8] text-xs font-mono text-[#376A9B] hover:bg-[#D8E6F3] transition-colors cursor-pointer disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Ingest file</span>
            </button>

            <span className="text-[#D6D2C9] hidden sm:inline">•</span>

            <span className="font-mono text-[#17202A] text-xs font-medium tabular-nums">
              {formatMHz(observation.metadata.frequency_reference_mhz ?? null)}
            </span>

            <span className="text-[#D6D2C9] hidden sm:inline">•</span>

            <span className="text-xs text-[#56616A]">{nameOf(observation)}</span>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-2 self-start lg:self-auto">
            {isActive && (
              <Button
                variant="ghost"
                size="md"
                disabled={!run}
                icon={<X className="h-3.5 w-3.5" />}
                onClick={onCancel}
              >
                Cancel run
              </Button>
            )}
            {/* Primary Action Button */}
            <Button
              variant="primary"
              size="md"
              onClick={onStart}
              state={isActive ? 'loading' : 'idle'}
              loadingText="Analyzing..."
              disabled={isActive}
              className="text-xs font-medium px-4"
            >
              {run?.results_summary ? 'Analyze again' : 'Analyze observation'}
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
