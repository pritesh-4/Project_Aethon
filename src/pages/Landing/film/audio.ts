import { ss } from './shared.ts';

// Optional ambience, off until the visitor turns it on: a low observatory drone,
// receiver hiss that swells with the crowded spectrum and drops in the quiet,
// and a faint pure tone while the drifting trace is on screen.
function build() {
  const ctx = new AudioContext();
  const gain = (value: number) => {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  };
  const filter = (type: BiquadFilterType, frequency: number, q: number) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  };
  const master = gain(0);
  master.connect(ctx.destination);

  const low = filter('lowpass', 420, 1);
  low.connect(master);
  for (const [frequency, level] of [
    [55, 0.05],
    [82.4, 0.03],
    [110.3, 0.012],
  ]) {
    const o = ctx.createOscillator();
    o.frequency.value = frequency;
    o.connect(gain(level)).connect(low);
    o.start();
  }

  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const hiss = gain(0);
  noise
    .connect(filter('bandpass', 1700, 0.6))
    .connect(hiss)
    .connect(master);
  noise.start();

  const tone = ctx.createOscillator();
  tone.frequency.value = 880;
  const toneGain = gain(0);
  tone.connect(toneGain).connect(master);
  tone.start();
  return { ctx, master, hiss, tone, toneGain };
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
        nodes.master.gain.setTargetAtTime(on ? 0.9 : 0, nodes.ctx.currentTime, 0.4);
      } catch {
        on = false;
      }
      return on;
    },
    update(p: number) {
      if (!nodes || !on) return;
      const t = nodes.ctx.currentTime;
      const crowd = ss(0.36, 0.46, p) * (1 - ss(0.6, 0.7, p));
      const intro = ss(0.05, 0.1, p) * (1 - ss(0.18, 0.2, p));
      const trace = ss(0.62, 0.68, p) * (1 - ss(0.94, 0.97, p));
      nodes.hiss.gain.setTargetAtTime(0.006 + 0.03 * crowd + 0.008 * intro, t, 0.3);
      nodes.toneGain.gain.setTargetAtTime(0.012 * trace, t, 0.5);
      nodes.tone.frequency.setTargetAtTime(880 - 40 * ss(0.62, 0.95, p), t, 0.5);
    },
    dispose() {
      void nodes?.ctx.close();
      nodes = null;
      on = false;
    },
  };
}
