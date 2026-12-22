import { CheckCircle2, CircleDashed } from 'lucide-react';

export function RoadmapSection() {
  const PHASES = [
    {
      num: 'PHASE 01',
      title: 'Research workspace',
      desc: 'Pages for observations, candidates, analysis and review.',
      status: 'COMPLETED',
      statusClass: 'bg-[#3D7D54]/15 text-[#2E6040] border-[#3D7D54]/30',
      isDone: true,
    },
    {
      num: 'PHASE 02',
      title: 'File import',
      desc: 'Block-wise readers for .fil, .h5 and radio .fits files.',
      status: 'COMPLETED',
      statusClass: 'bg-[#3D7D54]/15 text-[#2E6040] border-[#3D7D54]/30',
      isDone: true,
    },
    {
      num: 'PHASE 03',
      title: 'Whole-file analysis on the server',
      desc: 'Overlapping tiles, background runs, progress, cancel and restart.',
      status: 'COMPLETED',
      statusClass: 'bg-[#3D7D54]/15 text-[#2E6040] border-[#3D7D54]/30',
      isDone: true,
    },
    {
      num: 'PHASE 04',
      title: 'Drift integration and ON/OFF comparison',
      desc: 'Power summed along straight drift paths, and a search for each signal away from the target.',
      status: 'COMPLETED',
      statusClass: 'bg-[#3D7D54]/15 text-[#2E6040] border-[#3D7D54]/30',
      isDone: true,
    },
    {
      num: 'PHASE 05',
      title: 'Benchmark on simulated noise',
      desc: 'Synthetic signals with known positions; the results are in the evaluation chapter.',
      status: 'COMPLETED',
      statusClass: 'bg-[#3D7D54]/15 text-[#2E6040] border-[#3D7D54]/30',
      isDone: true,
    },
    {
      num: 'PHASE 06',
      title: 'Benchmark on real recordings',
      desc: 'Signals added to telescope data, with recovery by strength and drift.',
      status: 'PLANNED',
      statusClass: 'bg-[#C19348]/15 text-[#916B2E] border-[#C19348]/30',
      isDone: false,
    },
    {
      num: 'PHASE 07',
      title: 'Automatic look-alike search',
      desc: 'Find related signals at other frequencies, the step that explained blc1.',
      status: 'PLANNED',
      statusClass: 'bg-[#C19348]/15 text-[#916B2E] border-[#C19348]/30',
      isDone: false,
    },
    {
      num: 'PHASE 08',
      title: 'A learned model that helps',
      desc: 'A model has to beat the simple detectors on the benchmark before it is switched on.',
      status: 'PLANNED',
      statusClass: 'bg-[#C19348]/15 text-[#916B2E] border-[#C19348]/30',
      isDone: false,
    },
    {
      num: 'PHASE 09',
      title: 'Work with observatories',
      desc: 'Live data and follow-up observations would need a partner.',
      status: 'FUTURE',
      statusClass: 'bg-[#7E8B96]/15 text-[#4E5862] border-[#7E8B96]/30',
      isDone: false,
    },
  ];

  return (
    <section id="roadmap" className="space-y-6 scroll-mt-24">
      {/* Chapter Number & Title */}
      <div className="space-y-1 border-b border-[#E4E1D9] pb-3">
        <div className="font-mono text-xs text-[#376A9B] font-semibold tracking-wider uppercase">
          14 / Research Roadmap
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#17202A] tracking-tight">
          What Is Done and What Is Open
        </h2>
        <p className="text-xs text-[#7E8B96] font-mono">Nine steps; the first five are complete.</p>
      </div>

      {/* Roadmap Phase Timeline */}
      <div className="space-y-3 pt-2">
        {PHASES.map((p) => (
          <div
            key={p.num}
            className={`p-3.5 rounded-[2px] border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs ${
              p.isDone ? 'bg-[#FAF8F5] border-[#D6D2C9]' : 'bg-[#FAF8F5]/80 border-[#E4E1D9]'
            }`}
          >
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-2">
                {p.isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#3D7D54] shrink-0" />
                ) : (
                  <CircleDashed className="h-3.5 w-3.5 text-[#7E8B96] shrink-0" />
                )}
                <span className="font-mono text-xs font-semibold text-[#376A9B]">{p.num}</span>
                <span className="font-semibold text-xs text-[#17202A] font-sans">{p.title}</span>
              </div>
              <p className="text-[#56616A] text-[11.5px] leading-relaxed pl-5 font-sans">
                {p.desc}
              </p>
            </div>

            <div className="shrink-0 self-start sm:self-center pl-5 sm:pl-0">
              <span
                className={`inline-block px-2 py-0.5 rounded-[2px] border text-[10.5px] font-mono whitespace-nowrap ${p.statusClass}`}
              >
                {p.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
