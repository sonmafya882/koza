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

function playToneSequence(
  notes: Array<{ freq: number; startOffset: number; duration: number; peakGain: number }>,
  type: OscillatorType = 'sine',
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const n of notes) {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(n.freq, now + n.startOffset);
      gain.gain.setValueAtTime(0.0001, now + n.startOffset);
      gain.gain.exponentialRampToValueAtTime(n.peakGain, now + n.startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.startOffset + n.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.startOffset);
      osc.stop(now + n.startOffset + n.duration + 0.02);
    } catch {
      // Ignore audio autoplay / oscillator errors
    }
  }
}

/** Plays a soft two-note chime for incoming direct/group messages. */
export function playMessageChime(): void {
  playToneSequence([
    { freq: 660, startOffset: 0, duration: 0.14, peakGain: 0.09 },
    { freq: 880, startOffset: 0.09, duration: 0.22, peakGain: 0.08 },
  ]);
}

/** Plays a warm chime when joining or leaving a voice call. */
export function playVoiceCallChime(kind: 'join' | 'leave' = 'join'): void {
  if (kind === 'leave') {
    playToneSequence([
      { freq: 520, startOffset: 0, duration: 0.12, peakGain: 0.08 },
      { freq: 392, startOffset: 0.08, duration: 0.18, peakGain: 0.07 },
    ]);
    return;
  }
  playToneSequence([
    { freq: 440, startOffset: 0, duration: 0.12, peakGain: 0.08 },
    { freq: 587, startOffset: 0.08, duration: 0.12, peakGain: 0.08 },
    { freq: 784, startOffset: 0.16, duration: 0.22, peakGain: 0.07 },
  ]);
}

/**
 * Starts a soft looping outgoing phone ringback tone (Turkish-style warm dual tone).
 * Returns a stop function that immediately cancels the loop.
 */
export function startOutgoingRingtone(): () => void {
  if (typeof window === 'undefined') return () => {};
  let stopped = false;
  let timer: number | null = null;

  const playBurst = () => {
    if (stopped) return;
    playToneSequence(
      [
        { freq: 425, startOffset: 0, duration: 0.42, peakGain: 0.075 },
        { freq: 425, startOffset: 0.52, duration: 0.42, peakGain: 0.075 },
      ],
      'sine',
    );
  };

  playBurst();
  timer = window.setInterval(playBurst, 2800);

  return () => {
    stopped = true;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

/** Plays an unmistakable pleasant ringtone alert when someone else starts a voice call. */
export function playIncomingCallRing(): void {
  playToneSequence(
    [
      { freq: 587.33, startOffset: 0, duration: 0.16, peakGain: 0.1 },
      { freq: 783.99, startOffset: 0.14, duration: 0.18, peakGain: 0.1 },
      { freq: 587.33, startOffset: 0.46, duration: 0.16, peakGain: 0.1 },
      { freq: 783.99, startOffset: 0.6, duration: 0.22, peakGain: 0.1 },
    ],
    'triangle',
  );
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
