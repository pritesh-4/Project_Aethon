import type { CandidatePriority } from '@/lib/candidates.ts';
import { candidateFacts } from '@/lib/candidates.ts';
import { nameOf } from '@/lib/observations.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

/** 'review': a candidate is under review. 'stored': no analysis run has finished yet. */
export type ArchiveStatus = 'review' | 'candidate' | 'analyzed' | 'stored';

export const STATUS_LABELS: Record<ArchiveStatus, string> = {
  review: 'In review',
  candidate: 'Has candidates',
  analyzed: 'Nothing found',
  stored: 'Not analysed',
};

const PRIORITY_RANK: Record<CandidatePriority, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

export interface ArchiveRow {
  id: string;
  name: string;
  /** Day of storage, YYYY-MM-DD. */
  date: string;
  observation: ObservationRecordResponse;
  /** Best score first. */
  candidates: Candidate[];
  status: ArchiveStatus;
  /** 0 without candidates, otherwise 1 (low) to 3 (high). */
  priorityRank: number;
}

export function archiveRow(
  observation: ObservationRecordResponse,
  candidates: Candidate[]
): ArchiveRow {
  return {
    id: observation.id,
    name: nameOf(observation),
    date: observation.ingested_at.slice(0, 10),
    observation,
    candidates,
    status: candidates.some((c) => c.status === 'under_review')
      ? 'review'
      : candidates.length > 0
        ? 'candidate'
        : observation.last_analyzed_at
          ? 'analyzed'
          : 'stored',
    priorityRank: Math.max(0, ...candidates.map((c) => PRIORITY_RANK[candidateFacts(c).priority])),
  };
}

export interface ArchiveFilters {
  q: string;
  date: string;
  status: string;
  priority: string;
}

export function matchesFilters(row: ArchiveRow, filters: ArchiveFilters): boolean {
  const { metadata, original_filename } = row.observation;
  const text = [
    row.id,
    row.name,
    original_filename,
    metadata.telescope_name,
    metadata.frequency_reference_mhz,
    row.date,
    STATUS_LABELS[row.status],
    ...row.candidates.map((c) => c.candidate_id),
  ]
    .join(' ')
    .toLowerCase();
  return (
    filters.q
      .toLowerCase()
      .split(/\s+/)
      .every((word) => text.includes(word)) &&
    (filters.date === 'all' || row.date === filters.date) &&
    (filters.status === 'all' || row.status === filters.status) &&
    (filters.priority === 'all' ||
      row.candidates.some((c) => candidateFacts(c).priority === filters.priority))
  );
}
