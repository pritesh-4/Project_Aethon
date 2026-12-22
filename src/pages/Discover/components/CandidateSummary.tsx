import { Link } from 'react-router';
import { ArrowRight, ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/Button.tsx';
import { FactList } from '@/components/FactList.tsx';
import { PriorityTag } from '@/components/PriorityTag.tsx';
import { candidateFacts, factRows, formatDrift, formatMHz } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

export interface CandidateSummaryProps {
  candidates: Candidate[];
  selected: Candidate;
  onSelect: (candidateId: string) => void;
}

export function CandidateSummary({ candidates, selected, onSelect }: CandidateSummaryProps) {
  const facts = candidateFacts(selected);
  const assessment = selected.current_assessment;

  return (
    <section className="space-y-3 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#D6D2C9] pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-[#17202A]">Detected signals</h3>
          <p className="text-xs text-[#56616A]">
            Saved to the review ledger, strongest evidence first. Scores rank what to look at; they
            are not probabilities.
          </p>
        </div>

        <Link to="/candidates">
          <Button variant="ghost" size="sm" icon={<ArrowRight className="h-3.5 w-3.5" />}>
            Candidate Review Ledger
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#D6D2C9] bg-[#FAF8F5] rounded-[3px] overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-[#D6D2C9] shadow-xs">
        <div className="lg:col-span-8 overflow-auto max-h-[560px]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#D6D2C9] bg-[#EAE7E0] text-[11px] font-mono uppercase tracking-wider text-[#56616A]">
                <th className="py-2.5 px-3.5 font-normal">Candidate</th>
                <th className="py-2.5 px-3.5 font-normal text-right hidden sm:table-cell">
                  Frequency
                </th>
                <th className="py-2.5 px-3.5 font-normal text-right hidden md:table-cell">
                  Drift rate
                </th>
                <th className="py-2.5 px-3.5 font-normal text-right">Score</th>
                <th className="py-2.5 px-3.5 font-normal text-center">Priority</th>
                <th className="py-2.5 px-3.5 font-normal text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6D2C9]">
              {candidates.map((candidate) => {
                const row = candidateFacts(candidate);
                const id = candidate.candidate_id;
                const isSelected = id === selected.candidate_id;
                return (
                  <tr
                    key={id}
                    onClick={() => onSelect(id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EAE7E0] text-[#17202A] border-l-2 border-l-[#376A9B]'
                        : 'hover:bg-[#F4F1EA] text-[#56616A]'
                    }`}
                  >
                    <td className="py-3 px-3.5">
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelect(id)}
                        className="font-mono font-medium text-[#17202A] text-left cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]"
                      >
                        {id}
                      </button>
                      <div className="sm:hidden text-[11px] text-[#76828D]">
                        {formatMHz(row.frequencyMHz)}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 font-mono text-right text-[#17202A] hidden sm:table-cell tabular-nums">
                      {formatMHz(row.frequencyMHz)}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-right hidden md:table-cell tabular-nums">
                      {formatDrift(row.driftRateHzPerSec)}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-right text-[#17202A] tabular-nums">
                      {row.score != null ? row.score.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 px-3.5 text-center">
                      <PriorityTag priority={row.priority} />
                    </td>
                    <td className="py-3 px-3.5 text-right">
                      <Link
                        to={`/analysis/${id}`}
                        aria-label={`Open the analysis of ${id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex p-1.5 text-[#376A9B] hover:text-[#17202A] outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 p-4 flex flex-col justify-between bg-[#F4F1EA] gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#D6D2C9] pb-2">
              <span className="text-sm font-semibold text-[#17202A] font-mono truncate">
                {selected.candidate_id}
              </span>
              <PriorityTag priority={facts.priority} />
            </div>

            <FactList rows={factRows(facts)} />

            {facts.matchesInterference && facts.interferenceNote && (
              <p className="text-xs text-[#8C621E] leading-relaxed">{facts.interferenceNote}</p>
            )}
            {assessment?.warnings.map((warning) => (
              <p key={warning} className="text-xs text-[#56616A] leading-relaxed">
                {warning}
              </p>
            ))}
          </div>

          <Link to={`/analysis/${selected.candidate_id}`} className="block">
            <Button variant="primary" size="sm" withArrow className="w-full text-xs font-semibold">
              Inspect candidate in detail
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
