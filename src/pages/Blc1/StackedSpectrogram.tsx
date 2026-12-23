import { useMemo, useState } from 'react';

import { spectrogramImage } from '@/lib/spectrogram.ts';
import type { SimulatedCadence } from '@/types/schemas.ts';

/** All pointings side by side, time to the right and frequency up. */
export function StackedSpectrogram({
  cadence,
  label,
}: {
  cadence: SimulatedCadence;
  label: string;
}) {
  const { blocks, values, offsets_hz: offsets } = cadence;
  const image = useMemo(() => spectrogramImage(values)?.toDataURL(), [values]);
  const [readout, setReadout] = useState<string | null>(null);

  const handleMove = (event: React.MouseEvent<HTMLImageElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const row = Math.floor(((event.clientX - box.left) / box.width) * values.length);
    const column = Math.floor((1 - (event.clientY - box.top) / box.height) * offsets.length);
    const power = values[row]?.[column];
    const block = blocks.find((b) => row >= b.row_start && row < b.row_stop);
    if (power == null || !block) return;
    setReadout(
      `${block.pointing.pointing_type} ${block.pointing.source_name}, ${offsets[column].toFixed(0)} Hz, power ${power.toFixed(2)}`
    );
  };

  return (
    <figure className="overflow-hidden rounded-md bg-instrument">
      <div
        className="flex border-b border-instrument-border bg-instrument-surface"
        aria-hidden="true"
      >
        {blocks.map((block) => (
          <div
            key={block.pointing.observation_id}
            style={{ flexGrow: block.row_stop - block.row_start, flexBasis: 0 }}
            className="min-w-0 overflow-hidden border-r border-instrument-border py-1 text-center font-mono text-xs text-instrument-secondary last:border-r-0"
          >
            <span
              className={block.pointing.pointing_type === 'OFF' ? 'hidden sm:inline' : undefined}
            >
              {block.pointing.pointing_type}
            </span>
          </div>
        ))}
      </div>
      <img
        src={image}
        alt={label}
        onMouseMove={handleMove}
        onMouseLeave={() => setReadout(null)}
        className="block h-56 sm:h-72 w-full cursor-crosshair [image-rendering:pixelated]"
      />
      <figcaption className="flex justify-between gap-3 border-t border-instrument-border bg-instrument-surface px-3 py-2 text-instrument-secondary!">
        <span>
          {readout ??
            `Time runs to the right. ${offsets[0].toFixed(0)} to ${offsets[offsets.length - 1].toFixed(0)} Hz from the first detection`}
        </span>
        <span className="shrink-0 text-instrument-mark">Simulated</span>
      </figcaption>
    </figure>
  );
}
