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

export function DetectorsSection() {
  return (
    <section id="detectors" className="space-y-6 scroll-mt-24">
      <div className="space-y-1 border-b border-[#E4E1D9] pb-3">
        <div className="font-mono text-xs text-[#376A9B] font-semibold tracking-wider uppercase">
          08 / Detectors
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#17202A] tracking-tight">
          Three Ways to Notice a Signal
        </h2>
        <p className="text-xs text-[#7E8B96] font-mono">
          How the three detectors work and what each one is good at.
        </p>
      </div>

      <div className="space-y-4 text-base text-[#56616A] leading-relaxed font-sans">
        <p>
          All three detectors run on every part of the file. Their thresholds are set so that pure
          noise rarely triggers them: in simulated noise, about 0.4% of windows are flagged. The
          price is that the faintest signals can be missed.
        </p>
      </div>

      <div className="space-y-3">
        {DETECTORS.map((d) => (
          <div
            key={d.name}
            className="p-4 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] space-y-2.5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#17202A]">{d.name}</h3>
              <span className="text-xs text-[#56616A]">{d.finds}</span>
            </div>
            <p className="text-sm text-[#56616A] leading-relaxed">{d.method}</p>
            <div className="p-2.5 bg-[#F4F1EA] rounded-[2px] font-mono text-xs text-[#17202A] border border-[#E4E1D9]">
              {d.rule}
            </div>
          </div>
        ))}
      </div>

      <div className="p-3.5 bg-[#FAF8F5] border-l-2 border-[#C19348] border border-[#D6D2C9] rounded-r-[2px] text-sm text-[#56616A] leading-relaxed">
        <strong className="text-[#17202A] block mb-1">
          Neural networks are not used by default
        </strong>
        An autoencoder can be switched on, but it found none of the injected signals in the
        benchmark. A small CNN sorts synthetic tiles into shapes and never sees an observation.
        Neither may decide what happens to a candidate.
      </div>
    </section>
  );
}
