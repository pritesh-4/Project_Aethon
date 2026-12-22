export type SearchSensitivity = 'standard' | 'high';

export interface DiscoveryObservationMeta {
  id: string;
  name: string;
  format: 'FITS' | 'FIL' | 'SYNTHETIC' | string;
  samplesCount: number | null;
  timeSampleCount?: number | null;
  channelCount?: number | null;
  durationString: string | null;
  bandwidthMHz: number | null;
  frequencyMHz: number | null;
  telescope: string | null;
  fileSizeBytes: number;
  coordinates: {
    ra: string | null;
    dec: string | null;
  };
  provenanceSource?: string | null;
  isSynthetic?: boolean;
}

export interface SearchConfig {
  sensitivity: SearchSensitivity;
  rejectTerrestrialRfi: boolean;
}
