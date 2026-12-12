import {
  ArrowLeft,
  AudioLines,
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Settings,
  Users,
  Volume2,
} from 'lucide-react';
import type { ActiveVoiceChannelInfo, VoiceConnectionState, VoiceTransportMode } from '../hooks/useVoiceChat';
import type { UserProfile, VoiceParticipant } from '../types/chat';
import { Avatar } from './Avatar';

export interface VoiceFloatingReaction {
  id: string;
  userId: string;
  emoji: string;
  createdAt: number;
}

interface VoiceStageViewProps {
  channel: ActiveVoiceChannelInfo;
  participants: VoiceParticipant[];
  currentUserId: string;
  muted: boolean;
  deafened: boolean;
  listenOnly: boolean;
  inputMode: 'vad' | 'ptt';
  pttKey: string;
  pttActive: boolean;
  connectionState: VoiceConnectionState;
  transportMode: VoiceTransportMode;
  audioPlaybackBlocked: boolean;
  reactions: VoiceFloatingReaction[];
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
  deafened,
  listenOnly,
  inputMode,
  pttKey,
  pttActive,
  connectionState,
  transportMode,
  audioPlaybackBlocked,
  reactions,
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
  const statusText =
    connectionState === 'reconnecting'
      ? 'Yeniden bağlanıyor...'
      : connectionState === 'connecting'
        ? 'Bağlantı kuruluyor...'
        : transportMode === 'relay'
          ? 'Bağlı · Ses Aktarımı'
          : 'Bağlı · Doğrudan P2P';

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
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#7CE5B5] mt-0.5">
              <span>{statusText}</span>
              <span className="text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-zinc-300 font-mono-nums">
                <Users className="w-3 h-3 text-[#2EC486]" />
                {participants.length} katılımcı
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

      {/* Participant Stage Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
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
                    <div className="text-[11px] text-zinc-400 truncate">@{p.username}</div>
                  </div>

                  {/* Audio status footer */}
                  <div className="mt-3 pt-2.5 border-t border-white/[0.06] w-full flex items-center justify-center gap-2 text-xs">
                    {p.deafened ? (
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

        {/* Core Audio Controls */}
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

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-colors ${
              muted
                ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 border border-rose-500/30'
                : 'bg-[#1C2029] text-white hover:bg-[#252A36] border border-white/10'
            }`}
          >
            {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#2EC486]" />}
            <span>{muted ? 'Mikrofon Kapalı' : 'Mikrofon Açık'}</span>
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
