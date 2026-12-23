import { useCallback, useState, type ReactNode } from 'react';

/** The rendered width of a chart, so that its text keeps its size at any width. */
export function useWidth() {
  const [width, setWidth] = useState(0);
  // A callback, because a chart without data has no element yet
  const ref = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

/** Mark events that show a tip by pointer and by keyboard alike. */
export const tipHandlers = (tip: Tip, setTip: (tip: Tip | null) => void) => ({
  onPointerEnter: () => setTip(tip),
  onPointerLeave: () => setTip(null),
  onFocus: () => setTip(tip),
  onBlur: () => setTip(null),
});
