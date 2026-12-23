import { useEffect, useRef } from 'react';

/** Keys typed into a field or a dialog are never shortcuts. */
export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest('input, textarea, select, dialog') != null;

/** While a row is selected, the up and down arrows move the selection. */
export function useListKeys(
  ids: string[],
  selectedId: string | null,
  onSelect: (id: string) => void
) {
  const moveRef = useRef<(step: number) => boolean>(() => false);
  useEffect(() => {
    moveRef.current = (step) => {
      const index = selectedId == null ? -1 : ids.indexOf(selectedId);
      const next = index < 0 ? undefined : ids[index + step];
      if (!next) return index >= 0;
      onSelect(next);
      const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(next)}"]`);
      row?.scrollIntoView({ block: 'nearest' });
      if (document.activeElement?.hasAttribute('data-row')) row?.focus({ preventScroll: true });
      return true;
    };
  });
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step || event.defaultPrevented || isTyping(event.target)) return;
      if (moveRef.current(step)) event.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
