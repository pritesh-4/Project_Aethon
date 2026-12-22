import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

import { PageTransition } from '@/components/ui/motion.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { api, fetchAllPages } from '@/lib/api.ts';
import { candidateFacts } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

import type { CandidateFilterState } from './types.ts';
import { CandidateHeader } from './components/CandidateHeader.tsx';
import { CandidateTable } from './components/CandidateTable.tsx';
import { CandidateDetail } from './components/CandidateDetail.tsx';

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<CandidateFilterState>({
    searchQuery: '',
    priorityFilter: 'ALL',
  });
  const detailRef = useRef<HTMLDivElement | null>(null);

  const loadCandidates = useCallback(async () => {
    try {
      const all = await fetchAllPages(api.getCandidates);
      all.sort(
        (a, b) =>
          (b.current_assessment?.overall_score ?? 0) - (a.current_assessment?.overall_score ?? 0)
      );
      setCandidates(all);
      setSelectedId(all[0]?.candidate_id ?? null);
      setLoadError(null);
    } catch (error: unknown) {
      setLoadError(api.normalizeApiError(error).message);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadCandidates(), 0);
    return () => clearTimeout(timer);
  }, [loadCandidates]);

  const filteredCandidates = useMemo(() => {
    const query = filters.searchQuery.toLowerCase().trim();
    return candidates.filter((candidate) => {
      const facts = candidateFacts(candidate);
      const matchesQuery =
        candidate.candidate_id.toLowerCase().includes(query) ||
        candidate.source_observation_ids.some((id) => id.toLowerCase().includes(query)) ||
        facts.frequencyMHz?.toFixed(4).includes(query);
      return (
        matchesQuery &&
        (filters.priorityFilter === 'ALL' || facts.priority === filters.priorityFilter)
      );
    });
  }, [candidates, filters]);

  const selected = candidates.find((c) => c.candidate_id === selectedId) ?? null;

  const handleSelect = (id: string) => {
    setSelectedId(id);
    if (window.innerWidth < 1024) {
      setTimeout(
        () => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        60
      );
    }
  };

  const handleReviewed = (updated: Candidate) =>
    setCandidates((prev) =>
      prev.map((c) => (c.candidate_id === updated.candidate_id ? updated : c))
    );

  if (loadError) {
    return (
      <PageTransition className="space-y-6 max-w-4xl mx-auto py-12 px-4">
        <div className="rounded-[3px] border border-[#D6D2C9] bg-[#FAF8F5] p-10 text-center shadow-xs">
          <div className="flex flex-col items-center gap-3">
            <AlertTriangle className="h-8 w-8 text-[#B64B4B]" />
            <h2 className="text-xl font-normal text-[#17202A] font-serif">
              Candidate Ledger Unavailable
            </h2>
            <p className="max-w-md text-xs text-[#56616A] leading-relaxed">
              Unable to query candidates database from{' '}
              <code className="text-[#376A9B] font-mono font-semibold">{api.getBaseUrl()}</code>.{' '}
              {loadError}
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void loadCandidates()}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Retry connection
            </Button>
          </div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="space-y-0">
      <CandidateHeader
        totalIdentified={candidates.length}
        highPriorityCount={candidates.filter((c) => candidateFacts(c).priority === 'HIGH').length}
        filters={filters}
        onFilterChange={setFilters}
        filteredCount={filteredCandidates.length}
        totalCount={candidates.length}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={selected ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <div className="flex items-center justify-between text-xs text-[#56616A] px-1 pb-3">
              <span className="font-semibold text-[#17202A]">Candidate ledger</span>
              <span>Highest score first</span>
            </div>
            <CandidateTable
              candidates={filteredCandidates}
              selectedCandidateId={selectedId}
              onSelectCandidate={handleSelect}
            />
          </div>

          <AnimatePresence mode="wait">
            {selected && (
              <motion.div
                ref={detailRef}
                key={selected.candidate_id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18 }}
                className="lg:col-span-5 lg:sticky lg:top-20"
              >
                <CandidateDetail
                  candidate={selected}
                  onClose={() => setSelectedId(null)}
                  onReviewed={handleReviewed}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </PageTransition>
  );
}
