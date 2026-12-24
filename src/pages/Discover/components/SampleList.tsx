import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { SyntheticTag } from '@/components/tags.tsx';
import { Button } from '@/components/ui/Button.tsx';
import { LoadError, Notice, SkeletonRows } from '@/components/ui/states.tsx';
import { api } from '@/lib/api.ts';
import { loadGuide, ON_OFF_SET_ID } from '@/lib/guide.ts';
import { formatBytes } from '@/lib/observations.ts';
import { putObservation } from '@/lib/records.ts';
import type { DemoSampleInfo, ObservationRecordResponse } from '@/types/schemas.ts';

const factsOf = (sample: DemoSampleInfo) => [
  ['Target', sample.target],
  ['Telescope', sample.telescope],
  ['First channel', `${sample.frequency_mhz.toFixed(1)} MHz`],
  ['Size', `${sample.channel_count} channels × ${sample.time_sample_count} samples`],
  [
    sample.file_count > 1 ? 'Files' : 'File',
    `${sample.file_count > 1 ? `${sample.file_count} × ` : ''}${sample.format}, ${formatBytes(sample.file_size_bytes)}`,
  ],
];

export function SampleList({
  chosenId,
  onChoose,
}: {
  chosenId: string | undefined;
  onChoose: (observation: ObservationRecordResponse) => void;
}) {
  const navigate = useNavigate();
  const [samples, setSamples] = useState<DemoSampleInfo[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storedAs, setStoredAs] = useState<Record<string, string>>({});

  const loadList = useCallback(
    () =>
      api
        .getDemoSamples()
        .then(setSamples)
        .catch((failure: unknown) => setListError(api.normalizeApiError(failure).message)),
    []
  );
  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleLoad = async (sample: DemoSampleInfo) => {
    setLoadingId(sample.id);
    setError(null);
    try {
      if (sample.id === ON_OFF_SET_ID) {
        void navigate(await loadGuide());
        return;
      }
      const { observation, is_duplicate } = await api.loadDemoSample(sample.id);
      setStoredAs((current) => ({ ...current, [sample.id]: observation.id }));
      putObservation(observation);
      onChoose(observation);
      toast.success(is_duplicate ? 'This sample was already stored' : 'The sample is stored');
    } catch (failure: unknown) {
      setError(api.normalizeApiError(failure).message);
    } finally {
      setLoadingId(null);
    }
  };

  if (!samples) {
    return listError ? (
      <LoadError
        title="The samples could not be loaded"
        message={listError}
        onRetry={() => {
          setListError(null);
          void loadList();
        }}
      />
    ) : (
      <SkeletonRows rows={4} />
    );
  }
  return (
    <>
      <p className="max-w-prose text-ink-secondary">
        These samples come with AETHON. They need no download from an archive.
      </p>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
      <ul className="mt-2 divide-y divide-border-default">
        {samples.map((sample) => {
          const isChosen = chosenId != null && storedAs[sample.id] === chosenId;
          return (
            <li key={sample.id} className="space-y-3 py-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* The server puts the publisher before the dash */}
                  <h2 className="text-base font-semibold">{sample.name.split(' — ').pop()}</h2>
                  {sample.is_synthetic && <SyntheticTag />}
                </div>
                {isChosen ? (
                  <span className="inline-flex h-9 items-center gap-1.5 font-medium text-verified-ink">
                    <Check aria-hidden className="size-4" />
                    Chosen
                  </span>
                ) : (
                  <Button
                    isBusy={loadingId === sample.id}
                    disabled={loadingId != null}
                    onClick={() => void handleLoad(sample)}
                  >
                    {sample.id !== ON_OFF_SET_ID
                      ? sample.is_synthetic
                        ? 'Use the synthetic sample'
                        : 'Use the real sample'
                      : loadingId === sample.id
                        ? 'Generating six files…'
                        : 'Load the set and start the guide'}
                  </Button>
                )}
              </div>
              <p className="max-w-prose text-ink-secondary">{sample.description}</p>
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
                {factsOf(sample).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-ink-secondary">{label}</dt>
                    <dd className="font-mono">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="max-w-prose text-[13px] text-ink-secondary">
                {sample.provenance_note}{' '}
                {sample.source_url && (
                  <a href={sample.source_url} target="_blank" rel="noreferrer" className="link">
                    Source
                  </a>
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
