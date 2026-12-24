import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { PointingTimeline } from '@/components/charts/PointingTimeline.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { PointingLegend, PointingStrip } from '@/components/PointingStrip.tsx';
import { Button, LinkButton } from '@/components/ui/Button.tsx';
import { SearchField, Segmented, Toolbar } from '@/components/ui/controls.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { EmptyState, LoadError, Notice, SkeletonRows } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import {
  groupProblem,
  rolesFromUrl,
  rolesToUrl,
  VERDICT_LABELS,
  type Role,
} from '@/lib/cadence.ts';
import { formatDrift } from '@/lib/candidates.ts';
import { durationSeconds, formatUtc, nameOf } from '@/lib/observations.ts';
import { refreshRecords, useFreshRecords } from '@/lib/records.ts';
import { useUrlState } from '@/lib/useUrlState.ts';
import { cn } from '@/lib/utils.ts';
import type { CadenceReport } from '@/types/schemas.ts';

const ROLES = [
  { value: 'SKIP', label: 'Skip' },
  { value: 'ON', label: 'ON' },
  { value: 'OFF', label: 'OFF' },
] as const;

/**
 * The last comparison, kept while the app is open. Comparing again would store new evidence, so
 * Back shows this one, and only for the same roles.
 */
let lastComparison: { key: string; report: CadenceReport } | null = null;
const keepComparison = (key: string, report: CadenceReport) => (lastComparison = { key, report });

const score = (value: number | null) => (value == null ? 'none' : value.toFixed(1));

function Comparison({ report, names }: { report: CadenceReport; names: Map<string, string> }) {
  const count = report.comparisons.length;
  const leftOut = Object.keys(report.not_compared).length;
  return (
    <Section
      title={
        count === 0
          ? 'No candidate to compare'
          : `${count} ${count === 1 ? 'candidate' : 'candidates'} compared`
      }
    >
      {count > 0 && <PointingLegend />}
      <ul className="mt-3 divide-y divide-border-default">
        {report.comparisons.map((c) => (
          <li key={c.candidate_id} className="space-y-3 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3 className="font-mono text-[13px]">
                <Link to={`/analysis/${c.candidate_id}`} className="link font-medium">
                  {(c.frequency_hz / 1e6).toFixed(6)} MHz
                </Link>
                <span className="ml-3 text-ink-secondary">
                  {formatDrift(c.drift_rate_hz_per_s)}
                </span>
              </h3>
              <p>
                <span
                  className={cn(
                    'font-semibold',
                    c.result.disposition_recommendation === 'LIKELY_RFI' && 'text-error-ink'
                  )}
                >
                  {VERDICT_LABELS[c.result.disposition_recommendation]}
                </span>
                <span className="ml-3 text-ink-secondary">
                  score {score(c.score_before)} before, {score(c.score_after)} after
                </span>
              </p>
            </div>
            <PointingStrip pointings={report.pointings} hits={c.hits} />
            <p className="max-w-prose text-[13px] text-ink-secondary">
              {c.result.explanations.join(' ')} Found in {names.get(c.observation_id)}.
            </p>
          </li>
        ))}
      </ul>
      {leftOut > 0 && (
        <p className="max-w-prose text-[13px] text-ink-secondary">
          {leftOut} {leftOut === 1 ? 'candidate was' : 'candidates were'} left out because{' '}
          {leftOut === 1 ? 'it has' : 'they have'} no measured drift track. A short burst cannot be
          expected to repeat.
        </p>
      )}
    </Section>
  );
}

export default function CadencePage() {
  const { observations: stored, observationsError } = useFreshRecords();
  const [{ on, off }, setUrl] = useUrlState({ on: '', off: '' });
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [comparison, setComparison] = useState(lastComparison);

  // Without a start time an observation cannot be lined up with others
  const observations = useMemo(
    () =>
      (stored ?? [])
        .flatMap((o) => (o.metadata.start_mjd != null ? [{ o, start: o.metadata.start_mjd }] : []))
        .sort((a, b) => a.start - b.start),
    [stored]
  );
  // An observation that has since been deleted loses its role
  const chosen = rolesFromUrl(on, off);
  const roles = stored
    ? Object.fromEntries(
        observations.flatMap(({ o }) => (chosen[o.id] ? [[o.id, chosen[o.id]] as const] : []))
      )
    : chosen;
  const rolesKey = JSON.stringify(rolesToUrl(roles));
  const report = comparison?.key === rolesKey ? comparison.report : null;
  const q = query.trim().toLowerCase();
  const shown = observations.filter(
    ({ o }) =>
      roles[o.id] ||
      `${nameOf(o)} ${o.original_filename} ${o.metadata.start_time_utc ?? ''}`
        .toLowerCase()
        .includes(q)
  );
  const problem = groupProblem(
    roles,
    observations.map(({ o }) => o)
  );
  const names = new Map(observations.map(({ o }) => [o.id, o.original_filename]));

  const setRole = (id: string, role: Role | 'SKIP') => {
    const next = { ...roles };
    if (role === 'SKIP') delete next[id];
    else next[id] = role;
    setUrl(rolesToUrl(next));
  };

  const handleCompare = async () => {
    const ids = (role: Role) => Object.keys(roles).filter((id) => roles[id] === role);
    setIsComparing(true);
    setError(null);
    try {
      const next = await api.compareCadence(ids('ON'), ids('OFF'));
      setComparison(keepComparison(rolesKey, next));
      void refreshRecords();
    } catch (e: unknown) {
      setError(api.normalizeApiError(e).message);
    } finally {
      setIsComparing(false);
    }
  };

  return (
    <PageTransition>
      <PageHeader
        title="ON/OFF test"
        description={
          <>
            <p>
              A signal from a target disappears when the telescope looks away from it. Mark the
              observations that point at the target as ON and the others as OFF. AETHON then looks
              for each candidate of the ON observations in all of them and lowers the score of those
              that also appear off target.
            </p>
            <p className="mt-1">
              Passing is no proof:{' '}
              <Link to="/blc1" className="link">
                blc1 passed this test
              </Link>{' '}
              and was interference.
            </p>
          </>
        }
        actions={
          <Button
            variant="primary"
            disabled={problem !== null}
            isBusy={isComparing}
            onClick={() => void handleCompare()}
          >
            Compare pointings
          </Button>
        }
      />
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}

      {report && <Comparison report={report} names={names} />}

      <Section title="Pointings" note={problem ?? 'Ready to compare.'}>
        <PointingTimeline
          pointings={observations.flatMap(({ o, start }) =>
            roles[o.id]
              ? [
                  {
                    id: o.id,
                    name: nameOf(o),
                    role: roles[o.id],
                    start,
                    seconds: durationSeconds(o),
                  },
                ]
              : []
          )}
        />
        {!stored ? (
          observationsError ? (
            <LoadError
              title="The observations could not be loaded"
              message={observationsError}
              onRetry={() => void refreshRecords()}
            />
          ) : (
            <SkeletonRows />
          )
        ) : observations.length === 0 ? (
          <EmptyState
            title="No stored observation has a start time"
            actions={<LinkButton to="/discover">Add observations</LinkButton>}
          >
            The test needs the start time to put the pointings in order.
          </EmptyState>
        ) : (
          <div className="mt-4">
            <Toolbar>
              <SearchField
                label="Filter observations"
                placeholder="Target, file or date"
                value={query}
                onChange={setQuery}
              />
            </Toolbar>
            <ul className="divide-y divide-border-subtle border-y border-border-default">
              {shown.map(({ o }) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {o.metadata.source_name ?? 'Source not recorded'}
                      <span className="block font-mono text-xs font-normal break-all text-ink-secondary sm:ml-2 sm:inline">
                        {o.original_filename}
                      </span>
                    </p>
                    <p className="text-[13px] text-ink-secondary">
                      {o.metadata.start_time_utc
                        ? formatUtc(o.metadata.start_time_utc)
                        : `MJD ${o.metadata.start_mjd}`}
                      {!o.last_analyzed_at && (
                        <Link to={`/observatory?id=${o.id}`} className="link ml-3">
                          Not analysed yet
                        </Link>
                      )}
                    </p>
                  </div>
                  <Segmented
                    label={`Role of ${o.original_filename}`}
                    options={[...ROLES]}
                    value={roles[o.id] ?? 'SKIP'}
                    onChange={(role) => setRole(o.id, role)}
                  />
                </li>
              ))}
            </ul>
            {shown.length === 0 && (
              <p className="py-6 text-ink-secondary">No observation matches the filter.</p>
            )}
          </div>
        )}
      </Section>
    </PageTransition>
  );
}
