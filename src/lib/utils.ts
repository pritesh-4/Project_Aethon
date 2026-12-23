import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges class names with Tailwind CSS deduplication and conflict resolution.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Measured values and IDs are set in the mono face, words in the text face. */
export const isMeasured = (value: unknown): boolean =>
  typeof value !== 'string' || /[\d_]/.test(value);
