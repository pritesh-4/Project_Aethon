import { FactList } from '@/components/FactList.tsx';
import { formatMHz } from '@/lib/candidates.ts';
import type { ArchivedObservation } from '../types.ts';

export function ObservationMetadata({ observation: obs }: { observation: ArchivedObservation }) {
  const { ra, dec } = obs.coordinates;
  return (
    <FactList
      rows={[
        ['Stored', obs.timestamp],
        ['Last analyzed', obs.lastAnalyzed ?? 'Never'],
        ['Data', obs.isSynthetic ? 'Synthetic' : 'Observed'],
        ['Telescope', obs.telescope],
        ['Coordinates', ra || dec ? `RA ${ra ?? '—'}, Dec ${dec ?? '—'}` : 'Not recorded'],
        ['First channel', formatMHz(obs.referenceMHz, 'Not recorded')],
        [
          'Bandwidth',
          obs.bandwidthMHz != null
            ? `${Number(obs.bandwidthMHz.toPrecision(4))} MHz`
            : 'Not recorded',
        ],
        ['Duration', obs.durationString ?? 'Not recorded'],
        [
          'Samples × channels',
          `${obs.sampleCount?.toLocaleString('en-US') ?? '—'} × ${obs.channelCount?.toLocaleString('en-US') ?? '—'}`,
        ],
        ['File', `${obs.filename} (${(obs.fileSizeBytes / 1e6).toFixed(2)} MB)`],
        ['SHA-256', `${obs.sha256.slice(0, 16)}…`],
        ['Reader', obs.parser],
      ]}
    />
  );
}
