import type { CadenceHit, CadencePointing, CadenceResult } from '../types/schemas.ts';

type Verdict = CadenceResult['disposition_recommendation'];

export const VERDICT_LABELS: Record<Verdict, string> = {
  ON_TARGET_ONLY: 'Only on target',
  LIKELY_RFI: 'Also off target',
  INCONCLUSIVE: 'Inconclusive',
};

export type HitState = 'seen' | 'absent' | 'not_counted';

/** An absence counts only where the signal would have been strong enough to show. */
export function hitState(hit: CadenceHit): HitState {
  if (hit.is_detected) return 'seen';
  return hit.unusable_reason ? 'not_counted' : 'absent';
}

export function describeHit(hit: CadenceHit): string {
  if (hit.is_detected) return `Seen${hit.snr != null ? ` at ${hit.snr.toFixed(1)} σ` : ''}`;
  if (hit.unusable_reason) return `Not counted. ${hit.unusable_reason}`;
  return hit.expected_snr != null
    ? `Not seen (expected ${hit.expected_snr.toFixed(1)} σ)`
    : 'Not seen';
}

/** One line per pointing, in time order, for display next to a label. */
export function pointingRows(pointings: CadencePointing[], hits: CadenceHit[]): [string, string][] {
  const byId = new Map(hits.map((hit) => [hit.observation_id, hit]));
  return pointings.flatMap((pointing, index) => {
    const hit = byId.get(pointing.observation_id);
    const label = `${index + 1}. ${pointing.pointing_type} ${pointing.source_name}`;
    return hit ? [[label, describeHit(hit)] as [string, string]] : [];
  });
}

export type Role = 'ON' | 'OFF';

/** The roles as two comma-separated lists of observation ids, sorted so that equal roles match. */
export function rolesToUrl(roles: Record<string, Role>): { on: string; off: string } {
  const ids = (role: Role) =>
    Object.keys(roles)
      .filter((id) => roles[id] === role)
      .sort()
      .join(',');
  return { on: ids('ON'), off: ids('OFF') };
}

export function rolesFromUrl(on: string, off: string): Record<string, Role> {
  const entries = (list: string, role: Role) =>
    list
      .split(',')
      .filter(Boolean)
      .map((id) => [id, role] as const);
  return Object.fromEntries([...entries(on, 'ON'), ...entries(off, 'OFF')]);
}

/** Why the chosen group cannot be compared yet, or null if it can. */
export function groupProblem(
  roles: Record<string, Role>,
  observations: { id: string; last_analyzed_at?: string | null }[]
): string | null {
  const on = observations.filter((o) => roles[o.id] === 'ON');
  const off = observations.filter((o) => roles[o.id] === 'OFF');
  if (on.length === 0 || off.length === 0) return 'Mark at least one ON and one OFF observation.';
  if (on.length > 12 || off.length > 12) return 'Use at most 12 observations of each kind.';
  const waiting = on.filter((o) => !o.last_analyzed_at).length;
  if (waiting > 0) {
    return `${waiting} ON ${waiting === 1 ? 'observation has' : 'observations have'} not been analysed yet.`;
  }
  return null;
}
