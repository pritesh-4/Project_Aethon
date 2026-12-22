import { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Radio, RefreshCw, Upload } from 'lucide-react';

import { PageTransition } from '@/components/ui/motion.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { ObservationUploadModal } from '@/components/ObservationUploadModal.tsx';
import { RunProgress } from '@/components/RunProgress.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { api, fetchAllPages } from '@/lib/api.ts';
import { candidateFacts } from '@/lib/candidates.ts';
import { stageOf } from '@/lib/runs.ts';
import { useAnalysisRun } from '@/lib/useAnalysisRun.ts';
import type { ObservationRecordResponse } from '@/types/schemas.ts';

import { ObservatoryHeader } from './components/ObservatoryHeader.tsx';
import { CandidateAlert } from './components/CandidateAlert.tsx';
import { ObservatoryDetails } from './components/ObservatoryDetails.tsx';

export default function ObservatoryPage() {
  const [observations, setObservations] = useState<ObservationRecordResponse[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  const { run, candidates, error, isActive, start, cancel } = useAnalysisRun(selectedId, true);
  const topCandidate = candidates[0] ?? null;
  const observation = observations?.find((o) => o.id === selectedId) ?? null;

  const loadObservations = useCallback(async () => {
    try {
      const all = await fetchAllPages(api.getObservations);
      setObservations(all);
      setSelectedId((current) => current ?? all[0]?.id ?? null);
      setLoadError(null);
    } catch (loadFailure: unknown) {
      setLoadError(api.normalizeApiError(loadFailure).message);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadObservations(), 0);
    return () => clearTimeout(timer);
  }, [loadObservations]);

  const handleUploaded = (record: ObservationRecordResponse) => {
    setObservations((prev) => [record, ...(prev ?? []).filter((o) => o.id !== record.id)]);
    setSelectedId(record.id);
  };

  const uploadModal = (
    <ObservationUploadModal
      isOpen={isUploadModalOpen}
      onClose={() => setIsUploadModalOpen(false)}
      onUploaded={handleUploaded}
    />
  );

  if (!observation) {
    return (
      <PageTransition className="max-w-4xl mx-auto py-12 px-4">
        <div className="rounded-[3px] border border-[#D6D2C9] bg-[#FAF8F5] p-10 text-center shadow-xs flex flex-col items-center gap-3">
          {loadError ? (
            <AlertTriangle className="h-8 w-8 text-[#B64B4B]" />
          ) : (
            <Radio className="h-8 w-8 text-[#76828D]" />
          )}
          <h2 className="text-xl font-normal text-[#17202A] font-serif">
            {loadError
              ? 'Backend Service Unavailable'
              : observations
                ? 'No Observations Available'
                : 'Loading observations'}
          </h2>
          {loadError ? (
            <>
              <p className="max-w-md text-xs text-[#56616A] leading-relaxed">
                Observations could not be loaded from{' '}
                <code className="text-[#376A9B] font-mono font-semibold">{api.getBaseUrl()}</code>.{' '}
                {loadError}
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void loadObservations()}
                icon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retry connection
              </Button>
            </>
          ) : (
            observations && (
              <>
                <p className="max-w-md text-xs text-[#56616A] leading-relaxed">
                  Upload a filterbank or FITS file, or load a demo in Discover.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIsUploadModalOpen(true)}
                  icon={<Upload className="h-3.5 w-3.5" />}
                >
                  Upload observation
                </Button>
              </>
            )
          )}
        </div>
        {uploadModal}
      </PageTransition>
    );
  }

  return (
    <PageTransition className="flex flex-col min-h-0 space-y-0">
      <ObservatoryHeader
        observation={observation}
        observations={observations ?? []}
        run={run}
        isActive={isActive}
        onSelectObservation={setSelectedId}
        onStart={() => void start()}
        onCancel={() => void cancel()}
        onOpenUpload={() => setIsUploadModalOpen(true)}
      />

      <div className="px-4 sm:px-6 py-4 space-y-4">
        {error && (
          <p
            role="alert"
            className="border border-[#C93B2B]/40 bg-[#FAF4F4] rounded-[3px] px-4 py-3 text-xs text-[#8C2418]"
          >
            {error}
          </p>
        )}
        {(isActive || run?.status === 'failed') && (
          <RunProgress
            stage={stageOf(run, isActive)}
            progress={run?.progress_fraction ?? 0}
            hasFailed={run?.status === 'failed'}
          />
        )}
        {candidates.length > 0 && <CandidateAlert candidates={candidates} />}
        <SpectrogramView
          observationId={observation.id}
          region={topCandidate?.target_region}
          driftRateHzPerSec={topCandidate && candidateFacts(topCandidate).driftRateHzPerSec}
          heightClass="h-[400px] lg:h-[520px]"
        />
      </div>

      <ObservatoryDetails observation={observation} run={run} candidate={topCandidate} />
      {uploadModal}
    </PageTransition>
  );
}
