import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { ExportButtons } from '@/components/ExportButtons.tsx';
import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { RecordTrail } from '@/components/RecordTrail.tsx';
import { ReviewActions, ReviewHistory } from '@/components/ReviewActions.tsx';
import { ScoreParts } from '@/components/ScoreParts.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { PriorityTag, ReviewStatus, SyntheticTag } from '@/components/tags.tsx';
import { IconButton, LinkButton } from '@/components/ui/Button.tsx';
import { Tabs } from '@/components/ui/controls.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { EmptyState, Skeleton } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { candidateFacts, formatMHz } from '@/lib/candidates.ts';
import { byScore, nameOf } from '@/lib/observations.ts';
import { useRecords } from '@/lib/records.ts';
import { useUrlState } from '@/lib/useUrlState.ts';
import type { ApiErrorPayload, Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

import { EarthMotion } from './components/EarthMotion.tsx';
import { LookAlikes } from './components/LookAlikes.tsx';
import { ScientificCaution } from './components/ScientificCaution.tsx';
import { stageContent, STAGES, type StageId } from './stages.ts';

interface Subject {
  observation: ObservationRecordResponse;
  candidate: Candidate | null;
}

/** The id may name a candidate or an observation; without one, the latest candidate is shown. */
async function loadSubject(id: string | undefined): Promise<Subject | null> {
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

/** Steps through the candidates in the order of their score. */
function Neighbours({ candidateId }: { candidateId: string }) {
  const navigate = useNavigate();
  const { candidates } = useRecords();
  const ids = [...(candidates ?? [])].sort(byScore).map((c) => c.candidate_id);
  const index = ids.indexOf(candidateId);
  if (ids.length < 2 || index < 0) return null;
  const go = (step: number) => navigate(`/analysis/${ids[index + step]}`);
  return (
    <div className="flex items-center">
      <IconButton label="Previous candidate" disabled={index === 0} onClick={() => go(-1)}>
        <ChevronLeft />
      </IconButton>
      <span className="text-[13px] whitespace-nowrap text-ink-secondary">
        {index + 1} of {ids.length}
      </span>
      <IconButton label="Next candidate" disabled={index === ids.length - 1} onClick={() => go(1)}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}

export default function AnalysisPage() {
  const { signalId } = useParams<{ signalId: string }>();
  const [{ stage }, setUrl] = useUrlState({ stage: 'signal' });
  const [loaded, setLoaded] = useState<{
    id: string | undefined;
    subject: Subject | null;
    error: string | null;
  } | null>(null);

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
      <div role="status" aria-label="Loading the analysis" className="space-y-6">
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-[460px]" />
      </div>
    );
  }

  const { subject, error } = loaded;
  if (!subject) {
    return (
      <PageTransition>
        <PageHeader title="Analysis" description="The evidence behind one candidate." />
        <EmptyState
          title={
            error
              ? 'The analysis could not be loaded'
              : signalId
                ? 'This record does not exist'
                : 'No candidates yet'
          }
          actions={
            <>
              <LinkButton variant="primary" to="/discover">
                Search a file for signals
              </LinkButton>
              <LinkButton to="/candidates">All candidates</LinkButton>
            </>
          }
        >
          {error ??
            (signalId
              ? `No candidate or observation has the ID ${signalId}.`
              : 'Run an analysis on an observation to find some.')}
        </EmptyState>
      </PageTransition>
    );
  }

  const { observation, candidate } = subject;
  const facts = candidate && candidateFacts(candidate);
  const current = STAGES.find(({ value }) => value === stage)?.value ?? 'signal';
  const content = stageContent(current, observation, candidate);

  return (
    <PageTransition>
      <PageHeader
        title={facts ? formatMHz(facts.frequencyMHz, 'Candidate') : nameOf(observation)}
        trail={<RecordTrail observation={observation} candidate={candidate} />}
        tags={
          <>
            {facts && <PriorityTag priority={facts.priority} />}
            {observation.is_synthetic && <SyntheticTag />}
          </>
        }
        description={
          candidate && <span className="font-mono text-xs break-all">{candidate.candidate_id}</span>
        }
        actions={
          candidate && (
            <>
              <Neighbours candidateId={candidate.candidate_id} />
              <ExportButtons candidate={candidate} />
            </>
          )
        }
      />

      <Tabs<StageId>
        id="stage"
        label="Questions"
        options={STAGES}
        value={current}
        onChange={(value) => setUrl({ stage: value })}
      />
      <div
        id="stage-panel"
        role="tabpanel"
        aria-label={STAGES.find(({ value }) => value === current)?.label}
        className="grid gap-x-8 gap-y-6 pt-5 pb-8 lg:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <SpectrogramView
          observationId={observation.id}
          region={candidate?.target_region}
          driftRateHzPerSec={facts?.driftRateHzPerSec}
          showMarks={current !== 'observation'}
          heightClass="h-[340px] sm:h-[460px]"
        />
        {content ? (
          <div className="space-y-3">
            <h2 className="text-lg font-semibold">{content.question}</h2>
            <p className="text-ink-secondary">{content.summary}</p>
            {current === 'score' && candidate?.current_assessment && (
              <ScoreParts assessment={candidate.current_assessment} />
            )}
            <FactList rows={content.rows} />
            {content.notes.map((note) => (
              <p key={note} className="text-[13px] text-attention-ink">
                {note}
              </p>
            ))}
            {current === 'interference' && candidate && (
              <div key={candidate.candidate_id} className="space-y-3">
                <EarthMotion candidateId={candidate.candidate_id} />
                <LookAlikes
                  candidateId={candidate.candidate_id}
                  candidateHz={facts?.frequencyMHz == null ? null : facts.frequencyMHz * 1e6}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-ink-secondary">
            {observation.last_analyzed_at
              ? 'The last search of this observation found no signal.'
              : 'This observation has not been searched yet.'}{' '}
            <Link to={`/observatory?id=${observation.id}`} className="link">
              {observation.last_analyzed_at ? 'Search it again' : 'Run an analysis'}
            </Link>
            .
          </p>
        )}
      </div>

      {candidate && (
        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title="Decision" actions={<ReviewStatus status={candidate.status} />}>
            <ReviewActions
              key={candidate.candidate_id}
              candidate={candidate}
              onReviewed={(updated) =>
                setLoaded({ ...loaded, subject: { observation, candidate: updated } })
              }
            />
          </Section>
          <Section title="Past decisions">
            <ReviewHistory candidate={candidate} />
          </Section>
        </div>
      )}
      <ScientificCaution />
    </PageTransition>
  );
}
