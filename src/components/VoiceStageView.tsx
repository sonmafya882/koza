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
import type { StreamSource, UserProfile, VoiceParticipant } from '../types/chat';
import { formatStreamDuration } from '../utils/chatLogic';
import { Avatar } from './Avatar';

export interface VoiceFloatingReaction {
  id: string;
  userId: string;
  emoji: string;
  createdAt: number;
}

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
  transportMode: VoiceTransportMode;
  audioPlaybackBlocked: boolean;
  reactions: VoiceFloatingReaction[];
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
  localMicLevel?: number;
  onToggleSelfMonitor?: () => void;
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
  onSendReaction: (emoji: string) => void;
  onOpenProfile: (userId: string) => void;
  directoryUsers: UserProfile[];
}

const STAGE_REACTIONS = ['👏', '🔥', '❤️', '😂', '🎉'];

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
  transportMode,
  audioPlaybackBlocked,
  reactions,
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
  localMicLevel = 0,
  onToggleSelfMonitor,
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
  onSendReaction,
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
        ? 'Bağlantı kuruluyor...'
        : transportMode === 'relay'
          ? 'Bağlı · Ses Aktarımı'
          : 'Bağlı · Doğrudan P2P';

  const supportsPip =
    typeof document !== 'undefined' &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  return (
    <div
      data-testid="voice-stage-view"
      className="flex-1 flex flex-col min-h-0 bg-gradient-to-b from-[#11161C] via-[#0E1116] to-[#0B0D11]"
    >
      {/* Top Studio Stage Header */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] bg-[#12151B]/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#2EC486]/15 border border-[#2EC486]/35 flex items-center justify-center shrink-0">
            <AudioLines className="w-4 h-4 text-[#2EC486]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {channel.name}
              </h2>
              <span className="text-zinc-500 text-xs" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-zinc-400 truncate">{channel.serverName}</span>
              {activeStreams.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#2EC486]/20 border border-[#2EC486]/40 text-[#7CE5B5] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                  <Monitor className="w-3 h-3" />
                  <span>Ekran Paylaşımı</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#7CE5B5] mt-0.5">
              <span>{statusText}</span>
              <span className="text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-300 font-mono-nums">
                <Users className="w-3 h-3 text-[#2EC486]" />
                {channel.voiceLimit
                  ? `${participants.length} / ${channel.voiceLimit} katılımcı`
                  : `${participants.length} katılımcı`}
              </span>
              {inputMode === 'ptt' && (
                <>
                  <span className="text-zinc-600" aria-hidden="true">
                    ·
                  </span>
                  <span className={pttActive ? 'text-[#2EC486] font-semibold' : 'text-amber-300'}>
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
              className="px-3 py-1.5 rounded-xl bg-[#E8A33D] hover:bg-[#F2B452] text-[#0C0D10] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Sesi Etkinleştir</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="px-3 py-1.5 rounded-xl bg-[#1A1D24] hover:bg-[#232732] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Settings className="w-3.5 h-3.5 text-[#E8A33D]" />
            <span>Ses Ayarları</span>
          </button>
          <button
            type="button"
            onClick={onBackToChat}
            className="px-3 py-1.5 rounded-xl bg-[#1A1D24] hover:bg-[#232732] border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#2EC486]" />
            <span>Sohbete Dön</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Stage Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        {voiceNotice && (
          <div
            role="status"
            className="max-w-5xl mx-auto px-4 py-2.5 rounded-xl bg-[#E8A33D]/15 border border-[#E8A33D]/35 text-xs text-[#F8D082] flex items-center justify-between gap-3"
          >
            <span>{voiceNotice}</span>
            {onDismissVoiceNotice && (
              <button
                type="button"
                onClick={onDismissVoiceNotice}
                aria-label="Ses bildirimini kapat"
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white shrink-0"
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
                className="p-1 rounded-lg hover:bg-white/10 text-rose-200 shrink-0"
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
            className="max-w-5xl mx-auto rounded-2xl overflow-hidden border border-[#2EC486]/35 bg-[#0A0C10] shadow-2xl"
          >
            {/* Viewer Top Bar */}
            <div className="px-4 py-2.5 bg-[#12151C] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2 py-0.5 rounded bg-[#2EC486]/20 border border-[#2EC486]/40 text-[#7CE5B5] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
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
                <span className="text-xs text-zinc-400 truncate">
                  {focusedStream.streamSource === 'camera'
                    ? 'kamerasını paylaşıyor'
                    : 'ekranını paylaşıyor'}
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-zinc-300 shrink-0">
                {focusedStream.startedAt && (
                  <span className="font-mono-nums text-[#7CE5B5] font-semibold">
                    {formatStreamDuration(focusedStream.startedAt, nowMs)}
                  </span>
                )}
              </div>
            </div>

            {/* Multiple Screen Shares Switcher */}
            {activeStreams.length > 1 && (
              <div className="px-3 py-2 bg-[#0E1117] border-b border-white/[0.06] flex items-center gap-2 overflow-x-auto">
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
                          ? 'bg-[#2EC486] text-[#07140E] font-semibold'
                          : 'bg-[#191D26] text-zinc-300 hover:bg-[#232834]'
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

            {/* 16:9 Screen Video Area */}
            <div className="relative aspect-video w-full bg-[#06070A] flex items-center justify-center">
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
                  <div className="w-12 h-12 rounded-2xl bg-[#2EC486]/15 border border-[#2EC486]/35 flex items-center justify-center">
                    <Monitor className="w-6 h-6 text-[#2EC486]" />
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {focusedStream.displayName} ekranını paylaşıyor
                  </div>
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Görüntü akışı bağlanıyor... Sesli oda bağlantısı tamamlandığında ekran burada görünecek.
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Control Strip */}
            <div className="px-4 py-2.5 bg-[#12151C] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {!focusedStream.isMe && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStreamMuted((v) => !v)}
                      aria-label={streamMuted ? 'Ekran sesini aç' : 'Ekran sesini kapat'}
                      className="p-1.5 rounded-lg bg-[#1C2029] hover:bg-[#252A36] text-zinc-200 transition-colors cursor-pointer"
                    >
                      {streamMuted || deafened ? (
                        <VolumeX className="w-4 h-4 text-rose-400" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#2EC486]" />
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
                      className="w-24 accent-[#2EC486] cursor-pointer"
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
                    className="p-1.5 rounded-lg bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-zinc-200 transition-colors cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label="Tam ekran"
                  title="Tam ekran"
                  className="p-1.5 rounded-lg bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-zinc-200 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Participant Stage Grid */}
        <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {participants.map((p) => {
            const isSpeaking = p.speaking && !p.muted && !p.deafened;
            const isMe = p.userId === currentUserId;
            const profile = directoryUsers.find((u) => u.id === p.userId);
            const bannerColor = profile?.bannerColor || '#1A212C';
            const accentColor = profile?.accentColor || '#2EC486';
            const latestReaction = [...reactions]
              .reverse()
              .find((r) => r.userId === p.userId);

            return (
              <div
                key={p.userId}
                className={`relative rounded-2xl overflow-hidden border transition-all duration-150 bg-[#14171D] ${
                  isSpeaking
                    ? 'border-[#2EC486] ring-2 ring-[#2EC486]/35 shadow-lg shadow-[#2EC486]/10'
                    : p.isStreaming
                      ? 'border-[#2EC486]/45'
                      : 'border-white/[0.08] hover:border-white/15'
                }`}
              >
                {/* Top subtle gradient banner */}
                <div
                  className="h-16 relative"
                  style={{
                    backgroundColor: bannerColor,
                    backgroundImage: profile?.bannerUrl
                      ? `url(${profile.bannerUrl})`
                      : `linear-gradient(135deg, ${bannerColor} 0%, ${accentColor}2A 100%)`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                >
                  {latestReaction && (
                    <div
                      key={latestReaction.id}
                      className="absolute right-3 top-2.5 px-2.5 py-1 rounded-xl bg-black/75 border border-white/15 text-lg animate-bounce"
                    >
                      {latestReaction.emoji}
                    </div>
                  )}
                  <div className="absolute left-3 top-2.5 flex items-center gap-1.5">
                    {p.isStreaming && (
                      <button
                        type="button"
                        onClick={() => setFocusedBroadcasterId(p.userId)}
                        className="px-2 py-0.5 rounded-lg bg-[#2EC486] text-[#07140E] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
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
                      <span className="px-2 py-0.5 rounded-lg bg-[#2EC486] text-[#07140E] text-[10px] font-bold inline-flex items-center gap-1">
                        <Radio className="w-3 h-3" />
                        <span>Konuşuyor</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="px-4 pb-4 -mt-8 flex flex-col items-center text-center relative">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(p.userId)}
                    className={`rounded-2xl p-1 bg-[#14171D] transition-transform hover:scale-105 ${
                      isSpeaking ? 'ring-2 ring-[#2EC486]' : ''
                    }`}
                  >
                    <Avatar name={p.displayName} avatarUrl={p.avatarUrl} size="xl" />
                  </button>

                  <div className="mt-2.5 min-w-0 w-full">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(p.userId)}
                      className="font-display text-sm font-bold text-white hover:text-[#F8D082] truncate max-w-full"
                    >
                      {p.displayName} {isMe ? '(Sen)' : ''}
                    </button>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {p.isStreaming ? 'Ekran paylaşıyor' : `@${p.username}`}
                    </div>
                  </div>

                  {/* Audio status footer */}
                  <div className="mt-3 pt-2.5 border-t border-white/[0.06] w-full flex flex-col items-center gap-2 text-xs">
                    {p.serverMuted ? (
                      <span className="inline-flex items-center gap-1 text-rose-300 font-semibold">
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Yetkili Susturması</span>
                      </span>
                    ) : p.deafened ? (
                      <span className="inline-flex items-center gap-1 text-rose-300 font-medium">
                        <HeadphoneOff className="w-3.5 h-3.5" />
                        <span>Kulaklık Kapalı</span>
                      </span>
                    ) : p.muted ? (
                      <span className="inline-flex items-center gap-1 text-rose-300 font-medium">
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Mikrofon Kapalı</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isSpeaking ? 'text-[#2EC486]' : 'text-zinc-400'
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
                                ? 'bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border-[#2EC486]/35 text-[#7CE5B5]'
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

      {/* Bottom Studio Control Deck */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-white/[0.08] bg-[#101318] flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Live Voice Reactions */}
        <div className="flex items-center gap-1.5">
          <span className="hidden md:inline text-[11px] text-zinc-400 mr-1">Tepki:</span>
          {STAGE_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              aria-label={`Ses odasında tepki gönder: ${emoji}`}
              className="w-9 h-9 rounded-xl bg-[#181B22] hover:bg-[#232833] border border-white/[0.07] text-base flex items-center justify-center transition-transform hover:scale-110"
            >
              {emoji}
            </button>
          ))}
        </div>

        {/* Core Audio & Screen Share Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {listenOnly && (
            <button
              type="button"
              onClick={onRetryMicrophone}
              className="px-3.5 py-2 rounded-xl bg-[#2EC486] hover:bg-[#38D493] text-[#08120E] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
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
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                isStreaming
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-[#2EC486]/15 hover:bg-[#2EC486]/25 border border-[#2EC486]/40 text-[#7CE5B5]'
              }`}
            >
              {isStreaming ? (
                <MonitorOff className="w-4 h-4" />
              ) : (
                <MonitorUp className="w-4 h-4 text-[#2EC486]" />
              )}
              <span>{isStreaming ? 'Paylaşımı Durdur' : 'Ekran Paylaş'}</span>
            </button>
          )}

          {onToggleSelfMonitor && (
            <button
              type="button"
              data-testid="stage-self-monitor-btn"
              onClick={onToggleSelfMonitor}
              aria-pressed={selfMonitor}
              title="Kendi sesini canlı olarak kulaklıktan duy (geri bildirim kontrolü)"
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                selfMonitor
                  ? 'bg-[#E8A33D]/20 text-[#F5C56B] border border-[#E8A33D]/45'
                  : 'bg-[#1C2029] text-zinc-200 hover:bg-[#252A36] border border-white/10'
              }`}
            >
              <Volume2 className={`w-4 h-4 ${selfMonitor ? 'text-[#E8A33D]' : 'text-zinc-400'}`} />
              <span>{selfMonitor ? 'Sesimi Duy: Açık' : 'Sesimi Duy'}</span>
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
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors ${
              serverMuted
                ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40 cursor-not-allowed'
                : muted
                  ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 border border-rose-500/30'
                  : 'bg-[#1C2029] text-white hover:bg-[#252A36] border border-white/10'
            }`}
          >
            {muted || serverMuted ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4 text-[#2EC486]" />
            )}
            <span>
              {serverMuted ? 'Yetkili Susturdu' : muted ? 'Mikrofon Kapalı' : 'Mikrofon Açık'}
            </span>
            {!muted && !serverMuted && !deafened && (
              <span
                aria-hidden="true"
                className="w-10 h-1.5 rounded-full bg-white/10 overflow-hidden inline-block"
              >
                <span
                  className="block h-full bg-[#2EC486] transition-all duration-75"
                  style={{ width: `${Math.min(100, Math.max(8, localMicLevel))}%` }}
                />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleDeafen}
            aria-pressed={deafened}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors ${
              deafened
                ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 border border-rose-500/30'
                : 'bg-[#1C2029] text-white hover:bg-[#252A36] border border-white/10'
            }`}
          >
            {deafened ? (
              <HeadphoneOff className="w-4 h-4" />
            ) : (
              <Headphones className="w-4 h-4 text-[#E8A33D]" />
            )}
            <span>{deafened ? 'Kulaklık Kapalı' : 'Kulaklık Açık'}</span>
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Odadan Ayrıl</span>
          </button>
        </div>
      </div>
    </div>
  );
}
