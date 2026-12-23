import type { PublicDatasetItem, RunConfigRequest } from '../../types/schemas.ts';

export type SearchSensitivity = 'standard' | 'high';

export interface SearchConfig {
  sensitivity: SearchSensitivity;
  rejectTerrestrialRfi: boolean;
}

/** Translates the search settings into the server's run configuration. */
export function toRunConfig(search: SearchConfig): RunConfigRequest {
  return {
    apply_rfi_rules: search.rejectTerrestrialRfi,
    // About one noise track in ten searched blocks, instead of one in a thousand
    ...(search.sensitivity === 'high' && {
      detection: { drift_integration: { min_snr: 5, false_alarms_per_search: 0.1 } },
    }),
  };
}

export const canImport = (item: PublicDatasetItem) =>
  item.is_compatible && item.is_within_size_limit;
