import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';

import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { PointingLegend, PointingStrip } from '@/components/PointingStrip.tsx';
import { Reader, type ReaderSection } from '@/components/Reader.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { LoadError, Skeleton } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { VERDICT_LABELS } from '@/lib/cadence.ts';
import { formatDrift, formatSnr } from '@/lib/candidates.ts';
import type { Blc1Walkthrough, SimulatedCadence } from '@/types/schemas.ts';

import { StackedSpectrogram } from './StackedSpectrogram.tsx';

function Result({ cadence }: { cadence: SimulatedCadence }) {
  return (
    <div className="space-y-3">
      <PointingStrip pointings={cadence.blocks.map((b) => b.pointing)} hits={cadence.hits} />
      <PointingLegend />
      <p>
        AETHON's result:{' '}
        <strong>{VERDICT_LABELS[cadence.result.disposition_recommendation]}</strong>
      </p>
    </div>
  );
}

const sectionsOf = (data: Blc1Walkthrough): ReaderSection[] => [
  {
    id: 'tone',
    label: 'A narrow tone that drifts',
    lead: data.simulation_note,
    body: (
      <>
        <div className="pair">
          <div>
            <h3>Published</h3>
            <FactList rows={data.facts.map((f) => [f.label, f.value])} />
          </div>
          <div>
            <h3>Measured by AETHON in the first simulated pointing</h3>
            <FactList
              rows={[
                [
                  'Frequency at mid-pointing',
                  `${(data.signal_cadence.signal.frequency_hz / 1e6).toFixed(6)} MHz`,
                ],
                ['Drift rate', formatDrift(data.signal_cadence.signal.drift_hz_per_s)],
                ['Integrated SNR', formatSnr(data.signal_cadence.signal.snr)],
              ]}
            />
          </div>
        </div>
        <p>
          A steady drift is what a transmitter on a moving planet would show, and a narrow tone is
          not known from nature. Both made blc1 interesting.
        </p>
      </>
    ),
  },
  {
    id: 'target',
    label: 'There only on target',
    title: 'It is there only on target',
    body: (
      <>
        <p>
          The telescope alternated between the star and calibrators. The tone continues from one ON
          pointing to the next and is missing in every OFF pointing. Ground transmitters usually
          show up in both.
        </p>
        <StackedSpectrogram
          cadence={data.signal_cadence}
          label="Simulated blc1 cadence. The drifting line appears in the four ON pointings and in none of the four OFF pointings."
        />
        <Result cadence={data.signal_cadence} />
        <p>So blc1 passed. An automatic search would stop here with a strong candidate.</p>
      </>
    ),
  },
  {
    id: 'lookalikes',
    label: 'Look-alikes elsewhere',
    title: 'The same pattern at other frequencies',
    body: (
      <>
        <p>
          Sheikh and colleagues then searched the rest of the recording for signals with the same
          drift. They found 36 look-alikes at other frequencies, and these appeared in OFF pointings
          too. A transmitter at Proxima Centauri cannot do that.
        </p>
        <StackedSpectrogram
          cadence={data.lookalike_cadence}
          label="Simulated look-alike cadence. The drifting line continues through both ON and OFF pointings."
        />
        <Result cadence={data.lookalike_cadence} />
      </>
    ),
  },
  {
    id: 'explanation',
    label: 'What it was',
    body: (
      <>
        <blockquote>
          “an electronically-drifting intermodulation product of local, time-varying interferers
          aligned with the observing cadence”
          <footer>Sheikh et al. 2021, abstract</footer>
        </blockquote>
        <p>
          In other words, signals from electronics near the telescope mixed with each other, and
          their timing happened to match the pointings.
        </p>
      </>
    ),
  },
  {
    id: 'aethon',
    label: 'What AETHON does with this',
    body: (
      <ul>
        <li>
          Its{' '}
          <Link to="/cadence" className="link">
            ON/OFF test
          </Link>{' '}
          can lower a score but never raises one, because passing proves nothing.
        </li>
        <li>Its interference rules, applied to the blc1 frequency: {data.band_rule}</li>
        <li>
          On request, it searches one file for signals at other frequencies with the same drift, or
          the mirrored one. A person judges what it finds, and finding none does not clear a signal.
        </li>
      </ul>
    ),
  },
  {
    id: 'sources',
    label: 'Sources',
    body: (
      <ul>
        {data.sources.map((s) => (
          <li key={s.value}>
            <a href={s.value} target="_blank" rel="noreferrer" className="link">
              {s.label}
            </a>{' '}
            <small>{s.source}</small>
          </li>
        ))}
      </ul>
    ),
  },
];

export default function Blc1Page() {
  const [data, setData] = useState<Blc1Walkthrough | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api
        .getBlc1Walkthrough()
        .then(setData)
        .catch((e: unknown) => setError(api.normalizeApiError(e).message)),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PageTransition>
      <PageHeader
        title="Case study: blc1"
        description="In 2019 the Parkes telescope recorded a drifting tone while it pointed at Proxima Centauri. It passed the usual tests and still turned out to be interference. This page follows the signal step by step, using AETHON's own tools on a simulation of it."
      />
      {data ? (
        <Reader sections={sectionsOf(data)} />
      ) : error ? (
        <LoadError
          title="The case study could not be loaded"
          message={error}
          onRetry={() => {
            setError(null);
            void load();
          }}
        />
      ) : (
        <Skeleton className="h-96" />
      )}
    </PageTransition>
  );
}
