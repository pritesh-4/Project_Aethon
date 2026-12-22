import { useState, useRef, useEffect } from 'react';
import { PageTransition } from '@/components/ui/motion.tsx';

import type { DiscoveryObservationMeta, SearchConfig } from './types.ts';
import { mapObservationToDiscoveryMeta, toRunConfig } from './utils.ts';

import { DiscoveryHeader } from './components/DiscoveryHeader.tsx';
import { ObservationInput } from './components/ObservationInput.tsx';
import { SearchSettings } from './components/SearchSettings.tsx';
import { SignalAnalysisViewport } from './components/SignalAnalysisViewport.tsx';
import { DiscoveryResults } from './components/DiscoveryResults.tsx';
import { CandidateSummary } from './components/CandidateSummary.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { ArrowRight, RotateCcw, AlertCircle, AlertTriangle, X } from 'lucide-react';
import { api } from '@/lib/api.ts';
import { stageOf } from '@/lib/runs.ts';
import { useAnalysisRun } from '@/lib/useAnalysisRun.ts';
import { RunProgress } from '@/components/RunProgress.tsx';

export default function DiscoverPage() {
  const [observation, setObservation] = useState<DiscoveryObservationMeta | null>(null);
  const [catalogObservations, setCatalogObservations] = useState<DiscoveryObservationMeta[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [searchConfig, setSearchConfig] = useState<SearchConfig>({
    sensitivity: 'standard',
    rejectTerrestrialRfi: true,
  });
  const candidatesRef = useRef<HTMLDivElement | null>(null);

  const analysis = useAnalysisRun(observation?.id ?? null);
  const { run, candidates, isActive } = analysis;
  const stage = stageOf(run, isActive);
  const isComplete = stage === 'complete';
  const hasFailed = run?.status === 'failed';
  const selectedCandidate =
    candidates.find((c) => c.candidate_id === selectedCandidateId) ?? candidates[0] ?? null;

  useEffect(() => {
    let isCancelled = false;
    api
      .getObservations({ limit: 12 })
      .then(({ items }) => {
        if (isCancelled) return;
        const list = items.map((item) =>
          mapObservationToDiscoveryMeta(
            item,
            item.provenance.notes?.includes('Breakthrough')
              ? 'Breakthrough Listen Archive'
              : 'Local Ingested'
          )
        );
        setCatalogObservations(list);
        setObservation((current) => current ?? list[0] ?? null);
      })
      .catch((error: unknown) => {
        if (!isCancelled) setCatalogError(api.normalizeApiError(error).message);
      });
    return () => {
      isCancelled = true;
    };
  }, []);

  const handleSelectObservation = (obs: DiscoveryObservationMeta) => {
    setObservation(obs);
    setCatalogObservations((prev) =>
      prev.some((item) => item.id === obs.id) ? prev : [obs, ...prev]
    );
    analysis.reset();
  };

  const handleStart = () => void analysis.start(toRunConfig(searchConfig));

  return (
    <PageTransition className="space-y-0">
      {/* 1. Scientific Header */}
      <DiscoveryHeader stage={stage} />

      {/* Main Scientific Procedure Container */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {catalogError && !observation && (
          <p
            role="alert"
            className="border border-[#C93B2B]/40 bg-[#FAF4F4] rounded-[3px] p-4 text-xs text-[#8C2418]"
          >
            Stored observations could not be loaded. {catalogError}
          </p>
        )}

        {analysis.error && (
          <div
            role="alert"
            className="border border-[#C93B2B]/40 bg-[#FAF4F4] rounded-[3px] p-4 text-xs font-sans space-y-2 shadow-xs animate-in fade-in duration-150"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#C93B2B] shrink-0" />
              <span className="font-semibold text-sm text-[#17202A]">
                {hasFailed ? `The run stopped while ${stage}` : 'The run could not be followed'}
              </span>
            </div>
            <p className="text-xs text-[#56616A] leading-relaxed">{analysis.error}</p>
            <div className="pt-1 flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw className="h-3 w-3" />}
                onClick={handleStart}
              >
                Retry screening
              </Button>
              <Button variant="ghost" size="sm" onClick={analysis.reset}>
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {run?.status === 'cancelled' && (
          <p
            role="status"
            className="border border-[#D6D2C9] bg-[#FAF8F5] rounded-[3px] p-4 text-xs text-[#56616A]"
          >
            The run was cancelled. No candidates were saved from it.
          </p>
        )}

        {/* STAGE 1: OBSERVATION INPUT & SEARCH SETTINGS */}
        <ObservationInput
          selectedObservation={observation}
          onSelectObservation={handleSelectObservation}
          catalogObservations={catalogObservations}
          disabled={isActive}
        />

        {/* STAGE 2: OPTIONAL SEARCH SETTINGS */}
        {!isActive && !isComplete && (
          <SearchSettings config={searchConfig} onChange={setSearchConfig} disabled={isActive} />
        )}

        {/* STAGE 3: INITIATE DISCOVERY (CLEAR PRIMARY ACTION / IDLE STATE) */}
        {!isActive && !isComplete && (
          <div className="pt-2 pb-6 border-t border-[#D6D2C9] select-none">
            {observation ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-[3px] bg-[#FAF8F5] border border-[#376A9B]/40 shadow-xs">
                <div className="space-y-1 text-left">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#3D7D54]" />
                    <span className="text-sm font-semibold text-[#17202A]">
                      Observation ready for screening
                    </span>
                  </div>
                  <p className="text-xs text-[#56616A]">
                    Observation{' '}
                    <span className="font-mono text-[#376A9B] font-semibold">{observation.id}</span>{' '}
                    will be searched from the first to the last channel. The run continues on the
                    server if you leave this page.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  icon={<ArrowRight className="h-4 w-4" />}
                  onClick={handleStart}
                  className="w-full sm:w-auto text-sm font-semibold shrink-0 py-3 px-6 shadow-xs"
                >
                  Begin discovery
                </Button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-[3px] border border-[#D6D2C9] bg-[#EAE7E0]/50 opacity-70">
                <div className="space-y-0.5 text-left">
                  <span className="text-xs font-mono uppercase tracking-wider text-[#76828D]">
                    Phase 3 · Pipeline Trigger
                  </span>
                  <p className="text-xs text-[#56616A]">
                    Select a target observation above to enable screening execution.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  disabled
                  icon={<ArrowRight className="h-4 w-4" />}
                  className="w-full sm:w-auto text-xs font-medium cursor-not-allowed opacity-40"
                >
                  Begin discovery
                </Button>
              </div>
            )}
          </div>
        )}

        {/* STAGE 4: ANALYSIS PROGRESS */}
        {(isActive || isComplete || hasFailed) && observation && (
          <div className="space-y-4">
            <RunProgress
              stage={stage}
              progress={run?.progress_fraction ?? 0}
              hasFailed={hasFailed}
            />
            {isActive && (
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!run}
                  icon={<X className="h-3 w-3" />}
                  onClick={() => void analysis.cancel()}
                >
                  Cancel run
                </Button>
              </div>
            )}
            <SignalAnalysisViewport
              stage={stage}
              observation={observation}
              focusRegion={selectedCandidate?.target_region}
            />
          </div>
        )}

        {isComplete && run && run.warnings.length > 0 && (
          <div className="border border-[#C19348]/50 bg-[#FDFBF7] rounded-[3px] p-4 text-xs font-sans space-y-1.5 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#C19348] shrink-0" />
              <span className="font-semibold text-sm text-[#17202A]">Notes on this run</span>
            </div>
            <ul className="space-y-1 text-[#56616A] leading-relaxed">
              {run.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {/* STAGE 5: RESULTS */}
        {isComplete && run && (
          <DiscoveryResults
            run={run}
            candidateCount={candidates.length}
            onReset={analysis.reset}
            onViewCandidates={() => candidatesRef.current?.scrollIntoView({ behavior: 'smooth' })}
          />
        )}

        {isComplete && selectedCandidate && (
          <div ref={candidatesRef} className="pt-2">
            <CandidateSummary
              candidates={candidates}
              selected={selectedCandidate}
              onSelect={setSelectedCandidateId}
            />
          </div>
        )}
      </div>
    </PageTransition>
  );
}
