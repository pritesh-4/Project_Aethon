import { Link } from 'react-router';

import { FactList } from '@/components/FactList.tsx';
import { Flow, State, type ReaderSection } from '@/components/Reader.tsx';

import { PipelineSteps } from '../components/PipelineSteps.tsx';
import { StatusTable } from '../components/StatusTable.tsx';
import { CANDIDATE_LIFECYCLE_STAGES, DATA_FORMAT_SPECS } from '../data/dossierData.ts';

const DETECTORS = [
  {
    name: 'Robust z-score baseline',
    finds: 'Windows with unusual power or shape',
    method:
      'The file is split into windows of 16 time steps by 16 channels that overlap by half. Each window gets 11 numbers, such as its peak and how much of its power sits in one channel. A window is flagged if these numbers lie far from the median window.',
    rule: 'mean |x − median| / (1.4826 · MAD) ≥ 2.3',
  },
  {
    name: 'Isolation Forest',
    finds: 'Unusual combinations of the same 11 numbers',
    method:
      'One hundred random trees split the windows again and again. A window that ends up alone after few splits is unusual. The forest is fitted to the observation itself, so it needs no labelled examples.',
    rule: 'score ≥ median + 5 robust sigma',
  },
  {
    name: 'Drift integration',
    finds: 'Narrow signals that drift slowly',
    method:
      'Power is summed along straight paths through time and frequency. Noise averages out and a real track adds up, so a signal can be found that no single time step shows.',
    rule: 'summed power ≥ 6 sigma, or more for large searches',
  },
];

const EVIDENCE = [
  ['Anomaly', 35, 'Strength of the detections'],
  ['Drift', 25, 'A straight, well-measured drift'],
  ['Persistence', 20, 'How much of the time it is present'],
  ['Quality', 20, 'How clean the data around it are'],
] as const;

export const STATUS_SECTION: ReaderSection = {
  id: 'implementation-status',
  label: 'Implementation status',
  lead: 'What works, what is experimental and what does not exist yet.',
  body: (
    <>
      <p>
        “Implemented” means that the code runs in this version and has tests. “Experimental” code
        exists but takes no part in finding candidates by default. “Planned” and “future” items do
        not exist.
      </p>
      <StatusTable />
    </>
  ),
};

export const SYSTEM_SECTIONS: ReaderSection[] = [
  {
    id: 'system-architecture',
    label: 'Pipeline',
    title: 'The pipeline step by step',
    lead: 'The ten steps from a file to a reviewed candidate.',
    body: (
      <>
        <h3>From radio waves to a candidate</h3>
        <Flow
          label="From radio waves to a candidate"
          steps={[
            ['Antenna voltage', 'Electromagnetic waves at the feed'],
            ['Frequency channels', 'Split by the telescope backend'],
            ['Dynamic spectrum', 'Power by time and frequency'],
            ['Window features', '11 numbers per window'],
            ['Detections', 'Outliers and drift tracks'],
            ['Research candidate', 'Prioritized for human review'],
          ]}
        />
        <p>
          <small>The first two happen at the telescope.</small>
        </p>
        <h3>Steps in AETHON</h3>
        <PipelineSteps />
      </>
    ),
  },
  {
    id: 'signal-processing',
    label: 'Data and formats',
    title: 'Signal processing and data formats',
    lead: 'Dynamic spectrum matrices, astronomical container comparisons, and immutable observational provenance.',
    body: (
      <>
        <p>
          The fundamental data structure in Project AETHON is the <strong>dynamic spectrum</strong>,
          power by time and frequency:
        </p>
        <pre>
          <code>values[time][frequency]</code>
        </pre>
        <FactList
          rows={[
            ['Time', 'Seconds from the start'],
            ['Frequency', 'Hz, always ascending'],
            ['Polarization', 'The first one in the file'],
          ]}
        />
        <p>
          In this form a signal has a shape: its length in time is its persistence, its width in
          frequency is its bandwidth, and its slope is its drift rate.
        </p>
        <h3>File formats</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Format</th>
                <th>What it is</th>
                <th>Strengths</th>
                <th>Caveat</th>
              </tr>
            </thead>
            <tbody>
              {DATA_FORMAT_SPECS.map((format) => (
                <tr key={format.extension}>
                  <th scope="row">
                    <code>{format.extension}</code>
                    <br />
                    <State kind={format.status === 'Supported' ? 'done' : 'future'}>
                      {format.status}
                    </State>
                  </th>
                  <td>
                    <strong>{format.name}</strong>
                    <br />
                    {format.role}
                  </td>
                  <td>{format.strengths}</td>
                  <td>{format.caveat}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Provenance</h3>
        <p>
          AETHON stores these with every candidate, so that others can repeat the analysis on the
          same file:
        </p>
        <FactList
          rows={[
            ['Identifier', 'Observation ID'],
            ['Pointing', 'Right ascension and declination, J2000'],
            ['Bandwidth', 'Centre in MHz, channel width in Hz'],
            ['Reproducibility', 'SHA-256 of the file and the run settings'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'detectors',
    label: 'Detectors',
    title: 'Three ways to notice a signal',
    lead: 'How the three detectors work and what each one is good at.',
    body: (
      <>
        <p>
          All three detectors run on every part of the file. Their thresholds are set so that pure
          noise rarely triggers them: in simulated noise, about 0.4% of windows are flagged. The
          price is that the faintest signals can be missed.
        </p>
        {DETECTORS.map(({ name, finds, method, rule }) => (
          <section key={name} className="space-y-1.5">
            <h3>{name}</h3>
            <p>
              <strong>Finds:</strong> {finds}
            </p>
            <p>{method}</p>
            <p>
              <code>{rule}</code>
            </p>
          </section>
        ))}
        <div className="aside">
          <p>
            <strong>Neural networks are not used by default.</strong> An autoencoder can be switched
            on, but it found none of the injected signals in the benchmark. A small CNN sorts
            synthetic tiles into shapes and never sees an observation. Neither may decide what
            happens to a candidate.
          </p>
        </div>
      </>
    ),
  },
  {
    id: 'candidate-scoring',
    label: 'Scoring and review',
    title: 'Candidate scoring and human verification',
    lead: 'How the score is built, why a person decides, and what the blc1 case teaches.',
    body: (
      <>
        <p>
          An anomaly score alone is a poor guide: radar and satellites are very unusual and still
          come from Earth. AETHON therefore adds several kinds of evidence to a{' '}
          <strong>priority score</strong> from 0 to 100:
        </p>
        <pre>
          <code>score = (anomaly + drift + persistence + quality) × ON/OFF × interference</code>
        </pre>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Evidence</th>
                <th>Points</th>
                <th>What earns them</th>
              </tr>
            </thead>
            <tbody>
              {EVIDENCE.map(([name, points, what]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <span
                        aria-hidden
                        className="h-2 rounded-[2px] bg-scientific"
                        style={{ width: `${points * 3}px` }}
                      />
                      up to {points}
                    </span>
                  </td>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The weights of scoring policy 1.1.0 are a judgement, not a calibration. A match with an
          interference rule or a detection away from the target scales the score down. A signal seen
          again in another observation can add up to 10 points. Without drift or persistence
          evidence a candidate cannot leave the Low band.
        </p>
        <h3>The case of blc1</h3>
        <p>
          In data from April 2019, Breakthrough Listen found <strong>blc1</strong>, a narrow
          drifting signal near 982 MHz that appeared only while the Parkes telescope pointed at
          Proxima Centauri. It passed the automated screens.
        </p>
        <p>
          Sheikh et al. (2021) then found 36 look-alikes at other frequencies, which also appeared
          while the telescope looked elsewhere. They concluded that blc1 was an intermodulation
          product of local interference.
        </p>
        <p>
          An automated flag starts an investigation; it does not end one.{' '}
          <Link to="/blc1" className="link">
            Follow blc1 step by step
          </Link>
        </p>
        <h3>Review states of a candidate</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>What happens</th>
                <th>Rule</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {CANDIDATE_LIFECYCLE_STAGES.map(({ title, description, criteria, outcome }) => (
                <tr key={title}>
                  <th scope="row">{title}</th>
                  <td>{description}</td>
                  <td>{criteria}</td>
                  <td className="whitespace-nowrap">{outcome}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          There is no state called “confirmed”. AETHON can sort and document signals; it cannot
          establish where one comes from.
        </p>
      </>
    ),
  },
];
