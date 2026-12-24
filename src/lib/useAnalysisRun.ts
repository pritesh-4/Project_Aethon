import { useCallback, useEffect, useRef, useState } from 'react';

import type { AnalysisRun, Candidate, RunConfigRequest } from '@/types/schemas.ts';
import { api } from './api.ts';
import { refreshRecords, refreshRuns } from './records.ts';
import { followRun, isRunActive } from './runs.ts';

export interface AnalysisRunState {
  run: AnalysisRun | null;
  /** Saved candidates of the finished run, best score first. */
  candidates: Candidate[];
  error: string | null;
  isActive: boolean;
  start: (config?: RunConfigRequest) => Promise<void>;
  cancel: () => Promise<void>;
  reset: () => void;
}

type Loaded = Pick<AnalysisRunState, 'run' | 'candidates' | 'error'>;
const EMPTY: Loaded = { run: null, candidates: [], error: null };

const messageOf = (error: unknown) => api.normalizeApiError(error).message;

/**
 * Runs the server pipeline for one observation and reports its real progress.
 * A run that is already going, for example from before a page change, is picked up again.
 * With showLast, the results of the latest finished run are shown as well. It is read when the
 * observation changes, so that setting it while a run starts does not restart the hook.
 */
export function useAnalysisRun(observationId: string | null, showLast = false): AnalysisRunState {
  const [state, setState] = useState<Loaded>(EMPTY);
  const [isStarting, setIsStarting] = useState(false);
  const pollRef = useRef<AbortController | null>(null);

  const showLastRef = useRef(showLast);
  useEffect(() => {
    showLastRef.current = showLast;
  });

  const follow = useCallback(async (run: AnalysisRun) => {
    pollRef.current?.abort();
    const poll = new AbortController();
    pollRef.current = poll;
    setState({ run, candidates: [], error: null });
    try {
      const finished = await followRun(
        run,
        // The finished state is shown together with its candidates, below
        (next) => isRunActive(next) && setState({ run: next, candidates: [], error: null }),
        poll.signal
      );
      if (poll.signal.aborted) return;
      if (isRunActive(run)) void Promise.all([refreshRuns(), refreshRecords()]);
      const candidates = await Promise.all(
        finished.candidate_ids.map((id) => api.getCandidate(id))
      );
      if (poll.signal.aborted) return;
      candidates.sort(
        (a, b) =>
          (b.current_assessment?.overall_score ?? 0) - (a.current_assessment?.overall_score ?? 0)
      );
      setState({
        run: finished,
        candidates,
        error:
          finished.status === 'failed' ? (finished.error_message ?? 'The analysis failed.') : null,
      });
    } catch (error) {
      if (!poll.signal.aborted) setState({ run: null, candidates: [], error: messageOf(error) });
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;
    if (observationId) {
      api
        .getRuns(observationId, { limit: 20 })
        .then(({ items }) => {
          // Newest first; a failed or cancelled run does not hide earlier results
          const latest = items.find(
            (item) => isRunActive(item) || (showLastRef.current && item.results_summary != null)
          );
          // A run that was started in the meantime takes precedence
          if (isCurrent && latest && !pollRef.current) void follow(latest);
        })
        .catch(() => {
          // Nothing to resume; starting a run reports connection problems itself
        });
    }
    return () => {
      isCurrent = false;
      pollRef.current?.abort();
      pollRef.current = null;
      setState(EMPTY);
      setIsStarting(false);
    };
  }, [observationId, follow]);

  const start = useCallback(
    async (config: RunConfigRequest = {}) => {
      if (!observationId) return;
      pollRef.current?.abort();
      const request = new AbortController();
      pollRef.current = request;
      setIsStarting(true);
      setState(EMPTY);
      try {
        const run = await api.startRun(observationId, config);
        void refreshRuns();
        if (!request.signal.aborted) void follow(run);
      } catch (error) {
        if (!request.signal.aborted) setState({ ...EMPTY, error: messageOf(error) });
      } finally {
        setIsStarting(false);
      }
    },
    [observationId, follow]
  );

  const { run } = state;
  const cancel = useCallback(async () => {
    if (!run) return;
    try {
      await api.cancelRun(run.observation_id, run.run_id);
    } catch (error) {
      setState((prev) => ({ ...prev, error: messageOf(error) }));
    }
  }, [run]);

  const reset = useCallback(() => {
    pollRef.current?.abort();
    setState(EMPTY);
  }, []);

  return { ...state, isActive: isStarting || isRunActive(run), start, cancel, reset };
}
