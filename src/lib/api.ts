import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
} from 'axios';

import { z } from 'zod';

import {
  AnalysisRunListResponseSchema,
  AnalysisRunSchema,
  Blc1WalkthroughSchema,
  CadenceReportSchema,
  EarthMotionSchema,
  LookAlikesSchema,
  CandidateListResponseSchema,
  CandidateResponseSchema,
  DemoLoadResponseSchema,
  DemoSampleInfoSchema,
  HealthStatusSchema,
  ObservationListResponseSchema,
  ObservationRecordResponseSchema,
  PublicDatasetImportResponseSchema,
  PublicDatasetQueryResponseSchema,
  PublicDatasetStatusResponseSchema,
  ReviewCandidateResponseSchema,
  SpectralSliceResponseSchema,
} from '../types/schemas.ts';
import type {
  AnalysisRun,
  AnalysisRunListResponse,
  Blc1Walkthrough,
  CadenceReport,
  EarthMotion,
  LookAlikes,
  RunConfigRequest,
  ApiErrorPayload,
  HealthStatus,
  ObservationRecordResponse,
  ObservationListResponse,
  PublicDatasetStatusResponse,
  PublicDatasetQueryResponse,
  PublicDatasetImportRequest,
  PublicDatasetImportResponse,
  DemoSampleInfo,
  DemoLoadResponse,
  SpectralSliceResponse,
  CandidateResponse,
  CandidateListResponse,
  ReviewCandidateRequest,
  ReviewCandidateResponse,
  CandidateStatus,
} from '@/types/schemas.ts';

/**
 * Safely resolves an environment variable across both Vite browser bundles
 * (import.meta.env) and Node.js test environments (process.env).
 */
function getEnvVar(key: string): string | undefined {
  if (
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env
  ) {
    return (import.meta as unknown as { env: Record<string, string> }).env[key];
  }
  const proc =
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { process?: { env?: Record<string, string> } }).process
      : undefined;
  if (proc?.env) {
    return proc.env[key];
  }
  return undefined;
}

export interface DeploymentConfigStatus {
  isProduction: boolean;
  baseUrl: string;
  isCustomConfigured: boolean;
  isLocalhostTarget: boolean;
  warnings: string[];
}

function isProdEnvironment(): boolean {
  if (
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { PROD?: boolean } }).env
  ) {
    return Boolean((import.meta as unknown as { env: { PROD?: boolean } }).env.PROD);
  }
  const proc =
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { process?: { env?: Record<string, string> } }).process
      : undefined;
  return proc?.env?.NODE_ENV === 'production';
}

/**
 * Normalizes configured base URL from environment.
 * Prevents path duplication such as /api/api/observations.
 *
 * Config resolution:
 * - VITE_API_BASE_URL: e.g. "https://api.aethon.astronomy.org/api"
 * - In production without explicit VITE_API_BASE_URL: defaults to relative "/api" (reverse-proxy rewrite)
 * - In local development: defaults to "http://localhost:8000/api"
 */
export function normalizeApiUrl(rawUrl: string | undefined, isProd: boolean = false): string {
  if (!rawUrl || !rawUrl.trim()) {
    return isProd ? '/api' : 'http://localhost:8000/api';
  }
  const clean = rawUrl.trim().replace(/\/+$/, '');
  if (!clean.endsWith('/api')) {
    return `${clean}/api`;
  }
  return clean;
}

function resolveBaseUrl(): string {
  const envUrl = getEnvVar('VITE_API_BASE_URL');
  const prod = isProdEnvironment();
  return normalizeApiUrl(envUrl, prod);
}

export function getDeploymentConfigStatus(): DeploymentConfigStatus {
  const envUrl = getEnvVar('VITE_API_BASE_URL')?.trim();
  const prod = isProdEnvironment();
  const resolved = resolveBaseUrl();
  const isLocalhost = resolved.includes('localhost') || resolved.includes('127.0.0.1');
  const warnings: string[] = [];

  if (prod && !envUrl) {
    warnings.push(
      'VITE_API_BASE_URL is not set in production. Defaulting to relative "/api". Configure VITE_API_BASE_URL in your hosting provider settings (e.g. Vercel Project Settings > Environment Variables).'
    );
  } else if (prod && isLocalhost) {
    warnings.push(
      `Production build is configured with localhost API URL (${resolved}). Ensure your public production backend is set in hosting environment variables.`
    );
  }

  return {
    isProduction: prod,
    baseUrl: resolved,
    isCustomConfigured: Boolean(envUrl),
    isLocalhostTarget: isLocalhost,
    warnings,
  };
}

export function getBaseUrl(): string {
  return resolveBaseUrl();
}

export { resolveBaseUrl };

export const API_BASE_URL = resolveBaseUrl();

/**
 * Checks whether explicit offline demonstration mode is enabled.
 * Defaults to false unless VITE_DEMO_MODE="true".
 */
export function isDemoMode(): boolean {
  return getEnvVar('VITE_DEMO_MODE') === 'true';
}

/**
 * Primary Axios client configured for AETHON scientific data exchange.
 */
export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30 seconds for heavy scientific signal processing / anomaly detection
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Client-Agent': 'Aethon-Observatory-Frontend/2.0',
  },
});

/**
 * Request interceptor injecting telemetry trace headers for auditability.
 */
apiClient.interceptors.request.use(
  (config) => {
    const traceId = `trace-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    config.headers.set('X-Telemetry-Trace', traceId);
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(normalizeApiError(error));
  }
);

/**
 * Formats and normalizes arbitrary errors into a consistent, safe ApiErrorPayload.
 * Extracts useful validation details without leaking filesystem paths or stack traces.
 */
export function normalizeApiError(error: unknown): ApiErrorPayload {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    'message' in error &&
    'timestamp' in error
  ) {
    return error as ApiErrorPayload;
  }

  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<Record<string, unknown> | string>;
    const data = axiosErr.response?.data;
    const status = axiosErr.response?.status;

    // Handle HTML fallthrough in error response
    if (
      typeof data === 'string' &&
      (data.includes('<!DOCTYPE') || data.includes('<!doctype') || data.includes('<html'))
    ) {
      return {
        message:
          'API route returned an HTML document instead of expected JSON payload. Check backend API URL and proxy routing.',
        code: 'HTML_ROUTING_FALLTHROUGH',
        status,
        timestamp: new Date().toISOString(),
      };
    }

    // Handle FastAPI 422 RequestValidationError structure { detail: [...] } or { message, details: { errors: [...] } }
    let message = 'The server reported an unexpected error.';
    let details: Record<string, unknown> | null = null;
    let code = axiosErr.code || `HTTP_${status || 'ERROR'}`;

    if (data && typeof data === 'object') {
      if (typeof data.message === 'string' && data.message.trim()) {
        message = data.message;
      } else if (typeof data.detail === 'string' && data.detail.trim()) {
        message = data.detail;
      } else if (Array.isArray(data.detail)) {
        // FastAPI validation array
        const validationMsgs = (data.detail as Array<{ loc?: unknown[]; msg?: string }>)
          .map((item) => {
            const field = Array.isArray(item.loc) ? item.loc.join('.') : 'field';
            return `${field}: ${item.msg || 'invalid'}`;
          })
          .slice(0, 3);
        message = `Validation failed: ${validationMsgs.join('; ')}`;
        details = { errors: data.detail };
      }

      if (typeof data.code === 'string') {
        code = data.code;
      }
      if (data.details && typeof data.details === 'object') {
        details = data.details as Record<string, unknown>;
      }
    } else if (axiosErr.message) {
      if (axiosErr.message === 'Network Error') {
        message =
          'The AETHON server cannot be reached. If you run AETHON yourself, start the backend on port 8000.';
        code = 'NETWORK_DISCONNECTED';
      } else if (axiosErr.code === 'ECONNABORTED' || axiosErr.message.includes('timeout')) {
        message = 'The server took too long to answer.';
        code = 'REQUEST_TIMEOUT';
      } else {
        message = axiosErr.message;
      }
    }

    // Specific HTTP status fallback guidance
    const hasDataMessage = Boolean(
      data && typeof data === 'object' && (data.message || data.detail)
    );
    if (status === 404 && !hasDataMessage) {
      message = 'This observation, candidate or data range was not found.';
      code = 'NOT_FOUND';
    } else if (status === 413 && !hasDataMessage) {
      message = 'The file is larger than the upload limit of 100 MB.';
      code = 'PAYLOAD_TOO_LARGE';
    } else if (status === 422 && !hasDataMessage) {
      message = 'The server rejected a value outside the allowed range.';
      code = 'UNPROCESSABLE_ENTITY';
    } else if (status === 500 && !hasDataMessage) {
      message = 'The server failed while it worked on this request. Its log has the details.';
      code = 'INTERNAL_SERVER_ERROR';
    }

    return {
      message,
      code,
      status,
      timestamp: new Date().toISOString(),
      details: details ?? undefined,
    };
  }

  if (error instanceof Error) {
    return {
      message: error.message,
      code: 'CLIENT_ERROR',
      status: 0,
      timestamp: new Date().toISOString(),
    };
  }

  return {
    message: typeof error === 'string' ? error : 'Something went wrong.',
    code: 'UNKNOWN_ERROR',
    status: 0,
    timestamp: new Date().toISOString(),
  };
}

const MAX_GET_RETRIES = 2;
const RETRY_DELAY_MS = 300;
/** Uploads and archive downloads carry files of up to 100 MB. */
const FILE_TRANSFER_TIMEOUT_MS = 10 * 60 * 1000;

/** Only reads are repeated: a lost reply to a write says nothing about whether it happened. */
function isRetryable(error: AxiosError): boolean {
  if (error.config?.method?.toLowerCase() !== 'get') return false;
  if (!error.response) return error.code === 'ERR_NETWORK';
  return [502, 503, 504].includes(error.response.status);
}

/** Rejects a reply whose shape differs from the schema, before the UI can misread it. */
function validated<S extends z.ZodType>(schema: S, response: AxiosResponse): z.output<S> {
  const result = schema.safeParse(response.data);
  if (result.success) return result.data;
  const issues = result.error.issues.slice(0, 3);
  const error: ApiErrorPayload = {
    message: `The backend sent an unexpected reply: ${issues
      .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
      .join('; ')}. The frontend and backend versions may differ.`,
    code: 'INVALID_RESPONSE',
    status: response.status,
    timestamp: new Date().toISOString(),
  };
  throw error;
}

// Response interceptor
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    // Detect HTML response payload from fallthrough routing
    const contentType = (response.headers?.['content-type'] as string) || '';
    const isHtmlHeader = contentType.toLowerCase().includes('text/html');
    const isStringHtml =
      typeof response.data === 'string' &&
      (response.data.includes('<!DOCTYPE') ||
        response.data.includes('<!doctype') ||
        response.data.includes('<html'));

    if (isHtmlHeader || isStringHtml) {
      const normalizedHtmlErr: ApiErrorPayload = {
        message:
          'API route returned an HTML document instead of expected JSON payload. Check backend API URL and proxy routing.',
        code: 'HTML_ROUTING_FALLTHROUGH',
        status: response.status,
        timestamp: new Date().toISOString(),
      };
      return Promise.reject(normalizedHtmlErr);
    }
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config as (AxiosRequestConfig & { retryCount?: number }) | undefined;
    const attempt = config?.retryCount ?? 0;
    if (config && attempt < MAX_GET_RETRIES && isRetryable(error)) {
      config.retryCount = attempt + 1;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * 2 ** attempt));
      return apiClient.request(config);
    }

    const normalized = normalizeApiError(error);
    const isDev =
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;
    if (isDev) {
      console.warn(
        `[AETHON API Error ${normalized.status || 'ERR'}]: ${normalized.message}`,
        normalized
      );
    }
    return Promise.reject(normalized);
  }
);

/**
 * ============================================================================
 * TYPED API METHODS FOR REAL BACKEND ENDPOINTS
 * ============================================================================
 */

/**
 * 1. Health Probe (GET /api/health or /health)
 */
export async function getHealth(): Promise<HealthStatus> {
  const response = await apiClient.get('/health');
  return validated(HealthStatusSchema, response);
}

/**
 * 2. Upload Observation (POST /api/observations)
 * Accepts multipart/form-data with "file" parameter.
 */
export async function uploadObservation(
  file: File,
  onProgress?: (percent: number) => void
): Promise<ObservationRecordResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post('/observations', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    timeout: FILE_TRANSFER_TIMEOUT_MS,
    onUploadProgress: (progressEvent) => {
      if (progressEvent.total && onProgress) {
        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percent);
      }
    },
  });
  return validated(ObservationRecordResponseSchema, response);
}

/**
 * 3. List Ingested Observations (GET /api/observations)
 */
export async function getObservations(params?: {
  limit?: number;
  offset?: number;
}): Promise<ObservationListResponse> {
  const response = await apiClient.get('/observations', { params });
  return validated(ObservationListResponseSchema, response);
}

/** Reads every page of a list. shortcut: stops at 2,000 records, filter on the server beyond that */
export async function fetchAllPages<T>(
  fetchPage: (page: { limit: number; offset: number }) => Promise<{ items: T[]; total: number }>
): Promise<T[]> {
  const limit = 100;
  const all: T[] = [];
  while (all.length < 2000) {
    const { items, total } = await fetchPage({ limit, offset: all.length });
    all.push(...items);
    if (items.length === 0 || all.length >= total) break;
  }
  return all;
}

/**
 * 4. Get Observation Details (GET /api/observations/{id})
 */
export async function getObservation(id: string): Promise<ObservationRecordResponse> {
  const response = await apiClient.get(`/observations/${encodeURIComponent(id)}`);
  return validated(ObservationRecordResponseSchema, response);
}

/** Deletes the stored file, its runs and its candidates. There is no undo. */
export async function deleteObservation(id: string): Promise<void> {
  await apiClient.delete(`/observations/${encodeURIComponent(id)}`);
}

/**
 * 5. Bounded Canonical Spectral Slice (GET /api/observations/{id}/slice)
 */
export async function getObservationSlice(
  observationId: string,
  params?: {
    time_start?: number;
    time_stop?: number;
    frequency_start?: number;
    frequency_stop?: number;
  }
): Promise<SpectralSliceResponse> {
  const response = await apiClient.get(`/observations/${encodeURIComponent(observationId)}/slice`, {
    params,
  });
  return validated(SpectralSliceResponseSchema, response);
}

/**
 * 8b. Analysis runs: whole-observation scans that continue in the background.
 */
export async function startRun(
  observationId: string,
  config: RunConfigRequest = {}
): Promise<AnalysisRun> {
  const response = await apiClient.post(`/observations/${encodeURIComponent(observationId)}/runs`, {
    config,
  });
  return validated(AnalysisRunSchema, response);
}

export async function getRun(observationId: string, runId: string): Promise<AnalysisRun> {
  const response = await apiClient.get(
    `/observations/${encodeURIComponent(observationId)}/runs/${encodeURIComponent(runId)}`
  );
  return validated(AnalysisRunSchema, response);
}

export async function getRuns(
  observationId: string,
  params?: { limit?: number; offset?: number }
): Promise<AnalysisRunListResponse> {
  const response = await apiClient.get(`/observations/${encodeURIComponent(observationId)}/runs`, {
    params,
  });
  return validated(AnalysisRunListResponseSchema, response);
}

/** Runs of all observations, newest first. */
export async function getAllRuns(params?: {
  limit?: number;
  offset?: number;
}): Promise<AnalysisRunListResponse> {
  const response = await apiClient.get('/runs', { params });
  return validated(AnalysisRunListResponseSchema, response);
}

export async function cancelRun(observationId: string, runId: string): Promise<AnalysisRun> {
  const response = await apiClient.post(
    `/observations/${encodeURIComponent(observationId)}/runs/${encodeURIComponent(runId)}/cancel`
  );
  return validated(AnalysisRunSchema, response);
}

/**
 * 9. List Candidates (GET /api/candidates)
 */
export async function getCandidates(params?: {
  observation_id?: string;
  status?: CandidateStatus;
  min_score?: number;
  max_score?: number;
  limit?: number;
  offset?: number;
}): Promise<CandidateListResponse> {
  const response = await apiClient.get('/candidates', { params });
  return validated(CandidateListResponseSchema, response);
}

/**
 * 10. Get Candidate Details (GET /api/candidates/{id})
 */
export async function getCandidate(candidateId: string): Promise<CandidateResponse> {
  const response = await apiClient.get(`/candidates/${encodeURIComponent(candidateId)}`);
  return validated(CandidateResponseSchema, response);
}

export async function getEarthMotion(candidateId: string): Promise<EarthMotion> {
  const response = await apiClient.get(
    `/candidates/${encodeURIComponent(candidateId)}/earth-motion`
  );
  return validated(EarthMotionSchema, response);
}

/** Reads the whole file, so it gets as long as a comparison of observations. */
export async function getLookAlikes(candidateId: string): Promise<LookAlikes> {
  const response = await apiClient.get(
    `/candidates/${encodeURIComponent(candidateId)}/look-alikes`,
    { timeout: 5 * 60 * 1000 }
  );
  return validated(LookAlikesSchema, response);
}

/** Looks for every candidate of the ON observations in all others and re-scores it. */
export async function compareCadence(onIds: string[], offIds: string[]): Promise<CadenceReport> {
  const response = await apiClient.post(
    '/cadences',
    { on_observation_ids: onIds, off_observation_ids: offIds },
    { timeout: 5 * 60 * 1000 }
  );
  return validated(CadenceReportSchema, response);
}

export async function getBlc1Walkthrough(): Promise<Blc1Walkthrough> {
  const response = await apiClient.get('/case-studies/blc1');
  return validated(Blc1WalkthroughSchema, response);
}

/**
 * 15. Download PDF Dossier Blob
 */
export async function downloadCandidatePdf(candidateId: string, version?: number): Promise<Blob> {
  const response = await apiClient.get(
    `/candidates/${encodeURIComponent(candidateId)}/dossier.pdf`,
    {
      params: version ? { version } : undefined,
      responseType: 'blob',
    }
  );
  return response.data as Blob;
}

/**
 * 16. Review Candidate Lifecycle Action (POST /api/candidates/{id}/review)
 */
export async function reviewCandidate(
  candidateId: string,
  payload: ReviewCandidateRequest
): Promise<ReviewCandidateResponse> {
  const response = await apiClient.post(
    `/candidates/${encodeURIComponent(candidateId)}/review`,
    payload
  );
  return validated(ReviewCandidateResponseSchema, response);
}

/**
 * 17. Public Datasets - Provider Status (GET /api/public-datasets/status)
 */
export async function getPublicDatasetStatus(): Promise<PublicDatasetStatusResponse> {
  const response = await apiClient.get('/public-datasets/status');
  return validated(PublicDatasetStatusResponseSchema, response);
}

/**
 * 18. Public Datasets - Available Targets (GET /api/public-datasets/targets)
 */
export async function getPublicDatasetTargets(): Promise<string[]> {
  const response = await apiClient.get('/public-datasets/targets');
  return validated(z.array(z.string()), response);
}

/**
 * 19. Public Datasets - Available Telescopes (GET /api/public-datasets/telescopes)
 */
export async function getPublicDatasetTelescopes(): Promise<string[]> {
  const response = await apiClient.get('/public-datasets/telescopes');
  return validated(z.array(z.string()), response);
}

/**
 * 20. Public Datasets - Available File Types (GET /api/public-datasets/file-types)
 */
export async function getPublicDatasetFileTypes(): Promise<string[]> {
  const response = await apiClient.get('/public-datasets/file-types');
  return validated(z.array(z.string()), response);
}

/**
 * 21. Public Datasets - Query Catalogue (GET /api/public-datasets)
 */
export async function queryPublicDatasets(params: {
  target?: string;
  telescope?: string;
  file_type?: string;
  limit?: number;
  offset?: number;
  max_size_mb?: number;
}): Promise<PublicDatasetQueryResponse> {
  const response = await apiClient.get('/public-datasets', {
    params,
  });
  return validated(PublicDatasetQueryResponseSchema, response);
}

/**
 * 22. Public Datasets - Safe Remote Import (POST /api/public-datasets/import)
 */
export async function importPublicDataset(
  payload: PublicDatasetImportRequest
): Promise<PublicDatasetImportResponse> {
  const response = await apiClient.post('/public-datasets/import', payload, {
    timeout: FILE_TRANSFER_TIMEOUT_MS,
  });
  return validated(PublicDatasetImportResponseSchema, response);
}

/**
 * 23. Public Datasets - Available Demo Presets (GET /api/public-datasets/demo-samples)
 */
export async function getDemoSamples(): Promise<DemoSampleInfo[]> {
  const response = await apiClient.get('/public-datasets/demo-samples');
  return validated(z.array(DemoSampleInfoSchema), response);
}

/**
 * 24. Public Datasets - Load Demo Sample Preset (POST /api/public-datasets/demo-samples/:sample_id/load)
 */
export async function loadDemoSample(sampleId: string): Promise<DemoLoadResponse> {
  const response = await apiClient.post(
    `/public-datasets/demo-samples/${encodeURIComponent(sampleId)}/load`,
    null,
    // A small server takes longer to generate a set of several files
    { timeout: FILE_TRANSFER_TIMEOUT_MS }
  );
  return validated(DemoLoadResponseSchema, response);
}

/**
 * Consolidated AETHON API client object
 */
export const api = {
  client: apiClient,
  getBaseUrl,
  isDemoMode,
  normalizeApiError,
  getHealth,
  getObservations,
  getObservation,
  getObservationSlice,
  uploadObservation,
  deleteObservation,
  startRun,
  getRun,
  getRuns,
  getAllRuns,
  cancelRun,
  getCandidates,
  getCandidate,
  getEarthMotion,
  getLookAlikes,
  downloadCandidatePdf,
  reviewCandidate,
  compareCadence,
  getBlc1Walkthrough,
  getPublicDatasetStatus,
  getPublicDatasetTargets,
  getPublicDatasetTelescopes,
  getPublicDatasetFileTypes,
  queryPublicDatasets,
  importPublicDataset,
  getDemoSamples,
  loadDemoSample,
};

export default api;
