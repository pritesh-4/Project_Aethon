import type { LucideIcon } from 'lucide-react';
import {
  Radar,
  Search,
  Crosshair,
  BarChart2,
  Archive,
  Cpu,
  Info,
  SatelliteDish,
  BookOpen,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
}

export const MAIN_NAV: NavItem[] = [
  { id: 'observatory', label: 'Observe', path: '/observatory', icon: Radar },
  { id: 'discovery', label: 'Discover', path: '/discover', icon: Search },
  { id: 'candidates', label: 'Candidates', path: '/candidates', icon: Crosshair },
  { id: 'analysis', label: 'Analysis', path: '/analysis', icon: BarChart2 },
  { id: 'cadence', label: 'ON/OFF test', path: '/cadence', icon: SatelliteDish },
  { id: 'archive', label: 'Archive', path: '/archive', icon: Archive },
];

export const SECONDARY_NAV: NavItem[] = [
  { id: 'model', label: 'Method', path: '/model', icon: Cpu },
  { id: 'blc1', label: 'Case: blc1', path: '/blc1', icon: BookOpen },
  { id: 'about', label: 'About', path: '/about', icon: Info },
];

export const PRIMARY_NAV = MAIN_NAV;
