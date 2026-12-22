import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

export type AnalysisStageId = 'observation' | 'signal' | 'interference' | 'score';

/** What the page shows. The candidate is null for an observation without candidates. */
export interface AnalysisSubject {
  observation: ObservationRecordResponse;
  candidate: Candidate | null;
}
