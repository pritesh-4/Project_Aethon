import { z } from 'zod';

/**
 * ============================================================================
 * 1. API ERROR PAYLOAD CONTRACT
 * ============================================================================
 */
export const ApiErrorPayloadSchema = z.object({
  message: z.string(),
  code: z.string().optional(),
  status: z.number().int().optional(),
  timestamp: z.string().optional(),
  details: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type ApiErrorPayload = z.infer<typeof ApiErrorPayloadSchema>;

/**
 * ============================================================================
 * 2. HEALTH CHECK CONTRACT
 * ============================================================================
 */
export const HealthStatusSchema = z.object({
  status: z.string(),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string(),
});
export type HealthStatus = z.infer<typeof HealthStatusSchema>;

/**
 * ============================================================================
 * 3. OBSERVATION INGESTION & METADATA SCHEMAS
 * ============================================================================
 */
export const ScientificMetadataSchema = z.object({
  channel_count: z.number().int().nullable().optional(),
  frequency_reference_mhz: z.number().nullable().optional(),
  channel_spacing_mhz: z.number().nullable().optional(),
  frequency_unit: z.string().default('MHz'),
  frequency_min_mhz: z.number().nullable().optional(),
  frequency_max_mhz: z.number().nullable().optional(),
  bandwidth_mhz: z.number().nullable().optional(),
  time_sample_count: z.number().int().nullable().optional(),
  time_step_seconds: z.number().nullable().optional(),
  time_unit: z.string().default('s'),
  start_mjd: z.number().nullable().optional(),
  start_time_utc: z.string().nullable().optional(),
  telescope_name: z.string().nullable().optional(),
  source_name: z.string().nullable().optional(),
  ra_deg: z.number().nullable().optional(),
  dec_deg: z.number().nullable().optional(),
  ra_str: z.string().nullable().optional(),
  dec_str: z.string().nullable().optional(),
  data_dimensions: z.array(z.any()).nullable().optional(),
  bits_per_sample: z.number().int().nullable().optional(),
  polarization_count: z.number().int().nullable().optional(),
  raw_header: z.record(z.string(), z.unknown()).default({}),
});
export type ScientificMetadata = z.infer<typeof ScientificMetadataSchema>;

export const ProvenanceSchema = z.object({
  parser_name: z.string(),
  parser_version: z.string(),
  parsed_at: z.string(),
  source_format: z.string(),
  layout: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const ObservationRecordResponseSchema = z.object({
  id: z.string(),
  original_filename: z.string(),
  format: z.string(),
  file_size_bytes: z.number().int(),
  sha256: z.string(),
  ingested_at: z.string(),
  status: z.string().default('ingested'),
  metadata: ScientificMetadataSchema,
  provenance: ProvenanceSchema,
  warnings: z.array(z.string()).default([]),
  is_duplicate: z.boolean().default(false).optional(),
  last_analyzed_at: z.string().nullable().optional(),
  is_synthetic: z.boolean().optional(),
});
export type ObservationRecordResponse = z.infer<typeof ObservationRecordResponseSchema>;

export const ObservationListResponseSchema = z.object({
  items: z.array(ObservationRecordResponseSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type ObservationListResponse = z.infer<typeof ObservationListResponseSchema>;

/**
 * ============================================================================
 * 3a. ANALYSIS RUNS (whole-observation background scans)
 * ============================================================================
 */
export const RunStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'completed_with_warnings',
  'failed',
  'cancelled',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const RunSummarySchema = z.object({
  tiles_scanned: z.number().int(),
  cells_scanned: z.number().int(),
  windows_evaluated: z.number().int(),
  windows_flagged: z.number().int(),
  hits_found: z.number().int(),
  hits_not_promoted: z.number().int(),
  candidates_saved: z.number().int(),
  is_synthetic: z.boolean(),
  duration_seconds: z.number(),
  // Drifts were searched up to max in both directions; above full strength a signal is smeared
  // and found less easily. Runs saved before this was recorded lack the key.
  drift_range_searched: z
    .object({ max_hz_per_s: z.number(), full_strength_up_to_hz_per_s: z.number() })
    .nullable()
    .optional(),
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

export const AnalysisRunSchema = z.object({
  run_id: z.string(),
  observation_id: z.string(),
  status: RunStatusSchema,
  stage: z.string(),
  progress_fraction: z.number().min(0).max(1),
  created_at: z.string(),
  updated_at: z.string(),
  completed_at: z.string().nullable().optional(),
  config: z.record(z.string(), z.unknown()).default({}),
  results_summary: RunSummarySchema.nullable().optional(),
  error_message: z.string().nullable().optional(),
  candidate_ids: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
});
export type AnalysisRun = z.infer<typeof AnalysisRunSchema>;

export const AnalysisRunListResponseSchema = z.object({
  items: z.array(AnalysisRunSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type AnalysisRunListResponse = z.infer<typeof AnalysisRunListResponseSchema>;

/** The run settings the UI sends; the server fills in every other default. */
export interface RunConfigRequest {
  detection?: { drift_integration?: { min_snr?: number; false_alarms_per_search?: number } };
  max_candidates?: number;
  apply_rfi_rules?: boolean;
}

/**
 * ============================================================================
 * 3b. PUBLIC DATASETS CATALOGUE & IMPORT SCHEMAS (Breakthrough Listen Open Data)
 * ============================================================================
 */
export const PublicDatasetStatusResponseSchema = z.object({
  configured: z.boolean(),
  archive_url: z.string(),
  available: z.boolean(),
  max_import_bytes: z.number().int(),
  supported_file_types: z
    .array(z.string())
    .default(['filterbank', '.fil', 'HDF5', '.h5', 'FITS', '.fits']),
  message: z.string().nullable().optional(),
});
export type PublicDatasetStatusResponse = z.infer<typeof PublicDatasetStatusResponseSchema>;

export const PublicDatasetItemSchema = z.object({
  id: z.string(),
  target: z.string(),
  telescope: z.string(),
  utc: z.string().nullable().optional(),
  mjd: z.number().nullable().optional(),
  ra_deg: z.number().nullable().optional(),
  dec_deg: z.number().nullable().optional(),
  center_freq_mhz: z.number().nullable().optional(),
  file_type: z.string(),
  size_bytes: z.number().int(),
  quality: z.string().nullable().optional(),
  md5sum: z.string().nullable().optional(),
  url: z.string(),
  is_compatible: z.boolean(),
  compatibility_reason: z.string().nullable().optional(),
  is_within_size_limit: z.boolean(),
  size_reason: z.string().nullable().optional(),
});
export type PublicDatasetItem = z.infer<typeof PublicDatasetItemSchema>;

export const PublicDatasetQueryResponseSchema = z.object({
  items: z.array(PublicDatasetItemSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
  has_more: z.boolean(),
  provider_status: z.string(),
  cached: z.boolean().default(false),
  query_target: z.string().nullable().optional(),
});
export type PublicDatasetQueryResponse = z.infer<typeof PublicDatasetQueryResponseSchema>;

export const PublicDatasetImportRequestSchema = z.object({
  url: z.string(),
  target: z.string().nullable().optional(),
  telescope: z.string().nullable().optional(),
  expected_md5sum: z.string().nullable().optional(),
  expected_size_bytes: z.number().int().nullable().optional(),
});
export type PublicDatasetImportRequest = z.infer<typeof PublicDatasetImportRequestSchema>;

export const PublicDatasetImportResponseSchema = z.object({
  observation: ObservationRecordResponseSchema,
  import_source_url: z.string(),
  bytes_downloaded: z.number().int(),
  is_duplicate: z.boolean(),
  duration_seconds: z.number(),
  message: z.string(),
});
export type PublicDatasetImportResponse = z.infer<typeof PublicDatasetImportResponseSchema>;

export const DemoSampleInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  format: z.string(),
  target: z.string(),
  telescope: z.string(),
  description: z.string(),
  is_synthetic: z.boolean(),
  seed: z.number().int().nullable().optional(),
  file_size_bytes: z.number().int(),
  file_count: z.number().int().default(1),
  channel_count: z.number().int(),
  time_sample_count: z.number().int(),
  frequency_mhz: z.number(),
  bandwidth_mhz: z.number(),
  source_url: z.string().nullable().optional(),
  provenance_note: z.string(),
  signals: z.array(z.object({ label: z.string(), frequency_mhz: z.number() })).default([]),
});
export type DemoSampleInfo = z.infer<typeof DemoSampleInfoSchema>;

export const DemoLoadResponseSchema = z.object({
  sample_id: z.string(),
  observation: ObservationRecordResponseSchema,
  pointings: z
    .array(z.object({ role: z.enum(['ON', 'OFF']), observation: ObservationRecordResponseSchema }))
    .default([]),
  is_duplicate: z.boolean(),
  is_synthetic: z.boolean(),
  duration_seconds: z.number(),
  message: z.string(),
});
export type DemoLoadResponse = z.infer<typeof DemoLoadResponseSchema>;

/**
 * ============================================================================
 * 4. CANONICAL SPECTRAL SLICE SCHEMAS
 * ============================================================================
 */
export const SliceIndexRangeSchema = z.object({
  time_start: z.number().int().nonnegative(),
  time_stop: z.number().int().nonnegative(),
  frequency_start: z.number().int().nonnegative(),
  frequency_stop: z.number().int().nonnegative(),
});
export type SliceIndexRange = z.infer<typeof SliceIndexRangeSchema>;

export const DataQualityInfoSchema = z.object({
  total_samples: z.number().int().nonnegative(),
  non_finite_sample_count: z.number().int().nonnegative(),
  has_non_finite_samples: z.boolean(),
  null_representation: z.string(),
});
export type DataQualityInfo = z.infer<typeof DataQualityInfoSchema>;

export const SliceProvenanceSchema = z.object({
  source_channel_order: z.string(),
  frequency_axis_reversed: z.boolean(),
  reader_backend: z.string(),
  source_sha256: z.string(),
});
export type SliceProvenance = z.infer<typeof SliceProvenanceSchema>;

export const SpectralSliceResponseSchema = z.object({
  observation_id: z.string(),
  source_format: z.string(),
  matrix_shape: z.array(z.number().int()),
  canonical_axis_convention: z.string(),
  requested_range: SliceIndexRangeSchema,
  actual_range: SliceIndexRangeSchema,
  values: z.array(z.array(z.number().nullable())),
  frequency_coordinates_hz: z.array(z.number()).nullable().optional(),
  time_coordinates_seconds: z.array(z.number()).nullable().optional(),
  start_time_utc: z.string().nullable().optional(),
  start_mjd: z.number().nullable().optional(),
  frequency_unit: z.string(),
  time_unit: z.string(),
  sample_value_semantics: z.string(),
  sample_value_unit: z.string().nullable().optional(),
  data_quality: DataQualityInfoSchema,
  provenance: SliceProvenanceSchema,
  warnings: z.array(z.string()),
});
export type SpectralSliceResponse = z.infer<typeof SpectralSliceResponseSchema>;

/**
 * ============================================================================
 * 8. CANDIDATE MANAGEMENT & EVIDENCE DOSSIER SCHEMAS
 * ============================================================================
 */
export const CandidateStatusSchema = z.enum([
  'unreviewed',
  'under_review',
  'needs_more_data',
  'likely_interference',
  'interesting',
  'dismissed',
]);
export type CandidateStatus = z.infer<typeof CandidateStatusSchema>;

export const PriorityBandSchema = z.enum(['low', 'moderate', 'high', 'exceptional']);
export type PriorityBand = z.infer<typeof PriorityBandSchema>;

export const EvidenceTypeSchema = z.enum([
  'detection',
  'quality',
  'drift',
  'temporal',
  'recurrence',
  'cadence',
  'rfi_rule',
]);
export type EvidenceType = z.infer<typeof EvidenceTypeSchema>;

export const EvidenceItemSchema = z.object({
  evidence_id: z.string(),
  evidence_type: EvidenceTypeSchema,
  source_observation_id: z.string(),
  producing_module: z.string(),
  run_id: z.string().nullable().optional(),
  method_and_version: z.string(),
  scores_or_parameters: z.record(z.string(), z.unknown()).default({}),
  time_frequency_bounds: z.record(z.string(), z.unknown()).nullable().optional(),
  is_supportive: z.boolean().default(true),
  quality_or_limitations: z.string().nullable().optional(),
  created_at_utc: z.string(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const CandidateAssessmentSchema = z.object({
  assessment_id: z.string(),
  candidate_id: z.string(),
  version: z.number().int(),
  created_at_utc: z.string(),
  policy_name: z.string(),
  policy_version: z.string(),
  overall_score: z.number().min(0.0).max(100.0),
  priority_band: PriorityBandSchema,
  component_contributions: z.record(z.string(), z.number()),
  contributing_evidence_ids: z.array(z.string()).default([]),
  missing_evidence: z.array(z.string()).default([]),
  detector_disagreement: z.boolean().default(false),
  explanation: z.string(),
  warnings: z.array(z.string()).default([]),
});
export type CandidateAssessment = z.infer<typeof CandidateAssessmentSchema>;

export const ReviewRecordSchema = z.object({
  review_id: z.string(),
  candidate_id: z.string(),
  created_at_utc: z.string(),
  action: z.string(),
  previous_status: CandidateStatusSchema,
  new_status: CandidateStatusSchema,
  reviewer_id: z.string(),
  notes: z.string().default(''),
  evidence_references: z.array(z.string()).default([]),
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;

export const CandidateSchema = z.object({
  candidate_id: z.string(),
  created_at_utc: z.string(),
  updated_at_utc: z.string(),
  status: CandidateStatusSchema.default('unreviewed'),
  source_observation_ids: z.array(z.string()),
  associated_detection_ids: z.array(z.string()).default([]),
  processing_run_ids: z.array(z.string()).default([]),
  analysis_run_ids: z.array(z.string()).default([]),
  target_region: z.object({
    time_start: z.number().int(),
    time_stop: z.number().int(),
    freq_start: z.number().int(),
    freq_stop: z.number().int(),
  }),
  physical_coordinates: z.record(z.string(), z.unknown()).default({}),
  current_assessment: CandidateAssessmentSchema.nullable().optional(),
  evidence_items: z.array(EvidenceItemSchema).default([]),
  review_history: z.array(ReviewRecordSchema).default([]),
  schema_version: z.string().default('1.0.0'),
  is_synthetic: z.boolean().default(false),
  provenance: z.record(z.string(), z.unknown()).default({}),
  warnings: z.array(z.string()).default([]),
  scientific_disclaimer: z.string(),
});
export type Candidate = z.infer<typeof CandidateSchema>;

export const CandidateResponseSchema = CandidateSchema;
export type CandidateResponse = z.infer<typeof CandidateResponseSchema>;

export const CandidateListResponseSchema = z.object({
  items: z.array(CandidateSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
});
export type CandidateListResponse = z.infer<typeof CandidateListResponseSchema>;

export const ReviewCandidateRequestSchema = z.object({
  new_status: CandidateStatusSchema,
  reviewer_id: z.string().default('analyst').optional(),
  notes: z.string().default('').optional(),
  action: z.string().default('status_transition').optional(),
  evidence_references: z.array(z.string()).nullable().optional(),
});
export type ReviewCandidateRequest = z.infer<typeof ReviewCandidateRequestSchema>;

export const ReviewCandidateResponseSchema = z.object({
  candidate: CandidateSchema,
  review: ReviewRecordSchema,
});
export type ReviewCandidateResponse = z.infer<typeof ReviewCandidateResponseSchema>;

/**
 * ============================================================================
 * 8b. ON/OFF COMPARISON AND THE BLC1 WALKTHROUGH
 * ============================================================================
 */
/** How the measured drift compares with the drift that the Earth's own motion would cause. */
export const EarthMotionSchema = z.object({
  candidate_id: z.string(),
  telescope: z.string().nullable(),
  expected_drift_hz_per_s: z.number().nullable(),
  rotation_drift_hz_per_s: z.number().nullable(),
  orbit_drift_hz_per_s: z.number().nullable(),
  measured_drift_hz_per_s: z.number().nullable(),
  measured_uncertainty_hz_per_s: z.number().nullable(),
  resolution_hz_per_s: z.number().nullable(),
  comparison: z.enum(['consistent', 'different', 'not_resolvable', 'not_measured', 'unavailable']),
  explanation: z.string(),
});
export type EarthMotion = z.infer<typeof EarthMotionSchema>;

/** A signal elsewhere in the same file that drifts like the candidate, or the opposite way. */
export const LookAlikeSchema = z.object({
  frequency_hz: z.number(),
  offset_hz: z.number(),
  drift_rate_hz_per_s: z.number(),
  kind: z.enum(['same', 'mirrored']),
  integrated_snr: z.number(),
  candidate_id: z.string().nullable(),
});
export type LookAlike = z.infer<typeof LookAlikeSchema>;

export const LookAlikesSchema = z.object({
  candidate_id: z.string(),
  status: z.enum(['searched', 'not_applicable', 'unavailable']),
  drift_rate_hz_per_s: z.number().nullable(),
  tolerance_hz_per_s: z.number().nullable(),
  searched_from_hz: z.number().nullable(),
  searched_to_hz: z.number().nullable(),
  total_matches: z.number().nullable(),
  matches: z.array(LookAlikeSchema),
  explanation: z.string(),
});
export type LookAlikes = z.infer<typeof LookAlikesSchema>;

export const CadencePointingSchema = z.object({
  observation_id: z.string(),
  pointing_type: z.enum(['ON', 'OFF']),
  source_name: z.string(),
  start_mjd: z.number(),
  start_time_utc: z.string().nullable(),
});
export type CadencePointing = z.infer<typeof CadencePointingSchema>;

/** `unusable_reason` is set when a missing detection says nothing about the signal. */
export const CadenceHitSchema = z.object({
  observation_id: z.string(),
  is_detected: z.boolean(),
  snr: z.number().nullable(),
  drift_rate_hz_per_s: z.number().nullable(),
  center_freq_hz: z.number().nullable(),
  expected_snr: z.number().nullable(),
  snr_threshold: z.number().nullable(),
  unusable_reason: z.string().nullable(),
});
export type CadenceHit = z.infer<typeof CadenceHitSchema>;

export const CadenceResultSchema = z.object({
  pattern: z.string(),
  total_on_pointings: z.number().int(),
  detected_on_pointings: z.number().int(),
  total_off_pointings: z.number().int(),
  detected_off_pointings: z.number().int(),
  disposition_recommendation: z.enum(['ON_TARGET_ONLY', 'LIKELY_RFI', 'INCONCLUSIVE']),
  score_multiplier: z.number(),
  explanations: z.array(z.string()),
});
export type CadenceResult = z.infer<typeof CadenceResultSchema>;

export const CadenceReportSchema = z.object({
  cadence_id: z.string(),
  pointings: z.array(CadencePointingSchema),
  comparisons: z.array(
    z.object({
      candidate_id: z.string(),
      observation_id: z.string(),
      frequency_hz: z.number(),
      drift_rate_hz_per_s: z.number(),
      result: CadenceResultSchema,
      hits: z.array(CadenceHitSchema),
      score_before: z.number().nullable(),
      score_after: z.number().nullable(),
    })
  ),
  not_compared: z.record(z.string(), z.string()),
});
export type CadenceReport = z.infer<typeof CadenceReportSchema>;

const PublishedFactSchema = z.object({ label: z.string(), value: z.string(), source: z.string() });

const SimulatedCadenceSchema = z.object({
  blocks: z.array(
    z.object({
      pointing: CadencePointingSchema,
      row_start: z.number().int(),
      row_stop: z.number().int(),
    })
  ),
  values: z.array(z.array(z.number())),
  offsets_hz: z.array(z.number()),
  signal: z.object({ frequency_hz: z.number(), drift_hz_per_s: z.number(), snr: z.number() }),
  hits: z.array(CadenceHitSchema),
  result: CadenceResultSchema,
});
export type SimulatedCadence = z.infer<typeof SimulatedCadenceSchema>;

export const Blc1WalkthroughSchema = z.object({
  is_simulated: z.literal(true),
  simulation_note: z.string(),
  facts: z.array(PublishedFactSchema),
  signal_cadence: SimulatedCadenceSchema,
  lookalike_cadence: SimulatedCadenceSchema,
  band_rule: z.string(),
  sources: z.array(PublishedFactSchema),
});
export type Blc1Walkthrough = z.infer<typeof Blc1WalkthroughSchema>;

/**
 * ============================================================================
 * 9. LEGACY DOMAIN COMPATIBILITY (for UI widgets / offline demo mapping)
 * ============================================================================
 */
export const CelestialCoordinatesSchema = z.object({
  ra: z.string(),
  dec: z.string(),
  constellation: z.string().optional(),
});
export type CelestialCoordinates = z.infer<typeof CelestialCoordinatesSchema>;

export const SignalStatusSchema = z.enum(['raw', 'candidate', 'verified', 'rfi_noise', 'anomaly']);
export type SignalStatus = z.infer<typeof SignalStatusSchema>;

export const SignalSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  frequencyMHz: z.number().positive(),
  bandwidthKHz: z.number().positive(),
  snrDb: z.number(),
  driftRateHzPerSec: z.number(),
  timestamp: z.string(),
  coordinates: CelestialCoordinatesSchema,
  telescope: z.string(),
  status: SignalStatusSchema,
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type Signal = z.infer<typeof SignalSchema>;
