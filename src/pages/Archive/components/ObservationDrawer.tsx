import { useNavigate } from 'react-router';
import { ChevronLeft, ChevronRight, X, ExternalLink, ListFilter, Radio } from 'lucide-react';
import type { ArchivedObservation } from '../types.ts';
import { Button } from '@/components/ui/Button.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { CandidateBranchList } from './CandidateBranchList.tsx';
import { ObservationMetadata } from './ObservationMetadata.tsx';
import { ArchiveStatusTag } from './ArchiveStatusTag.tsx';
import { DeleteObservation } from './DeleteObservation.tsx';
import { cn } from '@/lib/utils.ts';

export interface ObservationDrawerProps {
  observation: ArchivedObservation | null;
  onDeleted: (id: string) => void;
  onClose?: () => void;
  onSelectPrevious?: () => void;
  onSelectNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
}

export function ObservationDrawer({
  observation,
  onDeleted,
  onClose,
  onSelectPrevious,
  onSelectNext,
  hasPrevious = false,
  hasNext = false,
}: ObservationDrawerProps) {
  const navigate = useNavigate();

  if (!observation) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center text-[#76828D] font-sans bg-[#FAF8F5] border-l border-[#D6D2C9]">
        <Radio className="mb-3 h-5 w-5 text-[#B8B3A8]" />
        <span className="text-xs font-mono">Select an observation</span>
      </div>
    );
  }

  const handleOpenAnalysis = () => {
    const targetSignal = observation.candidates[0]?.id ?? observation.id;
    navigate(`/analysis/${targetSignal}`);
  };

  const handleViewCandidates = () => {
    navigate('/candidates');
  };

  const topCandidate = observation.candidates[0];

  return (
    <div className="flex flex-col h-full bg-[#FAF8F5] border-l border-[#D6D2C9] select-none overflow-hidden font-sans">
      {/* 1. Header: Navigation between adjacent observations */}
      <div className="border-b border-[#D6D2C9] bg-[#EAE7E0] p-3 space-y-2">
        {/* Navigation Step Bar */}
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#56616A] pb-2 border-b border-[#D6D2C9]">
          <button
            type="button"
            onClick={onSelectPrevious}
            disabled={!hasPrevious}
            className={cn(
              'flex items-center gap-1 transition-colors cursor-pointer py-0.5 px-1.5 rounded-[2px] outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]',
              hasPrevious
                ? 'text-[#56616A] hover:text-[#17202A] hover:bg-[#D6D2C9]/50'
                : 'text-[#B8B3A8] cursor-not-allowed'
            )}
            title="Previous observation"
            aria-label="Previous observation"
          >
            <ChevronLeft className="h-3 w-3" />
            <span>PREV</span>
          </button>

          <span className="text-[#17202A] font-semibold">Observation</span>

          <button
            type="button"
            onClick={onSelectNext}
            disabled={!hasNext}
            className={cn(
              'flex items-center gap-1 transition-colors cursor-pointer py-0.5 px-1.5 rounded-[2px] outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]',
              hasNext
                ? 'text-[#56616A] hover:text-[#17202A] hover:bg-[#D6D2C9]/50'
                : 'text-[#B8B3A8] cursor-not-allowed'
            )}
            title="Next observation"
            aria-label="Next observation"
          >
            <span>NEXT</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        {/* Observation ID & Target Header */}
        <div className="flex items-start justify-between gap-3 pt-0.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[#17202A] break-words">
                {observation.targetName}
              </h2>
              <ArchiveStatusTag status={observation.status} />
            </div>
            <p className="text-[11px] font-mono text-[#56616A] mt-0.5 break-all">
              {observation.id}
            </p>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden h-7 w-7 flex items-center justify-center rounded-[2px] border border-[#D6D2C9] bg-[#FAF8F5] text-[#56616A] hover:text-[#17202A] transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]"
              title="Close drawer"
              aria-label="Close drawer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Scrollable Detail Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Action Buttons: Directly to Analysis & Candidates */}
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            variant="primary"
            size="sm"
            onClick={handleOpenAnalysis}
            icon={<ExternalLink className="h-3.5 w-3.5" />}
            className="w-full text-center justify-center text-xs font-semibold"
          >
            Inspect in analysis
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleViewCandidates}
            icon={<ListFilter className="h-3.5 w-3.5" />}
            className="w-full text-center justify-center text-xs font-medium"
          >
            Triage in candidates
          </Button>
        </div>

        {/* Surfaced Candidates Section */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#76828D] font-semibold">
              Candidates ({observation.candidates.length})
            </span>
          </div>
          <CandidateBranchList
            candidates={observation.candidates}
            isAnalyzed={observation.lastAnalyzed != null}
          />
        </div>

        {/* Signal Morphology Viewport (Embedded Dark Instrument) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#76828D] font-semibold">
            Spectrogram Slice
          </div>
          <SpectrogramView
            observationId={observation.id}
            region={topCandidate?.region}
            driftRateHzPerSec={topCandidate?.facts.driftRateHzPerSec}
            heightClass="h-[220px]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[#76828D] font-semibold">
            Record
          </div>
          <ObservationMetadata observation={observation} />
          {observation.warnings.map((warning) => (
            <p key={warning} className="text-xs text-[#8C621E] leading-relaxed">
              {warning}
            </p>
          ))}
        </div>

        <DeleteObservation key={observation.id} observation={observation} onDeleted={onDeleted} />
      </div>
    </div>
  );
}
