import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router';
import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react';

import { PageTransition } from '@/components/ui/motion.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { api, fetchAllPages } from '@/lib/api.ts';
import { candidateFacts } from '@/lib/candidates.ts';
import type { ApiErrorPayload, Candidate } from '@/types/schemas.ts';

import type { AnalysisStageId, AnalysisSubject } from './types.ts';
import { AnalysisHeader } from './components/AnalysisHeader.tsx';
import { StageSelector } from './components/StageSelector.tsx';
import { StageExplanationPanel } from './components/StageExplanationPanel.tsx';
import { ScientificCaution } from './components/ScientificCaution.tsx';
import { AnalysisVerdictBar } from './components/AnalysisVerdictBar.tsx';

const byScore = (a: Candidate, b: Candidate) =>
  (b.current_assessment?.overall_score ?? 0) - (a.current_assessment?.overall_score ?? 0);

/** The id may name a candidate or an observation; without one, the latest candidate is shown. */
async function loadSubject(id: string | undefined): Promise<AnalysisSubject | null> {
  let candidate: Candidate | null;
  if (id) {
    candidate = await api.getCandidate(id).catch((error: ApiErrorPayload) => {
      if (error.status === 404) return null;
      throw error;
    });
  } else {
    candidate = (await api.getCandidates({ limit: 1 })).items[0] ?? null;
    if (!candidate) return null;
  }
  const observationId = candidate?.source_observation_ids[0] ?? id;
  if (!observationId) return null;
  try {
    const observation = await api.getObservation(observationId);
    if (!candidate) {
      const { items } = await api.getCandidates({ observation_id: observation.id, limit: 100 });
      candidate = items.sort(byScore)[0] ?? null;
    }
    return { observation, candidate };
  } catch (error) {
    if ((error as ApiErrorPayload).status === 404) return null;
    throw error;
  }
}

export default function AnalysisPage() {
  const { signalId } = useParams<{ signalId: string }>();
  const [activeStage, setActiveStage] = useState<AnalysisStageId>('observation');
  const [loaded, setLoaded] = useState<{
    id: string | undefined;
    subject: AnalysisSubject | null;
    error: string | null;
  } | null>(null);
  const [candidateIds, setCandidateIds] = useState<string[]>([]);

  // Same order as the candidate ledger, for previous and next
  useEffect(() => {
    let isMounted = true;
    fetchAllPages(api.getCandidates)
      .then((all) => isMounted && setCandidateIds(all.sort(byScore).map((c) => c.candidate_id)))
      .catch(() => {
        // Only the previous and next links depend on this list
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    loadSubject(signalId)
      .then((subject) => isMounted && setLoaded({ id: signalId, subject, error: null }))
      .catch((error: unknown) => {
        const { message } = api.normalizeApiError(error);
        if (isMounted) setLoaded({ id: signalId, subject: null, error: message });
      });
    return () => {
      isMounted = false;
    };
  }, [signalId]);

  if (!loaded || loaded.id !== signalId) {
    return (
      <PageTransition className="max-w-4xl mx-auto py-16 px-4">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#376A9B]" />
          <p className="text-xs font-mono text-[#56616A]">Loading the analysis</p>
        </div>
      </PageTransition>
    );
  }

  const { subject } = loaded;
  if (!subject) {
    return (
      <PageTransition className="max-w-4xl mx-auto py-12 px-4">
        <div className="rounded-[3px] border border-[#D6D2C9] bg-[#FAF8F5] p-10 shadow-xs flex flex-col items-center gap-3 text-center">
          <AlertTriangle className="h-8 w-8 text-[#9E6E20]" />
          <h2 className="text-xl font-normal text-[#17202A] font-serif">
            {loaded.error
              ? 'Analysis unavailable'
              : signalId
                ? 'Candidate record not found'
                : 'No candidates yet'}
          </h2>
          <p className="max-w-md text-xs text-[#56616A] leading-relaxed">
            {loaded.error ??
              (signalId
                ? `No candidate or observation has the ID ${signalId}.`
                : 'Run an analysis on an observation to find some.')}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <Link to="/discover">
              <Button variant="primary" size="sm">
                Screen observations in Discover
              </Button>
            </Link>
            <Link to="/candidates">
              <Button variant="secondary" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />}>
                Return to candidate ledger
              </Button>
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  const { observation, candidate } = subject;
  const position = candidate ? candidateIds.indexOf(candidate.candidate_id) : -1;
  const handleReviewed = (updated: Candidate) =>
    setLoaded({ ...loaded, subject: { observation, candidate: updated } });

  return (
    <PageTransition className="flex flex-col h-full min-h-0">
      <AnalysisHeader
        subject={subject}
        prevCandidateId={position > 0 ? candidateIds[position - 1] : null}
        nextCandidateId={position >= 0 ? (candidateIds[position + 1] ?? null) : null}
      />

      <div className="flex-1 min-h-0 flex flex-col">
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 flex-1 min-h-0 flex flex-col">
          <div className="border-b border-[#D6D2C9] bg-[#FAF8F5]">
            <StageSelector activeStage={activeStage} onSelectStage={setActiveStage} />
          </div>

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-0 py-4 lg:py-5">
            <section aria-label="Primary Signal Viewport" className="flex-1 min-w-0">
              <SpectrogramView
                observationId={observation.id}
                region={candidate?.target_region}
                driftRateHzPerSec={candidate && candidateFacts(candidate).driftRateHzPerSec}
                showMarks={activeStage !== 'observation'}
                heightClass="h-[340px] sm:h-[400px] lg:h-[460px]"
              />
            </section>

            <aside
              aria-label="Analytical Stage Evidence"
              className="lg:w-[340px] xl:w-[380px] shrink-0 lg:border-l lg:border-[#D6D2C9] lg:pl-5 xl:pl-6 pt-4 lg:pt-0 lg:ml-5 xl:ml-6"
            >
              <StageExplanationPanel subject={subject} activeStage={activeStage} />
              <div className="mt-4 border-t border-[#D6D2C9] pt-2">
                <ScientificCaution />
              </div>
            </aside>
          </div>
        </div>

        {candidate && <AnalysisVerdictBar candidate={candidate} onReviewed={handleReviewed} />}
      </div>
    </PageTransition>
  );
}
