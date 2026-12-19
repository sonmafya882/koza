import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_VOICE_SETTINGS, sanitizeVoiceSettings } from './chatLogic';
import {
  buildVoiceAudioConstraints,
  createAdaptiveNoiseGateState,
  getNoiseSuppressionProfile,
  nextNoiseSuppressionLevel,
  normalizeNoiseSuppressionLevel,
  stepAdaptiveNoiseGate,
} from './voiceDsp';

test('default voice settings use strong noise suppression and disable autoGainControl', () => {
  assert.equal(DEFAULT_VOICE_SETTINGS.noiseSuppressionLevel, 'strong');
  assert.equal(DEFAULT_VOICE_SETTINGS.noiseSuppression, true);
  assert.equal(DEFAULT_VOICE_SETTINGS.echoCancellation, true);
  assert.equal(DEFAULT_VOICE_SETTINGS.autoGainControl, false);

  const migrated = sanitizeVoiceSettings({ inputVolume: 120 });
  assert.equal(migrated.noiseSuppressionLevel, 'strong');
  assert.equal(migrated.inputVolume, 120);

  const invalid = sanitizeVoiceSettings({ noiseSuppressionLevel: 'ultra' });
  assert.equal(invalid.noiseSuppressionLevel, 'strong');
});

test('noise suppression level helpers cycle and normalize safely', () => {
  assert.equal(normalizeNoiseSuppressionLevel('balanced'), 'balanced');
  assert.equal(normalizeNoiseSuppressionLevel('off'), 'off');
  assert.equal(normalizeNoiseSuppressionLevel(undefined), 'strong');
  assert.equal(nextNoiseSuppressionLevel('strong'), 'balanced');
  assert.equal(nextNoiseSuppressionLevel('balanced'), 'off');
  assert.equal(nextNoiseSuppressionLevel('off'), 'strong');
});

test('strong noise gate silences continuous background noise on desktop and mobile', () => {
  const desktopProfile = getNoiseSuppressionProfile('strong', false);
  const mobileProfile = getNoiseSuppressionProfile('strong', true);
  assert.ok(mobileProfile.minThreshold > desktopProfile.minThreshold);
  assert.ok(mobileProfile.highpassHz > desktopProfile.highpassHz);

  const state = createAdaptiveNoiseGateState(0.006);
  // Simulate 1.5 seconds of constant fan / TV hum (RMS ~0.015)
  for (let i = 0; i < 75; i += 1) {
    const res = stepAdaptiveNoiseGate(state, 0.015, mobileProfile, 0.026, 20);
    assert.equal(res.isOpen, false);
    assert.equal(res.targetGain, 0);
    assert.equal(res.isSpeaking, false);
  }
  assert.ok(state.noiseFloor > 0.01);
});

test('adaptive gate ignores a single sharp key click but opens cleanly on sustained speech', () => {
  const profile = getNoiseSuppressionProfile('strong', false);
  const state = createAdaptiveNoiseGateState(0.005);

  // Single borderline spike (keyboard click)
  const clickRes = stepAdaptiveNoiseGate(state, 0.032, profile, 0.026, 20);
  assert.equal(clickRes.isOpen, false);
  assert.equal(clickRes.targetGain, 0);

  // Drops back to silence
  const afterClick = stepAdaptiveNoiseGate(state, 0.005, profile, 0.026, 20);
  assert.equal(afterClick.isOpen, false);

  // Sustained speech opens quickly
  stepAdaptiveNoiseGate(state, 0.085, profile, 0.026, 20);
  const speechRes = stepAdaptiveNoiseGate(state, 0.085, profile, 0.026, 20);
  assert.equal(speechRes.isOpen, true);
  assert.equal(speechRes.targetGain, 1);
  assert.equal(speechRes.isSpeaking, true);
});

test('adaptive gate holds through brief pauses between words and closes after silence', () => {
  const profile = getNoiseSuppressionProfile('balanced', false);
  const state = createAdaptiveNoiseGateState(0.005);

  // Open gate with speech
  stepAdaptiveNoiseGate(state, 0.09, profile, 0.026, 20);
  const openRes = stepAdaptiveNoiseGate(state, 0.09, profile, 0.026, 20);
  assert.equal(openRes.isOpen, true);

  // 120ms pause stays open (holdMs = 260)
  for (let i = 0; i < 6; i += 1) {
    const pauseRes = stepAdaptiveNoiseGate(state, 0.004, profile, 0.026, 20);
    assert.equal(pauseRes.isOpen, true);
  }

  // Remaining silence closes smoothly
  let closed = false;
  for (let i = 0; i < 12; i += 1) {
    const silenceRes = stepAdaptiveNoiseGate(state, 0.004, profile, 0.026, 20);
    if (!silenceRes.isOpen) {
      closed = true;
      assert.equal(silenceRes.targetGain, 0);
      assert.equal(silenceRes.isSpeaking, false);
      break;
    }
  }
  assert.equal(closed, true);
});

test('off profile bypasses noise gate completely', () => {
  const offProfile = getNoiseSuppressionProfile('off', false);
  const state = createAdaptiveNoiseGateState(0.005);
  const res = stepAdaptiveNoiseGate(state, 0.003, offProfile, 0.026, 20);
  assert.equal(res.isOpen, true);
  assert.equal(res.targetGain, 1);
  assert.equal(res.isSpeaking, false);
});

test('mobile audio constraints omit forced 48kHz sampleRate to avoid headset crackle', () => {
  const desktop = buildVoiceAudioConstraints({
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: false,
    mobile: false,
  });
  assert.deepEqual(desktop.sampleRate, { ideal: 48000 });

  const mobile = buildVoiceAudioConstraints({
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: false,
    mobile: true,
  });
  assert.equal(mobile.sampleRate, undefined);
  assert.equal(mobile.echoCancellation, true);
  assert.equal(mobile.noiseSuppression, true);
  assert.equal(mobile.autoGainControl, false);
});
