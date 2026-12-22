import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';

import { api } from '@/lib/api.ts';
import { observatoryAudio } from '@/lib/audio-synth.ts';
import { regionBox, viewAround, type Region } from '@/lib/candidates.ts';
import { spectrogramImage } from '@/lib/spectrogram.ts';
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

const PAD = { left: 74, right: 16, top: 14, bottom: 30 };
const WHOLE_START: Region = { time_start: 0, time_stop: 64, freq_start: 0, freq_stop: 256 };

const buttonClass = (isOn: boolean) =>
  `inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[11px] min-h-[28px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
    isOn
      ? 'border-[#376A9B] bg-[#376A9B]/15 text-[#7FB0DC]'
      : 'border-[#213240] bg-[#182632] text-[#A6B7C6] hover:text-[#E3EBF2]'
  }`;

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
  const [isZoomed, setIsZoomed] = useState(false);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const key = `${observationId}:${JSON.stringify(region)}`;
  const isLoading = loaded?.key !== key;
  const slice = isLoading ? null : loaded.slice;

  useEffect(() => {
    let isCurrent = true;
    const [id, regionJson] = [observationId, key.slice(observationId.length + 1)];
    const target = (JSON.parse(regionJson) as Region | null) ?? WHOLE_START;
    const load = async () => {
      const { metadata } = await api.getObservation(id);
      const timeCount = metadata.time_sample_count ?? null;
      const channelCount = metadata.channel_count ?? null;
      const slice = await api.getObservationSlice(
        id,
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
  }, [observationId, key]);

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

  const image = useMemo(() => (slice ? spectrogramImage(slice.values) : null), [slice]);

  /** The visible cells, counted from the start of the slice. */
  const view = useMemo(() => {
    const times = slice?.values.length ?? 0;
    const channels = slice?.values[0]?.length ?? 0;
    const cut = (count: number) => (isZoomed && count >= 4 ? Math.floor(count / 4) : 0);
    return {
      t0: cut(times),
      f0: cut(channels),
      times: times - 2 * cut(times),
      channels: channels - 2 * cut(channels),
    };
  }, [slice, isZoomed]);

  const plot = useMemo(
    () => ({
      width: Math.max(10, size.width - PAD.left - PAD.right),
      height: Math.max(10, size.height - PAD.top - PAD.bottom),
    }),
    [size]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx || size.width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#0D141A';
    ctx.fillRect(0, 0, size.width, size.height);
    const { width, height } = plot;

    if (slice && image) {
      const { t0, f0, times, channels } = view;
      // Smoothing only when cells are smaller than pixels, so that thin tracks do not drop out
      ctx.imageSmoothingEnabled = channels > height * dpr || times > width * dpr;
      ctx.drawImage(
        image,
        t0,
        image.height - f0 - channels,
        times,
        channels,
        PAD.left,
        PAD.top,
        width,
        height
      );

      const { actual_range: range } = slice;
      const visible = {
        time_start: range.time_start + t0,
        time_stop: range.time_start + t0 + times,
        frequency_start: range.frequency_start + f0,
        frequency_stop: range.frequency_start + f0 + channels,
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
          ctx.strokeStyle = '#0C1318';
          ctx.lineWidth = 4;
          ctx.stroke(path);
          ctx.strokeStyle = '#E0B060';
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

    ctx.strokeStyle = '#213240';
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD.left, PAD.top, width, height);

    if (!slice) return;
    ctx.fillStyle = '#8BA0B2';
    ctx.font = '10px "IBM Plex Mono", monospace';
    const { t0, f0, times, channels } = view;
    const freq = slice.frequency_coordinates_hz;
    ctx.textAlign = 'right';
    for (const share of [0, 0.5, 1]) {
      const channel = f0 + Math.round((1 - share) * (channels - 1));
      const label = freq
        ? (freq[channel] / 1e6).toFixed(4)
        : `ch ${slice.actual_range.frequency_start + channel}`;
      ctx.fillText(label, PAD.left - 6, PAD.top + share * height + (share === 0 ? 8 : 3));
    }
    const time = slice.time_coordinates_seconds;
    for (const share of [0, 0.5, 1]) {
      const sample = t0 + Math.round(share * (times - 1));
      const label = time
        ? `${Number(time[sample].toPrecision(4))} s`
        : `sample ${slice.actual_range.time_start + sample}`;
      ctx.textAlign = share === 0 ? 'left' : share === 1 ? 'right' : 'center';
      ctx.fillText(label, PAD.left + share * width, PAD.top + height + 16);
    }
  }, [slice, image, view, region, showMarks, driftRateHzPerSec, size, plot]);

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const across = (x - PAD.left) / plot.width;
    const up = 1 - (y - PAD.top) / plot.height;
    if (!slice || across < 0 || across >= 1 || up < 0 || up >= 1) {
      setHover(null);
      return;
    }
    const t = view.t0 + Math.floor(across * view.times);
    const f = view.f0 + Math.floor(up * view.channels);
    const freq = slice.frequency_coordinates_hz?.[f];
    const time = slice.time_coordinates_seconds?.[t];
    const power = slice.values[t]?.[f];
    setHover({
      x,
      y,
      text: [
        freq != null ? `${(freq / 1e6).toFixed(6)} MHz` : `channel ${f}`,
        time != null ? `${time.toFixed(2)} s` : `sample ${t}`,
        power != null
          ? `${Number(power.toPrecision(5))} ${slice.sample_value_unit ?? 'counts'}`
          : 'missing sample',
      ].join(' · '),
    });
  };

  const range = slice?.actual_range;
  const count = (n: number) => n.toLocaleString('en-US');
  const caption = range
    ? `Channels ${count(range.frequency_start)}–${count(range.frequency_stop)}${
        loaded?.channelCount ? ` of ${count(loaded.channelCount)}` : ''
      }, samples ${count(range.time_start)}–${count(range.time_stop)}${
        loaded?.timeCount ? ` of ${count(loaded.timeCount)}` : ''
      }`
    : 'Spectrogram';

  return (
    <div className="rounded-[2px] border border-[#213240] bg-[#0D141A] overflow-hidden select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#213240] bg-[#131E27] px-3 py-1.5">
        <span className="text-[11px] font-mono text-[#A6B7C6]">{caption}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={isAudioActive}
            disabled={!slice}
            title="Generated tone and noise that follow the drift rate; not the recorded signal"
            onClick={() => setIsAudioActive(observatoryAudio.toggle())}
            className={buttonClass(isAudioActive)}
          >
            {isAudioActive ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            Sonification
          </button>
          <button
            type="button"
            aria-pressed={isZoomed}
            disabled={!slice}
            onClick={() => setIsZoomed((zoomed) => !zoomed)}
            className={buttonClass(isZoomed)}
          >
            {isZoomed ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            {isZoomed ? '2x' : '1x'}
          </button>
        </div>
      </div>

      <div ref={containerRef} className={`relative w-full ${heightClass}`}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Spectrogram. ${caption}.${region && showMarks ? ' The detected region is outlined.' : ''}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
          className="absolute inset-0 h-full w-full cursor-crosshair"
        />
        {hover && (
          <div
            className="pointer-events-none absolute z-20 -translate-y-9 whitespace-nowrap rounded-[2px] border border-[#213240] bg-[#131E27] px-2.5 py-1 font-mono text-[10px] text-[#E3EBF2]"
            style={
              hover.x > size.width / 2
                ? { right: size.width - hover.x, top: hover.y }
                : { left: hover.x, top: hover.y }
            }
          >
            {hover.text}
          </div>
        )}
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs font-mono text-[#7FB0DC]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading samples
          </div>
        )}
        {!isLoading && !image && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
            <AlertCircle className="h-4 w-4 text-[#E0B060]" />
            <p className="max-w-sm text-xs text-[#A6B7C6] leading-relaxed">
              {loaded.error ?? 'This part of the observation has no valid samples.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
