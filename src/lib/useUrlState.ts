import { useState } from 'react';
import { useSearchParams } from 'react-router';

/**
 * View state in the address, so that a link shows the same view. A value equal to its default
 * leaves the address.
 */
export function useUrlState<K extends string>(defaults: Record<K, string>) {
  const [params, setParams] = useSearchParams();
  // The router changes the address a moment later; until then a controlled field needs the new value
  const [draft, setDraft] = useState<{ from: string; change: Partial<Record<K, string>> } | null>(
    null
  );
  const address = params.toString();
  const pending = draft?.from === address ? draft.change : null;
  if (draft && !pending) setDraft(null);

  const state = { ...defaults };
  for (const key of Object.keys(defaults) as K[]) {
    state[key] = pending?.[key] ?? params.get(key) ?? defaults[key];
  }

  const setState = (change: Partial<Record<K, string>>) => {
    const all = { ...pending, ...change };
    setDraft({ from: address, change: all });
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(all) as [K, string][]) {
          if (value === defaults[key]) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, preventScrollReset: true }
    );
  };
  return [state, setState] as const;
}

/** A sort is written as the column, with a leading minus when it descends. */
export const parseSort = (value: string) => ({
  key: value.replace(/^-/, ''),
  isDescending: value.startsWith('-'),
});
export const writeSort = (sort: { key: string; isDescending: boolean }) =>
  `${sort.isDescending ? '-' : ''}${sort.key}`;
