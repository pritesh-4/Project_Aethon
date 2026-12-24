import { FactList } from '@/components/FactList.tsx';
import { HitBar } from '@/components/HitBar.tsx';
import type { ReaderSection } from '@/components/Reader.tsx';

import { EVALUATION_BASELINES } from '../data/dossierData.ts';

const THREATS = [
  {
    title: 'Contaminated normality baseline',
    description:
      'AETHON compares each window with the rest of the same file. If interference fills most of a file, it becomes the normal case and a real signal may stand out less.',
  },
  {
    title: 'Synthetic injection bias',
    description:
      'Evaluating exclusively on synthetically modeled signals introduces confirmation bias: models may excel at recovering mathematically parameterized sinusoids while failing on physical astrophysical emissions with stochastic plasma fluctuations.',
  },
  {
    title: 'Differences between instruments',
    description:
      'Settings that work for one telescope may not suit another: receivers, channel widths and local interference differ. Only a handful of real files from Green Bank, Parkes, GMRT and ASKAP were tried.',
  },
  {
    title: 'Too many candidates to review',
    description:
      'Even if an anomaly filter boasts a 99.9% true-negative rate, processing billions of spectral channels per hour will still overwhelm astronomer inspection capacity unless secondary kinematic filters are strictly enforced.',
  },
];

const SOURCE_TREE: [string, string][] = [
  ['backend/app/', 'Import, scan, detectors, drift, candidates and the API'],
  ['backend/scripts/', 'Benchmark and verification scripts'],
  ['backend/tests/', 'Backend tests'],
  ['src/pages/', 'One folder per page'],
  ['src/lib/', 'API client and shared functions'],
  ['src/types/', 'Schemas that check the API replies'],
  ['tests/', 'Frontend, API and browser tests'],
];

export const EVIDENCE_SECTIONS: ReaderSection[] = [
  {
    id: 'evaluation-strategy',
    label: 'Benchmark',
    title: 'Benchmark on synthetic signals',
    lead: 'What was injected, what each detector found, and what the numbers do not show.',
    body: (
      <>
        <p>
          No confirmed technosignature exists to test against. AETHON is therefore measured on
          synthetic files: known signals are added to simulated noise, and the detectors never see
          where. A script in the repository repeats the test.
        </p>
        <h3>Results by detector</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Detector</th>
                <th>Synthetic signals found</th>
                <th>Noise files with a flagged area</th>
                <th>How it works</th>
              </tr>
            </thead>
            <tbody>
              {EVALUATION_BASELINES.map(({ name, type, mechanism, found, falseFiles }) => (
                <tr key={name}>
                  <th scope="row">
                    {name}
                    <br />
                    <small>{type}</small>
                  </th>
                  <td>
                    <HitBar count={found} total={17} />
                  </td>
                  <td>
                    {falseFiles == null ? (
                      'Not stated'
                    ) : (
                      <HitBar count={falseFiles} total={10} tone="false" />
                    )}
                  </td>
                  <td>{mechanism}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="aside">
          <p>
            <strong>Limits.</strong> 17 signals are few, and real interference is harder than
            simulated noise. A good result here does not show how AETHON performs on a telescope.
          </p>
        </div>
        <h3>What the benchmark contains</h3>
        <p>25 small files made from simulated noise, not from telescope recordings:</p>
        <FactList
          rows={[
            ['Files with signals', '15'],
            ['Noise-only files', '10'],
            ['Signals', '17'],
            ['Signal types', 'Steady, drifting, burst, broadband'],
            ['Random seed', '42'],
            ['Median drift error', '0.04 Hz/s, 14 of 14 tones'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'limitations',
    label: 'Limitations',
    title: 'Limitations and threats to validity',
    lead: 'Rigorous assessment of methodological boundaries, observational biases, and definitions of project failure.',
    body: (
      <>
        <p>
          The most dangerous failure mode in computational astronomy is unwarranted confidence.
          AETHON is fundamentally an outlier detector, not a physical interpreter. Flagging a signal
          as statistically anomalous does not prove new physics, nor does it prove an
          extraterrestrial presence. It only says that part of the data differs from the rest.
        </p>
        <h3>Threats to validity</h3>
        <ul>
          {THREATS.map(({ title, description }) => (
            <li key={title}>
              <strong>{title}.</strong> {description}
            </li>
          ))}
        </ul>
        <div className="pair">
          <div>
            <h3>What meaningful success looks like</h3>
            <ul>
              <li>Surfaces genuine uncatalogued spectral outliers from high-cadence streams.</li>
              <li>
                Reduces human review burden by orders of magnitude compared to manual inspection.
              </li>
              <li>Recovers 90%+ of blind synthetic injections in controlled benchmark tests.</li>
              <li>
                Maintains transparent, verifiable provenance that survives scrutiny by peer
                reviewers.
              </li>
              <li>
                Penalizes common satellite constellations and terrestrial transmitters effectively.
              </li>
            </ul>
          </div>
          <div>
            <h3>What project failure looks like</h3>
            <ul>
              <li>Review queues flooded with repetitive LEO satellite transponder interference.</li>
              <li>Detections caused by the edges of the receiver band.</li>
              <li>Catastrophic missed detections on low-SNR drifting signals.</li>
              <li>Overconfident autonomous claims that mislead public communication.</li>
              <li>Scores that cannot be repeated on another computer.</li>
            </ul>
          </div>
        </div>
      </>
    ),
  },
  {
    id: 'reproducibility',
    label: 'Repeat the results',
    lead: 'Source tree, commands and fixed random seeds.',
    body: (
      <>
        <h3>Source tree</h3>
        <FactList rows={SOURCE_TREE} />
        <div className="pair">
          <div>
            <h3>Frontend</h3>
            <FactList
              rows={[
                ['Runtime', 'Node.js 22 or newer'],
                ['Framework', 'React 19 and TypeScript 6'],
                ['Bundler', 'Vite 8'],
                ['Styling', 'Tailwind CSS v4'],
                ['Landing page', 'Canvas 2D'],
                ['Audio', 'Native Web Audio API'],
              ]}
            />
          </div>
          <div>
            <h3>Backend</h3>
            <FactList
              rows={[
                ['Runtime', 'Python 3.11+'],
                ['API service', 'FastAPI and Uvicorn'],
                ['File formats', 'Astropy, blimpy, h5py'],
                ['Signal processing', 'NumPy, SciPy'],
                ['Machine learning', 'scikit-learn; PyTorch is optional'],
              ]}
            />
          </div>
        </div>
        <pre>
          <code>{`npm install
npm run check   # format, lint, types, tests, build
npm run dev     # starts the page on port 5173`}</code>
        </pre>
        <p>
          The benchmark is <code>backend/scripts/run_benchmark_evaluation.py</code>.
        </p>
        <h3>Fixed random seeds</h3>
        <p>
          The simulated demos, the benchmark and the Isolation Forest use seed <code>42</code>, so a
          repeated run gives the same detections. Each run also stores its settings.
        </p>
      </>
    ),
  },
];
