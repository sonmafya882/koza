import type { NoiseSuppressionLevel } from '../types/chat';

export interface NoiseSuppressionProfile {
  level: NoiseSuppressionLevel;
  label: string;
  shortLabel: string;
  description: string;
  highpassHz: number;
  lowpassHz: number;
  mudCutHz: number;
  mudCutDb: number;
  presenceHz: number;
  presenceDb: number;
  gateEnabled: boolean;
  /** Multiplier applied over the tracked ambient noise floor */
  floorMultiplier: number;
  /** Minimum RMS threshold required to open the speech gate */
  minThreshold: number;
  /** Multiplier applied to the user's configured vadSensitivity slider */
  vadScale: number;
  /** Hysteresis factor for closing threshold (< 1 avoids choppy word tails) */
  closeHysteresis: number;
  /** How long the gate stays open after speech dips below close threshold (ms) */
  holdMs: number;
  /** Attack smoothing time constant in seconds */
  attackSec: number;
  /** Release smoothing time constant in seconds */
  releaseSec: number;
  /** Linear gain applied while gate is closed (0 = silent) */
  closedGain: number;
  /** Gentle compressor threshold (dB) so quiet noise isn't amplified */
  compressorThreshold: number;
  compressorRatio: number;
  /** Minimum relay RMS threshold before forwarding PCM frames */
  relayFloorRms: number;
}

export interface AdaptiveNoiseGateState {
  noiseFloor: number;
  isOpen: boolean;
  holdRemainingMs: number;
  openTicks: number;
  /** Smoothed linear target gain (0..1) */
  targetGain: number;
  /** True when the gate is actively passing speech */
  isSpeaking: boolean;
  /** Current computed dynamic open threshold (for debugging/UI meter) */
  currentThreshold: number;
}

export interface AdaptiveGateStepResult {
  targetGain: number;
  isOpen: boolean;
  isSpeaking: boolean;
  noiseFloor: number;
  threshold: number;
}

export const NOISE_SUPPRESSION_LEVELS: NoiseSuppressionLevel[] = ['strong', 'balanced', 'off'];

export function isMobileVoiceDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return uaMobile || (coarsePointer && window.innerWidth < 1024);
}

export function normalizeNoiseSuppressionLevel(raw: unknown): NoiseSuppressionLevel {
  if (raw === 'off' || raw === 'balanced' || raw === 'strong') return raw;
  return 'strong';
}

export function nextNoiseSuppressionLevel(current: NoiseSuppressionLevel): NoiseSuppressionLevel {
  if (current === 'strong') return 'balanced';
  if (current === 'balanced') return 'off';
  return 'strong';
}

export function getNoiseSuppressionProfile(
  level: NoiseSuppressionLevel,
  mobile = false,
): NoiseSuppressionProfile {
  if (level === 'off') {
    return {
      level: 'off',
      label: 'Kapalı',
      shortLabel: 'Kapalı',
      description: 'Yalnızca temel mikrofon filtresi kullanılır, arka plan sesleri geçebilir.',
      highpassHz: 40,
      lowpassHz: 18000,
      mudCutHz: 250,
      mudCutDb: 0,
      presenceHz: 3000,
      presenceDb: 0,
      gateEnabled: false,
      floorMultiplier: 1,
      minThreshold: 0,
      vadScale: 1,
      closeHysteresis: 0.85,
      holdMs: 0,
      attackSec: 0.005,
      releaseSec: 0.05,
      closedGain: 1,
      compressorThreshold: -18,
      compressorRatio: 2.0,
      relayFloorRms: 0.004,
    };
  }

  if (level === 'balanced') {
    return {
      level: 'balanced',
      label: 'Dengeli',
      shortLabel: 'Dengeli',
      description: 'Doğal ses tonunu koruyarak fan, dip uğultusu ve hafif ortam seslerini keser.',
      highpassHz: mobile ? 120 : 100,
      lowpassHz: 8500,
      mudCutHz: 240,
      mudCutDb: -2.0,
      presenceHz: 2900,
      presenceDb: 1.8,
      gateEnabled: true,
      floorMultiplier: mobile ? 2.6 : 2.3,
      minThreshold: mobile ? 0.02 : 0.015,
      vadScale: 0.9,
      closeHysteresis: 0.72,
      holdMs: 260,
      attackSec: 0.005,
      releaseSec: 0.12,
      closedGain: 0,
      compressorThreshold: -18,
      compressorRatio: 2.4,
      relayFloorRms: 0.012,
    };
  }

  // 'strong' (default): aggressive background noise rejection for desktop & mobile
  return {
    level: 'strong',
    label: 'Güçlü (Önerilen)',
    shortLabel: 'Güçlü',
    description:
      'TV, klavye, rüzgâr, fan ve arka plan konuşmalarını bastırarak yalnızca sesinizi iletir.',
    highpassHz: mobile ? 165 : 135,
    lowpassHz: 6800,
    mudCutHz: 250,
    mudCutDb: -3.5,
    presenceHz: 3000,
    presenceDb: 2.0,
    gateEnabled: true,
    floorMultiplier: mobile ? 3.3 : 2.8,
    minThreshold: mobile ? 0.028 : 0.022,
    vadScale: 1.15,
    closeHysteresis: 0.72,
    holdMs: 220,
    attackSec: 0.004,
    releaseSec: 0.09,
    closedGain: 0,
    compressorThreshold: -17,
    compressorRatio: 2.5,
    relayFloorRms: 0.018,
  };
}

export function createAdaptiveNoiseGateState(initialFloor = 0.005): AdaptiveNoiseGateState {
  const safeFloor = Math.max(0.002, Math.min(0.04, initialFloor));
  return {
    noiseFloor: safeFloor,
    isOpen: false,
    holdRemainingMs: 0,
    openTicks: 0,
    targetGain: 0,
    isSpeaking: false,
    currentThreshold: 0.022,
  };
}

/**
 * Computes normalized RMS (0..1) from an AnalyserNode byte time-domain buffer.
 */
export function computeByteTimeDomainRms(buffer: Uint8Array): number {
  if (buffer.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const norm = (buffer[i] - 128) / 128;
    sumSq += norm * norm;
  }
  return Math.sqrt(sumSq / buffer.length);
}

/**
 * Steps the adaptive speech-band noise gate.
 * Call every ~20ms with the RMS measured from a 220Hz-3400Hz speech-band analyser.
 */
export function stepAdaptiveNoiseGate(
  state: AdaptiveNoiseGateState,
  speechRms: number,
  profile: NoiseSuppressionProfile,
  userVadSensitivity: number,
  dtMs: number,
): AdaptiveGateStepResult {
  const rms = Number.isFinite(speechRms) ? Math.max(0, speechRms) : 0;
  const dt = Number.isFinite(dtMs) ? Math.max(1, Math.min(250, dtMs)) : 20;

  if (!profile.gateEnabled) {
    const rawThreshold = Math.max(0.008, userVadSensitivity || 0.022);
    const speaking = rms > rawThreshold;
    state.isOpen = true;
    state.targetGain = 1;
    state.isSpeaking = speaking;
    state.holdRemainingMs = speaking ? 180 : 0;
    state.currentThreshold = rawThreshold;
    return {
      targetGain: 1,
      isOpen: true,
      isSpeaking: speaking,
      noiseFloor: state.noiseFloor,
      threshold: rawThreshold,
    };
  }

  const baseVad = Number.isFinite(userVadSensitivity) ? userVadSensitivity : 0.026;
  const openThreshold = Math.max(
    profile.minThreshold,
    state.noiseFloor * profile.floorMultiplier,
    baseVad * profile.vadScale,
  );
  const closeThreshold = openThreshold * profile.closeHysteresis;

  if (!state.isOpen) {
    if (rms >= openThreshold) {
      // Require short confirmation only if barely above threshold to block sharp click/key taps
      const strongSpeech = rms >= openThreshold * 1.45;
      state.openTicks = strongSpeech ? 2 : state.openTicks + 1;
      if (state.openTicks >= 2) {
        state.isOpen = true;
        state.holdRemainingMs = profile.holdMs;
        state.openTicks = 0;
      }
    } else {
      state.openTicks = 0;
      // Adapt ambient noise floor smoothly while gate is closed
      const alpha = rms < state.noiseFloor ? 0.08 : 0.018;
      const nextFloor = state.noiseFloor + (rms - state.noiseFloor) * alpha;
      state.noiseFloor = Math.max(0.002, Math.min(0.055, nextFloor));
    }
  } else if (rms >= closeThreshold) {
    state.holdRemainingMs = profile.holdMs;
  } else {
    state.holdRemainingMs = Math.max(0, state.holdRemainingMs - dt);
    if (state.holdRemainingMs <= 0) {
      state.isOpen = false;
      state.openTicks = 0;
    }
    // Gently pull floor down if environment got quieter during pause
    if (rms < state.noiseFloor) {
      state.noiseFloor = Math.max(
        0.002,
        state.noiseFloor + (rms - state.noiseFloor) * 0.05,
      );
    }
  }

  state.targetGain = state.isOpen ? 1 : profile.closedGain;
  state.isSpeaking = state.isOpen;
  state.currentThreshold = openThreshold;

  return {
    targetGain: state.targetGain,
    isOpen: state.isOpen,
    isSpeaking: state.isSpeaking,
    noiseFloor: state.noiseFloor,
    threshold: openThreshold,
  };
}

/**
 * Builds optimal getUserMedia audio constraints with mobile-friendly echo/noise settings
 * and safe fallback compatibility across Chromium, Safari, and Firefox.
 */
export function buildVoiceAudioConstraints(
  options: {
    inputDeviceId?: string;
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
    mobile?: boolean;
  },
  fallback = false,
): MediaTrackConstraints {
  const mobile = options.mobile ?? false;
  const base: MediaTrackConstraints = {
    echoCancellation: options.echoCancellation,
    noiseSuppression: options.noiseSuppression,
    autoGainControl: options.autoGainControl,
  };

  if (options.inputDeviceId && options.inputDeviceId !== 'default') {
    base.deviceId = fallback ? { ideal: options.inputDeviceId } : { exact: options.inputDeviceId };
  }

  if (fallback) {
    return base;
  }

  return {
    ...base,
    channelCount: { ideal: 1 },
    // Do not force 48kHz on mobile devices/Bluetooth headsets to avoid robotic resampling glitches
    ...(mobile ? {} : { sampleRate: { ideal: 48000 } }),
  };
}
