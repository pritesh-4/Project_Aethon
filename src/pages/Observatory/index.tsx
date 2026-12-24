import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Play, Upload, X } from 'lucide-react';

import { CandidateChoice } from '@/components/CandidateChoice.tsx';
import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { RunProgress } from '@/components/RunProgress.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { SyntheticTag } from '@/components/tags.tsx';
import { UploadDialog } from '@/components/UploadDialog.tsx';
import { Button, LinkButton } from '@/components/ui/Button.tsx';
import { Select } from '@/components/ui/controls.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { EmptyState, LoadError, Notice, Skeleton } from '@/components/ui/states.tsx';
import { candidateFacts, formatMHz } from '@/lib/candidates.ts';
import { bandOf, durationSeconds, formatDuration, formatUtc, nameOf } from '@/lib/observations.ts';
import { refreshRecords, useFreshRecords } from '@/lib/records.ts';
import { searchedDrift, stageOf } from '@/lib/runs.ts';
import { useAnalysisRun } from '@/lib/useAnalysisRun.ts';
import type { AnalysisRun, ObservationRecordResponse } from '@/types/schemas.ts';

const count = (value: number | null | undefined) =>
  value?.toLocaleString('en-US') ?? 'Not recorded';

function RunFacts({ run }: { run: AnalysisRun | null }) {
  const summary = run?.results_summary;
  if (!summary) return <p className="text-ink-secondary">No finished run to show.</p>;
  const drift = searchedDrift(summary);
  return (
    <>
      <FactList
        rows={[
          ['Finished', run.completed_at ? formatUtc(run.completed_at) : 'Not recorded'],
          ['Values searched', count(summary.cells_scanned)],
          ['Drift searched', drift?.max ?? 'Not recorded'],
          ['Full strength up to', drift?.fullStrength ?? 'Not recorded'],
          ['Windows checked', count(summary.windows_evaluated)],
          ['Windows flagged', count(summary.windows_flagged)],
          ['Signals found', count(summary.hits_found)],
          ['Candidates saved', count(summary.candidates_saved)],
          ['Duration', `${summary.duration_seconds.toFixed(1)} s`],
        ]}
      />
      {run.warnings.map((warning) => (
        <p key={warning} className="mt-2 text-[13px] text-attention-ink">
          {warning}
        </p>
      ))}
    </>
  );
}

function ObservationFacts({ observation }: { observation: ObservationRecordResponse }) {
  const meta = observation.metadata;
  return (
    <div className="grid gap-x-8 md:grid-cols-2">
      <FactList
        rows={[
          ['Telescope', meta.telescope_name ?? 'Not recorded'],
          ['First channel', formatMHz(meta.frequency_reference_mhz ?? null, 'Not recorded')],
          ['Time samples', count(meta.time_sample_count)],
          ['Channels', count(meta.channel_count)],
        ]}
      />
      <FactList
        rows={[
          ['Length', formatDuration(durationSeconds(observation))],
          ['Right ascension', meta.ra_str ?? 'Not recorded'],
          ['Declination', meta.dec_str ?? 'Not recorded'],
          ['File', observation.original_filename],
        ]}
      />
    </div>
  );
}

function summaryOf(observation: ObservationRecordResponse): string {
  const band = bandOf(observation);
  return [
    observation.metadata.telescope_name ?? 'Telescope not recorded',
    band ? `${band[0].toFixed(2)} to ${band[1].toFixed(2)} MHz` : 'band not recorded',
    formatDuration(durationSeconds(observation), 'length not recorded'),
  ].join(', ');
}

export default function ObservatoryPage() {
  const [params, setParams] = useSearchParams();
  const { observations, observationsError } = useFreshRecords();
  const [isUploading, setIsUploading] = useState(false);
  const [candidateId, setCandidateId] = useState<string | null>(null);

  const requestedId = params.get('id');
  const observation =
    observations?.find((o) => o.id === requestedId) ?? (requestedId ? null : observations?.[0]);
  const { run, candidates, error, isActive, start, cancel } = useAnalysisRun(
    observation?.id ?? null,
    true
  );
  const selected = candidates.find((c) => c.candidate_id === candidateId) ?? candidates[0] ?? null;
  const select = (id: string) =>
    setParams(
      (current) => {
        current.set('id', id);
        return current;
      },
      { replace: true }
    );

  const uploadButton = (
    <Button icon={<Upload />} onClick={() => setIsUploading(true)}>
      Upload file
    </Button>
  );
  const uploadDialog = isUploading && (
    <UploadDialog onClose={() => setIsUploading(false)} onUploaded={({ id }) => select(id)} />
  );

  if (!observation) {
    return (
      <PageTransition>
        <PageHeader title="Observe" description="Inspect one stored observation." />
        {observations && observations.length > 0 ? (
          <EmptyState
            title="This observation is not stored"
            actions={
              <Button onClick={() => select(observations[0].id)}>
                Open the newest observation
              </Button>
            }
          >
            No observation has the ID <span className="font-mono">{requestedId}</span>. It may have
            been deleted.
          </EmptyState>
        ) : observations ? (
          <EmptyState
            title="No observations yet"
            actions={
              <>
                {uploadButton}
                <LinkButton to="/discover">Load a sample in Discover</LinkButton>
              </>
            }
          >
            Upload a filterbank or FITS file, or start with a sample.
          </EmptyState>
        ) : observationsError ? (
          <LoadError
            title="The observations could not be loaded"
            message={observationsError}
            onRetry={() => void refreshRecords()}
          />
        ) : (
          <Skeleton className="h-[520px]" />
        )}
        {uploadDialog}
      </PageTransition>
    );
  }

  const hasFailed = run?.status === 'failed';
  return (
    <PageTransition>
      <PageHeader
        title={nameOf(observation)}
        description={summaryOf(observation)}
        tags={observation.is_synthetic && <SyntheticTag />}
        actions={
          <>
            <Select
              label="Observation"
              value={observation.id}
              disabled={isActive}
              onChange={(event) => select(event.target.value)}
              className="w-56"
            >
              {observations?.map((o) => (
                <option key={o.id} value={o.id}>
                  {nameOf(o)}
                  {observations.some((other) => other !== o && nameOf(other) === nameOf(o)) &&
                    ` (${o.id.slice(0, 8)})`}
                </option>
              ))}
            </Select>
            {uploadButton}
            {isActive ? (
              <Button icon={<X />} disabled={!run} onClick={() => void cancel()}>
                Cancel the run
              </Button>
            ) : (
              <Button variant="primary" icon={<Play />} onClick={() => void start()}>
                {run?.results_summary ? 'Analyse again' : 'Analyse'}
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {(isActive || hasFailed) && (
        <div className="mb-6">
          <RunProgress
            stage={stageOf(run, isActive)}
            progress={run?.progress_fraction ?? 0}
            hasFailed={hasFailed}
          />
        </div>
      )}

      <div className="grid gap-x-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <SpectrogramView
            observationId={observation.id}
            region={selected?.target_region}
            driftRateHzPerSec={selected && candidateFacts(selected).driftRateHzPerSec}
            heightClass="h-[360px] sm:h-[460px] xl:h-[540px]"
          />
          <Section
            title="Observation"
            className="mt-6"
            actions={
              <Link to={`/archive?id=${observation.id}`} className="link text-[13px]">
                Archive record
              </Link>
            }
          >
            <ObservationFacts observation={observation} />
          </Section>
        </div>
        <div>
          <Section
            title={
              candidates.length > 0 ? `Candidates of this run (${candidates.length})` : 'Candidates'
            }
            className="lg:border-t-0 lg:pt-0"
          >
            {selected ? (
              <CandidateChoice
                candidates={candidates}
                selected={selected}
                onSelect={setCandidateId}
              />
            ) : (
              <p className="text-ink-secondary">
                {isActive
                  ? 'Candidates appear here when the run ends.'
                  : run?.results_summary
                    ? 'The last run found no signal above the detection threshold.'
                    : 'Analyse the observation to search it for signals.'}
              </p>
            )}
          </Section>
          <Section title="Latest run">
            <RunFacts run={run} />
          </Section>
        </div>
      </div>
      {uploadDialog}
    </PageTransition>
  );
}
