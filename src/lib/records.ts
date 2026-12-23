import { useEffect, useSyncExternalStore } from 'react';

import type { AnalysisRun, Candidate, ObservationRecordResponse } from '@/types/schemas.ts';
import { api, fetchAllPages } from './api.ts';
import { isRunActive } from './runs.ts';

/** What the server stores, shared by every page, the menu and the search. Null: not loaded yet. */
export interface Records {
  observations: ObservationRecordResponse[] | null;
  candidates: Candidate[] | null;
  /** The newest runs of all observations. */
  runs: AnalysisRun[] | null;
  observationsError: string | null;
  candidatesError: string | null;
  runsError: string | null;
}

let records: Records = {
  observations: null,
  candidates: null,
  runs: null,
  observationsError: null,
  candidatesError: null,
  runsError: null,
};
const listeners = new Set<() => void>();

function update(change: Partial<Records>) {
  records = { ...records, ...change };
  listeners.forEach((listener) => listener());
}

const messageOf = (error: unknown) => api.normalizeApiError(error).message;

export async function refreshRecords(): Promise<void> {
  await Promise.all([
    fetchAllPages(api.getObservations).then(
      (observations) => update({ observations, observationsError: null }),
      (error: unknown) => update({ observationsError: messageOf(error) })
    ),
    fetchAllPages(api.getCandidates).then(
      (candidates) => update({ candidates, candidatesError: null }),
      (error: unknown) => update({ candidatesError: messageOf(error) })
    ),
  ]);
}

/** Records are read again once a run ends, because it may have saved candidates. */
export async function refreshRuns(): Promise<void> {
  const wasActive = records.runs?.some(isRunActive);
  try {
    const { items } = await api.getAllRuns({ limit: 20 });
    update({ runs: items, runsError: null });
    if (wasActive && !items.some(isRunActive)) void refreshRecords();
  } catch (error) {
    update({ runsError: messageOf(error) });
  }
}

/** Puts the server's copy of a candidate in place after a review. */
export function putCandidate(candidate: Candidate) {
  update({
    candidates:
      records.candidates?.map((c) => (c.candidate_id === candidate.candidate_id ? candidate : c)) ??
      null,
  });
}

export function putObservation(observation: ObservationRecordResponse) {
  const others = records.observations?.filter((o) => o.id !== observation.id) ?? [];
  update({ observations: [observation, ...others] });
}

/** The server deletes an observation together with its runs and candidates. */
export function dropObservation(id: string) {
  update({
    observations: records.observations?.filter((o) => o.id !== id) ?? null,
    candidates: records.candidates?.filter((c) => !c.source_observation_ids.includes(id)) ?? null,
    runs: records.runs?.filter((r) => r.observation_id !== id) ?? null,
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRecords(): Records {
  return useSyncExternalStore(subscribe, () => records);
}

/** For pages that show records: shows what is known at once and reads it again. */
export function useFreshRecords(): Records {
  useEffect(() => {
    void refreshRecords();
  }, []);
  return useRecords();
}
