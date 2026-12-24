import { useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';

import { CandidateChoice } from '@/components/CandidateChoice.tsx';
import { FactList } from '@/components/FactList.tsx';
import { PageHeader } from '@/components/PageHeader.tsx';
import { RunProgress } from '@/components/RunProgress.tsx';
import { SpectrogramView } from '@/components/SpectrogramView.tsx';
import { SyntheticTag } from '@/components/tags.tsx';
import { UploadForm } from '@/components/UploadForm.tsx';
import { Button, LinkButton } from '@/components/ui/Button.tsx';
import { Segmented, Tabs, type Choice } from '@/components/ui/controls.tsx';
import { PageTransition } from '@/components/ui/motion.tsx';
import { Section } from '@/components/ui/Section.tsx';
import { Notice } from '@/components/ui/states.tsx';
import { candidateFacts } from '@/lib/candidates.ts';
import {
  bandOf,
  durationSeconds,
  formatBytes,
  formatDuration,
  nameOf,
} from '@/lib/observations.ts';
import { useFreshRecords } from '@/lib/records.ts';
import { searchedDrift, stageOf } from '@/lib/runs.ts';
import { useAnalysisRun, type AnalysisRunState } from '@/lib/useAnalysisRun.ts';
import { useUrlState } from '@/lib/useUrlState.ts';
import type { ObservationRecordResponse } from '@/types/schemas.ts';

import { ArchiveSearch } from './components/ArchiveSearch.tsx';
import { SampleList } from './components/SampleList.tsx';
import { StoredList } from './components/StoredList.tsx';
import { toRunConfig, type SearchConfig, type SearchSensitivity } from './utils.ts';

type Source = 'samples' | 'archive' | 'stored' | 'upload';

const SOURCES: Choice<Source>[] = [
  { value: 'samples', label: 'Samples' },
  { value: 'archive', label: 'Public archive' },
  { value: 'stored', label: 'My observations' },
  { value: 'upload', label: 'Upload' },
];

const SENSITIVITY: (Choice<SearchSensitivity> & { effect: string })[] = [
  {
    value: 'standard',
    label: 'Standard',
    effect: 'About one false track per thousand searched blocks.',
  },
  {
    value: 'high',
    label: 'High',
    effect: 'Finds fainter tracks, with about 100 times more false ones.',
  },
];

function SearchPanel({
  observation,
  config,
  onConfig,
  onStart,
}: {
  observation: ObservationRecordResponse | undefined;
  config: SearchConfig;
  onConfig: (config: SearchConfig) => void;
  onStart: () => void;
}) {
  const band = observation && bandOf(observation);
  return (
    <div className="space-y-5">
      {observation ? (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold break-words">{nameOf(observation)}</h2>
            {observation.is_synthetic && <SyntheticTag />}
          </div>
          <FactList
            rows={[
              ['Telescope', observation.metadata.telescope_name ?? 'Not recorded'],
              [
                'Band',
                band ? `${band[0].toFixed(2)} to ${band[1].toFixed(2)} MHz` : 'Not recorded',
              ],
              ['Length', formatDuration(durationSeconds(observation))],
              ['Right ascension', observation.metadata.ra_str ?? 'Not recorded'],
              ['Declination', observation.metadata.dec_str ?? 'Not recorded'],
              [
                'File',
                `${observation.original_filename} (${formatBytes(observation.file_size_bytes)})`,
              ],
              ['ID', observation.id],
            ]}
          />
        </div>
      ) : (
        <div>
          <h2 className="text-base font-semibold">No observation chosen</h2>
          <p className="text-ink-secondary">Take a sample, import a file or upload your own.</p>
        </div>
      )}

      <div>
        <p className="mb-1.5 text-[13px] font-medium">Sensitivity</p>
        <Segmented<SearchSensitivity>
          label="Sensitivity"
          options={SENSITIVITY}
          value={config.sensitivity}
          onChange={(sensitivity) => onConfig({ ...config, sensitivity })}
        />
        <p className="mt-1.5 text-[13px] text-ink-secondary">
          {SENSITIVITY.find(({ value }) => value === config.sensitivity)?.effect}
        </p>
      </div>

      <label className="flex gap-2.5">
        <input
          type="checkbox"
          checked={config.rejectTerrestrialRfi}
          onChange={(event) => onConfig({ ...config, rejectTerrestrialRfi: event.target.checked })}
          className="mt-0.5 size-4 shrink-0"
        />
        <span className="text-[13px]">
          <span className="block font-medium">Apply the interference rules</span>
          <span className="text-ink-secondary">
            Lowers the priority of signals in known transmitter bands. Nothing is deleted.
          </span>
        </span>
      </label>

      <div>
        <Button
          variant="primary"
          icon={<ArrowRight />}
          disabled={!observation}
          onClick={onStart}
          className="w-full"
        >
          Start the search
        </Button>
        <p className="mt-2 text-[13px] text-ink-secondary">
          The whole file is searched. The run continues on the server if you leave this page.
        </p>
      </div>
    </div>
  );
}

function RunView({
  observation,
  analysis,
}: {
  observation: ObservationRecordResponse;
  analysis: AnalysisRunState;
}) {
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const { run, candidates, isActive } = analysis;
  const stage = stageOf(run, isActive);
  const isComplete = stage === 'complete';
  const summary = run?.results_summary;
  const drift = summary && searchedDrift(summary);
  const selected = candidates.find((c) => c.candidate_id === candidateId) ?? candidates[0] ?? null;

  return (
    <>
      <div className="pb-6">
        {isComplete ? (
          <div role="status">
            <h2 className="text-base font-semibold">
              {candidates.length > 0
                ? `${candidates.length} ${candidates.length === 1 ? 'candidate' : 'candidates'} saved for review`
                : 'No signal exceeded the detection threshold'}
            </h2>
            {summary && (
              <p className="text-ink-secondary">
                Searched {summary.cells_scanned.toLocaleString('en-US')} values in{' '}
                {summary.duration_seconds.toFixed(1)} s and found {summary.hits_found}{' '}
                {summary.hits_found === 1 ? 'signal' : 'signals'}.
                {drift &&
                  ` Drifts up to ${drift.max} were searched, at full strength up to ${drift.fullStrength}.`}
              </p>
            )}
          </div>
        ) : (
          <RunProgress
            stage={stage}
            progress={run?.progress_fraction ?? 0}
            hasFailed={run?.status === 'failed'}
          />
        )}
        {isComplete && run && run.warnings.length > 0 && (
          <Notice className="mt-3">
            <ul className="space-y-1">
              {run.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Notice>
        )}
      </div>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <SpectrogramView
          observationId={observation.id}
          region={selected?.target_region}
          driftRateHzPerSec={selected && candidateFacts(selected).driftRateHzPerSec}
          heightClass="h-[360px] sm:h-[460px]"
        />
        <Section title="Candidates" className="border-t-0 pt-0">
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
                : isComplete
                  ? 'Try high sensitivity to look for fainter tracks.'
                  : 'This run saved no candidates.'}
            </p>
          )}
        </Section>
      </div>
    </>
  );
}

export default function DiscoverPage() {
  const { observations } = useFreshRecords();
  // 'results' marks that a search was opened here, so that Back shows it again
  const [{ from, id, results }, setUrl] = useUrlState({ from: 'samples', id: '', results: '' });
  const [config, setConfig] = useState<SearchConfig>({
    sensitivity: 'standard',
    rejectTerrestrialRfi: true,
  });
  const panelRef = useRef<HTMLDivElement | null>(null);

  const observation = observations?.find((o) => o.id === id);
  const analysis = useAnalysisRun(observation?.id ?? null, results === '1');
  const { run, isActive, error } = analysis;
  const stage = stageOf(run, isActive);
  const isRunView = observation && (isActive || stage === 'complete' || run?.status === 'failed');
  const source = SOURCES.find(({ value }) => value === from)?.value ?? 'samples';

  const start = () => {
    setUrl({ results: '1' });
    void analysis.start(toRunConfig(config));
  };
  const reset = () => {
    analysis.reset();
    setUrl({ results: '' });
  };
  const choose = (chosen: ObservationRecordResponse) => {
    analysis.reset();
    setUrl({ id: chosen.id, results: '' });
    // Beside the list on a wide screen, below it on a phone
    panelRef.current?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <PageTransition>
      <PageHeader
        title="Discover"
        description={
          isRunView
            ? `Search of ${nameOf(observation)}`
            : 'Choose an observation. Every channel and time sample is searched for drifting narrowband signals and bursts.'
        }
        tags={isRunView && observation.is_synthetic && <SyntheticTag />}
        actions={
          isRunView && (
            <>
              {isActive ? (
                <Button icon={<X />} disabled={!run} onClick={() => void analysis.cancel()}>
                  Cancel the run
                </Button>
              ) : (
                <Button onClick={reset}>New search</Button>
              )}
              {analysis.candidates.length > 0 && (
                <LinkButton variant="primary" to={`/candidates?q=${observation.id}`}>
                  Review candidates
                </LinkButton>
              )}
            </>
          )
        }
      />

      {error && (
        <Notice tone="error" className="mb-4">
          <p>{error}</p>
          <p className="mt-2 flex gap-2">
            <Button size="sm" onClick={start}>
              Search again
            </Button>
            <Button size="sm" variant="ghost" onClick={reset}>
              Dismiss
            </Button>
          </p>
        </Notice>
      )}
      {run?.status === 'cancelled' && (
        <Notice tone="info" className="mb-4">
          The run was cancelled. No candidates were saved from it.
        </Notice>
      )}

      {isRunView ? (
        <RunView key={run?.run_id} observation={observation} analysis={analysis} />
      ) : (
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <Tabs<Source>
              id="source"
              label="Where the observation comes from"
              options={SOURCES}
              value={source}
              onChange={(value) => setUrl({ from: value })}
            />
            <div
              id="source-panel"
              role="tabpanel"
              aria-label={SOURCES.find(({ value }) => value === source)?.label}
              className="pt-5"
            >
              {source === 'samples' && <SampleList chosenId={observation?.id} onChoose={choose} />}
              {source === 'archive' && <ArchiveSearch onChoose={choose} />}
              {source === 'stored' && <StoredList chosenId={observation?.id} onChoose={choose} />}
              {source === 'upload' && (
                <div className="max-w-xl">
                  <p className="mb-4 text-ink-secondary">
                    Filterbank data as .fil or .h5, or radio .fits. The file is stored unchanged.
                  </p>
                  <UploadForm onUploaded={choose} />
                </div>
              )}
            </div>
          </div>
          <div
            ref={panelRef}
            className="scroll-mt-20 border-t border-border-default pt-5 lg:sticky lg:top-18 lg:self-start lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
          >
            <SearchPanel
              observation={observation}
              config={config}
              onConfig={setConfig}
              onStart={start}
            />
          </div>
        </div>
      )}
    </PageTransition>
  );
}
