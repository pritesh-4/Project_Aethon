import type { CandidatePriority } from '@/lib/candidates.ts';

export interface CandidateFilterState {
  searchQuery: string;
  priorityFilter: 'ALL' | CandidatePriority;
}
