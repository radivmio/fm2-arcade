/**
 * Web Audio API synthesizer for full-blown retro-modern arcade sound design.
 * Zero external audio files — uses a singleton AudioContext with a master
 * DynamicsCompressorNode bus so overlapping sounds never clip.
 */

let sharedCtx: AudioContext | null = null;
let masterBus: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function ensureAudioGraph(): { ctx: AudioContext; bus: GainNode } | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new AudioCtx();
      const compressor = sharedCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, sharedCtx.currentTime);
      compressor.knee.setValueAtTime(18, sharedCtx.currentTime);
      compressor.ratio.setValueAtTime(6, sharedCtx.currentTime);
      compressor.attack.setValueAtTime(0.003, sharedCtx.currentTime);
      compressor.release.setValueAtTime(0.12, sharedCtx.currentTime);

      const master = sharedCtx.createGain();
      master.gain.setValueAtTime(0.85, sharedCtx.currentTime);

      master.connect(compressor);
      compressor.connect(sharedCtx.destination);
      masterBus = master;
      noiseBuffer = null;
    }

    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {});
    }

    if (!masterBus) return null;
    return { ctx: sharedCtx, bus: masterBus };
  } catch {
    return null;
  }
}

/** Unlock AudioContext on first user gesture (critical for iOS Safari / mobile Chrome) */
export function unlockAudio(): void {
  const graph = ensureAudioGraph();
  if (!graph) return;
  if (graph.ctx.state === "suspended") {
    void graph.ctx.resume().catch(() => {});
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

interface ToneOptions {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  start?: number;
  duration: number;
  attack?: number;
  gain?: number;
  filterFreq?: number;
  detune?: number;
}

function playTone(ctx: AudioContext, bus: GainNode, opts: ToneOptions): void {
  const t = opts.start ?? ctx.currentTime;
  const attack = opts.attack ?? 0.008;
  const peakGain = opts.gain ?? 0.16;

  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = opts.type ?? "triangle";
  osc.frequency.setValueAtTime(opts.freq, t);
  if (opts.freqEnd && opts.freqEnd !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), t + opts.duration);
  }
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, t);
  }

  gainNode.gain.setValueAtTime(0.0001, t);
  gainNode.gain.linearRampToValueAtTime(peakGain, t + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterFreq, t);
    osc.connect(filter);
    filter.connect(gainNode);
  } else {
    osc.connect(gainNode);
  }

  gainNode.connect(bus);
  osc.start(t);
  osc.stop(t + opts.duration + 0.02);
}

function playNoise(
  ctx: AudioContext,
  bus: GainNode,
  opts: {
    start?: number;
    duration: number;
    gain?: number;
    filterType?: BiquadFilterType;
    filterFreq?: number;
  }
): void {
  const t = opts.start ?? ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType ?? "highpass";
  filter.frequency.setValueAtTime(opts.filterFreq ?? 2200, t);

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(opts.gain ?? 0.06, t);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);

  src.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(bus);

  src.start(t);
  src.stop(t + opts.duration + 0.01);
}

/** Check if host has muted arcade sounds */
export function isSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem("arcade_sound_enabled") !== "false";
  } catch {
    return true;
  }
}

/** Toggle sound on/off */
export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("arcade_sound_enabled", enabled ? "true" : "false");
  } catch {
    // Storage restricted
  }
}

/** Subtle 14ms tactile micro-switch click for buttons & keypads */
export function playTapSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playNoise(ctx, bus, { start: now, duration: 0.014, gain: 0.04, filterType: "bandpass", filterFreq: 3200 });
  playTone(ctx, bus, { type: "sine", freq: 1450, freqEnd: 820, start: now, duration: 0.018, attack: 0.002, gain: 0.05 });
}

/** Soft synth tick for tab, slide, or toggle switches */
export function playTabSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playTone(ctx, bus, { type: "triangle", freq: 620, freqEnd: 920, start: now, duration: 0.038, attack: 0.003, gain: 0.07 });
}

/** Crisp QR / card scanner bi-beep */
export function playScanSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playTone(ctx, bus, { type: "sine", freq: 1567.98, start: now, duration: 0.055, attack: 0.003, gain: 0.14 });
  playTone(ctx, bus, { type: "sine", freq: 2093.0, start: now + 0.06, duration: 0.09, attack: 0.003, gain: 0.16 });
}

/** Roulette / Lucky Draw peg tick */
export function playTickSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playNoise(ctx, bus, { start: now, duration: 0.012, gain: 0.05, filterType: "highpass", filterFreq: 4000 });
  playTone(ctx, bus, { type: "triangle", freq: 1080, freqEnd: 540, start: now, duration: 0.025, attack: 0.002, gain: 0.08 });
}

/** Classic arcade coin insert: metallic clink + B5 -> E6 harmonic shimmer */
export function playCoinSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playNoise(ctx, bus, { start: now, duration: 0.025, gain: 0.05, filterType: "highpass", filterFreq: 4500 });
  playTone(ctx, bus, { type: "sine", freq: 987.77, start: now, duration: 0.085, attack: 0.004, gain: 0.18 });
  playTone(ctx, bus, { type: "triangle", freq: 1975.53, start: now, duration: 0.07, attack: 0.004, gain: 0.06 });
  playTone(ctx, bus, { type: "sine", freq: 1318.51, start: now + 0.075, duration: 0.32, attack: 0.004, gain: 0.2 });
  playTone(ctx, bus, { type: "triangle", freq: 2637.02, start: now + 0.075, duration: 0.24, attack: 0.004, gain: 0.06 });
}

/** Play charge sound: sub-bass punch + rising synth sweep + lock ping */
export function playChargeSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playTone(ctx, bus, { type: "sine", freq: 150, freqEnd: 55, start: now, duration: 0.11, attack: 0.003, gain: 0.18 });
  playTone(ctx, bus, {
    type: "sawtooth",
    freq: 280,
    freqEnd: 880,
    start: now,
    duration: 0.16,
    attack: 0.006,
    gain: 0.11,
    filterFreq: 2400,
  });
  playTone(ctx, bus, { type: "triangle", freq: 1046.5, start: now + 0.14, duration: 0.12, attack: 0.004, gain: 0.12 });
}

/** Prize redemption / cashier cash-register chime: F5 -> A5 -> C6 -> F6 */
export function playRedeemSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;
  const notes = [698.46, 880.0, 1046.5, 1396.91];

  playNoise(ctx, bus, { start: now, duration: 0.03, gain: 0.05, filterType: "highpass", filterFreq: 3800 });
  notes.forEach((freq, i) => {
    const start = now + i * 0.06;
    const dur = i === notes.length - 1 ? 0.34 : 0.12;
    playTone(ctx, bus, { type: "triangle", freq, start, duration: dur, attack: 0.004, gain: 0.16 });
    playTone(ctx, bus, { type: "sine", freq: freq * 2, start, duration: dur * 0.7, attack: 0.004, gain: 0.04 });
  });
}

/** Minor Win: layered 3-note arpeggio (C5 -> E5 -> G5) with sparkle overtone */
export function playMinorWinSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99];

  playTone(ctx, bus, { type: "sine", freq: 261.63, start: now, duration: 0.32, attack: 0.006, gain: 0.12 });
  notes.forEach((freq, i) => {
    const t = now + i * 0.085;
    const dur = i === notes.length - 1 ? 0.28 : 0.13;
    playTone(ctx, bus, { type: "triangle", freq, start: t, duration: dur, attack: 0.005, gain: 0.18 });
    playTone(ctx, bus, { type: "square", freq, start: t, duration: dur * 0.8, attack: 0.005, gain: 0.04, filterFreq: 2200 });
  });
}

/** Grand Prize Victory Fanfare: polyphonic bass + detuned lead + shimmer */
export function playGrandWinSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  const melody = [
    { f: 523.25, bass: 130.81, d: 0.11 }, // C5
    { f: 783.99, bass: 196.0, d: 0.11 },  // G5
    { f: 1046.5, bass: 261.63, d: 0.11 }, // C6
    { f: 1318.5, bass: 196.0, d: 0.16 },  // E6
    { f: 1567.98, bass: 261.63, d: 0.48 }, // G6
  ];

  let t = now;
  melody.forEach((note, idx) => {
    // Bass anchor
    playTone(ctx, bus, { type: "triangle", freq: note.bass, start: t, duration: note.d + 0.06, attack: 0.006, gain: 0.14 });
    // Detuned stereo-feel lead
    playTone(ctx, bus, { type: "triangle", freq: note.f, start: t, duration: note.d, attack: 0.005, gain: 0.2, detune: -6 });
    playTone(ctx, bus, {
      type: "sawtooth",
      freq: note.f,
      start: t,
      duration: note.d,
      attack: 0.005,
      gain: 0.08,
      detune: 6,
      filterFreq: 3200,
    });
    if (idx === melody.length - 1) {
      playNoise(ctx, bus, { start: t, duration: 0.05, gain: 0.06, filterType: "highpass", filterFreq: 3500 });
      playTone(ctx, bus, { type: "sine", freq: note.f * 2, start: t + 0.02, duration: 0.42, attack: 0.01, gain: 0.07 });
    }
    t += note.d * 0.88;
  });
}

/** Loss / Try Again: warm descending minor triad (never harsh) */
export function playLossSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  playTone(ctx, bus, { type: "triangle", freq: 392.0, freqEnd: 349.23, start: now, duration: 0.12, attack: 0.006, gain: 0.14 });
  playTone(ctx, bus, {
    type: "sawtooth",
    freq: 293.66,
    freqEnd: 196.0,
    start: now + 0.1,
    duration: 0.26,
    attack: 0.008,
    gain: 0.09,
    filterFreq: 950,
  });
}

/** Distinct double-buzz for errors, insufficient funds, or locked PIN */
export function playErrorSound(): void {
  if (!isSoundEnabled()) return;
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, bus } = graph;
  const now = ctx.currentTime;

  [0, 0.11].forEach((offset) => {
    playTone(ctx, bus, {
      type: "sawtooth",
      freq: 165,
      freqEnd: 135,
      start: now + offset,
      duration: 0.09,
      attack: 0.004,
      gain: 0.12,
      filterFreq: 800,
    });
  });
}

// ─── Haptic Feedback (Mobile Vibration API) ────────────────────────

/** Check if haptics are enabled (defaults to true) */
export function isHapticsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem("arcade_haptics_enabled") !== "false";
  } catch {
    return true;
  }
}

/** Toggle haptics on/off */
export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("arcade_haptics_enabled", enabled ? "true" : "false");
  } catch {
    // Storage restricted
  }
}

function vibrate(pattern: number | number[]): void {
  if (!isHapticsEnabled()) return;
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Vibration restricted
    }
  }
}

/** Subtle tap feedback for UI interactions */
export function hapticTap(): void {
  vibrate(15);
}

/** Crisp double-pulse for scans, charges, and redemptions */
export function hapticSuccess(): void {
  vibrate([30, 25, 50]);
}

/** Celebratory multi-pulse for grand wins */
export function hapticGrandWin(): void {
  vibrate([40, 30, 40, 30, 90]);
}

/** Distinct error buzz */
export function hapticError(): void {
  vibrate([60, 40, 60]);
}
