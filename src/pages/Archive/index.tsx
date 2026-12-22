import { useState, useMemo, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { PageTransition } from '@/components/ui/motion.tsx';
import { api, fetchAllPages } from '@/lib/api.ts';
import { candidateFacts } from '@/lib/candidates.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

import type { ArchivedObservation, ArchiveFilterState, ArchiveSummaryStats } from './types.ts';

import { ArchiveHeader } from './components/ArchiveHeader.tsx';
import { ArchiveToolbar } from './components/ArchiveToolbar.tsx';
import { ArchiveTimeline } from './components/ArchiveTimeline.tsx';
import { ObservationDrawer } from './components/ObservationDrawer.tsx';
import { ArchiveEmptyState } from './components/ArchiveEmptyState.tsx';

const NO_FILTERS: ArchiveFilterState = {
  searchQuery: '',
  dateFilter: 'ALL',
  statusFilter: 'ALL',
  priorityFilter: 'ALL',
  sortBy: 'newest',
};

const PRIORITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 };

const toUtc = (iso: string) => `${iso.replace('T', ' ').slice(0, 19)} UTC`;

function durationOf(samples?: number | null, step?: number | null): string | null {
  if (samples == null || step == null) return null;
  const total = samples * step;
  if (total < 60) return `${Number(total.toPrecision(3))} s`;
  return `${Math.floor(total / 60)} min ${Math.round(total % 60)} s`;
}

function toArchived(obs: ObservationRecordResponse, linked: Candidate[]): ArchivedObservation {
  const meta = obs.metadata;
  const candidates = linked
    .map((c) => ({
      id: c.candidate_id,
      status: c.status,
      facts: candidateFacts(c),
      region: c.target_region,
    }))
    .sort((a, b) => (b.facts.score ?? 0) - (a.facts.score ?? 0));
  return {
    id: obs.id,
    date: obs.ingested_at.slice(0, 10),
    timestamp: toUtc(obs.ingested_at),
    targetName: meta.source_name || obs.original_filename,
    telescope: meta.telescope_name || 'Telescope not recorded',
    coordinates: { ra: meta.ra_str ?? null, dec: meta.dec_str ?? null },
    referenceMHz: meta.frequency_reference_mhz ?? null,
    bandwidthMHz: meta.bandwidth_mhz ?? null,
    durationString: durationOf(meta.time_sample_count, meta.time_step_seconds),
    sampleCount: meta.time_sample_count ?? null,
    channelCount: meta.channel_count ?? null,
    status: candidates.some((c) => c.status === 'under_review')
      ? 'review'
      : candidates.length > 0
        ? 'candidate'
        : obs.last_analyzed_at
          ? 'analyzed'
          : 'stored',
    candidates,
    isSynthetic: obs.is_synthetic ?? false,
    lastAnalyzed: obs.last_analyzed_at ? toUtc(obs.last_analyzed_at) : null,
    filename: obs.original_filename,
    fileSizeBytes: obs.file_size_bytes,
    sha256: obs.sha256,
    parser: `${obs.provenance.parser_name} ${obs.provenance.parser_version}`,
    warnings: obs.warnings,
  };
}

export default function ArchivePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('id');

  // Observations dataset populated strictly from backend
  const [observations, setObservations] = useState<ArchivedObservation[]>([]);

  // Filter state
  const [filters, setFilters] = useState<ArchiveFilterState>(NO_FILTERS);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selected observation ID state
  const [selectedIdState, setSelectedIdState] = useState<string>('');

  // Query real observations and linked candidates from backend
  useEffect(() => {
    let isMounted = true;

    Promise.all([
      fetchAllPages(api.getObservations),
      fetchAllPages(api.getCandidates).catch(() => {
        if (isMounted) setLoadError('Candidates could not be loaded, so none are shown here.');
        return [] as Candidate[];
      }),
    ])
      .then(([records, candidates]) => {
        if (!isMounted) return;
        const linked = new Map<string, Candidate[]>();
        for (const candidate of candidates) {
          for (const id of candidate.source_observation_ids) {
            linked.set(id, [...(linked.get(id) ?? []), candidate]);
          }
        }
        const mapped = records.map((record) => toArchived(record, linked.get(record.id) ?? []));
        setObservations(mapped);
        setSelectedIdState((current) => current || (mapped[0]?.id ?? ''));
      })
      .catch((error: unknown) => {
        if (isMounted) setLoadError(api.normalizeApiError(error).message);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Selected ID preference: URL search param if valid, otherwise internal state
  const selectedId = useMemo(() => {
    if (requestedId && observations.some((o) => o.id === requestedId)) {
      return requestedId;
    }
    return selectedIdState;
  }, [requestedId, selectedIdState, observations]);

  // Mobile drawer visibility toggle
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  // Dynamic Archive Stats computed from active observations
  const archiveStats: ArchiveSummaryStats = useMemo(
    () => ({
      totalObservations: observations.length,
      analyzed: observations.filter((o) => o.lastAnalyzed != null).length,
      candidateEvents: observations.reduce((sum, o) => sum + o.candidates.length, 0),
      flaggedForReview: observations.filter((o) => o.status === 'review').length,
    }),
    [observations]
  );

  // Available unique dates
  const availableDates = useMemo(() => {
    const dates = Array.from(new Set(observations.map((o) => o.date)));
    return dates.sort((a, b) => b.localeCompare(a));
  }, [observations]);

  // Filter & Sort observations
  const filteredObservations = useMemo(() => {
    return observations
      .filter((obs) => {
        // 1. Search Query
        const q = filters.searchQuery.toLowerCase().trim();
        if (q) {
          const matchesId = obs.id.toLowerCase().includes(q);
          const matchesTarget = obs.targetName.toLowerCase().includes(q);
          const matchesTelescope = obs.telescope.toLowerCase().includes(q);
          const matchesFreq = obs.referenceMHz != null && obs.referenceMHz.toString().includes(q);
          const matchesDate = obs.date.includes(q);
          const matchesStatus = obs.status.toLowerCase().includes(q);
          const matchesCandidates = obs.candidates.some((c) => c.id.toLowerCase().includes(q));
          if (
            !matchesId &&
            !matchesTarget &&
            !matchesTelescope &&
            !matchesFreq &&
            !matchesDate &&
            !matchesStatus &&
            !matchesCandidates
          ) {
            return false;
          }
        }

        // 2. Date Filter
        if (filters.dateFilter !== 'ALL' && obs.date !== filters.dateFilter) {
          return false;
        }

        // 3. Status Filter
        if (filters.statusFilter !== 'ALL' && obs.status !== filters.statusFilter) {
          return false;
        }

        // 4. Priority Filter
        if (filters.priorityFilter !== 'ALL') {
          const hasPriorityCandidate = obs.candidates.some(
            (c) => c.facts.priority === filters.priorityFilter
          );
          if (!hasPriorityCandidate) return false;
        }

        return true;
      })
      .sort((a, b) => {
        switch (filters.sortBy) {
          case 'newest':
            return b.timestamp.localeCompare(a.timestamp);
          case 'oldest':
            return a.timestamp.localeCompare(b.timestamp);
          case 'candidateCount':
            return b.candidates.length - a.candidates.length;
          case 'priority': {
            const rank = (o: ArchivedObservation) =>
              Math.max(0, ...o.candidates.map((c) => PRIORITY_RANK[c.facts.priority]));
            return rank(b) - rank(a);
          }
          default:
            return 0;
        }
      });
  }, [observations, filters]);

  // Selected observation object
  const selectedObservation = useMemo(() => {
    return (
      filteredObservations.find((o) => o.id === selectedId) ||
      filteredObservations[0] ||
      observations.find((o) => o.id === selectedId) ||
      null
    );
  }, [filteredObservations, selectedId, observations]);

  // Adjacent observation navigation
  const currentIndex = useMemo(() => {
    if (!selectedObservation) return -1;
    return filteredObservations.findIndex((o) => o.id === selectedObservation.id);
  }, [filteredObservations, selectedObservation]);

  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < filteredObservations.length - 1;

  const handleSelectPrevious = useCallback(() => {
    if (hasPrevious) {
      const prevObs = filteredObservations[currentIndex - 1];
      setSelectedIdState(prevObs.id);
      setSearchParams({ id: prevObs.id }, { replace: true });
    }
  }, [hasPrevious, currentIndex, filteredObservations, setSearchParams]);

  const handleSelectNext = useCallback(() => {
    if (hasNext) {
      const nextObs = filteredObservations[currentIndex + 1];
      setSelectedIdState(nextObs.id);
      setSearchParams({ id: nextObs.id }, { replace: true });
    }
  }, [hasNext, currentIndex, filteredObservations, setSearchParams]);

  const handleSelectObservation = useCallback(
    (obs: ArchivedObservation) => {
      setSelectedIdState(obs.id);
      setSearchParams({ id: obs.id }, { replace: true });
      setIsMobileDrawerOpen(true);
    },
    [setSearchParams]
  );

  const handleDeleted = useCallback(
    (id: string) => {
      setObservations((current) => current.filter((o) => o.id !== id));
      setSelectedIdState('');
      setSearchParams({}, { replace: true });
      setIsMobileDrawerOpen(false);
    },
    [setSearchParams]
  );

  // Keyboard navigation for records (ArrowUp / ArrowDown)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleSelectPrevious();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleSelectNext();
      } else if (e.key === 'Escape') {
        setIsMobileDrawerOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSelectPrevious, handleSelectNext]);

  return (
    <PageTransition>
      <div className="min-h-[calc(100vh-2.5rem)] bg-[#F4F1EA] text-[#17202A] flex flex-col selection:bg-[#376A9B]/20 selection:text-[#376A9B]">
        {/* 1. Header with dynamic counts */}
        <ArchiveHeader stats={archiveStats} />

        {loadError && (
          <p
            role="alert"
            className="border-b border-[#C93B2B]/40 bg-[#FAF4F4] px-4 sm:px-6 py-2.5 text-xs text-[#8C2418]"
          >
            {loadError}
          </p>
        )}

        {/* 2. Toolbar (Search, Filter, Sort) */}
        <ArchiveToolbar
          filters={filters}
          onFilterChange={setFilters}
          availableDates={availableDates}
          totalRecords={observations.length}
          filteredCount={filteredObservations.length}
        />

        {/* 3. Main Body: Timeline + Right-Side Drawer */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
          {/* Left Column: Timeline List */}
          <div
            role="region"
            tabIndex={0}
            aria-label="Chronological Observation Records List"
            className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 outline-none"
          >
            {filteredObservations.length > 0 ? (
              <ArchiveTimeline
                observations={filteredObservations}
                selectedObservationId={selectedObservation?.id || ''}
                onSelectObservation={handleSelectObservation}
              />
            ) : (
              <ArchiveEmptyState
                searchQuery={filters.searchQuery}
                onClearFilters={() => setFilters(NO_FILTERS)}
              />
            )}
          </div>

          {/* Right Column: Desktop Docked Detail Drawer */}
          <aside
            aria-label="Observation Investigation Detail"
            className="hidden lg:block w-[420px] xl:w-[460px] h-[calc(100vh-14rem)] sticky top-0 shrink-0"
          >
            <ObservationDrawer
              observation={selectedObservation}
              onDeleted={handleDeleted}
              onSelectPrevious={handleSelectPrevious}
              onSelectNext={handleSelectNext}
              hasPrevious={hasPrevious}
              hasNext={hasNext}
            />
          </aside>

          {/* Mobile / Tablet Drawer Overlay / Sheet */}
          {isMobileDrawerOpen && selectedObservation && (
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsMobileDrawerOpen(false);
              }}
              className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
            >
              <div
                className="w-full h-[85vh] bg-[#FAF8F5] rounded-t-[3px] border-t border-[#D6D2C9] shadow-2xl flex flex-col overflow-hidden"
                role="dialog"
                aria-modal="true"
                aria-label="Observation Detail Sheet"
              >
                <ObservationDrawer
                  observation={selectedObservation}
                  onDeleted={handleDeleted}
                  onClose={() => setIsMobileDrawerOpen(false)}
                  onSelectPrevious={handleSelectPrevious}
                  onSelectNext={handleSelectNext}
                  hasPrevious={hasPrevious}
                  hasNext={hasNext}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
