import { useMemo } from 'react';
import { Link } from 'react-router';

import { CoverageMap } from '@/components/charts/CoverageMap.tsx';
import { DriftScatter } from '@/components/charts/DriftScatter.tsx';
import { SkyMap } from '@/components/charts/SkyMap.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { ReviewStatus } from '@/components/tags.tsx';
import { LinkButton } from '@/components/ui/Button.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { EmptyState, LoadError, Skeleton } from '@/components/ui/states.tsx';
import { REVIEW_LABELS } from '@/lib/candidates.ts';
import { candidatesByObservation, formatUtc, hasPosition, nameOf } from '@/lib/observations.ts';
import { refreshRecords, useFreshRecords } from '@/lib/records.ts';
import type {
  AnalysisRun,
  Candidate,
  CandidateStatus,
  ObservationRecordResponse,
  RunStatus,
} from '@/types/schemas.ts';

const RUN_LABELS: Record<RunStatus, string> = {
  pending: 'Waiting',
  running: 'Running',
  completed: 'Finished',
  completed_with_warnings: 'Finished',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

function resultOf(run: AnalysisRun): string {
  if (run.status === 'running') return `${Math.round(run.progress_fraction * 100)}%`;
  const summary = run.results_summary;
  return summary
    ? `${summary.hits_found} found, ${summary.candidates_saved} saved`
    : RUN_LABELS[run.status];
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

function ReviewProgress({ candidates }: { candidates: Candidate[] }) {
  if (candidates.length === 0) {
    return <p className="text-ink-secondary">No candidates to review yet.</p>;
  }
  return (
    <ul className="-mx-2">
      {(Object.keys(REVIEW_LABELS) as CandidateStatus[]).map((status) => {
        const count = candidates.filter((c) => c.status === status).length;
        return (
          <li key={status}>
            <Link
              to={`/candidates?status=${status}`}
              className="block rounded-sm px-2 py-1.5 text-[13px] transition-colors duration-150 hover:bg-surface"
            >
              <span className="flex items-center justify-between">
                <ReviewStatus status={status} />
                <span className="font-mono">{count}</span>
              </span>
              <span aria-hidden className="mt-1 block h-1 rounded-full bg-surface-hover">
                <span
                  className="block h-full rounded-full bg-scientific"
                  style={{ width: `${(count / candidates.length) * 100}%` }}
                />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function RecentRuns({ runs, names }: { runs: AnalysisRun[]; names: Map<string, string> }) {
  if (runs.length === 0) return <p className="text-ink-secondary">No analysis has run yet.</p>;
  return (
    <ul className="divide-y divide-border-subtle text-[13px]">
      {runs.slice(0, 8).map((run) => (
        <li key={run.run_id} className="py-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <Link to={`/observatory?id=${run.observation_id}`} className="link truncate">
              {names.get(run.observation_id) ?? run.observation_id.slice(0, 8)}
            </Link>
            <span
              className={
                run.status === 'failed' ? 'shrink-0 text-error-ink' : 'shrink-0 text-ink-secondary'
              }
              title={run.error_message ?? run.warnings[0]}
            >
              {resultOf(run)}
            </span>
          </div>
          <time dateTime={run.created_at} className="text-xs text-ink-secondary">
            {formatUtc(run.created_at)}
          </time>
        </li>
      ))}
    </ul>
  );
}

function Unplaced({ observations }: { observations: ObservationRecordResponse[] }) {
  if (observations.length === 0) return null;
  return (
    <p className="mt-3 text-[13px] text-ink-secondary">
      Not on the map, because the file gives no coordinates:{' '}
      {observations.slice(0, 6).map((observation, position) => (
        <span key={observation.id}>
          {position > 0 && ', '}
          <Link to={`/archive?id=${observation.id}`} className="link">
            {nameOf(observation)}
          </Link>
        </span>
      ))}
      {observations.length > 6 && ` and ${observations.length - 6} more`}
    </p>
  );
}

export default function OverviewPage() {
  const { observations, candidates, runs, observationsError, candidatesError, runsError } =
    useFreshRecords();
  const linked = useMemo(() => candidatesByObservation(candidates ?? []), [candidates]);
  const names = useMemo(
    () => new Map((observations ?? []).map((o) => [o.id, nameOf(o)])),
    [observations]
  );

  if (!observations) {
    return (
      <>
        <PageHeader title="Overview" />
        {observationsError ? (
          <LoadError
            title="The server did not answer"
            message={observationsError}
            onRetry={() => void refreshRecords()}
          />
        ) : (
          <div role="status" aria-label="Loading" className="grid gap-8 lg:grid-cols-[2fr_1fr]">
            <Skeleton className="h-[420px]" />
            <Skeleton className="h-[420px]" />
          </div>
        )}
      </>
    );
  }

  if (observations.length === 0) {
    return (
      <PageTransition>
        <PageHeader title="Overview" />
        <EmptyState
          title="Nothing is stored yet"
          actions={
            <LinkButton variant="primary" to="/discover">
              Get a first file
            </LinkButton>
          }
        >
          Load a sample, pick a file from the Breakthrough Listen archive, or upload your own. The
          sky map, the frequency coverage and the review progress fill from what you store.
        </EmptyState>
      </PageTransition>
    );
  }

  const all = candidates ?? [];
  const waiting = all.filter((c) => c.status === 'unreviewed' || c.status === 'under_review');
  const nameOfSource = (candidate: Candidate) =>
    names.get(candidate.source_observation_ids[0]) ?? 'a deleted observation';
  const candidatesPart = candidatesError && !candidates && (
    <p role="alert" className="text-error-ink">
      The candidates could not be loaded. {candidatesError}
    </p>
  );

  return (
    <PageTransition>
      <PageHeader
        title="Overview"
        description={
          candidates
            ? `${plural(observations.length, 'observation')} and ${plural(all.length, 'candidate')} stored, ${waiting.length} waiting for a decision.`
            : `${plural(observations.length, 'observation')} stored.`
        }
        actions={
          <>
            <LinkButton to="/discover">Add an observation</LinkButton>
            {waiting.length > 0 && (
              <LinkButton variant="primary" to="/candidates">
                Review candidates
              </LinkButton>
            )}
          </>
        }
      />

      <div className="grid gap-x-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          <div className="pb-8">
            <h2 className="sr-only">Where the targets are</h2>
            <SkyMap observations={observations} candidates={all} />
            <Unplaced observations={observations.filter((o) => !hasPosition(o))} />
          </div>
          <div className="grid gap-x-8 md:grid-cols-2">
            <Section
              title="Strength and drift"
              note="A transmitter that does not move against the telescope shows no drift."
            >
              {candidatesPart || <DriftScatter candidates={all} nameOfSource={nameOfSource} />}
            </Section>
            <Section
              title="Frequency coverage"
              note="Above, the bands of all files. Below, each band from edge to edge with its candidates."
            >
              <CoverageMap
                observations={observations}
                candidatesOf={(id) => linked.get(id) ?? []}
              />
            </Section>
          </div>
        </div>
        <div>
          <Section title="Review progress" className="lg:border-t-0 lg:pt-0">
            {candidatesPart || <ReviewProgress candidates={all} />}
          </Section>
          <Section title="Recent runs">
            {runs ? (
              <RecentRuns runs={runs} names={names} />
            ) : runsError ? (
              <p role="alert" className="text-[13px] text-ink-secondary">
                The runs could not be listed. {runsError} A server from before this version does not
                offer this list.
              </p>
            ) : (
              <Skeleton className="h-32" />
            )}
          </Section>
        </div>
      </div>
    </PageTransition>
  );
}
