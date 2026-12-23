export type ImplementationCategory = 'implemented' | 'prototype' | 'target' | 'future';

export interface ImplementationItem {
  component: string;
  category: ImplementationCategory;
  categoryLabel: string;
  scope: string;
  evidence: string;
  notes: string;
}

export interface ArchitectureStage {
  id: string;
  name: string;
  layer: 'Observational' | 'Signal Processing' | 'Machine Learning' | 'Scientific Interface';
  input: string;
  operation: string;
  output: string;
  purpose: string;
  status: string;
}

export interface CandidateLifecycleStage {
  title: string;
  description: string;
  criteria: string;
  outcome: string;
}

export interface DataFormatSpec {
  extension: string;
  name: string;
  role: string;
  status: 'Supported' | 'Export only';
  strengths: string;
  caveat: string;
}

export interface EvaluationBaseline {
  name: string;
  type: string;
  mechanism: string;
  /** Of 17 injected signals. */
  found: number;
  /** Of 10 noise-only files; null when the source does not say. */
  falseFiles: number | null;
}

export interface ReferenceItem {
  id: number;
  authors: string;
  year: number;
  title: string;
  venue: string;
  doiOrUrl?: string;
  relevance: string;
}
