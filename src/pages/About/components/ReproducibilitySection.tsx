import { Fragment } from 'react';
import { FolderTree, Terminal, Cpu } from 'lucide-react';

const SOURCE_TREE = [
  ['backend/app/', 'Import, scan, detectors, drift, candidates and the API'],
  ['backend/scripts/', 'Benchmark and verification scripts'],
  ['backend/tests/', 'Backend tests'],
  ['src/pages/', 'One folder per page'],
  ['src/lib/', 'API client and shared functions'],
  ['src/types/', 'Schemas that check the API replies'],
  ['tests/', 'Frontend, API and browser tests'],
  ['reports/', 'Saved results of the verification scripts'],
];

export function ReproducibilitySection() {
  return (
    <section id="reproducibility" className="space-y-6 scroll-mt-24">
      {/* Chapter Number & Title */}
      <div className="space-y-1 border-b border-[#E4E1D9] pb-3">
        <div className="font-mono text-xs text-[#376A9B] font-semibold tracking-wider uppercase">
          12 / Reproducibility & Code Architecture
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#17202A] tracking-tight">
          Repeat the Results
        </h2>
        <p className="text-xs text-[#7E8B96] font-mono">
          Source tree, commands and fixed random seeds.
        </p>
      </div>

      {/* Repository Tree Layout */}
      <div className="space-y-3">
        <h3 className="text-sm font-mono font-semibold text-[#17202A] uppercase tracking-wider flex items-center gap-1.5">
          <FolderTree className="h-4 w-4 text-[#376A9B]" />
          <span>Source tree</span>
        </h3>

        <dl className="p-4 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] text-xs grid sm:grid-cols-[9rem_1fr] gap-x-4 gap-y-1.5">
          {SOURCE_TREE.map(([path, purpose]) => (
            <Fragment key={path}>
              <dt className="font-mono text-[#376A9B]">{path}</dt>
              <dd className="text-[#56616A]">{purpose}</dd>
            </Fragment>
          ))}
        </dl>
      </div>

      {/* Execution Environment & Reproduction Steps */}
      <div className="grid md:grid-cols-2 gap-4 text-xs">
        {/* Frontend Environment */}
        <div className="p-4 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] space-y-3">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#17202A] uppercase tracking-wider">
            <Terminal className="h-4 w-4 text-[#376A9B]" />
            <span>Frontend</span>
          </div>
          <ul className="space-y-1 text-[#56616A] font-mono text-[11px]">
            <li>
              <strong>Runtime:</strong> Node.js 22 or newer
            </li>
            <li>
              <strong>Framework:</strong> React 19 + TypeScript 6
            </li>
            <li>
              <strong>Bundler:</strong> Vite 8
            </li>
            <li>
              <strong>Styling:</strong> Tailwind CSS v4
            </li>
            <li>
              <strong>3D Engine:</strong> Three.js
            </li>
            <li>
              <strong>Audio:</strong> Native Web Audio API
            </li>
          </ul>
          <div className="pt-2 border-t border-[#E4E1D9] font-mono text-[11px] text-[#17202A] bg-[#F4F1EA] p-2 rounded-[2px]">
            npm install
            <br />
            npm run check # format, lint, types, tests, build
            <br />
            npm run dev # starts the page on port 5173
          </div>
        </div>

        {/* Target Backend Environment */}
        <div className="p-4 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] space-y-3">
          <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#17202A] uppercase tracking-wider">
            <Cpu className="h-4 w-4 text-[#C19348]" />
            <span>Backend</span>
          </div>
          <ul className="space-y-1 text-[#56616A] font-mono text-[11px]">
            <li>
              <strong>Runtime:</strong> Python 3.11+
            </li>
            <li>
              <strong>API Service:</strong> FastAPI / Uvicorn
            </li>
            <li>
              <strong>Astrophysics I/O:</strong> Astropy, blimpy, h5py
            </li>
            <li>
              <strong>Signal processing:</strong> NumPy, SciPy
            </li>

            <li>
              <strong>Machine learning:</strong> scikit-learn; PyTorch is optional
            </li>
          </ul>
          <div className="p-2 bg-[#EAE7E0]/60 rounded-[2px] text-[10.5px] text-[#7E8B96] leading-relaxed font-sans">
            The benchmark is{' '}
            <code className="font-mono text-[10px] break-all">
              backend/scripts/run_benchmark_evaluation.py
            </code>
            .
          </div>
        </div>
      </div>

      {/* Deterministic PRNG Seed Policy */}
      <div className="p-4 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] space-y-2 text-xs">
        <div className="font-mono font-semibold text-[#17202A] uppercase tracking-wider text-[11px]">
          Fixed random seeds
        </div>
        <p className="text-[#56616A] leading-relaxed">
          The synthetic demo, the benchmark and the Isolation Forest use seed{' '}
          <code className="font-mono bg-[#EAE7E0] px-1 text-[#17202A]">42</code>, so a repeated run
          gives the same detections. Each run also stores its settings.
        </p>
      </div>
    </section>
  );
}
