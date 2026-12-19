import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Ban,
  Camera,
  ExternalLink,
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  PictureInPicture2,
  Radio,
  Settings,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ActiveVoiceChannelInfo, VoiceConnectionState, VoiceTransportMode } from '../hooks/useVoiceChat';
import type { NoiseSuppressionLevel, StreamSource, UserProfile, VoiceParticipant } from '../types/chat';
import { formatStreamDuration, formatVoiceHeaderRoomMeta } from '../utils/chatLogic';
import { getNoiseSuppressionProfile } from '../utils/voiceDsp';
import { Avatar } from './Avatar';

interface ActiveStreamEntry {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  streamSource: StreamSource;
  startedAt: number | null;
  mediaStream: MediaStream | null;
  isMe: boolean;
}

interface VoiceStageViewProps {
  channel: ActiveVoiceChannelInfo;
  participants: VoiceParticipant[];
  currentUserId: string;
  muted: boolean;
  serverMuted?: boolean;
  deafened: boolean;
  listenOnly: boolean;
  inputMode: 'vad' | 'ptt';
  pttKey: string;
  pttActive: boolean;
  connectionState: VoiceConnectionState;
  transportMode?: VoiceTransportMode;
  audioPlaybackBlocked: boolean;
  isStreaming?: boolean;
  streamSource?: StreamSource | null;
  streamStartedAt?: number | null;
  localVideoStream?: MediaStream | null;
  remoteVideoStreams?: Record<string, MediaStream>;
  streamError?: string | null;
  voiceNotice?: string | null;
  canKickVoice?: boolean;
  canMuteVoice?: boolean;
  canBanMembers?: boolean;
  canModerateUser?: (targetUserId: string) => boolean;
  selfMonitor?: boolean;
  noiseSuppressionLevel?: NoiseSuppressionLevel;
  localMicLevel?: number;
  onToggleSelfMonitor?: () => void;
  onCycleNoiseSuppression?: () => void;
  onKickParticipant?: (userId: string) => Promise<void> | void;
  onToggleParticipantMute?: (userId: string, nextServerMuted: boolean) => Promise<void> | void;
  onBanParticipant?: (userId: string) => void;
  onDismissStreamError?: () => void;
  onDismissVoiceNotice?: () => void;
  onOpenGoLive?: () => void;
  onStopStream?: () => void;
  onUnlockAudio: () => void;
  onRetryMicrophone: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onLeave: () => void;
  onBackToChat: () => void;
  onOpenVoiceSettings: () => void;
  onOpenProfile: (userId: string) => void;
  directoryUsers: UserProfile[];
}

const PTT_KEY_LABEL: Record<string, string> = {
  Space: 'Boşluk',
  KeyV: 'V',
  KeyT: 'T',
  AltLeft: 'Sol Alt',
};

export function VoiceStageView({
  channel,
  participants,
  currentUserId,
  muted,
  serverMuted = false,
  deafened,
  listenOnly,
  inputMode,
  pttKey,
  pttActive,
  connectionState,
  audioPlaybackBlocked,
  isStreaming = false,
  streamSource = null,
  streamStartedAt = null,
  localVideoStream = null,
  remoteVideoStreams = {},
  streamError = null,
  voiceNotice = null,
  canKickVoice = false,
  canMuteVoice = false,
  canBanMembers = false,
  canModerateUser,
  selfMonitor = false,
  noiseSuppressionLevel = 'strong',
  localMicLevel = 0,
  onToggleSelfMonitor,
  onCycleNoiseSuppression,
  onKickParticipant,
  onToggleParticipantMute,
  onBanParticipant,
  onDismissStreamError,
  onDismissVoiceNotice,
  onOpenGoLive,
  onStopStream,
  onUnlockAudio,
  onRetryMicrophone,
  onToggleMute,
  onToggleDeafen,
  onLeave,
  onBackToChat,
  onOpenVoiceSettings,
  onOpenProfile,
  directoryUsers,
}: VoiceStageViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const theaterContainerRef = useRef<HTMLDivElement | null>(null);

  const [focusedBroadcasterId, setFocusedBroadcasterId] = useState<string | null>(null);
  const [streamMuted, setStreamMuted] = useState(false);
  const [streamVolume, setStreamVolume] = useState(100);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeStreams = useMemo<ActiveStreamEntry[]>(() => {
    const entries: ActiveStreamEntry[] = [];
    const seen = new Set<string>();

    for (const p of participants) {
      const isMe = p.userId === currentUserId;
      const mediaStream = isMe ? localVideoStream : (remoteVideoStreams[p.userId] ?? null);
      const liveFlag = Boolean(p.isStreaming) || Boolean(mediaStream);
      if (!liveFlag) continue;

      seen.add(p.userId);
      entries.push({
        userId: p.userId,
        displayName: p.displayName,
        username: p.username,
        avatarUrl: p.avatarUrl,
        streamSource: (isMe ? streamSource : p.streamSource) || 'screen',
        startedAt: (isMe ? streamStartedAt : p.streamStartedAt) ?? null,
        mediaStream,
        isMe,
      });
    }

    if (isStreaming && localVideoStream && !seen.has(currentUserId)) {
      const selfProfile = directoryUsers.find((u) => u.id === currentUserId);
      entries.unshift({
        userId: currentUserId,
        displayName: selfProfile?.displayName || 'Sen',
        username: selfProfile?.username || 'sen',
        avatarUrl: selfProfile?.avatarUrl ?? null,
        streamSource: streamSource || 'screen',
        startedAt: streamStartedAt ?? null,
        mediaStream: localVideoStream,
        isMe: true,
      });
    }

    return entries;
  }, [
    participants,
    currentUserId,
    localVideoStream,
    remoteVideoStreams,
    isStreaming,
    streamSource,
    streamStartedAt,
    directoryUsers,
  ]);

  useEffect(() => {
    if (activeStreams.length === 0) {
      setFocusedBroadcasterId(null);
      return;
    }
    if (!focusedBroadcasterId || !activeStreams.some((s) => s.userId === focusedBroadcasterId)) {
      setFocusedBroadcasterId(activeStreams[0].userId);
    }
  }, [activeStreams, focusedBroadcasterId]);

  const focusedStream = useMemo(
    () =>
      activeStreams.find((s) => s.userId === focusedBroadcasterId) ?? activeStreams[0] ?? null,
    [activeStreams, focusedBroadcasterId],
  );

  useEffect(() => {
    if (!focusedStream) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [focusedStream?.userId, focusedStream?.startedAt]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const nextStream = focusedStream?.mediaStream ?? null;
    if (videoEl.srcObject !== nextStream) {
      videoEl.srcObject = nextStream;
    }
    if (nextStream) {
      void videoEl.play().catch(() => {});
    }
  }, [focusedStream?.userId, focusedStream?.mediaStream]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.volume = Math.max(0, Math.min(1, streamVolume / 100));
  }, [streamVolume, focusedStream?.userId]);

  const handleToggleFullscreen = async () => {
    const container = theaterContainerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleTogglePip = async () => {
    const videoEl = videoRef.current as
      | (HTMLVideoElement & {
          requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
        })
      | null;
    if (!videoEl || typeof videoEl.requestPictureInPicture !== 'function') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP unsupported/denied
    }
  };

  const statusText =
    connectionState === 'reconnecting'
      ? 'Yeniden bağlanıyor...'
      : connectionState === 'connecting'
        ? 'Bağlanıyor...'
        : 'Ses Bağlı';

  const supportsPip =
    typeof document !== 'undefined' &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  const roomCountText = formatVoiceHeaderRoomMeta(participants.length, channel.voiceLimit);

  const noiseProfile = getNoiseSuppressionProfile(noiseSuppressionLevel, false);

  return (
    <div
      data-testid="voice-stage-view"
      className="flex-1 flex flex-col min-h-0 bg-[var(--kora-canvas)]"
    >
      {/* Clean Discord-style Voice Room Top Header */}
      <div className="px-3 sm:px-6 py-3 sm:py-3.5 border-b border-[var(--kora-hairline)] bg-[var(--kora-header)]/95 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 flex items-center justify-center shrink-0">
            <AudioLines className="w-4 h-4 text-[var(--kora-secondary)]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {channel.name}
              </h2>
              <span className="text-zinc-600 text-xs shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-zinc-400 truncate">{channel.serverName}</span>
              {activeStreams.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 text-[var(--kora-secondary)] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                  <Monitor className="w-3 h-3" />
                  <span>Canlı Yayın</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] mt-0.5">
              <span className="inline-flex items-center gap-1.5 text-[var(--kora-secondary)] font-medium">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    connectionState === 'connected'
                      ? 'bg-[var(--kora-secondary)]'
                      : 'bg-[var(--kora-accent)] animate-pulse'
                  }`}
                />
                <span>{statusText}</span>
              </span>
              <span className="text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-300 font-mono-nums">
                <Users className="w-3 h-3 text-[var(--kora-secondary)]" />
                <span>{roomCountText}</span>
              </span>
              {inputMode === 'ptt' && (
                <>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className={pttActive ? 'text-[var(--kora-secondary)] font-semibold' : 'text-[var(--kora-accent)]'}>
                    Bas-Konuş: {PTT_KEY_LABEL[pttKey] || pttKey}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {audioPlaybackBlocked && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="px-3 py-1.5 rounded-xl bg-[var(--kora-accent)] hover:bg-[var(--kora-accent-hover)] text-[var(--kora-accent-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Sesi Etkinleştir</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.08] border border-[var(--kora-hairline)] text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[var(--kora-accent)]" />
            <span>Ses Ayarları</span>
          </button>
          <button
            type="button"
            onClick={onBackToChat}
            className="px-3 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.08] border border-[var(--kora-hairline)] text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
            <span>Sohbete Dön</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Stage Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        {voiceNotice && (
          <div
            role="status"
            className="max-w-5xl mx-auto px-4 py-2.5 rounded-xl bg-[var(--kora-accent-soft)] border border-[var(--kora-accent-ring)] text-xs text-white flex items-center justify-between gap-3"
          >
            <span>{voiceNotice}</span>
            {onDismissVoiceNotice && (
              <button
                type="button"
                onClick={onDismissVoiceNotice}
                aria-label="Ses bildirimini kapat"
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {streamError && (
          <div
            role="alert"
            className="max-w-5xl mx-auto px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span>{streamError}</span>
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold whitespace-nowrap transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Yeni Sekmede Aç</span>
                </a>
              )}
            </div>
            {onDismissStreamError && (
              <button
                type="button"
                onClick={onDismissStreamError}
                aria-label="Ekran paylaşımı hatasını kapat"
                className="p-1 rounded-lg hover:bg-white/10 text-rose-200 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Featured Screen / Camera Share Viewer inside Voice Chat */}
        {focusedStream && (
          <div
            ref={theaterContainerRef}
            data-testid="live-stream-theater"
            className="max-w-5xl mx-auto rounded-2xl overflow-hidden border border-[var(--kora-secondary)]/40 bg-[var(--kora-rail)] shadow-2xl"
          >
            <div className="px-4 py-2.5 bg-[var(--kora-header)] border-b border-[var(--kora-hairline)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2 py-0.5 rounded bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 text-[var(--kora-secondary)] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                  {focusedStream.streamSource === 'camera' ? (
                    <Camera className="w-3 h-3" />
                  ) : (
                    <Monitor className="w-3 h-3" />
                  )}
                  <span>{focusedStream.streamSource === 'camera' ? 'Kamera' : 'Ekran'}</span>
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar
                    name={focusedStream.displayName}
                    avatarUrl={focusedStream.avatarUrl}
                    size="xs"
                  />
                  <span className="text-xs font-bold text-white truncate">
                    {focusedStream.displayName} {focusedStream.isMe ? '(Sen)' : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-zinc-300 shrink-0">
                {focusedStream.startedAt && (
                  <span className="font-mono-nums text-[var(--kora-secondary)] font-semibold">
                    {formatStreamDuration(focusedStream.startedAt, nowMs)}
                  </span>
                )}
              </div>
            </div>

            {activeStreams.length > 1 && (
              <div className="px-3 py-2 bg-[var(--kora-surface)] border-b border-[var(--kora-hairline)] flex items-center gap-2 overflow-x-auto">
                <span className="text-[11px] text-zinc-400 shrink-0">Paylaşılan Ekranlar:</span>
                {activeStreams.map((entry) => {
                  const active = entry.userId === focusedStream.userId;
                  return (
                    <button
                      key={entry.userId}
                      type="button"
                      onClick={() => setFocusedBroadcasterId(entry.userId)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--kora-secondary)] text-[#041410] font-semibold'
                          : 'bg-[var(--kora-elevated)] text-zinc-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <Avatar name={entry.displayName} avatarUrl={entry.avatarUrl} size="xs" />
                      <span>
                        {entry.displayName} {entry.isMe ? '(Sen)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="relative aspect-video w-full bg-black flex items-center justify-center">
              {focusedStream.mediaStream ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={focusedStream.isMe || deafened || streamMuted}
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-center px-6 py-10 space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--kora-secondary-soft)] border border-[var(--kora-secondary)]/35 flex items-center justify-center">
                    <Monitor className="w-6 h-6 text-[var(--kora-secondary)]" />
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {focusedStream.displayName} ekranını paylaşıyor
                  </div>
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Görüntü akışı bağlanıyor...
                  </p>
                </div>
              )}
            </div>

            <div className="px-4 py-2.5 bg-[var(--kora-header)] border-t border-[var(--kora-hairline)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {!focusedStream.isMe && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStreamMuted((v) => !v)}
                      aria-label={streamMuted ? 'Ekran sesini aç' : 'Ekran sesini kapat'}
                      className="p-1.5 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] text-zinc-200 transition-colors cursor-pointer"
                    >
                      {streamMuted || deafened ? (
                        <VolumeX className="w-4 h-4 text-rose-400" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[var(--kora-secondary)]" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={streamMuted ? 0 : streamVolume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setStreamVolume(val);
                        if (val > 0 && streamMuted) setStreamMuted(false);
                      }}
                      aria-label="Ekran paylaşımı ses seviyesi"
                      className="w-24 accent-[var(--kora-secondary)] cursor-pointer"
                    />
                  </div>
                )}
                {focusedStream.isMe && (
                  <span className="text-xs text-zinc-400">
                    Kendi ekran paylaşımını önizliyorsun
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {focusedStream.isMe && onStopStream && (
                  <button
                    type="button"
                    onClick={onStopStream}
                    className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <MonitorOff className="w-3.5 h-3.5" />
                    <span>Paylaşımı Durdur</span>
                  </button>
                )}

                {supportsPip && focusedStream.mediaStream && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePip()}
                    aria-label="Küçük Pencerede İzle (PiP)"
                    title="Küçük Pencerede İzle"
                    className="p-1.5 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-zinc-200 transition-colors cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label="Tam ekran"
                  title="Tam ekran"
                  className="p-1.5 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-zinc-200 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Discord-inspired Clean Participant Grid */}
        <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {participants.map((p) => {
            const isSpeaking = p.speaking && !p.muted && !p.deafened;
            const isMe = p.userId === currentUserId;
            const profile = directoryUsers.find((u) => u.id === p.userId);
            const bannerColor = profile?.bannerColor || '#171C28';
            const accentColor = profile?.accentColor || '#2EC486';

            return (
              <div
                key={p.userId}
                className={`relative rounded-2xl overflow-hidden border transition-all duration-150 bg-[var(--kora-surface)] ${
                  isSpeaking
                    ? 'border-[var(--kora-secondary)] ring-2 ring-[var(--kora-secondary)]/40 shadow-xl'
                    : p.isStreaming
                      ? 'border-[var(--kora-secondary)]/45'
                      : 'border-[var(--kora-hairline)] hover:border-white/20'
                }`}
              >
                {/* Participant Banner Header */}
                <div
                  className="h-20 relative"
                  style={{
                    backgroundColor: bannerColor,
                    backgroundImage: profile?.bannerUrl
                      ? `url(${profile.bannerUrl})`
                      : `linear-gradient(135deg, ${bannerColor} 0%, ${accentColor}30 100%)`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[var(--kora-surface)]/90 via-black/20 to-transparent"
                  />
                  <div className="absolute left-3 top-2.5 flex items-center gap-1.5">
                    {p.isStreaming && (
                      <button
                        type="button"
                        onClick={() => setFocusedBroadcasterId(p.userId)}
                        className="px-2 py-0.5 rounded-lg bg-[var(--kora-secondary)] text-[#041410] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shadow"
                      >
                        {p.streamSource === 'camera' ? (
                          <Camera className="w-3 h-3" />
                        ) : (
                          <Monitor className="w-3 h-3" />
                        )}
                        <span>{p.streamSource === 'camera' ? 'Kamera' : 'Ekran'}</span>
                      </button>
                    )}
                    {isSpeaking && (
                      <span className="px-2 py-0.5 rounded-lg bg-[var(--kora-secondary)] text-[#041410] text-[10px] font-bold inline-flex items-center gap-1 shadow">
                        <Radio className="w-3 h-3" />
                        <span>Konuşuyor</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Avatar & Identity */}
                <div className="px-4 pb-4 -mt-9 flex flex-col items-center text-center relative">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(p.userId)}
                    className={`rounded-2xl p-1 bg-[var(--kora-surface)] transition-transform hover:scale-105 cursor-pointer ${
                      isSpeaking ? 'ring-2 ring-[var(--kora-secondary)]' : ''
                    }`}
                  >
                    <Avatar name={p.displayName} avatarUrl={p.avatarUrl} size="xl" />
                  </button>

                  <div className="mt-2.5 min-w-0 w-full">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(p.userId)}
                      className="font-display text-sm font-bold text-white hover:text-[var(--kora-accent)] truncate max-w-full cursor-pointer"
                    >
                      {p.displayName} {isMe ? '(Sen)' : ''}
                    </button>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {p.isStreaming ? 'Ekran paylaşıyor' : `@${p.username}`}
                    </div>
                  </div>

                  {/* Audio status indicator */}
                  <div className="mt-3 pt-2.5 border-t border-[var(--kora-hairline)] w-full flex flex-col items-center gap-2 text-xs">
                    {p.serverMuted ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-300 font-semibold">
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Yetkili Susturması</span>
                      </span>
                    ) : p.deafened ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                        <HeadphoneOff className="w-3.5 h-3.5" />
                        <span>Kulaklık Kapalı</span>
                      </span>
                    ) : p.muted ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Mikrofon Kapalı</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          isSpeaking ? 'text-[var(--kora-secondary)]' : 'text-zinc-400'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>{isSpeaking ? 'Ses İletiliyor' : 'Mikrofon Açık'}</span>
                      </span>
                    )}

                    {!isMe && canModerateUser?.(p.userId) && (canMuteVoice || canKickVoice || canBanMembers) && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                        {canMuteVoice && onToggleParticipantMute && (
                          <button
                            type="button"
                            onClick={() => void onToggleParticipantMute(p.userId, !p.serverMuted)}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              p.serverMuted
                                ? 'bg-[var(--kora-secondary-soft)] border-[var(--kora-secondary)]/35 text-[var(--kora-secondary)]'
                                : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-zinc-200'
                            }`}
                          >
                            {p.serverMuted ? (
                              <Mic className="w-3 h-3" />
                            ) : (
                              <MicOff className="w-3 h-3 text-amber-300" />
                            )}
                            <span>{p.serverMuted ? 'Sesi Aç' : 'Sustur'}</span>
                          </button>
                        )}
                        {canKickVoice && onKickParticipant && (
                          <button
                            type="button"
                            onClick={() => void onKickParticipant(p.userId)}
                            className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <PhoneOff className="w-3 h-3" />
                            <span>Sesten At</span>
                          </button>
                        )}
                        {canBanMembers && onBanParticipant && (
                          <button
                            type="button"
                            onClick={() => onBanParticipant(p.userId)}
                            className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Yasakla</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Centered Clean Discord-Style Control Dock (Mobile Safe-Area Optimized, No Reaction Bar) */}
      <div className="px-3 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-[var(--kora-hairline)] bg-[var(--kora-header)] flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 shrink-0">
        {listenOnly && (
          <button
            type="button"
            onClick={onRetryMicrophone}
            className="px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl bg-[var(--kora-secondary)] hover:opacity-90 text-[#041410] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Mikrofon İzni Ver</span>
          </button>
        )}

        {(onOpenGoLive || onStopStream) && (
          <button
            type="button"
            data-testid="stage-go-live-btn"
            onClick={() => (isStreaming ? onStopStream?.() : onOpenGoLive?.())}
            className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
              isStreaming
                ? 'bg-rose-500 hover:bg-rose-400 text-white'
                : 'bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/40 text-white'
            }`}
          >
            {isStreaming ? (
              <MonitorOff className="w-4 h-4" />
            ) : (
              <MonitorUp className="w-4 h-4 text-[var(--kora-secondary)]" />
            )}
            <span className="hidden sm:inline">{isStreaming ? 'Paylaşımı Durdur' : 'Ekran Paylaş'}</span>
            <span className="sm:hidden">{isStreaming ? 'Durdur' : 'Ekran'}</span>
          </button>
        )}

        {onCycleNoiseSuppression && (
          <button
            type="button"
            data-testid="stage-noise-filter-btn"
            onClick={onCycleNoiseSuppression}
            title={`Arka plan gürültü filtresi: ${noiseProfile.label} (değiştirmek için dokun)`}
            className={`px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer border ${
              noiseSuppressionLevel === 'off'
                ? 'bg-[var(--kora-elevated)] text-zinc-400 border-[var(--kora-hairline)] hover:text-white'
                : 'bg-[var(--kora-secondary-soft)] text-[var(--kora-secondary)] border-[var(--kora-secondary)]/35 hover:opacity-90'
            }`}
          >
            <AudioLines className="w-4 h-4" />
            <span>Gürültü: {noiseProfile.shortLabel}</span>
          </button>
        )}

        {onToggleSelfMonitor && (
          <button
            type="button"
            data-testid="stage-self-monitor-btn"
            onClick={onToggleSelfMonitor}
            aria-pressed={selfMonitor}
            title="Kendi sesini canlı olarak kulaklıktan duy (geri bildirim kontrolü)"
            className={`px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
              selfMonitor
                ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.08] border border-[var(--kora-hairline)]'
            }`}
          >
            <Volume2 className={`w-4 h-4 ${selfMonitor ? '' : 'text-zinc-400'}`} />
            <span className="hidden sm:inline">{selfMonitor ? 'Sesimi Duy: Açık' : 'Sesimi Duy'}</span>
            <span className="sm:hidden">{selfMonitor ? 'Monitör: Açık' : 'Monitör'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={muted}
          title={
            serverMuted
              ? 'Yetkili tarafından seste susturuldunuz'
              : muted
                ? 'Mikrofonu Aç'
                : 'Mikrofonu Kapat'
          }
          className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
            serverMuted
              ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40 cursor-not-allowed'
              : muted
                ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 border border-rose-500/30'
                : 'bg-[var(--kora-elevated)] text-white hover:bg-white/[0.08] border border-[var(--kora-hairline)]'
          }`}
        >
          {muted || serverMuted ? (
            <MicOff className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4 text-[var(--kora-secondary)]" />
          )}
          <span className="hidden sm:inline">
            {serverMuted ? 'Yetkili Susturdu' : muted ? 'Mikrofon Kapalı' : 'Mikrofon Açık'}
          </span>
          <span className="sm:hidden">
            {serverMuted ? 'Susturuldu' : muted ? 'Kapalı' : 'Mikrofon'}
          </span>
          {!muted && !serverMuted && !deafened && (
            <span
              aria-hidden="true"
              className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden inline-block"
            >
              <span
                className="block h-full bg-[var(--kora-secondary)] transition-all duration-75"
                style={{ width: `${Math.min(100, Math.max(localMicLevel > 2 ? 10 : 0, localMicLevel))}%` }}
              />
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleDeafen}
          aria-pressed={deafened}
          className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer ${
            deafened
              ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 border border-rose-500/30'
              : 'bg-[var(--kora-elevated)] text-white hover:bg-white/[0.08] border border-[var(--kora-hairline)]'
          }`}
        >
          {deafened ? (
            <HeadphoneOff className="w-4 h-4" />
          ) : (
            <Headphones className="w-4 h-4 text-[var(--kora-accent)]" />
          )}
          <span className="hidden sm:inline">{deafened ? 'Kulaklık Kapalı' : 'Kulaklık Açık'}</span>
          <span className="sm:hidden">{deafened ? 'Sağır' : 'Kulaklık'}</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
          <span className="hidden sm:inline">Odadan Ayrıl</span>
          <span className="sm:hidden">Ayrıl</span>
        </button>
      </div>
    </div>
  );
}
