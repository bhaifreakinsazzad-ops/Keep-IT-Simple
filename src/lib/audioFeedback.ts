// Subtle, tactile Web Audio API synthesizer tailored for Keep IT Simple's calm studio desk.
// Uses pure sine/triangle envelopes at low gain with exponential fades so cards and booking
// outcomes feel responsive without ever clicking, startling, or triggering autoplay warnings.

const SOUND_STORAGE_KEY = 'kis_sound';

let audioCtx: AudioContext | null = null;
let lastHoverAt = 0;
let cachedEnabled: boolean | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOrCreateContext(resumeOnGesture: boolean): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;

  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (audioCtx.state === 'suspended' && resumeOnGesture) {
    audioCtx.resume().catch(() => {
      // Ignore hardware/autoplay blocks gracefully
    });
  }

  return audioCtx;
}

export function isSoundEnabled(): boolean {
  if (cachedEnabled !== null) return cachedEnabled;
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    cachedEnabled = raw === null ? true : raw !== 'false';
  } catch {
    cachedEnabled = true;
  }
  return cachedEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  cachedEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage quota errors
    }
  }
  if (enabled) {
    // Prime / unlock audio cleanly on the toggle click gesture
    const ctx = getOrCreateContext(true);
    if (ctx) {
      scheduleTone(ctx, {
        type: 'sine',
        freqStart: 587.33,
        freqEnd: 659.25,
        duration: 0.08,
        peakGain: 0.025,
      });
    }
  }
}

interface ToneOptions {
  type?: OscillatorType;
  freqStart: number;
  freqEnd?: number;
  duration: number;
  peakGain: number;
  delay?: number;
  filterFreq?: number;
}

function scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
  try {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const endFreq = Math.max(40, opts.freqEnd ?? opts.freqStart);
    const dur = Math.max(0.025, opts.duration);

    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(40, opts.freqStart), now);
    if (endFreq !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur * 0.78);
    }

    // Gentle attack & exponential decay prevents any digital click
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.peakGain, now + Math.min(0.012, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.015);
  } catch {
    // Never let audio scheduling disrupt UI state
  }
}

/**
 * Whisper-quiet paper/glass brush on desk thread hover or focus.
 * Strictly gated on an already-running AudioContext and a 70ms throttle so initial
 * pre-gesture pointer moves never cause browser autoplay warnings.
 */
export function playThreadHoverSound(): void {
  if (!isSoundEnabled()) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastHoverAt < 70) return;

  if (!audioCtx || audioCtx.state !== 'running') return;
  lastHoverAt = nowMs;

  scheduleTone(audioCtx, {
    type: 'sine',
    freqStart: 520,
    freqEnd: 630,
    duration: 0.048,
    peakGain: 0.015,
    filterFreq: 1600,
  });
}

/**
 * Crisp, warm tactile snap when selecting a desk thread card.
 */
export function playThreadSelectSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getOrCreateContext(true);
  if (!ctx) return;

  scheduleTone(ctx, {
    type: 'triangle',
    freqStart: 392,
    freqEnd: 540,
    duration: 0.085,
    peakGain: 0.028,
    filterFreq: 1800,
  });
  scheduleTone(ctx, {
    type: 'sine',
    freqStart: 784,
    freqEnd: 880,
    duration: 0.06,
    peakGain: 0.012,
    delay: 0.012,
  });
}

/**
 * Gentle downward settle when returning an active thread back to draft.
 */
export function playThreadReturnSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getOrCreateContext(true);
  if (!ctx) return;

  scheduleTone(ctx, {
    type: 'sine',
    freqStart: 466.16,
    freqEnd: 329.63,
    duration: 0.085,
    peakGain: 0.022,
    filterFreq: 1400,
  });
}

/**
 * Soft ascending two-note chime when a booking offer is sent or queued.
 */
export function playOfferSentSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getOrCreateContext(true);
  if (!ctx) return;

  scheduleTone(ctx, {
    type: 'sine',
    freqStart: 523.25, // C5
    freqEnd: 523.25,
    duration: 0.11,
    peakGain: 0.026,
    filterFreq: 2000,
  });
  scheduleTone(ctx, {
    type: 'sine',
    freqStart: 659.25, // E5
    freqEnd: 659.25,
    duration: 0.15,
    peakGain: 0.032,
    delay: 0.055,
    filterFreq: 2200,
  });
}

/**
 * Warm architectural C-major triad shimmer when a booking is confirmed.
 */
export function playBookingConfirmedSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getOrCreateContext(true);
  if (!ctx) return;

  const notes = [
    { freq: 523.25, delay: 0, gain: 0.03, dur: 0.18 }, // C5
    { freq: 659.25, delay: 0.055, gain: 0.032, dur: 0.2 }, // E5
    { freq: 783.99, delay: 0.11, gain: 0.036, dur: 0.28 }, // G5
  ];

  for (const n of notes) {
    scheduleTone(ctx, {
      type: 'sine',
      freqStart: n.freq,
      freqEnd: n.freq,
      duration: n.dur,
      peakGain: n.gain,
      delay: n.delay,
      filterFreq: 2400,
    });
  }
}

/**
 * Muted warm low double-tone for declined offers, expired windows, or slot conflicts.
 */
export function playBookingConflictSound(): void {
  if (!isSoundEnabled()) return;
  const ctx = getOrCreateContext(true);
  if (!ctx) return;

  scheduleTone(ctx, {
    type: 'triangle',
    freqStart: 246.94,
    freqEnd: 220,
    duration: 0.1,
    peakGain: 0.024,
    filterFreq: 900,
  });
  scheduleTone(ctx, {
    type: 'triangle',
    freqStart: 196,
    freqEnd: 174.61,
    duration: 0.14,
    peakGain: 0.024,
    delay: 0.085,
    filterFreq: 850,
  });
}
