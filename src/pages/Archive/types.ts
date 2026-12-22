import type { CandidateFacts, CandidatePriority, Region } from '@/lib/candidates.ts';
import type { CandidateStatus } from '@/types/schemas.ts';

/** 'review': a candidate is under review. 'stored': no analysis run has finished yet. */
export type ArchiveStatus = 'review' | 'candidate' | 'analyzed' | 'stored';

export interface ArchivedCandidate {
  id: string;
  status: CandidateStatus;
  facts: CandidateFacts;
  region: Region;
}

export interface ArchivedObservation {
  id: string;
  date: string; // "YYYY-MM-DD"
  timestamp: string; // "2026-10-05 14:42:18 UTC"
  targetName: string;
  telescope: string;
  coordinates: { ra: string | null; dec: string | null };
  /** Frequency of the first stored channel, not the band centre. */
  referenceMHz: number | null;
  bandwidthMHz: number | null;
  durationString: string | null;
  sampleCount: number | null;
  channelCount: number | null;
  status: ArchiveStatus;
  /** Best score first. */
  candidates: ArchivedCandidate[];
  isSynthetic: boolean;
  lastAnalyzed: string | null;
  filename: string;
  fileSizeBytes: number;
  sha256: string;
  parser: string;
  warnings: string[];
}

export type ArchiveSortOption = 'newest' | 'oldest' | 'candidateCount' | 'priority';

export interface ArchiveFilterState {
  searchQuery: string;
  dateFilter: string; // 'ALL' | YYYY-MM-DD
  statusFilter: ArchiveStatus | 'ALL';
  priorityFilter: CandidatePriority | 'ALL';
  sortBy: ArchiveSortOption;
}

export interface ArchiveSummaryStats {
  totalObservations: number;
  analyzed: number;
  candidateEvents: number;
  flaggedForReview: number;
}
