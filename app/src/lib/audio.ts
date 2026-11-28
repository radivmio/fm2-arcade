/**
 * Web Audio API synthesizer for retro 8-bit arcade sound effects.
 * Works completely offline with zero external audio assets.
 */

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    return AudioCtx ? new AudioCtx() : null;
  } catch {
    return null;
  }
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

/** Classic retro coin insert: B5 -> E6 */
export function playCoinSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(987.77, now); // B5
    osc.frequency.setValueAtTime(1318.51, now + 0.08); // E6

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.35);
  } catch {
    // Audio restricted
  }
}

/** Play charge sound: quick retro laser power-up */
export function playChargeSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.15);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // Audio restricted
  }
}

/** Minor Win: cheerful 3-note arpeggio (C5 -> E5 -> G5) */
export function playMinorWinSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    const noteDuration = 0.09;

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * noteDuration);

      gain.gain.setValueAtTime(0.2, now + i * noteDuration);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (i + 1) * noteDuration + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + i * noteDuration);
      osc.stop(now + (i + 1) * noteDuration + 0.05);
    });
  } catch {
    // Audio restricted
  }
}

/** Grand Prize Victory Fanfare: Glorious 8-bit chiptune fanfare! */
export function playGrandWinSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // C5, G5, C6, E6, G6 fanfare with triumph sustain
    const melody = [
      { f: 523.25, d: 0.1 },
      { f: 783.99, d: 0.1 },
      { f: 1046.5, d: 0.1 },
      { f: 1318.5, d: 0.15 },
      { f: 1567.98, d: 0.4 },
    ];

    let t = now;
    melody.forEach((note) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(note.f, t);

      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + note.d);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + note.d);

      t += note.d * 0.9;
    });
  } catch {
    // Audio restricted
  }
}

/** Loss / Try Again: gentle retro boop */
export function playLossSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.25);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.25);
  } catch {
    // Audio restricted
  }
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

