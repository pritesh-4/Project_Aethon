import { useEffect, useState } from 'react';

import { DriftAxisChart } from '@/components/charts/DriftAxisChart.tsx';
import { FactList } from '@/components/FactList.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { Skeleton } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { formatDrift } from '@/lib/candidates.ts';
import type { EarthMotion as Reply } from '@/types/schemas.ts';

const LIMITS: Partial<Record<Reply['comparison'], string>> = {
  consistent: 'A matching drift is not evidence of an extraterrestrial signal.',
  different: 'A different drift does not rule a source out, because the source may move too.',
};

/** A size without a direction, so it gets no sign of its own. */
const size = (value: number | null, prefix = '') =>
  value == null ? 'Unknown' : `${prefix}${Number(value.toPrecision(2))} Hz/s`;

function Comparison({ reply }: { reply: Reply }) {
  const {
    comparison,
    expected_drift_hz_per_s: expected,
    measured_drift_hz_per_s: measured,
  } = reply;
  const isDrawn = comparison === 'consistent' || comparison === 'different';
  return (
    <>
      <p>{reply.explanation}</p>
      {isDrawn && expected != null && measured != null && (
        <DriftAxisChart
          expected={expected}
          measured={measured}
          uncertainty={reply.measured_uncertainty_hz_per_s}
        />
      )}
      <FactList
        rows={[
          ['Expected drift', formatDrift(expected, 'Unknown')],
          ['From the rotation', formatDrift(reply.rotation_drift_hz_per_s, 'Unknown')],
          ['From the orbit', formatDrift(reply.orbit_drift_hz_per_s, 'Unknown')],
          ['Measured drift', formatDrift(measured, 'Unknown')],
          ['Uncertainty', size(reply.measured_uncertainty_hz_per_s, '±')],
          ['Resolution', size(reply.resolution_hz_per_s)],
          ['Telescope', reply.telescope ?? 'Unknown'],
        ]}
      />
      {LIMITS[comparison] && <p className="text-[13px] text-attention-ink">{LIMITS[comparison]}</p>}
    </>
  );
}

/** Remount it for another candidate. A failure stays inside this block. */
export function EarthMotion({ candidateId }: { candidateId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{
    attempt: number;
    reply: Reply | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let isCurrent = true;
    api.getEarthMotion(candidateId).then(
      (reply) => isCurrent && setLoaded({ attempt, reply, error: null }),
      (error: unknown) =>
        isCurrent &&
        setLoaded({ attempt, reply: null, error: api.normalizeApiError(error).message })
    );
    return () => {
      isCurrent = false;
    };
  }, [candidateId, attempt]);

  const current = loaded?.attempt === attempt ? loaded : null;
  return (
    <section className="space-y-3 border-t border-border-default pt-4">
      <h3 className="text-base font-semibold">Does the Earth’s motion explain this drift?</h3>
      {!current ? (
        <div role="status" aria-label="Loading the comparison">
          <Skeleton className="h-32" />
        </div>
      ) : current.reply ? (
        <Comparison reply={current.reply} />
      ) : (
        <div role="alert" className="space-y-2">
          <p className="text-[13px] text-error-ink">
            The comparison could not be loaded. {current.error}
          </p>
          <Button size="sm" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}
