import { Link } from 'react-router';

import { State, type ReaderSection } from '@/components/Reader.tsx';

import { SCIENTIFIC_REFERENCES } from '../data/dossierData.ts';

/** Without a path, the page needs a record to open. */
const WORKFLOW: { title: string; page: string; path?: string; action: string }[] = [
  {
    title: 'Import an observation',
    page: 'Discover',
    path: '/discover',
    action:
      'Upload a .fil, .h5 or .fits file, import one from the Breakthrough Listen archive, or load a sample. A simulated ON/OFF set comes with a short guide through the checks.',
  },
  {
    title: 'Look at the data',
    page: 'Observe',
    path: '/observatory',
    action: 'Check the spectrum and the metadata of the stored observation.',
  },
  {
    title: 'Start the analysis',
    page: 'Discover or Observe',
    path: '/discover',
    action:
      'The server scans the whole file. The page shows the progress, and you can cancel or leave.',
  },
  {
    title: 'Follow the results',
    page: 'Overview',
    path: '/overview',
    action: 'See what each run found: detections, drift rates and matches with interference rules.',
  },
  {
    title: 'Go through the candidates',
    page: 'Candidates',
    path: '/candidates',
    action: 'Sort and filter by score, signal strength and review state, or compare a few.',
  },
  {
    title: 'Open a candidate',
    page: 'Analysis',
    action: 'See its spectrogram and how its score came about.',
  },
  {
    title: 'Check the evidence',
    page: 'Analysis',
    action: 'Compare the drift rate and its uncertainty, the persistence and the data quality.',
  },
  {
    title: 'Compare ON and OFF',
    page: 'ON/OFF test',
    path: '/cadence',
    action: 'Search the pointings away from the target for the same signal.',
  },
  {
    title: 'Record a decision',
    page: 'Candidates or Analysis',
    path: '/candidates',
    action: 'Choose a review state and give a reason. The history is kept.',
  },
  {
    title: 'Export the dossier',
    page: 'Analysis',
    action: 'Download the evidence, score and review history as JSON or PDF.',
  },
];

const PHASES: {
  title: string;
  desc: string;
  status: string;
  kind: 'done' | 'planned' | 'future';
}[] = [
  {
    title: 'Research workspace',
    desc: 'Pages for observations, candidates, analysis and review.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'File import',
    desc: 'Block-wise readers for .fil, .h5 and radio .fits files.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Whole-file analysis on the server',
    desc: 'Overlapping tiles, background runs, progress, cancel and restart.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Drift integration and ON/OFF comparison',
    desc: 'Power summed along straight drift paths, and a search for each signal away from the target.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Benchmark on simulated noise',
    desc: 'Synthetic signals with known positions; the results are in the benchmark section.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Look-alike search within one file',
    desc: 'On request, the file of a candidate is searched for other signals with the same or exactly the opposite drift.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Comparison with the motion of the Earth',
    desc: 'The drift that the motion of the Earth alone would cause, next to the measured one.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Guided ON/OFF demo',
    desc: 'Six simulated files and five steps that show what each check decides.',
    status: 'Completed',
    kind: 'done',
  },
  {
    title: 'Benchmark on real recordings',
    desc: 'Signals added to telescope data, with recovery by strength and drift.',
    status: 'Planned',
    kind: 'planned',
  },
  {
    title: 'A learned model that helps',
    desc: 'A model has to beat the simple detectors on the benchmark before it is switched on.',
    status: 'Planned',
    kind: 'planned',
  },
  {
    title: 'Work with observatories',
    desc: 'Live data and follow-up observations would need a partner.',
    status: 'Future',
    kind: 'future',
  },
];

export const PROJECT_SECTIONS: ReaderSection[] = [
  {
    id: 'workflow',
    label: 'Workflow',
    title: 'From a file to a decision',
    lead: 'How the AETHON interface translates computational anomaly metrics into structured astronomer actions.',
    body: (
      <>
        <p>
          The AETHON workstation is intentionally engineered around{' '}
          <strong>progressive scientific disclosure</strong> rather than traditional dashboard
          monitoring. A researcher is never presented with an opaque “percentage confidence” score;
          instead, every metric is directly tethered to verifiable spectrotemporal evidence,
          allowing astronomers to audit each stage of the computational pipeline.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>What you do</th>
                <th>Page</th>
              </tr>
            </thead>
            <tbody>
              {WORKFLOW.map(({ title, page, path, action }) => (
                <tr key={title}>
                  <th scope="row">{title}</th>
                  <td>{action}</td>
                  <td className="whitespace-nowrap">
                    {path ? (
                      <Link to={path} className="link">
                        {page}
                      </Link>
                    ) : (
                      page
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ),
  },
  {
    id: 'roadmap',
    label: 'Roadmap',
    title: 'What is done and what is open',
    lead: `${PHASES.length} steps; the first ${PHASES.filter(({ kind }) => kind === 'done').length} are complete.`,
    body: (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Step</th>
              <th>Content</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {PHASES.map(({ title, desc, status, kind }) => (
              <tr key={title}>
                <th scope="row">{title}</th>
                <td>{desc}</td>
                <td>
                  <State kind={kind}>{status}</State>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'ethics-and-restraint',
    label: 'Restraint and ethics',
    title: 'What AETHON is not, and the ethics of disclosure',
    lead: 'Rigorous boundaries, avoidance of sensationalism, and responsible public scientific communication.',
    body: (
      <>
        <div className="pair">
          <div>
            <h3>What AETHON is not</h3>
            <ul>
              <li>An alien detector or autonomous proof of extraterrestrial intelligence.</li>
              <li>A replacement for human astronomers, astrophysicists, or observatories.</li>
              <li>An autonomous scientific oracle that declares discoveries without oversight.</li>
              <li>A guaranteed detector of new fundamental physics.</li>
              <li>A substitute for independent multi-observatory follow-up pointings.</li>
              <li>
                A closed-world classifier pretending to assign labels to uncharacterized phenomena.
              </li>
            </ul>
          </div>
          <div>
            <h3>What AETHON is</h3>
            <ul>
              <li>An open-set anomaly screening and candidate-prioritization framework.</li>
              <li>A computational instrument that helps astronomers focus limited attention.</li>
              <li>A set of detectors that compare each part of an observation with the rest.</li>
              <li>A provenance preservation system ensuring all candidates are reproducible.</li>
              <li>A human-in-the-loop workstation built on epistemological humility.</li>
            </ul>
          </div>
        </div>
        <h3>Communication policy</h3>
        <p>
          The history of astronomy is replete with premature declarations: the initial discovery of
          pulsars in 1967 was half-seriously labeled “LGM-1” (Little Green Men) before being
          identified as rotating neutron stars; the blc1 candidate in 2020 was widely reported by
          media outlets before being proven as terrestrial intermodulation.
        </p>
        <p>
          Project AETHON enforces a strict code of scientific communication: mathematical anomaly
          scores must never be conflated with the probability of extraterrestrial intelligence. All
          unresolved candidates must remain subject to peer review, spatial nulling, and
          multi-facility confirmation before any public claim of discovery.
        </p>
      </>
    ),
  },
  {
    id: 'references',
    label: 'References',
    lead: 'Authoritative literature from NASA, NRAO, Breakthrough Listen, Nature Astronomy, and the Astrophysical Journal.',
    body: (
      <ol className="space-y-5">
        {SCIENTIFIC_REFERENCES.map((ref) => (
          <li key={ref.id} className="mt-0! max-w-[68ch]">
            {ref.authors} ({ref.year}).{' '}
            {ref.doiOrUrl ? (
              <a href={ref.doiOrUrl} target="_blank" rel="noreferrer" className="link">
                {ref.title}
              </a>
            ) : (
              ref.title
            )}
            . {ref.venue}.
            <br />
            <small>{ref.relevance}</small>
          </li>
        ))}
      </ol>
    ),
  },
];
