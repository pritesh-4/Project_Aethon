import { FactList } from '@/components/FactList.tsx';
import { candidateFacts, factRows, formatMHz } from '@/lib/candidates.ts';
import type { AnalysisRun, Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

export interface ObservatoryDetailsProps {
  observation: ObservationRecordResponse;
  run: AnalysisRun | null;
  candidate: Candidate | null;
}

export function ObservatoryDetails({ observation, run, candidate }: ObservatoryDetailsProps) {
  const meta = observation.metadata;
  const summary = run?.results_summary;
  const count = (value: number | null | undefined) => value?.toLocaleString('en-US') ?? '—';
  const headingClass = 'text-sm font-semibold text-[#17202A] pb-2 border-b border-[#D6D2C9]';

  return (
    <div className="border-t border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 font-sans">
      <section>
        <h2 className={headingClass}>Best candidate</h2>
        {candidate ? (
          <FactList rows={factRows(candidateFacts(candidate))} />
        ) : (
          <p className="py-2 text-xs text-[#56616A] leading-relaxed">
            {summary
              ? 'No signal exceeded the detection threshold.'
              : 'Analyze the observation to search it for signals.'}
          </p>
        )}
      </section>

      <section>
        <h2 className={headingClass}>Latest run</h2>
        {summary ? (
          <FactList
            rows={[
              ['Samples searched', count(summary.cells_scanned)],
              ['Signals found', count(summary.hits_found)],
              ['Candidates saved', count(summary.candidates_saved)],
              ['Windows checked', count(summary.windows_evaluated)],
              ['Windows flagged', count(summary.windows_flagged)],
              ['Duration', `${summary.duration_seconds.toFixed(1)} s`],
            ]}
          />
        ) : (
          <p className="py-2 text-xs text-[#56616A]">No finished run to show.</p>
        )}
        {run?.warnings.map((warning) => (
          <p key={warning} className="pt-2 text-xs text-[#8C621E] leading-relaxed">
            {warning}
          </p>
        ))}
      </section>

      <section>
        <h2 className={headingClass}>Observation</h2>
        <FactList
          rows={[
            ['Telescope', meta.telescope_name ?? 'Not recorded'],
            ['Data', observation.is_synthetic ? 'Synthetic' : 'Observed'],
            ['First channel', formatMHz(meta.frequency_reference_mhz ?? null, 'Not recorded')],
            [
              'Samples × channels',
              `${count(meta.time_sample_count)} × ${count(meta.channel_count)}`,
            ],
            [
              'Coordinates',
              meta.ra_str || meta.dec_str
                ? `RA ${meta.ra_str ?? '—'}, Dec ${meta.dec_str ?? '—'}`
                : 'Not recorded',
            ],
            ['File', observation.original_filename],
          ]}
        />
      </section>
    </div>
  );
}
