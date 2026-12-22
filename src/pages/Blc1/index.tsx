import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { PointingLegend, PointingStrip } from '@/components/PointingStrip.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { api } from '@/lib/api.ts';
import { VERDICT_LABELS } from '@/lib/cadence.ts';
import { formatDrift, formatSnr } from '@/lib/candidates.ts';
import type { Blc1Walkthrough, SimulatedCadence } from '@/types/schemas.ts';
import { StackedSpectrogram } from './StackedSpectrogram.tsx';

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-serif">{title}</h2>
      {children}
    </section>
  );
}

function Result({ cadence }: { cadence: SimulatedCadence }) {
  return (
    <div className="space-y-2">
      <PointingStrip pointings={cadence.blocks.map((b) => b.pointing)} hits={cadence.hits} />
      <PointingLegend />
      <p className="text-sm">
        AETHON's result:{' '}
        <strong>{VERDICT_LABELS[cadence.result.disposition_recommendation]}</strong>
      </p>
    </div>
  );
}

const text = 'text-sm text-[#56616A] leading-relaxed max-w-2xl';

export default function Blc1Page() {
  const [data, setData] = useState<Blc1Walkthrough | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    api
      .getBlc1Walkthrough()
      .then((result) => isMounted && setData(result))
      .catch((e: unknown) => isMounted && setError(api.normalizeApiError(e).message));
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <PageTransition>
      <div className="min-h-[calc(100vh-2.5rem)] bg-[#F4F1EA] text-[#17202A] font-sans">
        <PageHeader title="Case study: blc1">
          <p>
            In 2019 the Parkes telescope recorded a drifting tone while it pointed at Proxima
            Centauri. It passed the usual tests and still turned out to be interference. This page
            follows the signal step by step, using AETHON's own tools on a simulation of it.
          </p>
        </PageHeader>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-12">
          {error && (
            <p role="alert" className="text-sm text-[#8C2418]">
              {error}
            </p>
          )}
          {!data && !error && <p className={text}>Loading the case study</p>}
          {data && (
            <>
              <p className="border-l-2 border-[#C19348] pl-3 text-xs text-[#8C621E] leading-relaxed max-w-2xl">
                {data.simulation_note}
              </p>

              <Step title="1. A narrow tone that drifts">
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold">Published</h3>
                    <FactList rows={data.facts.map((f) => [f.label, f.value])} />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold">
                      Measured by AETHON in the first simulated pointing
                    </h3>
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
                    <p className="text-xs text-[#56616A] leading-relaxed">
                      A steady drift is what a transmitter on a moving planet would show, and a
                      narrow tone is not known from nature. Both made blc1 interesting.
                    </p>
                  </div>
                </div>
              </Step>

              <Step title="2. It is there only on target">
                <p className={text}>
                  The telescope alternated between the star and calibrators. The tone continues from
                  one ON pointing to the next and is missing in every OFF pointing. Ground
                  transmitters usually show up in both.
                </p>
                <StackedSpectrogram
                  cadence={data.signal_cadence}
                  label="Simulated blc1 cadence. The drifting line appears in the four ON pointings and in none of the four OFF pointings."
                />
                <Result cadence={data.signal_cadence} />
                <p className={text}>
                  So blc1 passed. An automatic search would stop here with a strong candidate.
                </p>
              </Step>

              <Step title="3. The same pattern at other frequencies">
                <p className={text}>
                  Sheikh and colleagues then searched the rest of the recording for signals with the
                  same drift. They found 36 look-alikes at other frequencies, and these appeared in
                  OFF pointings too. A transmitter at Proxima Centauri cannot do that.
                </p>
                <StackedSpectrogram
                  cadence={data.lookalike_cadence}
                  label="Simulated look-alike cadence. The drifting line continues through both ON and OFF pointings."
                />
                <Result cadence={data.lookalike_cadence} />
              </Step>

              <Step title="4. What it was">
                <blockquote className="border-l-2 border-[#376A9B] pl-4 font-serif text-lg leading-snug max-w-2xl">
                  “an electronically-drifting intermodulation product of local, time-varying
                  interferers aligned with the observing cadence”
                  <footer className="mt-1 font-sans text-xs text-[#56616A]">
                    Sheikh et al. 2021, abstract
                  </footer>
                </blockquote>
                <p className={text}>
                  In other words, signals from electronics near the telescope mixed with each other,
                  and their timing happened to match the pointings.
                </p>
              </Step>

              <Step title="What AETHON does with this">
                <ul className={`${text} list-disc pl-5 space-y-2`}>
                  <li>
                    Its{' '}
                    <Link to="/cadence" className="text-[#376A9B] underline underline-offset-2">
                      ON/OFF test
                    </Link>{' '}
                    can lower a score but never raises one, because passing proves nothing.
                  </li>
                  <li>Its interference rules, applied to the blc1 frequency: {data.band_rule}</li>
                  <li>
                    It does not search for look-alikes at other frequencies by itself. That step
                    still needs a person.
                  </li>
                </ul>
              </Step>

              <Step title="Sources">
                <ul className="space-y-2 text-sm">
                  {data.sources.map((s) => (
                    <li key={s.value}>
                      <a
                        href={s.value}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#376A9B] underline underline-offset-2"
                      >
                        {s.label}
                      </a>
                      <span className="block text-xs text-[#56616A]">{s.source}</span>
                    </li>
                  ))}
                </ul>
              </Step>
            </>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
