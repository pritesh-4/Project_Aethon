import { ss } from './timeline.ts';

/** Quiet sea sound made from filtered noise. Off until the visitor turns it on. */
function build() {
  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    low = 0.985 * low + 0.015 * (Math.random() * 2 - 1);
    samples[i] = low * 6;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 500;
  const swell = ctx.createGain();
  swell.gain.value = 0;
  const master = ctx.createGain();
  master.gain.value = 0;
  noise.connect(filter).connect(swell).connect(master).connect(ctx.destination);
  noise.start();
  return { ctx, filter, swell, master };
}

export function createAudio() {
  let nodes: ReturnType<typeof build> | null = null;
  let on = false;
  return {
    /** Switches the sound and returns whether it is on now. */
    async toggle() {
      try {
        nodes ??= build();
        on = !on;
        if (on) await nodes.ctx.resume();
        nodes.master.gain.setTargetAtTime(on ? 0.7 : 0, nodes.ctx.currentTime, 0.5);
      } catch {
        on = false;
      }
      return on;
    },
    /** Near the water the waves are louder and brighter. */
    update(p: number) {
      if (!nodes || !on) return;
      const t = nodes.ctx.currentTime;
      const sea = ss(0.32, 0.44, p) * (1 - 0.6 * ss(0.58, 0.72, p)) + ss(0.88, 0.97, p) * 0.7;
      const wave = 0.65 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.23);
      nodes.swell.gain.setTargetAtTime((0.07 + 0.3 * sea) * wave, t, 0.4);
      nodes.filter.frequency.setTargetAtTime(380 + 900 * sea * wave, t, 0.4);
    },
    dispose() {
      void nodes?.ctx.close();
      nodes = null;
      on = false;
    },
  };
}
