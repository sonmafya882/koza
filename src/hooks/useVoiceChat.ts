import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Channel,
  StreamSource,
  VoiceParticipant,
  VoiceSettings,
  WebRtcSignalPayload,
} from '../types/chat';
import {
  clampVoiceVolume,
  classifyScreenShareError,
  computeSelfMonitorGain,
  DEFAULT_VOICE_SETTINGS,
  getStreamQualityConfig,
  sanitizeStreamTitle,
  sanitizeVoiceSettings,
  shouldInitiateWebRtcPeer,
  type StreamQualityPreset,
} from '../utils/chatLogic';
import {
  buildVoiceAudioConstraints,
  computeByteTimeDomainRms,
  createAdaptiveNoiseGateState,
  createWarmSaturationCurve,
  getNoiseSuppressionProfile,
  getVoiceTonePresetDef,
  isMobileVoiceDevice,
  stepAdaptiveNoiseGate,
  type AdaptiveNoiseGateState,
} from '../utils/voiceDsp';

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isDisplayCapturePolicyDisallowed(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return policy.allowsFeature('display-capture') === false;
    }
  } catch {
    // Ignore feature policy read error
  }
  return false;
}

export interface ActiveVoiceChannelInfo {
  id: string;
  name: string;
  serverId: string;
  serverName: string;
  voiceLimit?: number | null;
}

export type VoiceConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting';
export type VoiceTransportMode = 'idle' | 'p2p' | 'relay';

interface PeerNegotiationState {
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  canNegotiate: boolean;
}

interface UseVoiceChatOptions {
  currentUserId: string | null;
  wsConnected: boolean;
  relaySupported?: boolean;
  voiceParticipantsByChannel: Record<string, VoiceParticipant[]>;
  sendVoiceJoin: (channelId: string, state: { muted: boolean; deafened: boolean }) => void;
  sendVoiceLeave: () => void;
  sendVoiceState: (state: {
    muted?: boolean;
    deafened?: boolean;
    speaking?: boolean;
    isStreaming?: boolean;
    streamTitle?: string;
    streamSource?: StreamSource | null;
    streamStartedAt?: number | null;
  }) => void;
  sendVoiceSignal: (toUserId: string, channelId: string, signal: WebRtcSignalPayload) => void;
  sendVoiceAudio?: (channelId: string, sampleRate: number, pcm: string) => void;
}

const VOICE_SETTINGS_STORAGE_KEY = 'kora_voice_settings';
const RELAY_TARGET_SAMPLE_RATE = 24000;

function tuneOpusSdp(sdp?: string): string | undefined {
  if (!sdp) return sdp;
  const lines = sdp.split('\r\n');
  let opusPayload: string | null = null;
  for (const line of lines) {
    const match = /^a=rtpmap:(\d+)\s+opus\/48000\/2/i.exec(line);
    if (match) {
      opusPayload = match[1];
      break;
    }
  }
  if (!opusPayload) return sdp;
  const fmtpPrefix = `a=fmtp:${opusPayload} `;
  let foundFmtp = false;
  const updated = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    foundFmtp = true;
    let params = line.slice(fmtpPrefix.length);
    const setParam = (key: string, val: string) => {
      const re = new RegExp(`(^|;)${key}=[^;]*`, 'i');
      if (re.test(params)) {
        params = params.replace(re, `$1${key}=${val}`);
      } else {
        params = params ? `${params};${key}=${val}` : `${key}=${val}`;
      }
    };
    setParam('useinbandfec', '1');
    setParam('usedtx', '1');
    setParam('maxaveragebitrate', '48000');
    setParam('stereo', '0');
    return `${fmtpPrefix}${params}`;
  });
  if (!foundFmtp) {
    const rtpmapIdx = updated.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `));
    if (rtpmapIdx !== -1) {
      updated.splice(
        rtpmapIdx + 1,
        0,
        `${fmtpPrefix}minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=48000;stereo=0`,
      );
    }
  }
  return updated.join('\r\n');
}

async function applyAudioSenderBitrate(sender: RTCRtpSender) {
  if (typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
    return;
  }
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0] = {
      ...params.encodings[0],
      maxBitrate: 48000,
    };
    await sender.setParameters(params);
  } catch {
    // Ignore unsupported bitrate tuning
  }
}

function buildRtcConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ];

  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const rawTurnUrls = env?.VITE_TURN_URLS?.trim();
  if (rawTurnUrls) {
    const urls = rawTurnUrls
      .split(',')
      .map((u: string) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const turnServer: RTCIceServer = { urls };
      if (env?.VITE_TURN_USERNAME?.trim()) turnServer.username = env.VITE_TURN_USERNAME.trim();
      if (env?.VITE_TURN_CREDENTIAL?.trim()) turnServer.credential = env.VITE_TURN_CREDENTIAL.trim();
      iceServers.push(turnServer);
    }
  }

  return {
    iceServers,
    iceCandidatePoolSize: 4,
  };
}

const RTC_CONFIG: RTCConfiguration = buildRtcConfig();

function downsampleFloat32ToInt16Base64(
  input: Float32Array,
  inSampleRate: number,
  outSampleRate: number,
): string {
  const ratio = inSampleRate / outSampleRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const int16 = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count += 1;
    }
    const sample = count > 0 ? sum / count : input[start] || 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function decodeBase64Int16ToFloat32(base64: string): Float32Array {
  const binary = window.atob(base64);
  const byteLen = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function loadSavedVoiceSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    return sanitizeVoiceSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

async function applySinkId(audioEl: HTMLAudioElement, outputDeviceId: string) {
  const sinkCapable = audioEl as HTMLAudioElement & {
    setSinkId?: (deviceId: string) => Promise<void>;
  };
  if (typeof sinkCapable.setSinkId === 'function') {
    try {
      await sinkCapable.setSinkId(outputDeviceId || 'default');
    } catch {
      // Ignore unsupported sink error
    }
  }
}

export function useVoiceChat({
  currentUserId,
  wsConnected,
  relaySupported = false,
  voiceParticipantsByChannel,
  sendVoiceJoin,
  sendVoiceLeave,
  sendVoiceState,
  sendVoiceSignal,
  sendVoiceAudio,
}: UseVoiceChatOptions) {
  const [activeVoiceChannel, setActiveVoiceChannel] = useState<ActiveVoiceChannelInfo | null>(null);
  const [muted, setMuted] = useState(false);
  const [serverMuted, setServerMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [listenOnly, setListenOnly] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [voiceConnectionState, setVoiceConnectionState] = useState<VoiceConnectionState>('idle');
  const [voiceTransportMode, setVoiceTransportMode] = useState<VoiceTransportMode>('idle');
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(loadSavedVoiceSettings);
  const [pttActive, setPttActiveState] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamTitle, setStreamTitle] = useState('');
  const [streamSource, setStreamSource] = useState<StreamSource | null>(null);
  const [streamStartedAt, setStreamStartedAt] = useState<number | null>(null);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [streamError, setStreamError] = useState<string | null>(null);
  const [localMicLevel, setLocalMicLevel] = useState(0);

  const activeChannelRef = useRef<ActiveVoiceChannelInfo | null>(null);
  activeChannelRef.current = activeVoiceChannel;

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const serverMutedRef = useRef(serverMuted);
  serverMutedRef.current = serverMuted;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const pttActiveRef = useRef(pttActive);
  pttActiveRef.current = pttActive;
  const wsConnectedRef = useRef(wsConnected);
  wsConnectedRef.current = wsConnected;
  const relaySupportedRef = useRef(relaySupported);
  relaySupportedRef.current = relaySupported;
  const voiceSettingsRef = useRef(voiceSettings);
  voiceSettingsRef.current = voiceSettings;

  const rawStreamRef = useRef<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoStreamRef = useRef<MediaStream | null>(null);
  const videoSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const remoteAudioStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const remoteVideoStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const gainNodeRef = useRef<GainNode | null>(null);
  const gateGainRef = useRef<GainNode | null>(null);
  const gateStateRef = useRef<AdaptiveNoiseGateState>(createAdaptiveNoiseGateState());
  const selfMonitorGainRef = useRef<GainNode | null>(null);
  const clarityFilterRef = useRef<BiquadFilterNode | null>(null);
  const mudCutFilterRef = useRef<BiquadFilterNode | null>(null);
  const lowpassFilterRef = useRef<BiquadFilterNode | null>(null);
  const presenceFilterRef = useRef<BiquadFilterNode | null>(null);
  const lowShelfFilterRef = useRef<BiquadFilterNode | null>(null);
  const airShelfFilterRef = useRef<BiquadFilterNode | null>(null);
  const warmthShaperRef = useRef<WaveShaperNode | null>(null);
  const toneTrimGainRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const outboundDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const scriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerStateRef = useRef<Map<string, PeerNegotiationState>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const nextPlayTimeByPeerRef = useRef<Map<string, number>>(new Map());
  const vadTimerRef = useRef<number | null>(null);
  const lastSpeakingRef = useRef(false);
  const lastMeterUpdateMsRef = useRef(0);
  const relayFallbackRef = useRef(false);
  const relayFallbackTimerRef = useRef<number | null>(null);
  const peerRetryTimersRef = useRef<Map<string, number>>(new Map());
  const mobileDeviceRef = useRef<boolean>(isMobileVoiceDevice());

  const isPeerP2pConnected = useCallback((pc: RTCPeerConnection | undefined) => {
    if (!pc) return false;
    return (
      pc.connectionState === 'connected' ||
      pc.iceConnectionState === 'connected' ||
      pc.iceConnectionState === 'completed'
    );
  }, []);

  const recomputeConnectionState = useCallback(() => {
    if (!activeChannelRef.current) {
      if (relayFallbackTimerRef.current !== null) {
        window.clearTimeout(relayFallbackTimerRef.current);
        relayFallbackTimerRef.current = null;
      }
      relayFallbackRef.current = false;
      setVoiceConnectionState('idle');
      setVoiceTransportMode('idle');
      return;
    }
    const pcs = [...peersRef.current.values()];
    if (pcs.length === 0) {
      if (relayFallbackTimerRef.current !== null) {
        window.clearTimeout(relayFallbackTimerRef.current);
        relayFallbackTimerRef.current = null;
      }
      relayFallbackRef.current = false;
      setVoiceConnectionState('connected');
      setVoiceTransportMode('p2p');
      return;
    }

    const p2pConnected = pcs.some((pc) => isPeerP2pConnected(pc));
    if (p2pConnected) {
      if (relayFallbackTimerRef.current !== null) {
        window.clearTimeout(relayFallbackTimerRef.current);
        relayFallbackTimerRef.current = null;
      }
      relayFallbackRef.current = false;
      setVoiceConnectionState('connected');
      setVoiceTransportMode('p2p');
      return;
    }

    if (relayFallbackRef.current && relaySupportedRef.current && wsConnectedRef.current) {
      setVoiceConnectionState('connected');
      setVoiceTransportMode('relay');
      return;
    }

    if (relaySupportedRef.current && relayFallbackTimerRef.current === null) {
      relayFallbackTimerRef.current = window.setTimeout(() => {
        relayFallbackTimerRef.current = null;
        const stillHasUnconnectedPeers =
          peersRef.current.size > 0 &&
          ![...peersRef.current.values()].some((pc) => isPeerP2pConnected(pc));
        if (
          stillHasUnconnectedPeers &&
          activeChannelRef.current &&
          relaySupportedRef.current &&
          wsConnectedRef.current
        ) {
          relayFallbackRef.current = true;
          setVoiceConnectionState('connected');
          setVoiceTransportMode('relay');
        }
      }, 1500);
    }

    const isFailed = pcs.some(
      (pc) =>
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed' ||
        pc.iceConnectionState === 'disconnected',
    );
    setVoiceConnectionState(isFailed ? 'reconnecting' : 'connecting');
  }, [isPeerP2pConnected]);

  const syncRemoteVideoState = useCallback(() => {
    const next: Record<string, MediaStream> = {};
    for (const [uid, stream] of remoteVideoStreamsRef.current.entries()) {
      if (stream.getVideoTracks().some((t) => t.readyState === 'live')) {
        next[uid] = stream;
      }
    }
    setRemoteVideoStreams(next);
  }, []);

  const closePeer = useCallback(
    (peerUserId: string) => {
      const pc = peersRef.current.get(peerUserId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.onnegotiationneeded = null;
        pc.close();
        peersRef.current.delete(peerUserId);
      }
      peerStateRef.current.delete(peerUserId);
      videoSendersRef.current.delete(peerUserId);
      remoteAudioStreamsRef.current.delete(peerUserId);
      if (remoteVideoStreamsRef.current.delete(peerUserId)) {
        syncRemoteVideoState();
      }
      nextPlayTimeByPeerRef.current.delete(peerUserId);
      const audioEl = audioElsRef.current.get(peerUserId);
      if (audioEl) {
        audioEl.pause();
        audioEl.srcObject = null;
        audioEl.remove();
        audioElsRef.current.delete(peerUserId);
      }
      pendingIceRef.current.delete(peerUserId);
      const retryTimer = peerRetryTimersRef.current.get(peerUserId);
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
        peerRetryTimersRef.current.delete(peerUserId);
      }
      recomputeConnectionState();
    },
    [recomputeConnectionState, syncRemoteVideoState],
  );

  const stopLocalAudio = useCallback(() => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (scriptNodeRef.current) {
      scriptNodeRef.current.onaudioprocess = null;
      try {
        scriptNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      scriptNodeRef.current = null;
    }
    gainNodeRef.current = null;
    gateGainRef.current = null;
    gateStateRef.current = createAdaptiveNoiseGateState();
    selfMonitorGainRef.current = null;
    clarityFilterRef.current = null;
    mudCutFilterRef.current = null;
    lowpassFilterRef.current = null;
    presenceFilterRef.current = null;
    lowShelfFilterRef.current = null;
    airShelfFilterRef.current = null;
    warmthShaperRef.current = null;
    toneTrimGainRef.current = null;
    compressorRef.current = null;
    outboundDestRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (rawStreamRef.current) {
      for (const track of rawStreamRef.current.getTracks()) {
        track.stop();
      }
      rawStreamRef.current = null;
    }
    lastSpeakingRef.current = false;
    setLocalMicLevel(0);
  }, []);

  const stopLocalVideoStreamOnly = useCallback(() => {
    for (const [peerId, senders] of videoSendersRef.current.entries()) {
      const pc = peersRef.current.get(peerId);
      if (pc) {
        const st = peerStateRef.current.get(peerId);
        if (st && pc.signalingState === 'stable') st.canNegotiate = true;
        for (const sender of senders) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore already removed sender
          }
        }
      }
    }
    videoSendersRef.current.clear();

    if (localVideoStreamRef.current) {
      for (const track of localVideoStreamRef.current.getTracks()) {
        track.onended = null;
        track.stop();
      }
      localVideoStreamRef.current = null;
    }
    setLocalVideoStream(null);
    setIsStreaming(false);
    setStreamTitle('');
    setStreamSource(null);
    setStreamStartedAt(null);
  }, []);

  const stopStream = useCallback(() => {
    stopLocalVideoStreamOnly();
    if (activeChannelRef.current) {
      sendVoiceState({
        isStreaming: false,
        streamTitle: '',
        streamSource: null,
        streamStartedAt: null,
      });
    }
  }, [sendVoiceState, stopLocalVideoStreamOnly]);

  const stopPlaybackContext = useCallback(() => {
    nextPlayTimeByPeerRef.current.clear();
    playbackGainRef.current = null;
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
  }, []);

  const cleanupAllPeers = useCallback(() => {
    for (const peerId of [...peersRef.current.keys()]) {
      closePeer(peerId);
    }
  }, [closePeer]);

  const leaveVoiceChannel = useCallback(
    (options?: { skipFirestoreDelete?: boolean; reasonNotice?: string | null }) => {
      stopLocalVideoStreamOnly();
      cleanupAllPeers();
      stopLocalAudio();
      stopPlaybackContext();
      if (activeChannelRef.current && !options?.skipFirestoreDelete) {
        sendVoiceLeave();
      }
      setActiveVoiceChannel(null);
      setListenOnly(false);
      setServerMuted(false);
      serverMutedRef.current = false;
      setVoiceNotice(options?.reasonNotice ?? null);
      setStreamError(null);
      setAudioPlaybackBlocked(false);
      setVoiceConnectionState('idle');
      setVoiceTransportMode('idle');
    },
    [cleanupAllPeers, sendVoiceLeave, stopLocalAudio, stopLocalVideoStreamOnly, stopPlaybackContext],
  );

  const ensurePlaybackContext = useCallback((): AudioContext | null => {
    if (playbackCtxRef.current) {
      if (playbackCtxRef.current.state === 'suspended') {
        playbackCtxRef.current.resume().catch(() => {});
      }
      return playbackCtxRef.current;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = deafenedRef.current
        ? 0
        : clampVoiceVolume(voiceSettingsRef.current.outputVolume, 100) / 100;
      gain.connect(ctx.destination);
      playbackCtxRef.current = ctx;
      playbackGainRef.current = gain;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const syncSelfMonitorGain = useCallback(() => {
    const monitorGain = selfMonitorGainRef.current;
    if (!monitorGain) return;
    const settings = voiceSettingsRef.current;
    const canHearSelf =
      Boolean(settings.selfMonitor) &&
      !mutedRef.current &&
      !serverMutedRef.current &&
      !deafenedRef.current &&
      (settings.inputMode !== 'ptt' || pttActiveRef.current);
    const targetValue = computeSelfMonitorGain(settings.selfMonitorVolume ?? 65, canHearSelf);
    if (canHearSelf && audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    try {
      const ctx = audioCtxRef.current;
      if (ctx) {
        monitorGain.gain.setTargetAtTime(targetValue, ctx.currentTime, 0.015);
      } else {
        monitorGain.gain.value = targetValue;
      }
    } catch {
      monitorGain.gain.value = targetValue;
    }
  }, []);

  const captureProcessedAudio = useCallback(
    async (settings: VoiceSettings): Promise<MediaStream> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Tarayıcı mikrofon erişimini desteklemiyor.');
      }

      // Disable browser AEC while own-voice sidetone is active so Chromium does not cancel the user's own voice
      const mobile = isMobileVoiceDevice();
      mobileDeviceRef.current = mobile;
      const effectiveEchoCancellation = settings.selfMonitor ? false : settings.echoCancellation;
      const primaryConstraints = buildVoiceAudioConstraints(
        {
          inputDeviceId: settings.inputDeviceId,
          echoCancellation: effectiveEchoCancellation,
          noiseSuppression: settings.noiseSuppression,
          autoGainControl: settings.autoGainControl,
          mobile,
        },
        false,
      );

      let rawStream: MediaStream;
      try {
        rawStream = await navigator.mediaDevices.getUserMedia({ audio: primaryConstraints });
      } catch {
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: buildVoiceAudioConstraints(
            {
              inputDeviceId: settings.inputDeviceId,
              echoCancellation: effectiveEchoCancellation,
              noiseSuppression: settings.noiseSuppression,
              autoGainControl: settings.autoGainControl,
              mobile,
            },
            true,
          ),
        });
      }

      stopLocalAudio();
      rawStreamRef.current = rawStream;

      const enabled =
        !mutedRef.current &&
        !serverMutedRef.current &&
        !deafenedRef.current &&
        (settings.inputMode !== 'ptt' || pttActiveRef.current);
      for (const t of rawStream.getAudioTracks()) {
        t.enabled = enabled;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AudioCtx) {
        localStreamRef.current = rawStream;
        return rawStream;
      }

      try {
        let ctx: AudioContext;
        try {
          // On mobile/Bluetooth headsets let OS choose native sample rate to avoid resampling crackle
          ctx = mobile
            ? new AudioCtx({ latencyHint: 'interactive' })
            : new AudioCtx({ latencyHint: 'interactive', sampleRate: 48000 });
        } catch {
          ctx = new AudioCtx({ latencyHint: 'interactive' });
        }
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        audioCtxRef.current = ctx;

        const profile = getNoiseSuppressionProfile(settings.noiseSuppressionLevel, mobile);
        const tone = getVoiceTonePresetDef(settings.voiceTonePreset);
        const source = ctx.createMediaStreamSource(rawStream);

        // Vocal cleanup & background noise rejection chain:
        // 1) High-pass removes AC hum, wind, table thumps, and breath pops
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = settings.voiceClarity ? profile.highpassHz : Math.min(80, profile.highpassHz);
        highpass.Q.value = 0.7;
        clarityFilterRef.current = highpass;

        // 2) Subtle low-mid mud cut reduces boxy room echo & ambient drone
        const mudCut = ctx.createBiquadFilter();
        mudCut.type = 'peaking';
        mudCut.frequency.value = profile.mudCutHz;
        mudCut.Q.value = 1.0;
        mudCut.gain.value = settings.voiceClarity ? profile.mudCutDb + tone.mudCutDbOffset : tone.mudCutDbOffset;
        mudCutFilterRef.current = mudCut;

        // 3) Low-pass removes high-frequency hiss, fan whine, static & paper rustle
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = Math.max(profile.lowpassHz, tone.id === 'crystal' ? 11000 : tone.id === 'radio' ? 9200 : profile.lowpassHz);
        lowpass.Q.value = 0.7;
        lowpassFilterRef.current = lowpass;

        // 4) Presence boost keeps consonant speech intelligible without exaggerating keyboard clatter
        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = profile.presenceHz;
        presence.Q.value = 1.05;
        presence.gain.value = settings.voiceClarity ? profile.presenceDb + tone.presenceDbOffset : tone.presenceDbOffset;
        presenceFilterRef.current = presence;

        // Dedicated speech-band detector (220Hz - 3400Hz) so bumps & high-freq clicks don't open the mic
        const detectorBandpass = ctx.createBiquadFilter();
        detectorBandpass.type = 'bandpass';
        detectorBandpass.frequency.value = 1100;
        detectorBandpass.Q.value = 0.65;

        const detectorAnalyser = ctx.createAnalyser();
        detectorAnalyser.fftSize = 512;

        // Adaptive noise gate sits BEFORE beautifier & compressor so background noise is silenced, never boosted
        const gateGain = ctx.createGain();
        gateGain.gain.value = profile.gateEnabled ? profile.closedGain : 1;
        gateGainRef.current = gateGain;
        const gateState = createAdaptiveNoiseGateState(mobile ? 0.008 : 0.005);
        gateStateRef.current = gateState;

        // Studio Voice Beautifier (runs strictly POST-GATE):
        // A) Low-shelf warmth / body
        const lowShelf = ctx.createBiquadFilter();
        lowShelf.type = 'lowshelf';
        lowShelf.frequency.value = tone.lowShelfHz;
        lowShelf.gain.value = tone.lowShelfDb;
        lowShelfFilterRef.current = lowShelf;

        // B) Gentle analog warmth saturation (transparent at drive=0)
        const warmthShaper = ctx.createWaveShaper();
        warmthShaper.curve = createWarmSaturationCurve(tone.warmDrive);
        warmthShaper.oversample = '2x';
        warmthShaperRef.current = warmthShaper;

        // C) Broadcast air sheen for crisp vocal sparkle
        const airShelf = ctx.createBiquadFilter();
        airShelf.type = 'highshelf';
        airShelf.frequency.value = tone.airShelfHz;
        airShelf.gain.value = tone.airShelfDb;
        airShelfFilterRef.current = airShelf;

        // D) Studio vocal compressor levels loud & soft speech smoothly
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = Math.max(-40, Math.min(-6, profile.compressorThreshold + tone.compressorThresholdOffset));
        compressor.knee.value = tone.compressorKnee;
        compressor.ratio.value = tone.compressorRatio;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.12;
        compressorRef.current = compressor;

        // E) Makeup trim gain keeps perceived volume consistent across presets
        const toneTrimGain = ctx.createGain();
        toneTrimGain.gain.value = tone.outputTrim;
        toneTrimGainRef.current = toneTrimGain;

        const gainNode = ctx.createGain();
        gainNode.gain.value = clampVoiceVolume(settings.inputVolume, 200) / 100;
        gainNodeRef.current = gainNode;

        const postGateAnalyser = ctx.createAnalyser();
        postGateAnalyser.fftSize = 512;

        // Live own-voice sidetone monitoring chain ("Sesimi Duy") with crisp limiter
        const selfMonitorGain = ctx.createGain();
        const canHearSelf = Boolean(settings.selfMonitor) && enabled;
        selfMonitorGain.gain.value = computeSelfMonitorGain(
          settings.selfMonitorVolume ?? 72,
          canHearSelf,
        );
        selfMonitorGainRef.current = selfMonitorGain;

        const sidetoneLimiter = ctx.createDynamicsCompressor();
        sidetoneLimiter.threshold.value = -3;
        sidetoneLimiter.knee.value = 6;
        sidetoneLimiter.ratio.value = 10;
        sidetoneLimiter.attack.value = 0.002;
        sidetoneLimiter.release.value = 0.08;

        source.connect(highpass);
        highpass.connect(mudCut);
        mudCut.connect(lowpass);
        lowpass.connect(presence);

        // Detector sidechain (pre-gate, speech-band isolated)
        presence.connect(detectorBandpass);
        detectorBandpass.connect(detectorAnalyser);

        // Main audio path (post-gate -> studio tone shaper -> compressor -> makeup trim -> gain -> outbound/meter/monitor)
        presence.connect(gateGain);
        gateGain.connect(lowShelf);
        lowShelf.connect(warmthShaper);
        warmthShaper.connect(airShelf);
        airShelf.connect(compressor);
        compressor.connect(toneTrimGain);
        toneTrimGain.connect(gainNode);
        gainNode.connect(postGateAnalyser);
        gainNode.connect(selfMonitorGain);
        selfMonitorGain.connect(sidetoneLimiter);
        sidetoneLimiter.connect(ctx.destination);

        // Always create outbound WebAudio stream so the adaptive noise gate & filters are applied to WebRTC
        let outboundStream = rawStream;
        if (typeof ctx.createMediaStreamDestination === 'function') {
          const dest = ctx.createMediaStreamDestination();
          gainNode.connect(dest);
          outboundDestRef.current = dest;
          if (dest.stream.getAudioTracks().length > 0 && ctx.state === 'running') {
            outboundStream = dest.stream;
            for (const t of outboundStream.getAudioTracks()) {
              t.enabled = enabled;
            }
          }
        }
        localStreamRef.current = outboundStream;

        // Attach optional WS PCM16 relay tap strictly POST-GATE so background noise is never relayed
        if (relaySupportedRef.current && sendVoiceAudio && typeof ctx.createScriptProcessor === 'function') {
          const scriptNode = ctx.createScriptProcessor(1024, 1, 1);
          const silentSink = ctx.createGain();
          silentSink.gain.value = 0;
          scriptNode.onaudioprocess = (ev) => {
            const pttBlocked =
              voiceSettingsRef.current.inputMode === 'ptt' && !pttActiveRef.current;
            if (
              !activeChannelRef.current ||
              mutedRef.current ||
              deafenedRef.current ||
              pttBlocked ||
              !relayFallbackRef.current ||
              peersRef.current.size === 0
            ) {
              return;
            }
            const activeProfile = getNoiseSuppressionProfile(
              voiceSettingsRef.current.noiseSuppressionLevel,
              mobileDeviceRef.current,
            );
            if (activeProfile.gateEnabled && !gateStateRef.current.isOpen) {
              return;
            }
            const samples = ev.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < samples.length; i += 2) {
              sumSq += samples[i] * samples[i];
            }
            const rms = Math.sqrt(sumSq / Math.max(1, samples.length / 2));
            if (rms < activeProfile.relayFloorRms && !lastSpeakingRef.current) return;
            const pcmB64 = downsampleFloat32ToInt16Base64(
              samples,
              ctx.sampleRate,
              RELAY_TARGET_SAMPLE_RATE,
            );
            sendVoiceAudio(activeChannelRef.current.id, RELAY_TARGET_SAMPLE_RATE, pcmB64);
          };
          gainNode.connect(scriptNode);
          scriptNode.connect(silentSink);
          silentSink.connect(ctx.destination);
          scriptNodeRef.current = scriptNode;
        }

        const detectData = new Uint8Array(detectorAnalyser.fftSize);
        const postData = new Uint8Array(postGateAnalyser.fftSize);
        const GATE_TICK_MS = 20;

        vadTimerRef.current = window.setInterval(() => {
          if (!activeChannelRef.current) return;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          // Swap peer senders between processed WebAudio track and raw mic track if AudioContext sleeps/wakes
          const wantProcessed =
            ctx.state === 'running' &&
            outboundDestRef.current &&
            outboundDestRef.current.stream.getAudioTracks().length > 0;
          const desiredStream = wantProcessed ? outboundDestRef.current!.stream : rawStreamRef.current;
          if (desiredStream && localStreamRef.current !== desiredStream) {
            const desiredTrack = desiredStream.getAudioTracks()[0] ?? null;
            if (desiredTrack) {
              const activeNow =
                !mutedRef.current &&
                !serverMutedRef.current &&
                !deafenedRef.current &&
                (voiceSettingsRef.current.inputMode !== 'ptt' || pttActiveRef.current);
              desiredTrack.enabled = activeNow;
              localStreamRef.current = desiredStream;
              for (const pc of peersRef.current.values()) {
                const audioSender = pc
                  .getSenders()
                  .find((s) => s.track?.kind === 'audio' || s.track === null);
                if (audioSender) {
                  void audioSender.replaceTrack(desiredTrack).catch(() => {});
                }
              }
            }
          }

          const pttBlocked =
            voiceSettingsRef.current.inputMode === 'ptt' && !pttActiveRef.current;
          if (mutedRef.current || serverMutedRef.current || deafenedRef.current || pttBlocked) {
            gateState.isOpen = false;
            gateState.holdRemainingMs = 0;
            gateState.openTicks = 0;
            gateState.targetGain = 0;
            gateState.isSpeaking = false;
            try {
              gateGain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
            } catch {
              gateGain.gain.value = 0;
            }
            const nowMs = Date.now();
            if (nowMs - lastMeterUpdateMsRef.current >= 70) {
              lastMeterUpdateMsRef.current = nowMs;
              setLocalMicLevel(0);
            }
            if (lastSpeakingRef.current) {
              lastSpeakingRef.current = false;
              sendVoiceState({ speaking: false });
            }
            return;
          }

          const currentProfile = getNoiseSuppressionProfile(
            voiceSettingsRef.current.noiseSuppressionLevel,
            mobileDeviceRef.current,
          );
          detectorAnalyser.getByteTimeDomainData(detectData);
          const speechRms = computeByteTimeDomainRms(detectData);
          const result = stepAdaptiveNoiseGate(
            gateState,
            speechRms,
            currentProfile,
            voiceSettingsRef.current.vadSensitivity || 0.026,
            GATE_TICK_MS,
          );

          const smoothingSec = result.isOpen ? currentProfile.attackSec : currentProfile.releaseSec;
          try {
            gateGain.gain.setTargetAtTime(result.targetGain, ctx.currentTime, smoothingSec);
          } catch {
            gateGain.gain.value = result.targetGain;
          }

          const nowMs = Date.now();
          if (nowMs - lastMeterUpdateMsRef.current >= 70) {
            lastMeterUpdateMsRef.current = nowMs;
            if (!result.isOpen && currentProfile.gateEnabled) {
              setLocalMicLevel(0);
            } else {
              postGateAnalyser.getByteTimeDomainData(postData);
              const postRms = computeByteTimeDomainRms(postData);
              setLocalMicLevel(Math.min(100, Math.round(postRms * 360)));
            }
          }

          if (result.isSpeaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = result.isSpeaking;
            sendVoiceState({ speaking: result.isSpeaking });
          }
        }, GATE_TICK_MS);

        return outboundStream;
      } catch {
        localStreamRef.current = rawStream;
        return rawStream;
      }
    },
    [sendVoiceAudio, sendVoiceState, stopLocalAudio],
  );

  const unlockAudioPlayback = useCallback(async () => {
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }
    if (playbackCtxRef.current && playbackCtxRef.current.state === 'suspended') {
      await playbackCtxRef.current.resume().catch(() => {});
    }
    let blocked = false;
    for (const audioEl of audioElsRef.current.values()) {
      audioEl.muted = deafenedRef.current;
      audioEl.volume = clampVoiceVolume(voiceSettingsRef.current.outputVolume, 100) / 100;
      try {
        await audioEl.play();
      } catch {
        blocked = true;
      }
    }
    if (playbackCtxRef.current?.state === 'suspended') {
      blocked = true;
    }
    setAudioPlaybackBlocked(blocked);
  }, []);

  const attachLocalAudioToPeer = useCallback((pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    const audioTrack = stream?.getAudioTracks()[0] ?? null;
    if (audioTrack && stream) {
      const enabled =
        !mutedRef.current &&
        !serverMutedRef.current &&
        !deafenedRef.current &&
        (voiceSettingsRef.current.inputMode !== 'ptt' || pttActiveRef.current);
      audioTrack.enabled = enabled;

      const audioSender = pc
        .getSenders()
        .find((s) => s.track?.kind === 'audio' || (s.track === null && pc.getTransceivers().some((t) => t.sender === s && t.receiver.track?.kind === 'audio')));
      if (audioSender) {
        if (audioSender.track !== audioTrack) {
          void audioSender.replaceTrack(audioTrack).catch(() => {});
        }
        const transceivers = pc.getTransceivers?.() ?? [];
        for (const t of transceivers) {
          if (t.sender === audioSender && t.direction === 'recvonly') {
            t.direction = 'sendrecv';
          }
        }
        void applyAudioSenderBitrate(audioSender);
      } else {
        const sender = pc.addTrack(audioTrack, stream);
        void applyAudioSenderBitrate(sender);
      }
      return;
    }

    const hasAudioTransceiver = (pc.getTransceivers?.() ?? []).some(
      (t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio',
    );
    if (!hasAudioTransceiver) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
  }, []);

  const setLocalDescriptionWithOpusFallback = useCallback(
    async (pc: RTCPeerConnection, desc: RTCSessionDescriptionInit) => {
      try {
        await pc.setLocalDescription({
          type: desc.type,
          sdp: tuneOpusSdp(desc.sdp),
        });
      } catch {
        await pc.setLocalDescription(desc);
      }
    },
    [],
  );

  const createAndSendOffer = useCallback(
    async (
      peerUserId: string,
      channelId: string,
      pc: RTCPeerConnection,
      st: PeerNegotiationState,
      options?: { iceRestart?: boolean },
    ) => {
      if (st.makingOffer || pc.signalingState === 'closed') return;
      if (!options?.iceRestart && pc.signalingState !== 'stable') return;
      try {
        st.makingOffer = true;
        attachLocalAudioToPeer(pc);
        const offer = await pc.createOffer(
          options?.iceRestart ? { iceRestart: true } : undefined,
        );
        if (String(pc.signalingState) === 'closed') return;
        if (!options?.iceRestart && pc.signalingState !== 'stable') return;
        await setLocalDescriptionWithOpusFallback(pc, offer);
        if (pc.localDescription) {
          sendVoiceSignal(peerUserId, channelId, { sdp: pc.localDescription.toJSON() });
        }
      } catch (err) {
        console.warn('WebRTC offer oluşturulamadı:', err);
      } finally {
        st.makingOffer = false;
      }
    },
    [attachLocalAudioToPeer, sendVoiceSignal, setLocalDescriptionWithOpusFallback],
  );

  const ensurePeerConnection = useCallback(
    (peerUserId: string, channelId: string, initiateOffer: boolean): RTCPeerConnection => {
      const existing = peersRef.current.get(peerUserId);
      if (existing) {
        attachLocalAudioToPeer(existing);
        return existing;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerUserId, pc);
      // Strictly locale-independent ASCII comparison matching shouldInitiateWebRtcPeer
      const polite = currentUserId ? currentUserId > peerUserId : true;
      const st: PeerNegotiationState = {
        polite,
        makingOffer: false,
        ignoreOffer: false,
        canNegotiate: initiateOffer,
      };
      peerStateRef.current.set(peerUserId, st);

      const scheduleIceRetry = () => {
        if (!initiateOffer || peerRetryTimersRef.current.has(peerUserId)) return;
        const timer = window.setTimeout(() => {
          peerRetryTimersRef.current.delete(peerUserId);
          const currentPc = peersRef.current.get(peerUserId);
          if (!currentPc || currentPc !== pc || !activeChannelRef.current) return;
          if (isPeerP2pConnected(currentPc)) return;
          st.canNegotiate = true;
          void createAndSendOffer(peerUserId, channelId, currentPc, st, { iceRestart: true });
        }, 4500);
        peerRetryTimersRef.current.set(peerUserId, timer);
      };

      const clearIceRetry = () => {
        const timer = peerRetryTimersRef.current.get(peerUserId);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          peerRetryTimersRef.current.delete(peerUserId);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendVoiceSignal(peerUserId, channelId, { candidate: event.candidate.toJSON() });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          clearIceRetry();
        } else if (state === 'failed') {
          clearIceRetry();
          if (initiateOffer) {
            void createAndSendOffer(peerUserId, channelId, pc, st, { iceRestart: true });
          } else if (typeof pc.restartIce === 'function') {
            pc.restartIce();
          }
        } else if (state === 'disconnected' || state === 'checking') {
          scheduleIceRetry();
        }
        recomputeConnectionState();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          clearIceRetry();
        } else if (pc.connectionState === 'failed') {
          scheduleIceRetry();
        }
        recomputeConnectionState();
      };

      pc.ontrack = (event) => {
        if (event.track.kind === 'video') {
          const videoStream = new MediaStream([event.track]);
          remoteVideoStreamsRef.current.set(peerUserId, videoStream);
          syncRemoteVideoState();
          event.track.onended = () => {
            const current = remoteVideoStreamsRef.current.get(peerUserId);
            if (current && current.getVideoTracks().every((t) => t.readyState !== 'live')) {
              remoteVideoStreamsRef.current.delete(peerUserId);
              syncRemoteVideoState();
            }
          };
          recomputeConnectionState();
          return;
        }

        let remoteAudioStream = remoteAudioStreamsRef.current.get(peerUserId);
        if (!remoteAudioStream) {
          remoteAudioStream = new MediaStream();
          remoteAudioStreamsRef.current.set(peerUserId, remoteAudioStream);
        }
        if (!remoteAudioStream.getTracks().some((t) => t.id === event.track.id)) {
          remoteAudioStream.addTrack(event.track);
        }
        event.track.onended = () => {
          remoteAudioStream?.removeTrack(event.track);
        };

        let audioEl = audioElsRef.current.get(peerUserId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('autoplay', '');
          audioEl.setAttribute('playsinline', 'true');
          audioEl.style.display = 'none';
          document.body.appendChild(audioEl);
          audioElsRef.current.set(peerUserId, audioEl);
        }
        audioEl.srcObject = remoteAudioStream;
        audioEl.muted = deafenedRef.current;
        audioEl.volume = clampVoiceVolume(voiceSettingsRef.current.outputVolume, 100) / 100;
        void applySinkId(audioEl, voiceSettingsRef.current.outputDeviceId);
        audioEl
          .play()
          .then(() => setAudioPlaybackBlocked(false))
          .catch(() => setAudioPlaybackBlocked(true));
        recomputeConnectionState();
      };

      pc.onnegotiationneeded = () => {
        if (!st.canNegotiate || st.makingOffer || pc.signalingState !== 'stable') return;
        void createAndSendOffer(peerUserId, channelId, pc, st);
      };

      attachLocalAudioToPeer(pc);

      const activeBroadcastStream = localVideoStreamRef.current;
      if (activeBroadcastStream && activeBroadcastStream.getTracks().length > 0) {
        const addedSenders: RTCRtpSender[] = [];
        for (const track of activeBroadcastStream.getTracks()) {
          addedSenders.push(pc.addTrack(track, activeBroadcastStream));
        }
        videoSendersRef.current.set(peerUserId, addedSenders);
      }

      if (initiateOffer) {
        // Explicit initial offer avoids missed onnegotiationneeded on mobile browsers
        window.setTimeout(() => {
          if (peersRef.current.get(peerUserId) === pc && pc.signalingState === 'stable' && !pc.remoteDescription) {
            void createAndSendOffer(peerUserId, channelId, pc, st);
          }
        }, 0);
        scheduleIceRetry();
      }

      recomputeConnectionState();
      return pc;
    },
    [
      attachLocalAudioToPeer,
      createAndSendOffer,
      currentUserId,
      isPeerP2pConnected,
      recomputeConnectionState,
      sendVoiceSignal,
      syncRemoteVideoState,
    ],
  );

  const joinVoiceChannel = useCallback(
    async (channel: Channel, serverName: string): Promise<boolean> => {
      if (channel.type !== 'voice') return false;
      if (activeChannelRef.current?.id === channel.id) return true;

      stopLocalVideoStreamOnly();
      cleanupAllPeers();
      setVoiceNotice(null);
      setStreamError(null);
      setAudioPlaybackBlocked(false);
      setVoiceConnectionState('connecting');
      setVoiceTransportMode('idle');
      ensurePlaybackContext();

      let initialMuted = mutedRef.current;
      let isListenOnly = false;

      if (!localStreamRef.current) {
        try {
          await captureProcessedAudio(voiceSettingsRef.current);
        } catch {
          isListenOnly = true;
          initialMuted = true;
          setMuted(true);
          setVoiceNotice('Mikrofon izni verilmedi veya cihaz yok — dinleme modunda katıldınız.');
        }
      } else if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }

      setListenOnly(isListenOnly);
      setActiveVoiceChannel({
        id: channel.id,
        name: channel.name,
        serverId: channel.serverId,
        serverName,
        voiceLimit: channel.voiceLimit ?? null,
      });
      sendVoiceJoin(channel.id, { muted: initialMuted, deafened: deafenedRef.current });
      recomputeConnectionState();
      return true;
    },
    [
      captureProcessedAudio,
      cleanupAllPeers,
      ensurePlaybackContext,
      recomputeConnectionState,
      sendVoiceJoin,
      stopLocalVideoStreamOnly,
    ],
  );

  const startStream = useCallback(
    async (options: {
      source: StreamSource;
      title?: string;
      quality?: StreamQualityPreset;
      includeSystemAudio?: boolean;
      ensureJoined?: () => Promise<boolean>;
    }): Promise<boolean> => {
      if (!activeChannelRef.current && !options.ensureJoined) {
        setStreamError('Yayın başlatmak için önce bir ses kanalına bağlanmalısınız.');
        return false;
      }
      if (!navigator.mediaDevices) {
        setStreamError('Tarayıcınız medya akışı veya ekran paylaşımını desteklemiyor.');
        return false;
      }

      setStreamError(null);
      const q = getStreamQualityConfig(options.quality ?? '720p30');
      let capturedStream: MediaStream;

      // Capture screen/camera immediately on user click so transient user activation is preserved
      try {
        if (options.source === 'screen') {
          if (typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
            setStreamError(
              classifyScreenShareError(
                Object.assign(new Error('getDisplayMedia unavailable'), { name: 'NotSupportedError' }),
                { source: 'screen', inIframe: isRunningInIframe() },
              ).message,
            );
            return false;
          }
          try {
            capturedStream = await navigator.mediaDevices.getDisplayMedia({
              video: {
                width: { ideal: q.width },
                height: { ideal: q.height },
                frameRate: { ideal: q.frameRate },
              },
              audio: options.includeSystemAudio !== false,
            });
          } catch (primaryErr) {
            const primaryName =
              typeof primaryErr === 'object' && primaryErr !== null && 'name' in primaryErr
                ? String((primaryErr as { name?: unknown }).name)
                : '';
            const shouldRetryBasic =
              primaryName === 'OverconstrainedError' ||
              primaryName === 'NotReadableError' ||
              primaryName === 'TypeError';
            if (!shouldRetryBasic) {
              throw primaryErr;
            }
            capturedStream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: false,
            });
          }
        } else {
          if (typeof navigator.mediaDevices.getUserMedia !== 'function') {
            setStreamError('Kamera erişimi bu tarayıcıda desteklenmiyor.');
            return false;
          }
          capturedStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: q.width },
              height: { ideal: q.height },
              frameRate: { ideal: q.frameRate },
              facingMode: 'user',
            },
            audio: false,
          });
        }
      } catch (err) {
        const classified = classifyScreenShareError(err, {
          source: options.source,
          inIframe: isRunningInIframe(),
          policyDisallowed: options.source === 'screen' && isDisplayCapturePolicyDisallowed(),
        });
        setStreamError(classified.message);
        return false;
      }

      if (!activeChannelRef.current && options.ensureJoined) {
        const joined = await options.ensureJoined();
        if (!joined || !activeChannelRef.current) {
          for (const track of capturedStream.getTracks()) {
            track.stop();
          }
          setStreamError('Ses kanalına bağlanılamadığı için yayın başlatılamadı.');
          return false;
        }
      }

      stopLocalVideoStreamOnly();

      const cleanTitle = sanitizeStreamTitle(
        options.title,
        options.source === 'screen' ? 'Ekran Yayını' : 'Kamera Yayını',
      );
      const startedAt = Date.now();

      localVideoStreamRef.current = capturedStream;
      setLocalVideoStream(capturedStream);
      setIsStreaming(true);
      setStreamTitle(cleanTitle);
      setStreamSource(options.source);
      setStreamStartedAt(startedAt);

      const videoTrack = capturedStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopStream();
        };
      }

      for (const [peerId, pc] of peersRef.current.entries()) {
        const st = peerStateRef.current.get(peerId);
        if (st && pc.signalingState === 'stable') {
          st.canNegotiate = true;
        }
        const addedSenders: RTCRtpSender[] = [];
        for (const track of capturedStream.getTracks()) {
          addedSenders.push(pc.addTrack(track, capturedStream));
        }
        videoSendersRef.current.set(peerId, addedSenders);
      }

      sendVoiceState({
        isStreaming: true,
        streamTitle: cleanTitle,
        streamSource: options.source,
        streamStartedAt: startedAt,
      });

      return true;
    },
    [sendVoiceState, stopLocalVideoStreamOnly, stopStream],
  );

  const retryMicrophone = useCallback(async () => {
    if (!activeChannelRef.current) return;
    setVoiceNotice(null);
    try {
      const nextStream = await captureProcessedAudio(voiceSettingsRef.current);
      const nextTrack = nextStream.getAudioTracks()[0] ?? null;
      if (nextTrack) {
        nextTrack.enabled = !deafenedRef.current;
      }
      setListenOnly(false);
      setMuted(false);
      mutedRef.current = false;

      for (const [peerId, pc] of peersRef.current.entries()) {
        const st = peerStateRef.current.get(peerId);
        if (st) st.canNegotiate = true;
        const audioSender = pc
          .getSenders()
          .find((s) => s.track?.kind === 'audio' || s.track === null);
        if (audioSender && nextTrack) {
          await audioSender.replaceTrack(nextTrack).catch(() => {});
        } else if (nextTrack) {
          pc.addTrack(nextTrack, nextStream);
        }
        const transceivers = pc.getTransceivers?.() ?? [];
        for (const t of transceivers) {
          if (t.receiver.track?.kind === 'audio' && t.direction === 'recvonly') {
            t.direction = 'sendrecv';
          }
        }
      }

      sendVoiceState({ muted: false, speaking: false });
      await unlockAudioPlayback();
    } catch {
      setVoiceNotice('Mikrofon bağlantısı kurulamadı. Tarayıcı izinlerini kontrol edin.');
    }
  }, [captureProcessedAudio, sendVoiceState, unlockAudioPlayback]);

  const updateVoiceSettings = useCallback(
    async (partial: Partial<VoiceSettings>) => {
      const prev = voiceSettingsRef.current;
      const next: VoiceSettings = sanitizeVoiceSettings({
        ...prev,
        ...partial,
      });
      setVoiceSettings(next);
      voiceSettingsRef.current = next;
      try {
        window.localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }

      const profile = getNoiseSuppressionProfile(
        next.noiseSuppressionLevel,
        mobileDeviceRef.current,
      );
      const tone = getVoiceTonePresetDef(next.voiceTonePreset);
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = next.inputVolume / 100;
      }
      if (clarityFilterRef.current) {
        clarityFilterRef.current.frequency.value = next.voiceClarity
          ? profile.highpassHz
          : Math.min(80, profile.highpassHz);
      }
      if (mudCutFilterRef.current) {
        mudCutFilterRef.current.frequency.value = profile.mudCutHz;
        mudCutFilterRef.current.gain.value = next.voiceClarity
          ? profile.mudCutDb + tone.mudCutDbOffset
          : tone.mudCutDbOffset;
      }
      if (lowpassFilterRef.current) {
        lowpassFilterRef.current.frequency.value = Math.max(
          profile.lowpassHz,
          tone.id === 'crystal' ? 11000 : tone.id === 'radio' ? 9200 : profile.lowpassHz,
        );
      }
      if (presenceFilterRef.current) {
        presenceFilterRef.current.frequency.value = profile.presenceHz;
        presenceFilterRef.current.gain.value = next.voiceClarity
          ? profile.presenceDb + tone.presenceDbOffset
          : tone.presenceDbOffset;
      }
      if (lowShelfFilterRef.current) {
        lowShelfFilterRef.current.frequency.value = tone.lowShelfHz;
        lowShelfFilterRef.current.gain.value = tone.lowShelfDb;
      }
      if (airShelfFilterRef.current) {
        airShelfFilterRef.current.frequency.value = tone.airShelfHz;
        airShelfFilterRef.current.gain.value = tone.airShelfDb;
      }
      if (warmthShaperRef.current) {
        warmthShaperRef.current.curve = createWarmSaturationCurve(tone.warmDrive);
      }
      if (toneTrimGainRef.current) {
        toneTrimGainRef.current.gain.value = tone.outputTrim;
      }
      if (compressorRef.current) {
        compressorRef.current.threshold.value = Math.max(
          -40,
          Math.min(-6, profile.compressorThreshold + tone.compressorThresholdOffset),
        );
        compressorRef.current.knee.value = tone.compressorKnee;
        compressorRef.current.ratio.value = tone.compressorRatio;
      }
      if (gateGainRef.current && !profile.gateEnabled) {
        gateGainRef.current.gain.value = 1;
      }
      if (partial.selfMonitor === true && audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      syncSelfMonitorGain();
      if (playbackGainRef.current && !deafenedRef.current) {
        playbackGainRef.current.gain.value = next.outputVolume / 100;
      }

      for (const audioEl of audioElsRef.current.values()) {
        audioEl.volume = next.outputVolume / 100;
        if (partial.outputDeviceId !== undefined) {
          void applySinkId(audioEl, next.outputDeviceId);
        }
      }

      if (partial.selfMonitor === true && activeChannelRef.current) {
        if (listenOnly || !rawStreamRef.current) {
          await retryMicrophone();
          return;
        }
        if (deafenedRef.current) {
          setVoiceNotice('Sesimi Duy açık — duymak için kulaklık (sağır) modunu kapatın.');
        } else if (mutedRef.current || serverMutedRef.current) {
          setVoiceNotice('Sesimi Duy açık — sesinizi duymak için mikrofonunuzu açın.');
        } else if (next.inputMode === 'ptt' && !pttActiveRef.current) {
          setVoiceNotice('Sesimi Duy açık — Bas-Konuş tuşuna basarken kendi sesinizi duyacaksınız.');
        } else if (mobileDeviceRef.current) {
          setVoiceNotice('Sesimi Duy açık — mobilde yankı olmaması için kulaklık kullanın.');
        }
      }

      const sidetoneEchoModeChanged =
        partial.selfMonitor !== undefined &&
        prev.echoCancellation &&
        prev.selfMonitor !== next.selfMonitor;

      // Only restart getUserMedia when hardware/browser-level capture constraints actually change
      const captureChanged =
        partial.inputDeviceId !== undefined ||
        partial.echoCancellation !== undefined ||
        partial.noiseSuppression !== undefined ||
        partial.autoGainControl !== undefined ||
        sidetoneEchoModeChanged;

      if (captureChanged && activeChannelRef.current && !listenOnly) {
        try {
          const nextStream = await captureProcessedAudio(next);
          const nextTrack = nextStream.getAudioTracks()[0] ?? null;
          if (nextTrack) {
            for (const pc of peersRef.current.values()) {
              const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
              if (audioSender) {
                await audioSender.replaceTrack(nextTrack).catch(() => {});
                void applyAudioSenderBitrate(audioSender);
              }
            }
          }
        } catch {
          setVoiceNotice('Yeni mikrofon ayarı uygulanamadı, mevcut cihaz korunuyor.');
        }
      }
    },
    [captureProcessedAudio, listenOnly, retryMicrophone, syncSelfMonitorGain],
  );

  const syncLocalTrackEnabled = useCallback(() => {
    const enabled =
      !mutedRef.current &&
      !serverMutedRef.current &&
      !deafenedRef.current &&
      (voiceSettingsRef.current.inputMode !== 'ptt' || pttActiveRef.current);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
    if (rawStreamRef.current) {
      for (const track of rawStreamRef.current.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
    syncSelfMonitorGain();
  }, [syncSelfMonitorGain]);

  const syncExternalServerMute = useCallback(
    (nextServerMuted: boolean) => {
      if (serverMutedRef.current === nextServerMuted) return;
      serverMutedRef.current = nextServerMuted;
      setServerMuted(nextServerMuted);
      if (nextServerMuted) {
        mutedRef.current = true;
        setMuted(true);
        syncLocalTrackEnabled();
        setVoiceNotice('Bir yetkili tarafından seste susturuldunuz.');
      } else {
        mutedRef.current = false;
        setMuted(false);
        syncLocalTrackEnabled();
        setVoiceNotice('Yetkili susturmanız kaldırıldı.');
      }
    },
    [syncLocalTrackEnabled],
  );

  const setPttActive = useCallback(
    (active: boolean) => {
      if (pttActiveRef.current === active) return;
      pttActiveRef.current = active;
      setPttActiveState(active);
      syncLocalTrackEnabled();
      if (!active && lastSpeakingRef.current && activeChannelRef.current) {
        lastSpeakingRef.current = false;
        sendVoiceState({ speaking: false });
      }
    },
    [sendVoiceState, syncLocalTrackEnabled],
  );

  const toggleMute = useCallback(() => {
    if (serverMutedRef.current) {
      setVoiceNotice('Yetkili tarafından seste susturuldunuz — yalnızca yetkili açabilir.');
      return;
    }
    if (listenOnly) {
      void retryMicrophone();
      return;
    }
    const nextMuted = !mutedRef.current;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;
    syncLocalTrackEnabled();
    if (activeChannelRef.current) {
      sendVoiceState({ muted: nextMuted, speaking: false });
    }
  }, [listenOnly, retryMicrophone, sendVoiceState, syncLocalTrackEnabled]);

  const toggleDeafen = useCallback(() => {
    const nextDeafened = !deafenedRef.current;
    setDeafened(nextDeafened);
    deafenedRef.current = nextDeafened;
    if (playbackGainRef.current) {
      playbackGainRef.current.gain.value = nextDeafened
        ? 0
        : clampVoiceVolume(voiceSettingsRef.current.outputVolume, 100) / 100;
    }
    for (const audioEl of audioElsRef.current.values()) {
      audioEl.muted = nextDeafened;
    }
    syncLocalTrackEnabled();
    if (activeChannelRef.current) {
      sendVoiceState({ deafened: nextDeafened, speaking: false });
    }
  }, [sendVoiceState, syncLocalTrackEnabled]);

  const handleVoiceSignal = useCallback(
    async (payload: { fromUserId: string; channelId: string; signal: WebRtcSignalPayload }) => {
      if (!activeChannelRef.current || activeChannelRef.current.id !== payload.channelId) return;
      if (!payload.fromUserId || payload.fromUserId === currentUserId) return;
      if (typeof RTCPeerConnection === 'undefined') return;

      const pc = ensurePeerConnection(payload.fromUserId, payload.channelId, false);
      if (pc.signalingState === 'closed') return;
      const st = peerStateRef.current.get(payload.fromUserId) ?? {
        polite: currentUserId ? currentUserId > payload.fromUserId : true,
        makingOffer: false,
        ignoreOffer: false,
        canNegotiate: false,
      };
      const { sdp, candidate } = payload.signal;

      try {
        if (sdp) {
          const offerCollision =
            sdp.type === 'offer' && (st.makingOffer || pc.signalingState !== 'stable');
          st.ignoreOffer = !st.polite && offerCollision;
          if (st.ignoreOffer) {
            return;
          }

          if (offerCollision && st.polite) {
            await Promise.all([
              pc.setLocalDescription({ type: 'rollback' }).catch(() => {}),
              pc.setRemoteDescription(new RTCSessionDescription(sdp)),
            ]);
          } else {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          }

          const queued = pendingIceRef.current.get(payload.fromUserId) ?? [];
          pendingIceRef.current.delete(payload.fromUserId);
          for (const c of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }

          if (sdp.type === 'offer') {
            // Guarantee local mic track is attached as sendrecv before creating answer
            attachLocalAudioToPeer(pc);
            const answer = await pc.createAnswer();
            await setLocalDescriptionWithOpusFallback(pc, answer);
            st.canNegotiate = true;
            if (pc.localDescription) {
              sendVoiceSignal(payload.fromUserId, payload.channelId, {
                sdp: pc.localDescription.toJSON(),
              });
            }
          } else {
            st.canNegotiate = true;
          }
        } else if (candidate) {
          if (st.ignoreOffer) return;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            const arr = pendingIceRef.current.get(payload.fromUserId) ?? [];
            arr.push(candidate);
            pendingIceRef.current.set(payload.fromUserId, arr);
          }
        }
      } catch (err) {
        console.warn('WebRTC sinyal işleme hatası:', err);
      }
    },
    [
      attachLocalAudioToPeer,
      currentUserId,
      ensurePeerConnection,
      sendVoiceSignal,
      setLocalDescriptionWithOpusFallback,
    ],
  );

  const handleVoiceAudio = useCallback(
    (payload: { fromUserId: string; channelId: string; sampleRate: number; pcm: string }) => {
      if (!activeChannelRef.current || activeChannelRef.current.id !== payload.channelId) return;
      if (deafenedRef.current) return;

      const peerPc = peersRef.current.get(payload.fromUserId);
      if (isPeerP2pConnected(peerPc)) return;

      relayFallbackRef.current = true;
      setVoiceConnectionState('connected');
      setVoiceTransportMode('relay');

      const ctx = ensurePlaybackContext();
      if (!ctx || !playbackGainRef.current) return;
      if (ctx.state === 'suspended') {
        setAudioPlaybackBlocked(true);
      }

      try {
        const samples = decodeBase64Int16ToFloat32(payload.pcm);
        if (samples.length === 0) return;
        const rate = Math.min(48000, Math.max(8000, payload.sampleRate || RELAY_TARGET_SAMPLE_RATE));
        const buffer = ctx.createBuffer(1, samples.length, rate);
        buffer.getChannelData(0).set(samples);

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(playbackGainRef.current);

        const now = ctx.currentTime;
        const prevEnd = nextPlayTimeByPeerRef.current.get(payload.fromUserId) ?? now;
        const startAt = prevEnd < now || prevEnd - now > 0.4 ? now + 0.02 : prevEnd;
        src.start(startAt);
        nextPlayTimeByPeerRef.current.set(payload.fromUserId, startAt + buffer.duration);
      } catch {
        // Ignore malformed audio chunk
      }
    },
    [ensurePlaybackContext, isPeerP2pConnected],
  );

  // Reconcile WebRTC peer connections with authoritative server room participants
  useEffect(() => {
    if (!activeVoiceChannel || !currentUserId || typeof RTCPeerConnection === 'undefined') {
      return;
    }
    const participants = voiceParticipantsByChannel[activeVoiceChannel.id] ?? [];
    const activePeerIds = new Set(
      participants.filter((p) => p.userId !== currentUserId).map((p) => p.userId),
    );

    for (const existingPeerId of [...peersRef.current.keys()]) {
      if (!activePeerIds.has(existingPeerId)) {
        closePeer(existingPeerId);
      }
    }

    for (const peerId of activePeerIds) {
      if (!peersRef.current.has(peerId)) {
        const shouldInitiate = shouldInitiateWebRtcPeer(currentUserId, peerId);
        ensurePeerConnection(peerId, activeVoiceChannel.id, shouldInitiate);
      }
    }
    recomputeConnectionState();
  }, [
    activeVoiceChannel,
    closePeer,
    currentUserId,
    ensurePeerConnection,
    recomputeConnectionState,
    voiceParticipantsByChannel,
  ]);

  // Re-announce voice room membership when WebSocket reconnects
  useEffect(() => {
    if (wsConnected && activeChannelRef.current) {
      sendVoiceJoin(activeChannelRef.current.id, {
        muted: mutedRef.current,
        deafened: deafenedRef.current,
      });
    }
  }, [sendVoiceJoin, wsConnected]);

  // Cleanup when logging out or unmounting
  useEffect(() => {
    if (!currentUserId && activeChannelRef.current) {
      stopLocalVideoStreamOnly();
      cleanupAllPeers();
      stopLocalAudio();
      stopPlaybackContext();
      setActiveVoiceChannel(null);
      setVoiceConnectionState('idle');
      setVoiceTransportMode('idle');
    }
  }, [cleanupAllPeers, currentUserId, stopLocalAudio, stopLocalVideoStreamOnly, stopPlaybackContext]);

  useEffect(() => {
    return () => {
      stopLocalVideoStreamOnly();
      cleanupAllPeers();
      stopLocalAudio();
      stopPlaybackContext();
    };
  }, [cleanupAllPeers, stopLocalAudio, stopLocalVideoStreamOnly, stopPlaybackContext]);

  // Automatically recover AudioContext & blocked remote <audio> on the next user tap/keypress
  useEffect(() => {
    if (!audioPlaybackBlocked && !activeVoiceChannel) return;
    const onGesture = () => {
      if (audioPlaybackBlocked) {
        void unlockAudioPlayback();
      } else if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [activeVoiceChannel, audioPlaybackBlocked, unlockAudioPlayback]);

  // Recover microphone stream immediately if tab returns from background with a suspended AudioContext
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !activeChannelRef.current) return;
      if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'running') {
        void playbackCtxRef.current.resume().catch(() => {});
      }
      if (audioPlaybackBlocked) {
        void unlockAudioPlayback();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [audioPlaybackBlocked, unlockAudioPlayback]);

  const reconnectPeers = useCallback(() => {
    const channel = activeChannelRef.current;
    if (!channel || !currentUserId) return;
    const peerIds = [...peersRef.current.keys()];
    for (const peerId of peerIds) {
      closePeer(peerId);
    }
    setVoiceConnectionState('connecting');
    const participants = voiceParticipantsByChannel[channel.id] ?? [];
    for (const p of participants) {
      if (p.userId === currentUserId) continue;
      const shouldInitiate = shouldInitiateWebRtcPeer(currentUserId, p.userId);
      ensurePeerConnection(p.userId, channel.id, shouldInitiate);
    }
    void unlockAudioPlayback();
    recomputeConnectionState();
  }, [
    closePeer,
    currentUserId,
    ensurePeerConnection,
    recomputeConnectionState,
    unlockAudioPlayback,
    voiceParticipantsByChannel,
  ]);

  return {
    activeVoiceChannel,
    muted,
    serverMuted,
    deafened,
    listenOnly,
    voiceNotice,
    audioPlaybackBlocked,
    voiceConnectionState,
    voiceTransportMode,
    voiceSettings,
    pttActive,
    isStreaming,
    streamTitle,
    streamSource,
    streamStartedAt,
    localVideoStream,
    remoteVideoStreams,
    streamError,
    localMicLevel,
    setPttActive,
    syncExternalServerMute,
    dismissVoiceNotice: () => setVoiceNotice(null),
    dismissStreamError: () => setStreamError(null),
    unlockAudioPlayback,
    reconnectPeers,
    retryMicrophone,
    updateVoiceSettings,
    joinVoiceChannel,
    leaveVoiceChannel,
    startStream,
    stopStream,
    toggleMute,
    toggleDeafen,
    handleVoiceSignal,
    handleVoiceAudio,
  };
}
