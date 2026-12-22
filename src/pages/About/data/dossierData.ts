import type {
  ArchitectureStage,
  CandidateLifecycleStage,
  DataFormatSpec,
  EvaluationBaseline,
  ImplementationItem,
  ReferenceItem,
  TableOfContentsEntry,
} from '../types.ts';

export const TABLE_OF_CONTENTS: TableOfContentsEntry[] = [
  {
    id: 'executive-summary',
    number: '01',
    title: 'Executive Summary',
    purpose: 'What AETHON does and why.',
  },
  {
    id: 'implementation-status',
    number: '02',
    title: 'Implementation Status Matrix',
    purpose:
      'What works, what is experimental and what does not exist yet.',
  },
  {
    id: 'the-problem',
    number: '03',
    title: 'The Problem: Open-Set Discovery',
    purpose: 'Why observational scale and unknown signal morphology break closed-set classifiers.',
  },
  {
    id: 'research-questions',
    number: '04',
    title: 'Research Questions & Objectives',
    purpose:
      'Primary mathematical question, secondary technical sub-questions, and explicit research milestones.',
  },
  {
    id: 'scientific-basis',
    number: '05',
    title: 'Scientific Basis & Observables',
    purpose:
      'Dynamic spectra, frequency drift (df/dt), the HI 1420 MHz line, and RFI contamination.',
  },
  {
    id: 'system-architecture',
    number: '06',
    title: 'System Architecture',
    purpose: 'The ten steps from a file to a reviewed candidate.',
  },
  {
    id: 'signal-processing',
    number: '07',
    title: 'Signal Processing & Data Formats',
    purpose: 'Spectrogram construction, FITS, HDF5, SIGPROC, and scientific data provenance.',
  },
  {
    id: 'detectors',
    number: '08',
    title: 'Detectors',
    purpose:
      'How the three detectors work and what each one is good at.',
  },
  {
    id: 'candidate-scoring',
    number: '09',
    title: 'Candidate Scoring & Human Verification',
    purpose:
      'How the score is built, the blc1 case and the review states.',
  },
  {
    id: 'evaluation-strategy',
    number: '10',
    title: 'Evaluation Strategy & Baselines',
    purpose:
      'Benchmark on synthetic signals, with the results of each detector.',
  },
  {
    id: 'limitations',
    number: '11',
    title: 'Limitations & Threats to Validity',
    purpose:
      'Honest red-team assessment of selection bias, RFI leakage, synthetic domain shifts, and false discoveries.',
  },
  {
    id: 'reproducibility',
    number: '12',
    title: 'Reproducibility & Repository Architecture',
    purpose:
      'Source tree, commands and fixed random seeds.',
  },
  {
    id: 'workflow',
    number: '13',
    title: 'Investigator Workflow & Interface Design',
    purpose:
      'The steps from importing a file to exporting a dossier.',
  },
  {
    id: 'roadmap',
    number: '14',
    title: 'Research Roadmap',
    purpose:
      'What is done and what is still open.',
  },
  {
    id: 'ethics-and-restraint',
    number: '15',
    title: 'Scientific Restraint & Ethics',
    purpose:
      'What AETHON is NOT, communication ethics, and treating anomalies with epistemological humility.',
  },
  {
    id: 'references',
    number: '16',
    title: 'References & Literature Context',
    purpose:
      'Formal numbered citations from NASA, NRAO, Breakthrough Listen, and astrophysics publications.',
  },
];

export const IMPLEMENTATION_MATRIX: ImplementationItem[] = [
  {
    component: 'Observation import',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend',
    evidence: 'backend/app/ingestion/',
    notes: 'Reads .fil, .h5 and radio .fits files, checks their headers and keeps the original file unchanged. 1-, 2- and 4-bit .fil files are not supported.',
  },
  {
    component: 'Whole-file scan',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend',
    evidence: 'backend/app/pipeline/scan.py',
    notes: 'Covers the whole observation in overlapping tiles and joins hits that cross a tile edge. The run continues on the server if the browser closes.',
  },
  {
    component: 'Three detectors',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend',
    evidence: 'backend/app/detection/, backend/app/processing/dedoppler.py',
    notes: 'A robust z-score baseline, an Isolation Forest and drift integration, which sums power along straight drift paths.',
  },
  {
    component: 'Drift measurement',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend',
    evidence: 'backend/app/analysis/',
    notes: 'Fits the frequency track of each hit and reports the drift rate in Hz/s with its uncertainty.',
  },
  {
    component: 'Interference rules',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend',
    evidence: 'backend/app/analysis/rfi_rules.py',
    notes: 'Lower the score of clock harmonics, zero-drift carriers, known transmitter bands and regular frequency combs.',
  },
  {
    component: 'ON/OFF comparison',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend and /cadence',
    evidence: 'backend/app/pipeline/cadence.py',
    notes: 'Searches the pointings away from the target for each signal found on target. Reads at most the first 512 time samples of a pointing.',
  },
  {
    component: 'Candidate scoring and review',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend and /candidates',
    evidence: 'backend/app/candidates/',
    notes: 'Versioned scores with every contribution shown, a review history, and JSON and PDF dossiers with a spectrogram.',
  },
  {
    component: 'Case study of blc1',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Backend and /blc1',
    evidence: 'backend/app/pipeline/blc1.py',
    notes: 'Runs the ON/OFF test on simulated data modelled on the published case. It does not contain the Parkes recording.',
  },
  {
    component: 'Checked API replies',
    category: 'implemented',
    categoryLabel: 'Implemented',
    scope: 'Frontend',
    evidence: 'src/types/schemas.ts, src/lib/api.ts',
    notes: 'Every reply is compared with a schema before the page uses it.',
  },
  {
    component: 'Reconstruction autoencoder',
    category: 'prototype',
    categoryLabel: 'Experimental',
    scope: 'Backend, off by default',
    evidence: 'backend/app/detection/',
    notes: 'Needs a local model file. It found none of the injected signals in the synthetic benchmark, so it stays off.',
  },
  {
    component: 'Spectrogram CNN',
    category: 'prototype',
    categoryLabel: 'Experimental',
    scope: 'Training script only',
    evidence: 'backend/app/detection/cnn_classifier.py',
    notes: 'Sorts small synthetic tiles into five shapes. No observation is ever passed to it.',
  },
  {
    component: 'Automatic look-alike search',
    category: 'target',
    categoryLabel: 'Planned',
    scope: 'Not built',
    evidence: '/blc1 explains the idea',
    notes: 'The blc1 study found related signals at other frequencies by hand. AETHON does not search for them yet.',
  },
  {
    component: 'Multi-beam comparison',
    category: 'future',
    categoryLabel: 'Future research',
    scope: 'Not built',
    evidence: 'None',
    notes: 'Comparing several beams at the same moment needs data that AETHON does not read yet.',
  },
  {
    component: 'Live telescope streams',
    category: 'future',
    categoryLabel: 'Future research',
    scope: 'Not built',
    evidence: 'None',
    notes: 'AETHON reads finished files. It has no connection to a telescope.',
  },
];

export const ARCHITECTURE_STAGES: ArchitectureStage[] = [
  {
    id: 'stage-1',
    number: '01',
    name: 'Import',
    layer: 'Observational',
    input: 'A .fil, .h5 or .fits file',
    operation: 'Checks the header, computes a SHA-256 checksum and stores the file unchanged',
    output: 'An observation record with its frequencies, times and pointing',
    purpose: 'Keeps every later result traceable to one unchanged file. Missing header values stay empty.',
    status: 'Implemented',
  },
  {
    id: 'stage-2',
    number: '02',
    name: 'Read in tiles',
    layer: 'Observational',
    input: 'The stored file',
    operation: 'Reads overlapping blocks of at most 250,000 samples and puts frequency in ascending order',
    output: 'Matrices of power by time and frequency',
    purpose: 'Covers files that are too large to load at once.',
    status: 'Implemented',
  },
  {
    id: 'stage-3',
    number: '03',
    name: 'Normalise',
    layer: 'Signal Processing',
    input: 'One tile',
    operation: 'Removes the median level of each channel and measures the noise with the median absolute deviation',
    output: 'Power in units of the local noise',
    purpose: 'Makes a weak signal comparable across receivers with an uneven response.',
    status: 'Implemented',
  },
  {
    id: 'stage-4',
    number: '04',
    name: 'Quality flags',
    layer: 'Signal Processing',
    input: 'The samples around a hit',
    operation: 'Flags invalid samples, noisy channels and noisy time steps',
    output: 'The flagged share of the region',
    purpose: 'Shows how clean the data behind a candidate are.',
    status: 'Implemented',
  },
  {
    id: 'stage-5',
    number: '05',
    name: 'Window features',
    layer: 'Machine Learning',
    input: 'Windows of 16 time steps by 16 channels',
    operation: 'Computes 11 features per window and scores them with a robust z-score and an Isolation Forest',
    output: 'Windows that differ from the rest of the tile',
    purpose: 'Finds unusual shapes, such as bursts, without a list of known signals.',
    status: 'Implemented',
  },
  {
    id: 'stage-6',
    number: '06',
    name: 'Drift integration',
    layer: 'Signal Processing',
    input: 'One normalised tile',
    operation: 'Sums power along straight paths of up to 128 channels of drift in either direction',
    output: 'Tracks with a signal-to-noise ratio in sigma',
    purpose: 'Finds narrow signals that are too weak to see in any single time step.',
    status: 'Implemented',
  },
  {
    id: 'stage-7',
    number: '07',
    name: 'Join and measure',
    layer: 'Signal Processing',
    input: 'Hits from all tiles',
    operation: 'Joins hits that overlap, then fits the frequency track of each one',
    output: 'One measurement per signal: frequency, drift rate, uncertainty and duration',
    purpose: 'Prevents one signal from appearing as many candidates.',
    status: 'Implemented',
  },
  {
    id: 'stage-8',
    number: '08',
    name: 'Interference checks',
    layer: 'Scientific Interface',
    input: 'Measured signals and, if available, ON and OFF pointings',
    operation: 'Applies four rules for known interference; the ON/OFF test looks for the signal away from the target',
    output: 'The rules that matched and an ON/OFF verdict',
    purpose: 'Most unusual signals come from the ground or from the receiver.',
    status: 'Implemented',
  },
  {
    id: 'stage-9',
    number: '09',
    name: 'Score',
    layer: 'Scientific Interface',
    input: 'All evidence for a candidate',
    operation: 'Adds up to 35 points for anomaly, 25 for drift, 20 for persistence and 20 for data quality, then scales the sum down for interference',
    output: 'A priority from 0 to 100 and a band',
    purpose: 'Orders the review queue. The score is not a probability.',
    status: 'Implemented',
  },
  {
    id: 'stage-10',
    number: '10',
    name: 'Human review',
    layer: 'Scientific Interface',
    input: 'A ranked candidate with its spectrogram and evidence',
    operation: 'A person inspects it and records a decision with a reason',
    output: 'A review history and a dossier in JSON and PDF',
    purpose: 'No automatic step may decide what a signal is.',
    status: 'Implemented',
  },
];

export const CANDIDATE_LIFECYCLE_STAGES: CandidateLifecycleStage[] = [
  {
    step: '01',
    title: 'Detected',
    description: 'A scan finds a signal and stores it with its measurements.',
    criteria: 'Among the 25 strongest hits of the run.',
    outcome: 'Unreviewed',
  },
  {
    step: '02',
    title: 'Opened for review',
    description: 'A reviewer starts to inspect the evidence.',
    criteria: 'A reviewer name and a reason are recorded with every step.',
    outcome: 'Under review',
  },
  {
    step: '03',
    title: 'More data needed',
    description: 'The evidence is not enough to decide, for example without OFF pointings.',
    criteria: 'The reviewer chooses this.',
    outcome: 'Needs more data',
  },
  {
    step: '04',
    title: 'Explained',
    description: 'The signal matches a known kind of interference.',
    criteria: 'The reviewer chooses this. Rules can lower the score but cannot set the status.',
    outcome: 'Likely interference',
  },
  {
    step: '05',
    title: 'Kept for study',
    description: 'The signal passed the checks so far and has no explanation yet.',
    criteria: 'The reviewer chooses this. It is not a claim about the origin.',
    outcome: 'Interesting',
  },
  {
    step: '06',
    title: 'Closed',
    description: 'The candidate needs no further work.',
    criteria: 'The reviewer chooses this. The record and its history stay.',
    outcome: 'Dismissed',
  },
];

export const DATA_FORMAT_SPECS: DataFormatSpec[] = [
  {
    extension: '.fil',
    name: 'SIGPROC Filterbank',
    role: 'A short header followed by power samples; common in pulsar and SETI work.',
    status: 'Supported',
    strengths: 'Simple and fast to read in blocks.',
    caveat: '8-, 16- and 32-bit samples only. AETHON reads the first polarization.',
  },
  {
    extension: '.h5',
    name: 'Filterbank in HDF5',
    role: 'The compressed form of the same data that Breakthrough Listen publishes.',
    status: 'Supported',
    strengths: 'Smaller files; blocks can be read without unpacking the whole file.',
    caveat: 'Reads the filterbank layout, not every HDF5 file.',
  },
  {
    extension: '.fits',
    name: 'Flexible Image Transport System',
    role: 'The general file standard of astronomy.',
    status: 'Supported',
    strengths: 'Carries its own description of axes and units.',
    caveat: 'Spectral images and radio tables only. Pictures of the sky are rejected.',
  },
  {
    extension: '.json / .pdf',
    name: 'Dossier export',
    role: 'A candidate with its evidence, score and review history.',
    status: 'Export only',
    strengths: 'JSON for programs, PDF with a spectrogram for people.',
    caveat: 'Cannot be imported.',
  },
];

export const EVALUATION_BASELINES: EvaluationBaseline[] = [
  {
    name: 'Robust z-score baseline',
    type: 'Statistics',
    mechanism: 'Compares 11 features of each window with the median window.',
    roleInEvaluation: 'Found 17 of 17 signals; flagged something in 2 of 10 noise-only files.',
  },
  {
    name: 'Isolation Forest',
    type: 'Machine learning',
    mechanism: 'Isolates unusual windows with 100 random trees.',
    roleInEvaluation: 'Found 14 of 17 signals; flagged something in 3 of 10 noise-only files.',
  },
  {
    name: 'Drift integration',
    type: 'Signal processing',
    mechanism: 'Sums power along straight drift paths.',
    roleInEvaluation: 'Found 17 of 17 signals; flagged nothing in 10 noise-only files.',
  },
  {
    name: 'All three together',
    type: 'Default',
    mechanism: 'A hit from any of the three counts.',
    roleInEvaluation: 'Found 17 of 17 signals; flagged something in 3 of 10 noise-only files.',
  },
  {
    name: 'Autoencoder',
    type: 'Neural network',
    mechanism: 'Flags windows that the network reconstructs badly.',
    roleInEvaluation: 'Found 0 of 17 signals, so it is off by default.',
  },
];

export const SCIENTIFIC_REFERENCES: ReferenceItem[] = [
  {
    id: 1,
    authors: 'Sheikh, S. Z., et al.',
    year: 2021,
    title:
      'Analysis of the Breakthrough Listen signal of interest blc1 with a technosignature verification framework',
    venue: 'Nature Astronomy, 5, 1153',
    doiOrUrl: 'https://doi.org/10.1038/s41550-021-01508-8',
    relevance:
      'Shows how a narrow drifting signal that passed the automated tests was traced to local interference.',
  },
  {
    id: 2,
    authors: 'National Radio Astronomy Observatory (NRAO)',
    year: 2023,
    title: 'Spectrum Management and Radio Frequency Interference in Astronomy',
    venue: 'NRAO Scientific Technical Memo Series',
    doiOrUrl: 'https://science.nrao.edu/facilities/spectrum-management',
    relevance:
      'Foundational documentation detailing the spectral environment, RFI categories, regulatory passive bands, and the challenge of satellite constellations for radio telescopes.',
  },
  {
    id: 3,
    authors: 'Lebofsky, M., Croft, S., Siemion, A. P. V., et al.',
    year: 2019,
    title:
      'The Breakthrough Listen Search for Intelligent Life: Public Data, Formats, Reduction, and Archiving',
    venue: 'Publications of the Astronomical Society of the Pacific, 131(1006), 124505',
    doiOrUrl: 'https://doi.org/10.1088/1538-3873/ab3e82',
    relevance:
      'Describes the public data products and file formats of Breakthrough Listen that AETHON reads.',
  },
  {
    id: 4,
    authors: 'Margot, J.-L., et al.',
    year: 2018,
    title:
      'A Search for Technosignatures from 14 Planetary Systems in the Kepler Field with the Green Bank Telescope at 1.15–1.73 GHz',
    venue: 'The Astronomical Journal, 155(5), 209',
    doiOrUrl: 'https://doi.org/10.3847/1538-3881/aabb03',
    relevance:
      'A narrowband drift search with the Green Bank Telescope, the kind of search that the drift stage of AETHON performs.',
  },
  {
    id: 5,
    authors: 'Pence, W. D., Chiappetti, L., Page, C. G., et al.',
    year: 2010,
    title: 'Definition of the Flexible Image Transport System (FITS), Version 3.0',
    venue: 'Astronomy & Astrophysics, 524, A42',
    doiOrUrl: 'https://doi.org/10.1051/0004-6361/201015362',
    relevance:
      'The international standard specification for astronomical archival data interchange and coordinate system preservation.',
  },
  {
    id: 6,
    authors: 'NASA Technosignatures Workshop Participants',
    year: 2018,
    title:
      'NASA and the Search for Technosignatures: A Report from the NASA Technosignatures Workshop',
    venue: 'NASA Technical Reports Server (NTRS), arXiv:1812.08681',
    doiOrUrl: 'https://arxiv.org/abs/1812.08681',
    relevance:
      'Comprehensive survey of observational signatures, machine learning discovery potential, and the requirement for multi-frequency corroboration.',
  },
  {
    id: 7,
    authors: 'Ewen, H. I. & Purcell, E. M.',
    year: 1951,
    title:
      'Observation of a line in the galactic radio spectrum: Radiation from galactic hydrogen at 1,420 Mc./sec.',
    venue: 'Nature, 168(4270), 356–357',
    doiOrUrl: 'https://doi.org/10.1038/168356a0',
    relevance:
      'The discovery paper establishing the 21 cm neutral hydrogen hyperfine transition (1420.405751 MHz) as the foundational frequency landmark of modern radio astronomy.',
  },
  {
    id: 8,
    authors: 'Ma, P. X., Ng, C., Rizk, L., et al.',
    year: 2023,
    title: 'A deep-learning search for technosignatures from 820 nearby stars',
    venue: 'Nature Astronomy, 7(4), 492–502',
    doiOrUrl: 'https://doi.org/10.1038/s41550-022-01872-z',
    relevance:
      'Shows that deep learning can reduce false positives in a large technosignature search. AETHON does not use this method.',
  },
];
