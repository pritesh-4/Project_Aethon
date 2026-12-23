import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Archive,
  AudioWaveform,
  BookOpen,
  Compass,
  Info,
  LayoutDashboard,
  ListChecks,
  SatelliteDish,
  Sigma,
} from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  /** Shown in the search, which also finds the page by these words. */
  description: string;
}

/** In the order of the work: find a file, look at it, judge what it holds. */
export const MAIN_NAV: NavItem[] = [
  {
    label: 'Overview',
    path: '/overview',
    icon: LayoutDashboard,
    description: 'Sky map, frequency coverage and recent runs',
  },
  {
    label: 'Discover',
    path: '/discover',
    icon: Compass,
    description: 'Get a file and search it for signals',
  },
  {
    label: 'Observe',
    path: '/observatory',
    icon: AudioWaveform,
    description: 'Inspect one stored observation',
  },
  {
    label: 'Candidates',
    path: '/candidates',
    icon: ListChecks,
    description: 'Rank, compare and review detections',
  },
  {
    label: 'Analysis',
    path: '/analysis',
    icon: Activity,
    description: 'The evidence behind one candidate',
  },
  {
    label: 'ON/OFF test',
    path: '/cadence',
    icon: SatelliteDish,
    description: 'Compare pointings on and off the target',
  },
  {
    label: 'Archive',
    path: '/archive',
    icon: Archive,
    description: 'Every stored observation',
  },
];

export const REFERENCE_NAV: NavItem[] = [
  { label: 'Method', path: '/model', icon: Sigma, description: 'Detectors, scoring, benchmarks' },
  { label: 'Case: blc1', path: '/blc1', icon: BookOpen, description: 'A simulated walkthrough' },
  { label: 'About', path: '/about', icon: Info, description: 'Research dossier and references' },
];
