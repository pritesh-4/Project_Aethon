import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  FoldVertical,
  LoaderCircle,
  Maximize,
  RefreshCw,
  SlidersHorizontal,
  UnfoldVertical,
  Volume2,
  VolumeX,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import { api } from '@/lib/api.ts';
import { observatoryAudio } from '@/lib/audio-synth.ts';
import { regionBox, viewAround, type Region } from '@/lib/candidates.ts';
import {
  flattenBand,
  intensityRange,
  profiles,
  RAMP,
  spectrogramImage,
  type CellView,
} from '@/lib/spectrogram.ts';
import { cn } from '@/lib/utils.ts';
import type { SpectralSliceResponse } from '@/types/schemas.ts';

export interface SpectrogramViewProps {
  observationId: string;
  /** The view opens around this region. Without one it shows the start of the observation. */
  region?: Region | null;
  driftRateHzPerSec?: number | null;
  /** Outline the region and draw the fitted drift over the data. */
  showMarks?: boolean;
  heightClass?: string;
}

interface Loaded {
  key: string;
  slice: SpectralSliceResponse | null;
  timeCount: number | null;
  channelCount: number | null;
  error: string | null;
}

interface SliceRange {
  time_start: number;
  time_stop: number;
  frequency_start: number;
  frequency_stop: number;
}

const WHOLE_START: Region = { time_start: 0, time_stop: 64, freq_start: 0, freq_stop: 256 };
const COLORS = {
  ground: '#0d141a',
  line: '#213240',
  text: '#a6b7c6',
  accent: '#7fb0dc',
  mark: '#e0b060',
};
const FONT = '12px "IBM Plex Mono", monospace';
const PAD = { left: 92, right: 16, top: 24, bottom: 28 };
/** Room for the spectrum on the right and the time series below, where the view is large enough. */
const SIDE = { width: 92, height: 64, gap: 8 };
const MIN_CELLS = 8;
const RAMP_CSS = `linear-gradient(to right, ${RAMP.map((c) => `rgb(${c.join(' ')})`).join(', ')})`;

const count = (n: number) => n.toLocaleString('en-US');
const short = (n: number) =>
  n.toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 });

function ToolButton({
  label,
  isPressed,
  children,
  ...props
}: {
  label: string;
  isPressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isPressed}
      title={label}
      className={cn(
        'inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-sm px-2 text-[13px] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4',
        isPressed
          ? 'bg-scientific text-white'
          : 'text-instrument-secondary hover:bg-instrument-elevated hover:text-instrument-ink'
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Numbers for one exact part of the file, half open as everywhere in the backend. */
function RangeForm({
  shown,
  onLoad,
}: {
  shown: SliceRange;
  onLoad: (range: SliceRange | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const fields = [
    ['frequency_start', 'First channel'],
    ['frequency_stop', 'Channel after the last'],
    ['time_start', 'First sample'],
    ['time_stop', 'Sample after the last'],
  ] as const;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const range = Object.fromEntries(
      fields.map(([name]) => [name, Number(data.get(name))])
    ) as unknown as SliceRange;
    if (range.time_stop <= range.time_start || range.frequency_stop <= range.frequency_start) {
      setError('Each range has to end after it starts.');
      return;
    }
    setError(null);
    onLoad(range);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-end gap-3 border-b border-instrument-border bg-instrument-surface px-3 py-2.5"
    >
      {fields.map(([name, label]) => (
        <label key={name} className="text-xs text-instrument-secondary">
          <span className="mb-1 block">{label}</span>
          <input
            type="number"
            name={name}
            min={0}
            step={1}
            required
            defaultValue={shown[name]}
            className="h-8 w-32 rounded-sm border border-instrument-border bg-instrument px-2 font-mono text-[13px] text-instrument-ink"
          />
        </label>
      ))}
      <button
        type="submit"
        className="h-8 rounded-sm bg-scientific px-3 text-[13px] font-medium text-white hover:bg-scientific-ink"
      >
        Load this range
      </button>
      <button
        type="button"
        onClick={() => onLoad(null)}
        className="h-8 rounded-sm px-2 text-[13px] text-instrument-secondary hover:text-instrument-ink"
      >
        Reset
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-instrument-mark">
          {error}
        </p>
      )}
    </form>
  );
}

/** Keeps a zoom inside the slice and at least a few cells wide. */
function clampView(view: CellView, times: number, channels: number): CellView {
  const fit = (start: number, size: number, total: number) => {
    const width = Math.min(total, Math.max(MIN_CELLS, Math.round(size)));
    return [Math.max(0, Math.min(total - width, Math.round(start))), width];
  };
  const [t0, viewTimes] = fit(view.t0, view.times, times);
  const [f0, viewChannels] = fit(view.f0, view.channels, channels);
  return { t0, f0, times: viewTimes, channels: viewChannels };
}

export function SpectrogramView({
  observationId,
  region = null,
  driftRateHzPerSec = null,
  showMarks = true,
  heightClass = 'h-[340px]',
}: SpectrogramViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<{ key: string; view: CellView } | null>(null);
  const [isFlat, setIsFlat] = useState(false);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const [isTall, setIsTall] = useState(false);
  const [isRangeOpen, setIsRangeOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState<{ subject: string; range: SliceRange } | null>(null);

  // A range that was typed in counts until another observation or region is shown
  const subject = JSON.stringify({ observationId, region });
  const request = JSON.stringify({
    observationId,
    region,
    range: chosen?.subject === subject ? chosen.range : null,
  });
  const key = `${request}${attempt}`;
  const isLoading = loaded?.key !== key;
  const slice = isLoading ? null : loaded.slice;

  useEffect(() => {
    let isCurrent = true;
    const asked = JSON.parse(request) as {
      observationId: string;
      region: Region | null;
      range: SliceRange | null;
    };
    const id = asked.observationId;
    const target = asked.region ?? WHOLE_START;
    const load = async () => {
      const { metadata } = await api.getObservation(id);
      const timeCount = metadata.time_sample_count ?? null;
      const channelCount = metadata.channel_count ?? null;
      const slice = await api.getObservationSlice(
        id,
        asked.range ??
          viewAround(target, timeCount ?? target.time_stop, channelCount ?? target.freq_stop)
      );
      return { slice, timeCount, channelCount };
    };
    load()
      .then((result) => isCurrent && setLoaded({ key, error: null, ...result }))
      .catch((error: unknown) => {
        if (!isCurrent) return;
        const { message } = api.normalizeApiError(error);
        setLoaded({ key, slice: null, timeCount: null, channelCount: null, error: message });
      });
    return () => {
      isCurrent = false;
    };
  }, [request, key]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: container.clientWidth, height: container.clientHeight })
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => observatoryAudio.mute(), []);
  useEffect(() => {
    if (isAudioActive) observatoryAudio.updateCarrierPresence(0.9, driftRateHzPerSec ?? 0);
  }, [isAudioActive, driftRateHzPerSec]);

  const values = useMemo(
    () => (slice ? (isFlat ? flattenBand(slice.values) : slice.values) : null),
    [slice, isFlat]
  );
  const image = useMemo(() => (values ? spectrogramImage(values) : null), [values]);
  const range = useMemo(() => (values ? intensityRange(values) : null), [values]);

  const totalTimes = slice?.values.length ?? 0;
  const totalChannels = slice?.values[0]?.length ?? 0;
  const view = useMemo<CellView>(
    () =>
      zoom?.key === key ? zoom.view : { t0: 0, f0: 0, times: totalTimes, channels: totalChannels },
    [zoom, key, totalTimes, totalChannels]
  );
  const isZoomed = view.times < totalTimes || view.channels < totalChannels;
  const means = useMemo(() => (values ? profiles(values, view) : null), [values, view]);

  const hasSides = size.height >= 320 && (size.width >= 560 || isTall);
  const plot = useMemo(
    () => ({
      width: Math.max(10, size.width - PAD.left - PAD.right - (hasSides ? SIDE.width : 0)),
      height: Math.max(10, size.height - PAD.top - PAD.bottom - (hasSides ? SIDE.height : 0)),
    }),
    [size, hasSides]
  );

  /** The cell under a point of the canvas, or null outside the plot. */
  const cellAt = (point: { x: number; y: number }) => {
    const across = (point.x - PAD.left) / plot.width;
    const up = 1 - (point.y - PAD.top) / plot.height;
    if (!slice || across < 0 || across >= 1 || up < 0 || up >= 1) return null;
    return {
      t: view.t0 + Math.floor(across * view.times),
      f: view.f0 + Math.floor(up * view.channels),
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx || size.width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    ctx.scale(dpr, dpr);
    ctx.fillStyle = COLORS.ground;
    ctx.fillRect(0, 0, size.width, size.height);
    const { width, height } = plot;
    const { t0, f0, times, channels } = view;

    if (slice && image) {
      // Smoothing only when cells are smaller than pixels, so that thin tracks do not drop out
      ctx.imageSmoothingEnabled = channels > height * dpr || times > width * dpr;
      const top = image.height - f0 - channels;
      ctx.drawImage(image, t0, top, times, channels, PAD.left, PAD.top, width, height);

      const { actual_range: loadedRange } = slice;
      const visible = {
        time_start: loadedRange.time_start + t0,
        time_stop: loadedRange.time_start + t0 + times,
        frequency_start: loadedRange.frequency_start + f0,
        frequency_stop: loadedRange.frequency_start + f0 + channels,
      };
      const box = region && showMarks ? regionBox(region, visible) : null;
      if (region && box) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(PAD.left, PAD.top, width, height);
        ctx.clip();
        // Gold on a dark edge stays visible on both dim and bright cells
        const strokeMark = (path: Path2D, dash: number[] = []) => {
          ctx.setLineDash(dash);
          ctx.strokeStyle = COLORS.ground;
          ctx.lineWidth = 4;
          ctx.stroke(path);
          ctx.strokeStyle = COLORS.mark;
          ctx.lineWidth = 1.5;
          ctx.stroke(path);
        };
        const x = PAD.left + box.left * width;
        const y = PAD.top + box.top * height;
        // Three pixels of air keep the outline off the signal
        const outline = new Path2D();
        outline.rect(x, y - 3, box.width * width, box.height * height + 6);
        strokeMark(outline);

        const freq = slice.frequency_coordinates_hz;
        const time = slice.time_coordinates_seconds;
        if (driftRateHzPerSec != null && freq && time && freq.length > 1 && time.length > 1) {
          const secondsPerSample = time[1] - time[0];
          const hzPerChannel = freq[1] - freq[0];
          const samples = region.time_stop - region.time_start;
          const halfRise =
            (((driftRateHzPerSec * secondsPerSample * samples) / hzPerChannel / channels) *
              height) /
            2;
          const midTime = (region.time_start + region.time_stop) / 2 - visible.time_start;
          const midChannel = (region.freq_start + region.freq_stop) / 2 - visible.frequency_start;
          const midX = PAD.left + (midTime / times) * width;
          const midY = PAD.top + (1 - midChannel / channels) * height;
          const halfWidth = ((samples / times) * width) / 2;
          const drift = new Path2D();
          drift.moveTo(midX - halfWidth, midY + halfRise);
          drift.lineTo(midX + halfWidth, midY - halfRise);
          strokeMark(drift, [8, 8]);
        }
        ctx.restore();
      }
    }

    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD.left, PAD.top, width, height);

    if (hasSides && means) {
      const side = { x: PAD.left + width + SIDE.gap, y: PAD.top + height + SIDE.gap };
      const sideWidth = SIDE.width - SIDE.gap;
      const sideHeight = SIDE.height - SIDE.gap;
      ctx.strokeRect(side.x, PAD.top, sideWidth, height);
      ctx.strokeRect(PAD.left, side.y, width, sideHeight);
      const trace = (means: (number | null)[], at: (index: number, level: number) => number[]) => {
        const known = means.filter((value): value is number => value != null);
        if (known.length === 0) return;
        const low = known.reduce((a, b) => Math.min(a, b));
        const span = known.reduce((a, b) => Math.max(a, b)) - low || 1;
        ctx.beginPath();
        let isGap = true;
        means.forEach((value, index) => {
          if (value == null) {
            isGap = true;
            return;
          }
          const [x, y] = at(index, (value - low) / span);
          if (isGap) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          isGap = false;
        });
        ctx.strokeStyle = COLORS.accent;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      };
      trace(means.spectrum, (index, level) => [
        side.x + 4 + level * (sideWidth - 8),
        PAD.top + (1 - (index + 0.5) / channels) * height,
      ]);
      trace(means.series, (index, level) => [
        PAD.left + ((index + 0.5) / times) * width,
        side.y + sideHeight - 4 - level * (sideHeight - 8),
      ]);
    }

    if (!slice) return;
    ctx.fillStyle = COLORS.text;
    ctx.font = FONT;
    const freq = slice.frequency_coordinates_hz;
    const spanMHz = freq ? (freq[f0 + channels - 1] - freq[f0]) / 1e6 : 1;
    const digits = Math.min(6, Math.max(3, 2 - Math.floor(Math.log10(spanMHz || 1))));
    ctx.textAlign = 'right';
    ctx.fillText(freq ? 'MHz' : 'Channel', PAD.left - 8, 14);
    const rows = height > 240 ? 4 : 2;
    for (let row = 0; row <= rows; row++) {
      const share = row / rows;
      const channel = f0 + Math.round((1 - share) * (channels - 1));
      const label = freq
        ? (freq[channel] / 1e6).toFixed(digits)
        : String(slice.actual_range.frequency_start + channel);
      ctx.fillText(label, PAD.left - 8, PAD.top + share * height + (row === 0 ? 9 : 4));
    }
    const time = slice.time_coordinates_seconds;
    const columns = width > 420 ? 4 : 2;
    for (let column = 0; column <= columns; column++) {
      const share = column / columns;
      const sample = t0 + Math.round(share * (times - 1));
      const label = time
        ? `${short(time[sample])} s`
        : `sample ${slice.actual_range.time_start + sample}`;
      ctx.textAlign = share === 0 ? 'left' : share === 1 ? 'right' : 'center';
      ctx.fillText(label, PAD.left + share * width, size.height - 9);
    }
  }, [slice, image, means, view, region, showMarks, driftRateHzPerSec, size, plot, hasSides]);

  const pointOf = (event: PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    // A finger scrolls the page; the buttons zoom there
    const point = pointOf(event);
    if (event.pointerType === 'touch' || event.button !== 0 || !cellAt(point)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart(point);
  };

  const inPlot = (point: { x: number; y: number }) => ({
    x: Math.max(PAD.left, Math.min(PAD.left + plot.width - 0.01, point.x)),
    y: Math.max(PAD.top + 0.01, Math.min(PAD.top + plot.height, point.y)),
  });

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart) return;
    setDragStart(null);
    const end = inPlot(pointOf(event));
    if (Math.abs(end.x - dragStart.x) < 6 || Math.abs(end.y - dragStart.y) < 6) return;
    const [a, b] = [cellAt(dragStart), cellAt(end)];
    if (!a || !b) return;
    zoomTo({
      t0: Math.min(a.t, b.t),
      f0: Math.min(a.f, b.f),
      times: Math.abs(a.t - b.t) + 1,
      channels: Math.abs(a.f - b.f) + 1,
    });
  };

  const zoomTo = (next: CellView) => {
    setPointer(null);
    setZoom({ key, view: clampView(next, totalTimes, totalChannels) });
  };

  const zoomBy = (factor: number) => {
    const times = view.times * factor;
    const channels = view.channels * factor;
    zoomTo({
      t0: view.t0 + (view.times - times) / 2,
      f0: view.f0 + (view.channels - channels) / 2,
      times,
      channels,
    });
  };

  const cell = pointer && !dragStart ? cellAt(pointer) : null;
  const power = cell && slice ? slice.values[cell.t]?.[cell.f] : null;
  const unit = slice?.sample_value_unit ?? 'counts';
  const readout =
    cell && slice
      ? [
          slice.frequency_coordinates_hz
            ? `${(slice.frequency_coordinates_hz[cell.f] / 1e6).toFixed(6)} MHz`
            : `Channel ${slice.actual_range.frequency_start + cell.f}`,
          slice.time_coordinates_seconds
            ? `${slice.time_coordinates_seconds[cell.t].toFixed(2)} s`
            : `Sample ${slice.actual_range.time_start + cell.t}`,
          power != null
            ? `${power.toLocaleString('en-US', { maximumSignificantDigits: 6 })} ${unit}`
            : 'Missing sample',
        ]
      : null;
  const selection = dragStart && pointer ? inPlot(pointer) : null;

  const shown = slice?.actual_range;
  const caption = shown
    ? `Channels ${count(shown.frequency_start + view.f0)} to ${count(shown.frequency_start + view.f0 + view.channels)}${
        loaded?.channelCount ? ` of ${count(loaded.channelCount)}` : ''
      }, samples ${count(shown.time_start + view.t0)} to ${count(shown.time_start + view.t0 + view.times)}${
        loaded?.timeCount ? ` of ${count(loaded.timeCount)}` : ''
      }`
    : 'Spectrogram';

  return (
    <div className="@container self-start overflow-hidden rounded-md bg-instrument text-instrument-ink">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-instrument-border px-3 py-1.5">
        <span className="text-[13px] text-instrument-secondary">{caption}</span>
        <div className="flex flex-wrap items-center @md:gap-1">
          <ToolButton
            label="Flatten the band slope"
            isPressed={isFlat}
            disabled={!slice}
            onClick={() => setIsFlat(!isFlat)}
          >
            <Waves />
            <span className="hidden @md:inline">Flatten</span>
          </ToolButton>
          <ToolButton
            label="Generated tone that follows the drift rate; not the recorded signal"
            isPressed={isAudioActive}
            disabled={!slice}
            onClick={() => setIsAudioActive(observatoryAudio.toggle())}
          >
            {isAudioActive ? <Volume2 /> : <VolumeX />}
            <span className="hidden @md:inline">Sonify</span>
          </ToolButton>
          <ToolButton
            label="Choose an exact range"
            isPressed={isRangeOpen}
            disabled={!loaded}
            onClick={() => setIsRangeOpen(!isRangeOpen)}
          >
            <SlidersHorizontal />
          </ToolButton>
          <ToolButton label="Zoom in" disabled={!slice} onClick={() => zoomBy(0.5)}>
            <ZoomIn />
          </ToolButton>
          <ToolButton label="Zoom out" disabled={!isZoomed} onClick={() => zoomBy(2)}>
            <ZoomOut />
          </ToolButton>
          <ToolButton
            label="Show all loaded data"
            disabled={!isZoomed}
            onClick={() => setZoom(null)}
          >
            <Maximize />
          </ToolButton>
          <ToolButton
            label={isTall ? 'Normal height' : 'Taller view'}
            isPressed={isTall}
            onClick={() => setIsTall(!isTall)}
          >
            {isTall ? <FoldVertical /> : <UnfoldVertical />}
          </ToolButton>
        </div>
      </div>
      {isRangeOpen && (
        <RangeForm
          key={key + String(shown != null)}
          shown={shown ?? { time_start: 0, time_stop: 64, frequency_start: 0, frequency_stop: 256 }}
          onLoad={(range) => setChosen(range && { subject, range })}
        />
      )}

      <div
        ref={containerRef}
        className={cn('relative w-full select-none', isTall ? 'h-[80dvh]' : heightClass)}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Spectrogram. ${caption}.${region && showMarks ? ' The detected region is outlined.' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={(event) => setPointer(pointOf(event))}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => setDragStart(null)}
          onPointerLeave={() => setPointer(null)}
          className="absolute inset-0 h-full w-full cursor-crosshair"
        />
        {selection && dragStart && (
          <div
            aria-hidden
            className="pointer-events-none absolute border border-instrument-accent bg-instrument-accent/15"
            style={{
              left: Math.min(selection.x, dragStart.x),
              top: Math.min(selection.y, dragStart.y),
              width: Math.abs(selection.x - dragStart.x),
              height: Math.abs(selection.y - dragStart.y),
            }}
          />
        )}
        {readout && pointer && (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute w-px bg-instrument-ink/40"
              style={{
                left: pointer.x,
                top: PAD.top,
                height: plot.height + (hasSides ? SIDE.height : 0),
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute h-px bg-instrument-ink/40"
              style={{
                top: pointer.y,
                left: PAD.left,
                width: plot.width + (hasSides ? SIDE.width : 0),
              }}
            />
            <div
              className="pointer-events-none absolute z-10 rounded-sm border border-instrument-border bg-instrument-surface px-2 py-1 font-mono text-xs whitespace-nowrap"
              style={{
                top: pointer.y + (pointer.y > size.height / 2 ? -72 : 12),
                ...(pointer.x > size.width / 2
                  ? { right: size.width - pointer.x + 12 }
                  : { left: pointer.x + 12 }),
              }}
            >
              {readout.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          </>
        )}
        {isLoading && (
          <div
            role="status"
            className="absolute inset-0 flex items-center justify-center gap-2 text-instrument-secondary"
          >
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            Loading samples
          </div>
        )}
        {!isLoading && !image && (
          <div className="absolute inset-0 m-auto flex max-w-sm flex-col items-center justify-center gap-2 px-6 text-center text-instrument-secondary">
            <p>{loaded.error ?? 'This part of the observation has no valid samples.'}</p>
            {loaded.error && (
              <ToolButton label="Try again" onClick={() => setAttempt(attempt + 1)}>
                <RefreshCw />
                Try again
              </ToolButton>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-instrument-border px-3 py-2 text-xs text-instrument-secondary">
        <div className="flex items-center gap-2 font-mono">
          <span>{range ? short(range.low) : 'low'}</span>
          <span
            aria-hidden
            className="h-2 w-28 rounded-[2px] border border-instrument-border"
            style={{ background: RAMP_CSS }}
          />
          <span>{range ? short(range.high) : 'high'}</span>
          <span className="font-sans">{isFlat ? `${unit} above the band level` : unit}</span>
        </div>
        {hasSides && (
          <span>
            Mean spectrum on the right, mean power over time below.
            <span className="hidden sm:inline"> Drag to zoom.</span>
          </span>
        )}
      </div>
    </div>
  );
}
