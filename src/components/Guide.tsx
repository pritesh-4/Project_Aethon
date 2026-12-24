import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { SyntheticTag } from '@/components/tags.tsx';
import { Button, IconButton, LinkButton } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import {
  GUIDE_STEPS,
  guideCandidate,
  guideFiles,
  guidePath,
  loadGuide,
  ON_OFF_SET_ID,
  searchFiles,
  searchState,
} from '@/lib/guide.ts';
import { refreshRecords, useRecords } from '@/lib/records.ts';
import type { Candidate, DemoSampleInfo } from '@/types/schemas.ts';

interface Step {
  title: string;
  text: (mhz: (label: string) => string, c: Candidate | null) => string;
}

const STEPS: Step[] = [
  {
    title: 'Search the files on target',
    text: () =>
      'Three files point at a target (ON) and three point away from it (OFF). All of them are simulated. AETHON searches the ON files for signals that drift. The next steps follow three of these signals: A, B and C.',
  },
  {
    title: 'Does the signal disappear off target?',
    text: (mhz) =>
      `Press Compare pointings. Signal B, near ${mhz('B')} MHz, also appears in the OFF files. It does not come from the target, so its score falls. A and C appear only in the ON files.`,
  },
  {
    title: 'Signal A passes every check',
    text: (mhz) =>
      `This is signal A, near ${mhz('A')} MHz. The last two questions on the page are the checks: its drift fits the motion of the Earth, and Search this file finds no look-alikes. That is still no detection: a computer made this signal. Real data with the same results would need more observations and other explanations ruled out.`,
  },
  {
    title: 'Signal C has look-alikes',
    text: (mhz) =>
      `Signal C, near ${mhz('C')} MHz, also appears only in the ON files. Press Search this file, under the last question on the page. Two other signals turn up, one with the same drift and one with the opposite drift. Equipment on the ground often makes such families. This is how blc1 was recognised as interference.`,
  },
  {
    title: 'A person decides',
    text: (_, c) => {
      const score = c?.current_assessment?.overall_score;
      return `The score of signal C stays high${score == null ? '' : `, at ${score.toFixed(1)}`}, although its look-alikes point to interference. The look-alike search does not change the score. That is why a person decides: weigh both, then record your decision below.`;
    },
  },
];

const messageOf = (error: unknown) => api.normalizeApiError(error).message;

/** What stops the current step, with the way out of it. */
interface Obstacle {
  text: ReactNode;
  action?: { label: string; busyLabel: string; run: () => Promise<void> };
}

function GuideStrip({ step }: { step: number }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { observations, candidates, runs, observationsError, candidatesError, runsError } =
    useRecords();
  const [sample, setSample] = useState<DemoSampleInfo | 'none' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const stripRef = useRef<HTMLElement>(null);

  const loadSample = useCallback(
    () =>
      api.getDemoSamples().then(
        (samples) => setSample(samples.find(({ id }) => id === ON_OFF_SET_ID) ?? 'none'),
        (failure: unknown) => setError(messageOf(failure))
      ),
    []
  );
  useEffect(() => {
    void loadSample();
  }, [loadSample]);

  const files = observations && guideFiles(observations);
  const isComplete = files?.missing === 0;
  const searched = isComplete && (runs || runsError) ? searchState(files.on, runs ?? []) : null;
  const isSearched = searched?.state === 'done';
  // The last run may have saved candidates after the records were read
  useEffect(() => {
    if (isSearched) void refreshRecords();
  }, [isSearched]);

  const info = sample === 'none' ? null : sample;
  const signal = (label: string) =>
    info && isComplete && candidates ? guideCandidate(label, info, files.on[0], candidates) : null;
  const signals = { a: signal('A'), c: signal('C') };
  const pathOf = (number: number) => (files ? guidePath(number, files, signals) : null);

  const act = async (work: () => Promise<void>) => {
    setIsBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure: unknown) {
      setError(messageOf(failure));
    } finally {
      setIsBusy(false);
      // The button that was pressed is gone
      stripRef.current?.focus();
    }
  };
  const reload = {
    label: 'Load the set again',
    busyLabel: 'Generating the files…',
    run: async () => void navigate(await loadGuide()),
  };
  const searchAgain = (label: string, ids: string[]) => ({
    label,
    busyLabel: 'Starting the search…',
    run: () => searchFiles(ids),
  });

  const findObstacle = (): Obstacle | null => {
    if (sample === 'none') return { text: 'This server does not offer the simulated set.' };
    if (!files || !info) {
      const failure = error ?? observationsError;
      return {
        text: failure ? 'The guide could not read what is stored.' : 'Reading what is stored…',
        action: failure
          ? {
              label: 'Try again',
              busyLabel: 'Reading…',
              run: async () => void (await Promise.all([loadSample(), refreshRecords()])),
            }
          : undefined,
      };
    }
    if (files.missing > 0) {
      const { missing } = files;
      return {
        text:
          missing === 6
            ? 'The simulated files are not stored, or somebody deleted them.'
            : `${missing} of the 6 simulated ${missing === 1 ? 'files is' : 'files are'} not stored any more.`,
        action: reload,
      };
    }
    if (!searched) return { text: 'Reading the state of the search…' };
    const open = files.on.filter((o) => !o.last_analyzed_at).map(({ id }) => id);
    if (searched.state === 'active') return { text: `Searching ON file ${searched.file} of 3.` };
    if (searched.state === 'failed') {
      return {
        text: `The search of ON file ${searched.file} failed. ${searched.reason}`,
        action: searchAgain('Search again', open),
      };
    }
    if (searched.state === 'open') {
      return {
        text: `${searched.count} of the 3 ON files ${searched.count === 1 ? 'has' : 'have'} not been searched.`,
        action: searchAgain('Search the ON files', open),
      };
    }
    if (step >= 3 && !(step === 3 ? signals.a : signals.c)) {
      if (!candidates) return { text: candidatesError ?? 'Reading the candidates…' };
      return {
        text: `Signal ${step === 3 ? 'A' : 'C'} is not among the candidates of the first ON file.`,
        action: searchAgain('Search that file again', [files.on[0].id]),
      };
    }
    return null;
  };
  const obstacle = findObstacle();

  const { title, text } = STEPS[step - 1];
  const mhz = (label: string) =>
    info?.signals.find((s) => s.label === label)?.frequency_mhz.toFixed(4) ?? 'an unknown';
  const here = pathOf(step);
  const isElsewhere = here != null && here.split('?')[0] !== pathname;
  const back = step > 1 ? pathOf(step - 1) : null;
  const isLast = step === GUIDE_STEPS;
  const withoutGuide = new URLSearchParams(search);
  withoutGuide.delete('guide');
  const exit = `${pathname}?${withoutGuide.toString()}`;
  const next = isLast ? exit : isSearched ? pathOf(step + 1) : null;
  // The strip goes away, and the focus must not go with it
  const leave = () => document.getElementById('main')?.focus();
  const close = () => {
    leave();
    void navigate(exit, { replace: true });
  };

  return (
    <section
      ref={stripRef}
      tabIndex={-1}
      aria-label="Guide"
      className="border-b border-border-default bg-surface outline-none"
    >
      <div className="mx-auto max-w-[90rem] space-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2">
          <p className="text-[13px] text-ink-secondary">
            Guide, step {step} of {GUIDE_STEPS}
          </p>
          <SyntheticTag />
          <IconButton label="Close the guide" onClick={close} className="ml-auto">
            <X />
          </IconButton>
        </div>
        <div role="status" className="max-w-prose space-y-1">
          <p className="font-semibold">{title}</p>
          <p className="text-ink-secondary">{text(mhz, signals.c)}</p>
          {obstacle && (
            <p className="font-medium">
              {obstacle.text}
              {/* Hidden, or a screen reader would read out every change */}
              {searched?.state === 'active' && (
                <span aria-hidden className="ml-2 font-mono text-[13px]">
                  {searched.percent}%
                </span>
              )}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="max-w-prose text-error-ink">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {obstacle?.action && (
            <Button
              variant="primary"
              isBusy={isBusy}
              onClick={() => void act(obstacle.action!.run)}
            >
              {isBusy ? obstacle.action.busyLabel : obstacle.action.label}
            </Button>
          )}
          {isElsewhere && (
            <LinkButton to={here} variant="primary">
              Go to this step
            </LinkButton>
          )}
          {back && <LinkButton to={back}>Back</LinkButton>}
          {/* One link for both, so that the focus stays on it from step to step */}
          {next ? (
            <LinkButton
              to={next}
              replace={isLast}
              onClick={isLast ? leave : undefined}
              variant={isElsewhere ? 'secondary' : 'primary'}
            >
              {isLast ? 'Finish' : 'Next'}
            </LinkButton>
          ) : (
            <Button disabled>Next</Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** A short path through the app with the simulated ON/OFF set, shown while ?guide= is set. */
export function Guide() {
  const [params] = useSearchParams();
  const step = Number(params.get('guide'));
  return Number.isInteger(step) && step >= 1 && step <= GUIDE_STEPS ? (
    <GuideStrip step={step} />
  ) : null;
}
