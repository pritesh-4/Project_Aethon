import { Link } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { FactList } from '@/components/FactList.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { PriorityTag, SyntheticTag } from '@/components/tags.tsx';
import { IconButton, LinkButton } from '@/components/ui/Button.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { SidePanel } from '@/components/ui/SidePanel.tsx';
import { candidateFacts, formatDrift, formatMHz, formatSnr } from '@/lib/candidates.ts';
import {
  bandOf,
  durationSeconds,
  formatBytes,
  formatDuration,
  formatUtc,
} from '@/lib/observations.ts';

import type { ArchiveRow } from '../archive.ts';
import { ArchiveStatusLabel } from './ArchiveStatusLabel.tsx';
import { DeleteObservation } from './DeleteObservation.tsx';

const count = (value: number | null | undefined) =>
  value?.toLocaleString('en-US') ?? 'Not recorded';

function RecordFacts({ observation }: Pick<ArchiveRow, 'observation'>) {
  const meta = observation.metadata;
  const band = bandOf(observation);
  return (
    <FactList
      rows={[
        ['Stored', formatUtc(observation.ingested_at)],
        [
          'Last analysed',
          observation.last_analyzed_at ? formatUtc(observation.last_analyzed_at) : 'Never',
        ],
        ['Recorded', meta.start_time_utc ? formatUtc(meta.start_time_utc) : 'Not recorded'],
        ['Telescope', meta.telescope_name ?? 'Not recorded'],
        ['Right ascension', meta.ra_str ?? 'Not recorded'],
        ['Declination', meta.dec_str ?? 'Not recorded'],
        ['First channel', formatMHz(meta.frequency_reference_mhz ?? null, 'Not recorded')],
        ['Band', band ? `${band[0].toFixed(3)} to ${band[1].toFixed(3)} MHz` : 'Not recorded'],
        [
          'Bandwidth',
          meta.bandwidth_mhz != null
            ? `${Number(meta.bandwidth_mhz.toPrecision(4))} MHz`
            : 'Not recorded',
        ],
        ['Length', formatDuration(durationSeconds(observation))],
        ['Time samples', count(meta.time_sample_count)],
        ['Channels', count(meta.channel_count)],
        ['File', observation.original_filename],
        ['Size', formatBytes(observation.file_size_bytes)],
        [
          'SHA-256',
          <span key="sha" title={observation.sha256}>
            {observation.sha256.slice(0, 16)}…
          </span>,
        ],
        [
          'Reader',
          `${observation.provenance.parser_name} ${observation.provenance.parser_version}`,
        ],
      ]}
    />
  );
}

export function ObservationPanel({
  row,
  onStep,
  onClose,
  onDeleted,
}: {
  row: ArchiveRow;
  /** Null in the direction where the list ends. */
  onStep: { previous: (() => void) | null; next: (() => void) | null };
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { observation, candidates } = row;
  const best = candidates[0];
  return (
    <SidePanel
      label="Observation details"
      onClose={onClose}
      title={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold break-words">{row.name}</h2>
            {observation.is_synthetic && <SyntheticTag />}
          </div>
          <p className="mt-0.5 font-mono text-xs break-all text-ink-secondary">{row.id}</p>
        </>
      }
      actions={
        <>
          <IconButton
            label="Previous observation"
            disabled={!onStep.previous}
            onClick={() => onStep.previous?.()}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="Next observation"
            disabled={!onStep.next}
            onClick={() => onStep.next?.()}
          >
            <ChevronRight />
          </IconButton>
        </>
      }
    >
      <div className="space-y-4 pb-6">
        <SpectrogramView
          observationId={row.id}
          region={best?.target_region}
          driftRateHzPerSec={best && candidateFacts(best).driftRateHzPerSec}
          heightClass="h-[230px]"
        />
        <div className="flex flex-wrap gap-2">
          <LinkButton variant="primary" to={`/observatory?id=${row.id}`}>
            Open in Observe
          </LinkButton>
          {best && <LinkButton to={`/analysis/${best.candidate_id}`}>Open the analysis</LinkButton>}
        </div>
      </div>

      <Section
        title={candidates.length > 0 ? `Candidates (${candidates.length})` : 'Candidates'}
        actions={
          candidates.length > 0 ? (
            <Link to={`/candidates?q=${encodeURIComponent(row.id)}`} className="link text-[13px]">
              Review these
            </Link>
          ) : (
            <span className="text-[13px]">
              <ArchiveStatusLabel status={row.status} />
            </span>
          )
        }
      >
        {candidates.length > 0 ? (
          <ul className="-mx-2">
            {candidates.map((candidate) => {
              const facts = candidateFacts(candidate);
              return (
                <li key={candidate.candidate_id}>
                  <Link
                    to={`/analysis/${candidate.candidate_id}`}
                    className="flex items-center justify-between gap-3 rounded-sm px-2 py-2 transition-colors duration-150 hover:bg-surface"
                  >
                    <span className="min-w-0 font-mono">
                      <span className="block text-[13px] font-medium">
                        {formatMHz(facts.frequencyMHz, candidate.candidate_id)}
                      </span>
                      <span className="block text-xs text-ink-secondary">
                        {formatSnr(facts.snr, 'no SNR')},{' '}
                        {formatDrift(facts.driftRateHzPerSec, 'no drift')}
                      </span>
                    </span>
                    <PriorityTag priority={facts.priority} />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[13px] text-ink-secondary">
            {observation.last_analyzed_at
              ? 'The last run found no signal above the detection threshold.'
              : 'Open it in Observe to search it for signals.'}
          </p>
        )}
      </Section>

      <Section title="Record">
        <RecordFacts observation={observation} />
        {observation.warnings.map((warning) => (
          <p key={warning} className="mt-2 text-[13px] text-attention-ink">
            {warning}
          </p>
        ))}
      </Section>
      <DeleteObservation key={row.id} row={row} onDeleted={onDeleted} />
    </SidePanel>
  );
}
