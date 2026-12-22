import { useState } from 'react';
import { Download, FileJson } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { ReviewActions } from '@/components/ReviewActions.tsx';
import { ReviewStatus } from '@/components/ReviewStatus.tsx';
import { downloadDossier, saveBlob } from '@/lib/dossier.ts';
import type { Candidate } from '@/types/schemas.ts';

export interface AnalysisVerdictBarProps {
  candidate: Candidate;
  onReviewed: (updated: Candidate) => void;
}

export function AnalysisVerdictBar({ candidate, onReviewed }: AnalysisVerdictBarProps) {
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    await downloadDossier(candidate.candidate_id);
    setIsExportingPdf(false);
  };

  const handleExportJson = () =>
    saveBlob(
      new Blob([JSON.stringify(candidate, null, 2)], { type: 'application/json' }),
      `candidate-${candidate.candidate_id}.json`
    );

  return (
    <div className="border-t border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 py-3">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <ReviewStatus status={candidate.status} />
          <ReviewActions candidate={candidate} onReviewed={onReviewed} />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="sm"
            state={isExportingPdf ? 'loading' : 'idle'}
            loadingText="Generating PDF..."
            disabled={isExportingPdf}
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() => void handleExportPdf()}
          >
            Export PDF Dossier
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<FileJson className="h-3.5 w-3.5" />}
            onClick={handleExportJson}
          >
            Export Raw JSON
          </Button>
        </div>
      </div>
    </div>
  );
}
