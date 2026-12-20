export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

interface WarmNote {
  freq: number;
  startOffset: number;
  duration: number;
  peakGain: number;
  attack?: number;
  harmonicGain?: number;
  harmonicRatio?: number;
  type?: OscillatorType;
}

function playWarmSequence(notes: WarmNote[], filterCutoffHz = 2200): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  let master: AudioNode = ctx.destination;
  try {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterCutoffHz, now);
    filter.Q.setValueAtTime(0.7, now);
    filter.connect(ctx.destination);
    master = filter;
  } catch {
    master = ctx.destination;
  }

  for (const n of notes) {
    try {
      const start = now + n.startOffset;
      const attack = Math.min(n.attack ?? 0.02, n.duration * 0.45);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(n.peakGain, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.duration);

      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + n.duration + 0.03);

      // Optional soft harmonic overtone for a rich marimba/bell warmth
      if (n.harmonicGain && n.harmonicGain > 0) {
        const overtone = ctx.createOscillator();
        const overGain = ctx.createGain();
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(n.freq * (n.harmonicRatio ?? 2), start);
        overGain.gain.setValueAtTime(0.0001, start);
        overGain.gain.linearRampToValueAtTime(n.harmonicGain, start + attack * 0.8);
        overGain.gain.exponentialRampToValueAtTime(0.0001, start + n.duration * 0.72);
        overtone.connect(overGain);
        overGain.connect(master);
        overtone.start(start);
        overtone.stop(start + n.duration + 0.03);
      }
    } catch {
      // Ignore audio autoplay / oscillator errors
    }
  }
}

/** Plays a warm, crisp two-note marimba chime for incoming direct/group messages. */
export function playMessageChime(): void {
  playWarmSequence(
    [
      { freq: 587.33, startOffset: 0, duration: 0.19, peakGain: 0.085, harmonicGain: 0.02, attack: 0.012 },
      { freq: 880, startOffset: 0.085, duration: 0.28, peakGain: 0.075, harmonicGain: 0.018, attack: 0.014 },
    ],
    2600,
  );
}

/** Plays a warm harmonic chime when joining or leaving a voice call. */
export function playVoiceCallChime(kind: 'join' | 'leave' = 'join'): void {
  if (kind === 'leave') {
    playWarmSequence(
      [
        { freq: 523.25, startOffset: 0, duration: 0.18, peakGain: 0.07, attack: 0.016 },
        { freq: 392, startOffset: 0.09, duration: 0.26, peakGain: 0.065, attack: 0.02 },
      ],
      1900,
    );
    return;
  }
  playWarmSequence(
    [
      { freq: 440, startOffset: 0, duration: 0.18, peakGain: 0.065, harmonicGain: 0.015 },
      { freq: 554.37, startOffset: 0.08, duration: 0.2, peakGain: 0.065, harmonicGain: 0.015 },
      { freq: 659.25, startOffset: 0.16, duration: 0.34, peakGain: 0.07, harmonicGain: 0.018 },
    ],
    2300,
  );
}

/**
 * Starts a soft, warm ambient outgoing ringback tone (gentle harmonic pulse).
 * Returns a stop function that immediately cancels the loop.
 */
export function startOutgoingRingtone(): () => void {
  if (typeof window === 'undefined') return () => {};
  let stopped = false;
  let timer: number | null = null;

  const playPulse = () => {
    if (stopped) return;
    playWarmSequence(
      [
        // Warm soft fifth pulse (no harsh 425 Hz phone beep)
        { freq: 392, startOffset: 0, duration: 0.72, peakGain: 0.055, attack: 0.07, harmonicGain: 0.012, harmonicRatio: 2 },
        { freq: 587.33, startOffset: 0.05, duration: 0.72, peakGain: 0.036, attack: 0.08 },
        { freq: 440, startOffset: 0.92, duration: 0.85, peakGain: 0.048, attack: 0.08, harmonicGain: 0.01, harmonicRatio: 2 },
        { freq: 659.25, startOffset: 0.97, duration: 0.82, peakGain: 0.03, attack: 0.09 },
      ],
      1450,
    );
  };

  playPulse();
  timer = window.setInterval(playPulse, 3000);

  return () => {
    stopped = true;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

/** Plays a pleasant, warm melodic chime when someone calls you. */
export function playIncomingCallRing(): void {
  playWarmSequence(
    [
      // Warm soft pad root underneath
      { freq: 261.63, startOffset: 0, duration: 1.15, peakGain: 0.04, attack: 0.08 },
      // Rising melodic bell arpeggio
      { freq: 523.25, startOffset: 0, duration: 0.34, peakGain: 0.095, attack: 0.015, harmonicGain: 0.028 },
      { freq: 659.25, startOffset: 0.14, duration: 0.34, peakGain: 0.09, attack: 0.015, harmonicGain: 0.026 },
      { freq: 783.99, startOffset: 0.28, duration: 0.42, peakGain: 0.095, attack: 0.015, harmonicGain: 0.028 },
      { freq: 1046.5, startOffset: 0.44, duration: 0.68, peakGain: 0.08, attack: 0.02, harmonicGain: 0.02 },
    ],
    2400,
  );
}

/**
 * Loops the warm incoming call ringtone cleanly with an automatic timeout so it
 * never rings forever if unanswered. Returns a stop function.
 */
export function startIncomingCallRingtone(maxDurationMs = 22000): () => void {
  if (typeof window === 'undefined') return () => {};
  let stopped = false;
  let intervalTimer: number | null = null;
  let timeoutTimer: number | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (intervalTimer !== null) {
      window.clearInterval(intervalTimer);
      intervalTimer = null;
    }
    if (timeoutTimer !== null) {
      window.clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
  };

  playIncomingCallRing();
  intervalTimer = window.setInterval(() => {
    if (!stopped) playIncomingCallRing();
  }, 2600);
  timeoutTimer = window.setTimeout(stop, maxDurationMs);

  return stop;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function showDesktopNotification(
  title: string,
  body: string,
  options?: { tag?: string; onClick?: () => void },
): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const notif = new Notification(title, {
      body,
      tag: options?.tag,
      icon: '/icon.svg',
      badge: '/icon.svg',
      silent: true,
    });
    if (options?.onClick) {
      notif.onclick = () => {
        try {
          window.focus();
        } catch {
          // Ignore focus restrictions in embedded frames
        }
        options.onClick?.();
        notif.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}
