import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, ArrowLeft } from 'lucide-react';
import { PriorityTag } from '@/components/PriorityTag.tsx';
import { candidateFacts, formatMHz } from '@/lib/candidates.ts';
import type { AnalysisSubject } from '../types.ts';

export interface AnalysisHeaderProps {
  subject: AnalysisSubject;
  prevCandidateId: string | null;
  nextCandidateId: string | null;
}

export function AnalysisHeader({ subject, prevCandidateId, nextCandidateId }: AnalysisHeaderProps) {
  const { observation, candidate } = subject;
  const facts = candidate && candidateFacts(candidate);
  const meta = observation.metadata;

  return (
    <header className="border-b border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 py-6 sm:py-8 select-none font-sans">
      <div className="max-w-7xl mx-auto space-y-3">
        {/* Breadcrumb Navigation Strip */}
        <div className="flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2 text-[#76828D]">
            <Link
              to="/candidates"
              className="inline-flex items-center gap-1.5 hover:text-[#17202A] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>CANDIDATES QUEUE</span>
            </Link>
            <span className="text-[#D6D2C9]">/</span>
            <span className="text-[#56616A]">SIGNAL INVESTIGATION</span>
          </div>

          {/* Adjacent Candidate Switcher */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#76828D] uppercase hidden sm:inline">
              CANDIDATE:
            </span>
            {prevCandidateId ? (
              <Link
                to={`/analysis/${prevCandidateId}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border border-[#D6D2C9] bg-[#FFFFFF] text-[#56616A] hover:text-[#17202A] hover:border-[#376A9B] transition-colors text-[11px]"
                aria-label="Previous candidate"
              >
                <ChevronLeft className="h-3 w-3" />
                <span>PREV</span>
              </Link>
            ) : (
              <span className="px-2.5 py-1 rounded-[2px] border border-[#D6D2C9] bg-[#EAE7E0] text-[#76828D] text-[11px] cursor-not-allowed opacity-60">
                PREV
              </span>
            )}

            {nextCandidateId ? (
              <Link
                to={`/analysis/${nextCandidateId}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border border-[#D6D2C9] bg-[#FFFFFF] text-[#56616A] hover:text-[#17202A] hover:border-[#376A9B] transition-colors text-[11px]"
                aria-label="Next candidate"
              >
                <span>NEXT</span>
                <ChevronRight className="h-3 w-3" />
              </Link>
            ) : (
              <span className="px-2.5 py-1 rounded-[2px] border border-[#D6D2C9] bg-[#EAE7E0] text-[#76828D] text-[11px] cursor-not-allowed opacity-60">
                NEXT
              </span>
            )}
          </div>
        </div>

        {/* Candidate Identity */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-xl sm:text-2xl tracking-tight text-[#17202A] font-mono font-bold break-all">
              {candidate?.candidate_id ?? observation.original_filename}
            </h1>

            {facts && <PriorityTag priority={facts.priority} />}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#56616A]">
            <span className="text-[#17202A] font-medium font-sans text-sm">
              {meta.source_name || observation.original_filename}
            </span>
            <span className="text-[#D6D2C9]">·</span>
            <span>{formatMHz(facts?.frequencyMHz ?? null, 'No candidate')}</span>
            <span className="text-[#D6D2C9]">·</span>
            <span>{meta.telescope_name || 'Telescope not recorded'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
