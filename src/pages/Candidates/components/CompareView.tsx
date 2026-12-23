import { isMeasured } from '@/lib/utils.ts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { X } from 'lucide-react';

import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { PriorityTag, ReviewStatus, SyntheticTag } from '@/components/tags.tsx';
import { IconButton } from '@/components/ui/Button.tsx';
import { candidateFacts, factRows, formatMHz } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

/** Up to four candidates, each in a column, so that every row holds one measurement. */
export function CompareView({
  candidates,
  nameOfSource,
  onRemove,
}: {
  candidates: Candidate[];
  nameOfSource: (candidate: Candidate) => string;
  onRemove: (id: string) => void;
}) {
  const columns = candidates.map((candidate) => ({
    candidate,
    facts: candidateFacts(candidate),
    rows: factRows(candidateFacts(candidate)),
  }));
  const rows: [string, ReactNode[]][] = [
    ['Target', columns.map(({ candidate }) => nameOfSource(candidate))],
    [
      'Priority',
      columns.map(({ candidate, facts }) => (
        <span key={candidate.candidate_id} className="flex gap-1.5">
          <PriorityTag priority={facts.priority} />
          {candidate.is_synthetic && <SyntheticTag />}
        </span>
      )),
    ],
    [
      'Review',
      columns.map(({ candidate }) => (
        <ReviewStatus key={candidate.candidate_id} status={candidate.status} />
      )),
    ],
    ...columns[0].rows.map(([label], index): [string, ReactNode[]] => [
      label,
      columns.map((column) => (
        <span
          key={column.candidate.candidate_id}
          className={isMeasured(column.rows[index][1]) ? 'font-mono' : undefined}
        >
          {column.rows[index][1]}
        </span>
      )),
    ]),
  ];

  return (
    <div className="overflow-x-auto border-t border-border-default">
      <table className="w-full table-fixed text-left text-[13px]" aria-label="Candidate comparison">
        <colgroup>
          <col className="w-36" />
          {candidates.map((c) => (
            <col key={c.candidate_id} className="w-72" />
          ))}
        </colgroup>
        <thead>
          <tr className="align-top">
            <td />
            {columns.map(({ candidate, facts }) => (
              <th key={candidate.candidate_id} scope="col" className="px-3 py-3 font-normal">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <Link
                    to={`/analysis/${candidate.candidate_id}`}
                    className="link font-mono font-medium"
                  >
                    {formatMHz(facts.frequencyMHz, candidate.candidate_id)}
                  </Link>
                  <IconButton
                    label="Remove from the comparison"
                    onClick={() => onRemove(candidate.candidate_id)}
                    className="size-8"
                  >
                    <X />
                  </IconButton>
                </div>
                <SpectrogramView
                  observationId={candidate.source_observation_ids[0]}
                  region={candidate.target_region}
                  driftRateHzPerSec={facts.driftRateHzPerSec}
                  heightClass="h-[220px]"
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, cells]) => (
            <tr key={label} className="border-t border-border-subtle">
              <th scope="row" className="py-2 pr-3 font-normal text-ink-secondary">
                {label}
              </th>
              {cells.map((value, index) => (
                <td key={candidates[index].candidate_id} className="px-3 py-2">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
