import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';

import { PageHeader } from '@/components/PageHeader.tsx';
import { PointingLegend, PointingStrip } from '@/components/PointingStrip.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { api, fetchAllPages } from '@/lib/api.ts';
import { groupProblem, VERDICT_LABELS, type Role } from '@/lib/cadence.ts';
import { formatDrift } from '@/lib/candidates.ts';
import { cn } from '@/lib/utils.ts';
import type { CadenceReport, ObservationRecordResponse } from '@/types/schemas.ts';

const ROLES: { value: Role | null; label: string }[] = [
  { value: null, label: 'Skip' },
  { value: 'ON', label: 'ON' },
  { value: 'OFF', label: 'OFF' },
];

const startOf = (o: ObservationRecordResponse) => o.metadata.start_mjd ?? null;
const score = (value: number | null) => (value == null ? 'none' : value.toFixed(1));

export default function CadencePage() {
  const [observations, setObservations] = useState<ObservationRecordResponse[] | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [report, setReport] = useState<CadenceReport | null>(null);

  useEffect(() => {
    let isMounted = true;
    fetchAllPages(api.getObservations)
      .then((records) => {
        if (!isMounted) return;
        // Without a start time an observation cannot be lined up with others
        const timed = records.filter((o) => startOf(o) != null);
        timed.sort((a, b) => (startOf(a) ?? 0) - (startOf(b) ?? 0));
        setObservations(timed);
      })
      .catch((e: unknown) => {
        if (!isMounted) return;
        setObservations([]);
        setError(api.normalizeApiError(e).message);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (observations ?? []).filter(
      (o) =>
        roles[o.id] ||
        `${o.metadata.source_name ?? ''} ${o.original_filename} ${o.metadata.start_time_utc ?? ''}`
          .toLowerCase()
          .includes(q)
    );
  }, [observations, query, roles]);

  const problem = groupProblem(roles, observations ?? []);
  const names = new Map((observations ?? []).map((o) => [o.id, o.original_filename]));

  const setRole = (id: string, role: Role | null) => {
    setReport(null);
    setRoles((current) => {
      const next = { ...current };
      if (role) next[id] = role;
      else delete next[id];
      return next;
    });
  };

  const compare = async () => {
    const ids = (role: Role) => Object.keys(roles).filter((id) => roles[id] === role);
    setIsComparing(true);
    setError(null);
    try {
      setReport(await api.compareCadence(ids('ON'), ids('OFF')));
    } catch (e: unknown) {
      setError(api.normalizeApiError(e).message);
    } finally {
      setIsComparing(false);
    }
  };

  return (
    <PageTransition>
      <div className="min-h-[calc(100vh-2.5rem)] bg-[#F4F1EA] text-[#17202A] font-sans">
        <PageHeader title="ON/OFF test">
          <p>
            A signal from a target disappears when the telescope looks away from it. Mark the
            observations that point at the target as ON and the others as OFF. AETHON then looks for
            each candidate of the ON observations in all of them and lowers the score of those that
            also appear off target.
          </p>
          <p className="mt-2">
            Passing is no proof:{' '}
            <Link to="/blc1" className="text-[#376A9B] underline underline-offset-2">
              blc1 passed this test
            </Link>{' '}
            and was interference.
          </p>
        </PageHeader>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-8">
          <section aria-labelledby="group-title" className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <h2 id="group-title" className="text-xl font-serif">
                Observations
              </h2>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Filter observations"
                placeholder="Filter by source, file or date"
                className="h-8 w-full sm:w-64 rounded-[2px] border border-[#D6D2C9] bg-[#FAF8F5] px-2.5 text-xs outline-none focus:border-[#376A9B] focus-visible:ring-1 focus-visible:ring-[#376A9B]"
              />
            </div>

            {observations === null ? (
              <p className="text-xs text-[#56616A]">Loading observations</p>
            ) : shown.length === 0 ? (
              <p className="text-xs text-[#56616A] leading-relaxed">
                {observations.length === 0
                  ? 'No stored observation has a start time, which this test needs. '
                  : 'No observation matches the filter. '}
                <Link to="/discover" className="text-[#376A9B] underline underline-offset-2">
                  Add observations
                </Link>
              </p>
            ) : (
              <ul className="max-h-[420px] overflow-y-auto divide-y divide-[#D6D2C9] border border-[#D6D2C9] bg-[#FAF8F5] rounded-[2px]">
                {shown.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="font-semibold truncate">
                        {o.metadata.source_name ?? 'Source not recorded'}
                        <span className="ml-2 font-normal text-[#56616A]">
                          {o.original_filename}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-[#56616A]">
                        {o.metadata.start_time_utc?.replace('T', ' ').slice(0, 19)} UTC
                        {!o.last_analyzed_at && (
                          <span className="ml-2 text-[#8C621E]">not analysed yet</span>
                        )}
                      </p>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label={`Role of ${o.original_filename}`}
                      className="flex shrink-0"
                    >
                      {ROLES.map(({ value, label }) => {
                        const isActive = (roles[o.id] ?? null) === value;
                        return (
                          <label
                            key={label}
                            className={cn(
                              'cursor-pointer border border-[#D6D2C9] -ml-px px-3 py-1.5 text-[11px] font-mono first:rounded-l-[2px] last:rounded-r-[2px] has-focus-visible:ring-1 has-focus-visible:ring-[#376A9B]',
                              isActive
                                ? value
                                  ? 'bg-[#376A9B] text-white'
                                  : 'bg-[#EAE7E0] text-[#17202A]'
                                : 'text-[#56616A] hover:bg-[#EAE7E0]'
                            )}
                          >
                            <input
                              type="radio"
                              name={`role-${o.id}`}
                              checked={isActive}
                              onChange={() => setRole(o.id, value)}
                              className="sr-only"
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                onClick={() => void compare()}
                disabled={problem !== null}
                state={isComparing ? 'loading' : 'idle'}
                loadingText="Comparing"
              >
                Compare pointings
              </Button>
              {problem && !error && <p className="text-xs text-[#56616A]">{problem}</p>}
              {error && (
                <p role="alert" className="text-xs text-[#8C2418]">
                  {error}
                </p>
              )}
            </div>
          </section>

          {report && (
            <section aria-labelledby="result-title" className="space-y-3" aria-live="polite">
              <h2 id="result-title" className="text-xl font-serif">
                {report.comparisons.length === 0
                  ? 'No candidate to compare'
                  : `${report.comparisons.length} ${report.comparisons.length === 1 ? 'candidate' : 'candidates'} compared`}
              </h2>
              {report.comparisons.length > 0 && <PointingLegend />}
              <ul className="space-y-3">
                {report.comparisons.map((c) => (
                  <li
                    key={c.candidate_id}
                    className="border border-[#D6D2C9] bg-[#FAF8F5] rounded-[2px] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                      <h3 className="text-sm font-semibold">
                        <Link
                          to={`/analysis/${c.candidate_id}`}
                          className="text-[#376A9B] underline underline-offset-2"
                        >
                          {(c.frequency_hz / 1e6).toFixed(6)} MHz
                        </Link>
                        <span className="ml-3 font-mono text-xs font-normal text-[#56616A]">
                          {formatDrift(c.drift_rate_hz_per_s)}
                        </span>
                      </h3>
                      <p className="text-xs">
                        <span
                          className={cn(
                            'font-semibold',
                            c.result.disposition_recommendation === 'LIKELY_RFI'
                              ? 'text-[#8C2418]'
                              : 'text-[#17202A]'
                          )}
                        >
                          {VERDICT_LABELS[c.result.disposition_recommendation]}
                        </span>
                        <span className="ml-3 font-mono text-[#56616A]">
                          score {score(c.score_before)} → {score(c.score_after)}
                        </span>
                      </p>
                    </div>
                    <PointingStrip pointings={report.pointings} hits={c.hits} />
                    <p className="text-xs text-[#56616A] leading-relaxed">
                      {c.result.explanations.join(' ')} Found in {names.get(c.observation_id)}.
                    </p>
                  </li>
                ))}
              </ul>
              {Object.keys(report.not_compared).length > 0 && (
                <p className="text-xs text-[#56616A] leading-relaxed">
                  {Object.keys(report.not_compared).length} candidates were left out because they
                  have no measured drift track. A short burst cannot be expected to repeat.
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
