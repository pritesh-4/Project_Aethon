import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Download, X } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { FactList } from '@/components/FactList.tsx';
import { PriorityTag } from '@/components/PriorityTag.tsx';
import { ReviewActions } from '@/components/ReviewActions.tsx';
import { ReviewStatus } from '@/components/ReviewStatus.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { candidateFacts, factRows } from '@/lib/candidates.ts';
import { downloadDossier } from '@/lib/dossier.ts';
import type { Candidate } from '@/types/schemas.ts';

export interface CandidateDetailProps {
  candidate: Candidate;
  onClose: () => void;
  onReviewed: (updated: Candidate) => void;
}

export function CandidateDetail({ candidate, onClose, onReviewed }: CandidateDetailProps) {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const facts = candidateFacts(candidate);
  const id = candidate.candidate_id;

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    await downloadDossier(id);
    setIsExportingPdf(false);
  };

  return (
    <div className="rounded-[3px] border border-[#D6D2C9] bg-[#FAF8F5] flex flex-col overflow-hidden font-sans shadow-xs">
      <div className="border-b border-[#D6D2C9] bg-[#EAE7E0] p-4 flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-bold font-mono text-[#17202A] break-all">{id}</h3>
            <PriorityTag priority={facts.priority} />
          </div>
          <ReviewStatus status={candidate.status} />
          <Link
            to={`/archive?id=${candidate.source_observation_ids[0]}`}
            className="block text-[11px] font-mono text-[#56616A] hover:text-[#376A9B] truncate"
          >
            Observation {candidate.source_observation_ids[0]}
          </Link>
          {candidate.is_synthetic && (
            <span className="block text-[11px] text-[#9E6E20]">Synthetic data</span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close candidate detail"
          className="h-7 w-7 shrink-0 flex items-center justify-center rounded-[2px] text-[#76828D] hover:text-[#17202A] hover:bg-[#D6D2C9]/60 transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        <SpectrogramView
          observationId={candidate.source_observation_ids[0]}
          region={candidate.target_region}
          driftRateHzPerSec={facts.driftRateHzPerSec}
          heightClass="h-[220px]"
        />
        <FactList rows={factRows(facts)} />
        {facts.matchesInterference && facts.interferenceNote && (
          <p className="text-xs text-[#8C621E] leading-relaxed">{facts.interferenceNote}</p>
        )}
      </div>

      <div className="border-t border-[#D6D2C9] p-4 bg-[#EAE7E0] space-y-2.5">
        <ReviewActions candidate={candidate} onReviewed={onReviewed} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleExportPdf()}
            disabled={isExportingPdf}
            state={isExportingPdf ? 'loading' : 'idle'}
            loadingText="Exporting PDF..."
            icon={<Download className="h-3.5 w-3.5" />}
            className="text-xs font-mono justify-center border border-[#D6D2C9]"
          >
            Export Dossier (PDF)
          </Button>
          <Link to={`/analysis/${id}`} className="block w-full">
            <Button
              variant="primary"
              size="sm"
              icon={<ArrowRight className="h-4 w-4" />}
              className="w-full text-xs font-semibold justify-center shadow-xs"
            >
              Detailed analysis
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
