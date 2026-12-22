export function WorkflowSection() {
  const WORKFLOW_STEPS = [
    {
      step: '01',
      title: 'Import an observation',
      route: '/discover or /archive',
      action:
        'Upload a .fil, .h5 or .fits file, import one from the Breakthrough Listen archive, or load a demo.',
    },
    {
      step: '02',
      title: 'Look at the data',
      route: '/observatory',
      action: 'Check the spectrum and the metadata of the stored observation.',
    },
    {
      step: '03',
      title: 'Start the analysis',
      route: '/discover',
      action:
        'The server scans the whole file. The page shows the progress, and you can cancel or leave.',
    },
    {
      step: '04',
      title: 'Follow the results',
      route: '/discover',
      action:
        'See what each stage found: detections, drift rates and matches with interference rules.',
    },
    {
      step: '05',
      title: 'Go through the candidates',
      route: '/candidates',
      action: 'Sort and filter by score, signal strength and review state.',
    },
    {
      step: '06',
      title: 'Open a candidate',
      route: '/analysis/:id',
      action: 'See its spectrogram and how its score came about.',
    },
    {
      step: '07',
      title: 'Check the evidence',
      route: '/analysis/:id',
      action: 'Compare the drift rate and its uncertainty, the persistence and the data quality.',
    },
    {
      step: '08',
      title: 'Compare ON and OFF',
      route: '/cadence',
      action: 'Search the pointings away from the target for the same signal.',
    },
    {
      step: '09',
      title: 'Record a decision',
      route: '/analysis/:id',
      action: 'Choose a review state and give a reason. The history is kept.',
    },
    {
      step: '10',
      title: 'Export the dossier',
      route: '/analysis/:id',
      action: 'Download the evidence, score and review history as JSON or PDF.',
    },
  ];

  return (
    <section id="workflow" className="space-y-6 scroll-mt-24">
      {/* Chapter Number & Title */}
      <div className="space-y-1 border-b border-[#E4E1D9] pb-3">
        <div className="font-mono text-xs text-[#376A9B] font-semibold tracking-wider uppercase">
          13 / Investigator Workflow & Interface Design
        </div>
        <h2 className="text-2xl sm:text-3xl font-serif font-normal text-[#17202A] tracking-tight">
          From a File to a Decision
        </h2>
        <p className="text-xs text-[#7E8B96] font-mono">
          How the AETHON interface translates computational anomaly metrics into structured
          astronomer actions.
        </p>
      </div>

      {/* Interface Philosophy */}
      <div className="space-y-4 text-base text-[#56616A] leading-relaxed font-sans">
        <p>
          The AETHON workstation is intentionally engineered around{' '}
          <strong className="text-[#17202A]">progressive scientific disclosure</strong> rather than
          traditional dashboard monitoring. A researcher is never presented with an opaque
          "percentage confidence" score; instead, every metric is directly tethered to verifiable
          spectrotemporal evidence, allowing astronomers to audit each stage of the computational
          pipeline.
        </p>
      </div>

      {/* 10-Step Workflow Matrix */}
      <div className="space-y-2.5 pt-2">
        {WORKFLOW_STEPS.map((s) => (
          <div
            key={s.step}
            className="p-3 bg-[#FAF8F5] border border-[#D6D2C9] rounded-[2px] flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 text-xs"
          >
            <div className="flex items-baseline gap-3 flex-1">
              <span className="font-mono text-xs font-semibold text-[#376A9B] shrink-0">
                STEP {s.step}
              </span>
              <div className="space-y-0.5">
                <span className="font-semibold text-[#17202A] text-xs font-sans">{s.title}</span>
                <p className="text-[#56616A] text-[11.5px] leading-relaxed font-sans">{s.action}</p>
              </div>
            </div>

            <div className="shrink-0 self-start sm:self-baseline">
              <span className="inline-block px-2 py-0.5 rounded-[2px] bg-[#EAE7E0] font-mono text-[10px] text-[#56616A] border border-[#D6D2C9]">
                {s.route}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
