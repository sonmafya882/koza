import { useMemo, useState, type PointerEvent } from 'react';
import {
  AudioLines,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Film,
  HeadphoneOff,
  Headphones,
  Lock,
  Megaphone,
  MessagesSquare,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Plus,
  Search,
  Settings,
  Share2,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { t } from '../i18n/translations';
import type { ActiveVoiceChannelInfo } from '../hooks/useVoiceChat';
import type {
  AppLanguage,
  Channel,
  ChannelType,
  DmThread,
  FriendRelation,
  KoraColorPalette,
  PresenceStatus,
  ServerSummary,
  UserProfile,
  VoiceParticipant,
} from '../types/chat';
import {
  categorizeChannels,
  formatVoiceCapacityBadge,
  isVoiceChannelFull,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { FloatingProfileBar } from './FloatingProfileBar';
import { ServerRail } from './ServerRail';
import type { SettingsTabId } from './SettingsModal';

interface ChannelSidebarProps {
  currentUser: UserProfile;
  wsConnected: boolean;
  servers: ServerSummary[];
  activeMode: 'dm' | 'server';
  dmSubView?: 'friends' | 'thread';
  activeServer: ServerSummary | null;
  activeServerId: string | null;
  activeChannelId: string | null;
  activeDmThreadId: string | null;
  dmThreads: DmThread[];
  friends: FriendRelation[];
  directoryUsers: UserProfile[];
  voiceParticipantsByChannel: Record<string, VoiceParticipant[]>;
  activeVoiceChannel: ActiveVoiceChannelInfo | null;
  voiceMuted: boolean;
  voiceServerMuted?: boolean;
  voiceDeafened: boolean;
  voiceListenOnly: boolean;
  isStreaming?: boolean;
  canKickVoice?: boolean;
  canMuteVoice?: boolean;
  canModerateVoiceUser?: (serverId: string, targetUserId: string) => boolean;
  onKickFromVoice?: (serverId: string, userId: string) => Promise<void> | void;
  onToggleVoiceServerMute?: (
    serverId: string,
    userId: string,
    nextServerMuted: boolean,
  ) => Promise<void> | void;
  width?: number;
  isResizing?: boolean;
  hideServerRail?: boolean;
  canManageChannels?: boolean;
  selfMonitor?: boolean;
  localMicLevel?: number;
  onToggleSelfMonitor?: () => void;
  onResizeStart?: (e: PointerEvent<HTMLDivElement>) => void;
  onCollapsePanel?: () => void;
  onSelectDmHome: () => void;
  onSelectFriendsView: () => void;
  onSelectServer: (serverId: string) => void;
  onOpenServerModal: () => void;
  onOpenInviteModal: () => void;
  onOpenFriendsModal?: () => void;
  onSelectChannel: (channel: Channel) => void;
  onOpenChannelSettings?: (channel: Channel) => void;
  onJoinVoiceChannel: (channel: Channel) => void;
  onOpenVoiceStage?: () => void;
  onOpenGoLive?: () => void;
  onStopStream?: () => void;
  onWatchStream?: (channel: Channel) => void;
  onLeaveVoiceChannel: () => void;
  onToggleVoiceMute: () => void;
  onToggleVoiceDeafen: () => void;
  onSelectDmThread: (dmThreadId: string) => void;
  onStartDmWithUser: (userId: string) => void;
  onStartDmByUsername?: (username: string) => Promise<void> | void;
  onOpenCreateChannel: (defaultType?: ChannelType) => void;
  onOpenServerSettings?: (serverId: string) => void;
  onOpenQuickProfile?: () => void;
  onOpenSettingsModal: (tab?: SettingsTabId) => void;
  language?: AppLanguage;
  colorPalette?: KoraColorPalette;
  showFloatingQuickActions?: boolean;
  onSelectPalette?: (palette: KoraColorPalette) => void;
  onSelectLanguage?: (lang: AppLanguage) => void;
  onChangePresence?: (status: PresenceStatus) => Promise<void> | void;
}

export function ChannelSidebar({
  currentUser,
  wsConnected,
  servers,
  activeMode,
  dmSubView = 'thread',
  activeServer,
  activeServerId,
  activeChannelId,
  activeDmThreadId,
  dmThreads,
  friends,
  directoryUsers,
  voiceParticipantsByChannel,
  activeVoiceChannel,
  voiceMuted,
  voiceServerMuted = false,
  voiceDeafened,
  voiceListenOnly,
  isStreaming = false,
  canKickVoice = false,
  canMuteVoice = false,
  canModerateVoiceUser,
  onKickFromVoice,
  onToggleVoiceServerMute,
  width,
  isResizing = false,
  hideServerRail = false,
  canManageChannels = false,
  selfMonitor = false,
  localMicLevel = 0,
  onToggleSelfMonitor,
  onResizeStart,
  onCollapsePanel,
  onSelectDmHome,
  onSelectFriendsView,
  onSelectServer,
  onOpenServerModal,
  onOpenInviteModal,
  onOpenFriendsModal,
  onSelectChannel,
  onOpenChannelSettings,
  onJoinVoiceChannel,
  onOpenVoiceStage,
  onOpenGoLive,
  onStopStream,
  onWatchStream,
  onLeaveVoiceChannel,
  onToggleVoiceMute,
  onToggleVoiceDeafen,
  onSelectDmThread,
  onStartDmWithUser,
  onStartDmByUsername,
  onOpenCreateChannel,
  onOpenServerSettings,
  onOpenQuickProfile,
  onOpenSettingsModal,
  language = 'tr',
  colorPalette = 'cobalt',
  showFloatingQuickActions = true,
  onSelectPalette,
  onSelectLanguage,
  onChangePresence,
}: ChannelSidebarProps) {
  const [userFilter, setUserFilter] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [communityCatOpen, setCommunityCatOpen] = useState(true);
  const [textCatOpen, setTextCatOpen] = useState(true);
  const [mediaCatOpen, setMediaCatOpen] = useState(true);
  const [voiceCatOpen, setVoiceCatOpen] = useState(true);

  const {
    announcementChannels,
    pollChannels,
    forumChannels,
    textChannels,
    mediaChannels,
    voiceChannels,
  } = useMemo(
    () => categorizeChannels(activeServer?.channels ?? []),
    [activeServer?.channels],
  );

  const communityChannels = useMemo(
    () => [...announcementChannels, ...pollChannels, ...forumChannels],
    [announcementChannels, pollChannels, forumChannels],
  );

  const normalizedFilter = userFilter.trim().toLowerCase();
  const pendingIncomingCount = friends.filter(
    (f) => f.status === 'pending' && f.direction === 'incoming',
  ).length;
  const acceptedFriends = friends.filter(
    (f) =>
      f.status === 'accepted' &&
      (!normalizedFilter ||
        f.peer.displayName.toLowerCase().includes(normalizedFilter) ||
        f.peer.username.toLowerCase().includes(normalizedFilter)),
  );
  const filteredDmThreads = dmThreads.filter(
    (dm) =>
      !normalizedFilter ||
      dm.peer.displayName.toLowerCase().includes(normalizedFilter) ||
      dm.peer.username.toLowerCase().includes(normalizedFilter),
  );

  const renderChannelIcon = (ch: Channel, active: boolean) => {
    const baseClass = `w-4 h-4 shrink-0 ${
      active ? 'text-[var(--kora-accent)]' : 'text-zinc-500 group-hover:text-zinc-300'
    }`;
    if (ch.type === 'media') return <Film className={baseClass} />;
    if (ch.type === 'announcement') return <Megaphone className={baseClass} />;
    if (ch.type === 'poll') {
      return (
        <BarChart3
          className={`w-4 h-4 shrink-0 ${
            active ? 'text-[var(--kora-secondary)]' : 'text-zinc-500 group-hover:text-[var(--kora-secondary)]'
          }`}
        />
      );
    }
    if (ch.type === 'forum') {
      return (
        <MessagesSquare
          className={`w-4 h-4 shrink-0 ${
            active ? 'text-[var(--kora-accent)]' : 'text-zinc-500 group-hover:text-[var(--kora-accent)]'
          }`}
        />
      );
    }
    return <MessageSquareText className={baseClass} />;
  };

  const renderChannelRow = (ch: Channel) => {
    const active = ch.id === activeChannelId;
    return (
      <div
        key={ch.id}
        className={`group relative w-full rounded-xl flex items-center gap-1 transition-all duration-150 ${
          active
            ? 'bg-[var(--kora-accent-soft)] text-white font-semibold ring-1 ring-inset ring-[var(--kora-accent-ring)]'
            : 'text-zinc-400 hover:bg-white/[0.045] hover:text-zinc-100'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectChannel(ch)}
          className="flex-1 min-w-0 px-2.5 py-2 flex items-center gap-2.5 text-sm text-left cursor-pointer"
        >
          {renderChannelIcon(ch, active)}
          <span className="truncate flex-1">{ch.name}</span>
          {ch.readOnly && (
            <span title={t(language, 'readOnlyBadge')}>
              <Lock className="w-3 h-3 text-[var(--kora-accent)] shrink-0" />
            </span>
          )}
        </button>
        {canManageChannels && onOpenChannelSettings && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChannelSettings(ch);
            }}
            aria-label={`${ch.name} kanal ayarları`}
            title="Kanal Ayarları"
            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 mr-1.5 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-all shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const renderVoiceChannelRow = (ch: Channel) => {
    const isConnectedHere = activeVoiceChannel?.id === ch.id;
    const speakers = voiceParticipantsByChannel[ch.id] ?? [];
    const hasLiveStream = speakers.some((p) => p.isStreaming);
    const capacityBadge = formatVoiceCapacityBadge(speakers.length, ch.voiceLimit);
    const roomFull = isVoiceChannelFull(speakers.length, ch.voiceLimit, isConnectedHere);

    return (
      <div key={ch.id} className="space-y-1">
        <div
          className={`group relative w-full rounded-xl flex items-center gap-1 transition-colors ${
            isConnectedHere
              ? 'bg-[#2EC486]/15 text-[#7CE5B5] font-semibold'
              : roomFull
                ? 'text-zinc-500 hover:bg-rose-500/[0.06]'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
          }`}
        >
          <button
            type="button"
            onClick={() => (hasLiveStream && onWatchStream ? onWatchStream(ch) : onJoinVoiceChannel(ch))}
            aria-label={`Ses kanalına katıl: ${ch.name}`}
            title={roomFull ? `Oda dolu (${capacityBadge})` : undefined}
            className="flex-1 min-w-0 px-2.5 py-2 flex items-center gap-2.5 text-sm text-left cursor-pointer"
          >
            <AudioLines
              className={`w-4 h-4 shrink-0 ${
                isConnectedHere
                  ? 'text-[#2EC486]'
                  : roomFull
                    ? 'text-rose-400/70'
                    : 'text-zinc-500 group-hover:text-[#2EC486]'
              }`}
            />
            <span className="truncate flex-1">{ch.name}</span>
            {hasLiveStream && (
              <span className="px-1.5 py-0.5 rounded bg-[#2EC486]/20 border border-[#2EC486]/40 text-[#7CE5B5] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                <Monitor className="w-3 h-3" />
                <span>Ekran</span>
              </span>
            )}
            {roomFull && (
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-semibold shrink-0">
                Dolu
              </span>
            )}
            {capacityBadge && (
              <span
                className={`text-[11px] font-mono-nums shrink-0 ${
                  roomFull ? 'text-rose-300 font-semibold' : 'text-zinc-400'
                }`}
              >
                {capacityBadge}
              </span>
            )}
          </button>
          {canManageChannels && onOpenChannelSettings && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenChannelSettings(ch);
              }}
              aria-label={`${ch.name} kanal ayarları`}
              title="Kanal Ayarları"
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 mr-1.5 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-all shrink-0 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {speakers.length > 0 && (
          <div className="pl-4 pr-1 space-y-1">
            {speakers.map((p) => {
              const canMod =
                p.userId !== currentUser.id && Boolean(canModerateVoiceUser?.(ch.serverId, p.userId));
              return (
                <div
                  key={p.userId}
                  className="group/vp flex items-center gap-2 px-2 py-1 rounded-lg bg-white/[0.02] hover:bg-white/[0.04]"
                >
                  <div
                    className={`rounded-lg transition-shadow ${
                      p.speaking && !p.muted && !p.deafened ? 'ring-2 ring-[#2EC486]' : ''
                    }`}
                  >
                    <Avatar name={p.displayName} avatarUrl={p.avatarUrl} size="xs" />
                  </div>
                  <span
                    className={`text-xs truncate flex-1 ${
                      p.speaking && !p.muted && !p.deafened
                        ? 'text-[#7CE5B5] font-medium'
                        : 'text-zinc-300'
                    }`}
                  >
                    {p.displayName}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {p.isStreaming && (
                      <span
                        title="Ekran paylaşıyor"
                        className="px-1.5 py-0.5 rounded bg-[#2EC486]/15 border border-[#2EC486]/35 text-[9px] font-semibold text-[#7CE5B5] inline-flex items-center gap-0.5"
                      >
                        <Monitor className="w-2.5 h-2.5" />
                        <span>Ekran</span>
                      </span>
                    )}
                    {(p.muted || p.serverMuted) && (
                      <span title={p.serverMuted ? 'Yetkili tarafından susturuldu' : 'Mikrofon kapalı'}>
                        <MicOff
                          aria-label={p.serverMuted ? 'Yetkili tarafından susturuldu' : 'Mikrofon kapalı'}
                          className="w-3.5 h-3.5 text-rose-400"
                        />
                      </span>
                    )}
                    {p.deafened && (
                      <HeadphoneOff
                        aria-label="Kulaklık kapalı"
                        className="w-3.5 h-3.5 text-rose-400"
                      />
                    )}
                    {canMod && canMuteVoice && onToggleVoiceServerMute && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onToggleVoiceServerMute(ch.serverId, p.userId, !p.serverMuted);
                        }}
                        aria-label={
                          p.serverMuted
                            ? `${p.displayName} susturmasını kaldır`
                            : `${p.displayName} üyesini seste sustur`
                        }
                        title={p.serverMuted ? 'Susturmayı kaldır' : 'Seste sustur (Mute)'}
                        className="opacity-0 group-hover/vp:opacity-100 focus-visible:opacity-100 p-1 rounded text-zinc-400 hover:text-amber-300 hover:bg-white/10 transition-all cursor-pointer"
                      >
                        {p.serverMuted ? (
                          <Mic className="w-3 h-3 text-[#7CE5B5]" />
                        ) : (
                          <MicOff className="w-3 h-3" />
                        )}
                      </button>
                    )}
                    {canMod && canKickVoice && onKickFromVoice && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onKickFromVoice(ch.serverId, p.userId);
                        }}
                        aria-label={`${p.displayName} üyesini sesten at`}
                        title="Sesten At"
                        className="opacity-0 group-hover/vp:opacity-100 focus-visible:opacity-100 p-1 rounded text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15 transition-all cursor-pointer"
                      >
                        <PhoneOff className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label={activeMode === 'server' ? 'Sunucu Kanalları' : t(language, 'dmHeading')}
      style={width ? { width: `${width}px` } : undefined}
      className={`relative shrink-0 max-w-[calc(100vw-24px)] bg-[var(--kora-surface)] border-r border-[var(--kora-hairline)] flex flex-col h-full ${
        width ? '' : 'w-[296px]'
      }`}
    >
      {/* Top horizontal workspace switcher (hidden in Discord docked rail mode) */}
      {!hideServerRail && (
        <ServerRail
          servers={servers}
          activeMode={activeMode}
          activeServerId={activeServerId}
          onSelectDmHome={onSelectDmHome}
          onSelectServer={onSelectServer}
          onOpenServerModal={onOpenServerModal}
          onOpenServerSettings={onOpenServerSettings}
          onCollapsePanel={onCollapsePanel}
        />
      )}

      {/* Active Workspace Subheader */}
      {activeMode === 'server' && activeServer ? (
        <div className="px-3.5 py-2.5 border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--kora-header)]">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm font-bold text-white truncate tracking-tight">
              {activeServer.name}
            </h2>
            <div className="text-[10px] text-zinc-400 truncate">
              {activeServer.visibility === 'public'
                ? `${t(language, 'openCommunity')}${activeServer.memberLimit ? ` · ${activeServer.memberLimit}+` : ''}`
                : t(language, 'privateInviteOnly')}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onOpenServerSettings && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onOpenServerSettings(activeServer.id)}
                aria-label="Sunucu ayarları"
                title="Sunucu Ayarları ve Roller"
                className="p-1.5 rounded-lg bg-[var(--kora-elevated)] hover:bg-white/[0.1] border border-[var(--kora-hairline)] text-zinc-300 hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </motion.button>
            )}
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={onOpenInviteModal}
              aria-label={t(language, 'inviteLabel')}
              title={`${t(language, 'inviteLabel')} (${activeServer.inviteCode})`}
              className="px-2 py-1 rounded-lg bg-[var(--kora-accent-soft)] hover:bg-[var(--kora-accent)]/25 border border-[var(--kora-accent-ring)] text-[11px] font-semibold text-white flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="w-3 h-3 text-[var(--kora-accent)]" />
              <span>{t(language, 'inviteLabel')}</span>
            </motion.button>
          </div>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 border-b border-[var(--kora-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--kora-header)]">
          <h2 className="font-display text-sm font-bold text-white whitespace-nowrap tracking-tight">
            {t(language, 'dmHeading')}
          </h2>
          <button
            type="button"
            onClick={onSelectFriendsView}
            aria-label={t(language, 'friendsAndRequests')}
            aria-pressed={dmSubView === 'friends'}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              dmSubView === 'friends'
                ? 'bg-[var(--kora-secondary)] text-[#041410] border-transparent'
                : 'bg-[var(--kora-secondary-soft)] hover:opacity-90 border-[var(--kora-hairline)] text-white'
            }`}
          >
            <UserPlus className="w-3 h-3 shrink-0" />
            <span>{t(language, 'friendsLabel')}</span>
            {pendingIncomingCount > 0 && (
              <span className="font-mono-nums text-[11px] font-bold">
                ({pendingIncomingCount})
              </span>
            )}
          </button>
        </div>
      )}

      {/* Middle rooms / DM list */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {activeMode === 'server' && activeServer ? (
          <div className="space-y-5">
            {/* Announcements, Polls & Forums */}
            <div>
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => setCommunityCatOpen((v) => !v)}
                  aria-expanded={communityCatOpen}
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {communityCatOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>{t(language, 'catCommunity')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreateChannel('announcement')}
                  aria-label="Yeni duyuru, anket veya forum kanalı oluştur"
                  title="Duyuru, anket veya forum ekle"
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-[var(--kora-accent)] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {communityCatOpen && (
                <div className="space-y-0.5">
                  {communityChannels.map(renderChannelRow)}
                  {communityChannels.length === 0 && (
                    <p className="px-2.5 py-1 text-xs text-zinc-500">
                      {t(language, 'emptyCommunityChannels')}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Text Channels */}
            <div>
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => setTextCatOpen((v) => !v)}
                  aria-expanded={textCatOpen}
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {textCatOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>{t(language, 'catText')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreateChannel('text')}
                  aria-label="Yeni kanal oluştur"
                  title="Yeni kanal oluştur"
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-[var(--kora-accent)] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {textCatOpen && (
                <div className="space-y-0.5">
                  {textChannels.map(renderChannelRow)}
                  {textChannels.length === 0 && (
                    <p className="px-2.5 py-1 text-xs text-zinc-500">{t(language, 'emptyTextChannels')}</p>
                  )}
                </div>
              )}
            </div>

            {/* Media Channels */}
            <div>
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => setMediaCatOpen((v) => !v)}
                  aria-expanded={mediaCatOpen}
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {mediaCatOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>{t(language, 'catMedia')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreateChannel('media')}
                  aria-label="Yeni medya kanalı oluştur"
                  title="Yeni medya kanalı oluştur"
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-[var(--kora-accent)] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {mediaCatOpen && (
                <div className="space-y-0.5">
                  {mediaChannels.map(renderChannelRow)}
                  {mediaChannels.length === 0 && (
                    <p className="px-2.5 py-1 text-xs text-zinc-500">{t(language, 'emptyMediaChannels')}</p>
                  )}
                </div>
              )}
            </div>

            {/* Voice Channels */}
            <div>
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => setVoiceCatOpen((v) => !v)}
                  aria-expanded={voiceCatOpen}
                  className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {voiceCatOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>{t(language, 'catVoice')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreateChannel('voice')}
                  aria-label="Yeni ses kanalı oluştur"
                  title="Yeni ses kanalı oluştur"
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-[var(--kora-secondary)] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {voiceCatOpen && (
                <div className="space-y-1">
                  {voiceChannels.map(renderVoiceChannelRow)}
                  {voiceChannels.length === 0 && (
                    <p className="px-2.5 py-1 text-xs text-zinc-500">
                      {t(language, 'emptyVoiceChannels')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search DM or lookup @username */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userFilter}
                  onChange={(e) => {
                    setUserFilter(e.target.value);
                    setLookupError(null);
                  }}
                  aria-label={t(language, 'searchDmPlaceholder')}
                  placeholder={t(language, 'searchDmPlaceholder')}
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--kora-canvas)] border border-[var(--kora-hairline)] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kora-accent)]"
                />
              </div>
              {onStartDmByUsername && userFilter.trim().replace(/^@/, '').length >= 3 && (
                <button
                  type="button"
                  disabled={lookupBusy}
                  onClick={async () => {
                    const handle = userFilter.trim().replace(/^@/, '');
                    setLookupError(null);
                    setLookupBusy(true);
                    try {
                      await onStartDmByUsername(handle);
                      setUserFilter('');
                    } catch (err) {
                      setLookupError(
                        err instanceof Error ? err.message : 'Kullanıcı bulunamadı.',
                      );
                    } finally {
                      setLookupBusy(false);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-[var(--kora-elevated)] hover:bg-white/[0.08] border border-[var(--kora-hairline)] text-[11px] font-semibold text-[var(--kora-accent)] transition-all active:scale-[0.97]"
                >
                  {lookupBusy
                    ? '...'
                    : `@${userFilter.trim().replace(/^@/, '')} · DM`}
                </button>
              )}
              {lookupError && <p className="text-[11px] text-rose-400 px-1">{lookupError}</p>}
            </div>

            {/* Friends Hub shortcut */}
            <button
              type="button"
              onClick={onSelectFriendsView}
              className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                dmSubView === 'friends'
                  ? 'bg-[var(--kora-secondary-soft)] text-white border border-[var(--kora-secondary)]/40'
                  : 'bg-[var(--kora-canvas)] text-zinc-200 border border-[var(--kora-hairline)] hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--kora-secondary)]" />
                <span>{t(language, 'friendsAndRequests')}</span>
              </span>
              {pendingIncomingCount > 0 && (
                <span className="font-mono-nums text-[11px] text-[var(--kora-secondary)]">
                  {pendingIncomingCount}
                </span>
              )}
            </button>

            {/* Friends quick list */}
            <div>
              <div className="px-1.5 mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                  <span>{t(language, 'friendsLabel')} ({acceptedFriends.length})</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenFriendsModal ?? onSelectFriendsView}
                  className="text-[11px] font-medium text-[var(--kora-secondary)] hover:underline"
                >
                  {t(language, 'addFriend')}
                </button>
              </div>
              {acceptedFriends.length === 0 ? (
                <button
                  type="button"
                  onClick={onSelectFriendsView}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--kora-canvas)] border border-dashed border-white/12 hover:border-[var(--kora-secondary)]/50 text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[var(--kora-secondary)]" />
                  <span>{t(language, 'addFriend')}</span>
                </button>
              ) : (
                <div className="space-y-1">
                  {acceptedFriends.slice(0, 8).map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onStartDmWithUser(rel.peer.id)}
                      className="w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 text-left text-zinc-200 hover:bg-white/[0.04] transition-colors"
                    >
                      <Avatar
                        name={rel.peer.displayName}
                        avatarUrl={rel.peer.avatarUrl}
                        size="sm"
                        online={rel.peer.online}
                        presenceStatus={rel.peer.presenceStatus}
                        showPresence
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{rel.peer.displayName}</div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {rel.peer.customStatus ? rel.peer.customStatus : `@${rel.peer.username}`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredDmThreads.length > 0 && (
              <div>
                <div className="px-1.5 mb-1.5 text-xs font-medium text-zinc-400">{t(language, 'directChats')}</div>
                <div className="space-y-1">
                  {filteredDmThreads.map((dm) => {
                    const active = dm.id === activeDmThreadId;
                    return (
                      <button
                        key={dm.id}
                        type="button"
                        onClick={() => onSelectDmThread(dm.id)}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                          active
                            ? 'bg-[var(--kora-accent-soft)] text-white ring-1 ring-inset ring-[var(--kora-accent-ring)]'
                            : 'text-zinc-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        <Avatar
                          name={dm.peer.displayName}
                          avatarUrl={dm.peer.avatarUrl}
                          size="sm"
                          online={dm.peer.online}
                          presenceStatus={dm.peer.presenceStatus}
                          showPresence
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{dm.peer.displayName}</div>
                          <div className="text-xs text-zinc-400 truncate">
                            {dm.lastMessage
                              ? dm.lastMessage.content || 'Medya / GIF / Davet gönderildi'
                              : `@${dm.peer.username}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Active Voice Studio Dock */}
      {activeVoiceChannel && (
        <div className="mx-2.5 mb-2.5 p-3 rounded-2xl bg-[var(--kora-canvas)] border border-[var(--kora-secondary)]/30 space-y-2.5 shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenVoiceStage}
              className="min-w-0 flex-1 text-left group/stage focus:outline-none"
              title="Sesli oda arayüzünü aç"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--kora-secondary)] group-hover/stage:opacity-85 transition-opacity">
                <AudioLines className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t(language, 'floatingConnectedVoice')}</span>
              </div>
              <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                {activeVoiceChannel.name} · {activeVoiceChannel.serverName}
              </div>
              {voiceListenOnly && (
                <div className="text-[10px] text-amber-300 mt-0.5">Dinleme modu</div>
              )}
            </button>

            <button
              type="button"
              onClick={onLeaveVoiceChannel}
              aria-label="Ses kanalından ayrıl"
              title="Ses kanalından ayrıl"
              className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 hover:text-rose-200 transition-colors shrink-0"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onToggleVoiceMute}
              aria-pressed={voiceMuted}
              title={
                voiceServerMuted
                  ? 'Yetkili tarafından seste susturuldunuz'
                  : voiceMuted
                    ? 'Mikrofonu Aç'
                    : 'Mikrofonu Kapat'
              }
              className={`py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                voiceServerMuted
                  ? 'bg-rose-500/25 text-rose-200 cursor-not-allowed'
                  : voiceMuted
                    ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                    : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.1]'
              }`}
            >
              {voiceMuted || voiceServerMuted ? (
                <MicOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Mic className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{voiceServerMuted ? 'Susturuldu' : voiceMuted ? 'Sessiz' : 'Mikrofon'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleVoiceDeafen}
              aria-pressed={voiceDeafened}
              title={voiceDeafened ? 'Kulaklığı Aç' : 'Kulaklığı Kapat'}
              className={`py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                voiceDeafened
                  ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                  : 'bg-[var(--kora-elevated)] text-zinc-200 hover:bg-white/[0.1]'
              }`}
            >
              {voiceDeafened ? (
                <HeadphoneOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Headphones className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{voiceDeafened ? 'Sağır' : 'Kulaklık'}</span>
            </button>
          </div>

          {onToggleSelfMonitor && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onToggleSelfMonitor}
                  aria-pressed={selfMonitor}
                  data-testid="sidebar-self-monitor-btn"
                  title="Kendi sesini kulaklıktan canlı duy"
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    selfMonitor
                      ? 'bg-[var(--kora-accent)] text-[var(--kora-accent-fg)]'
                      : 'bg-[var(--kora-elevated)] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{selfMonitor ? 'Sesimi Duy: Açık' : 'Sesimi Duy'}</span>
                </button>
              </div>
              <div
                aria-label="Mikrofon seviyesi"
                className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-[var(--kora-secondary)] transition-all duration-75"
                  style={{ width: `${Math.min(100, Math.max(0, localMicLevel))}%` }}
                />
              </div>
            </div>
          )}

          {(onOpenGoLive || onStopStream) && (
            <button
              type="button"
              data-testid="sidebar-go-live-btn"
              onClick={() => (isStreaming ? onStopStream?.() : onOpenGoLive?.())}
              className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                isStreaming
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-[var(--kora-secondary-soft)] hover:opacity-90 border border-[var(--kora-secondary)]/35 text-white'
              }`}
            >
              {isStreaming ? (
                <MonitorOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <MonitorUp className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isStreaming ? 'Paylaşımı Durdur' : 'Ekran Paylaş'}</span>
            </button>
          )}
        </div>
      )}

      {/* Sleek Modern Floating Profile & Settings Dock */}
      <FloatingProfileBar
        currentUser={currentUser}
        wsConnected={wsConnected}
        language={language}
        colorPalette={colorPalette}
        showQuickActions={showFloatingQuickActions}
        variant="sidebar-dock"
        inVoice={Boolean(activeVoiceChannel)}
        voiceMuted={voiceMuted}
        voiceDeafened={voiceDeafened}
        onToggleVoiceMute={onToggleVoiceMute}
        onToggleVoiceDeafen={onToggleVoiceDeafen}
        onSelectPalette={(pal) => onSelectPalette?.(pal)}
        onSelectLanguage={(lang) => onSelectLanguage?.(lang)}
        onChangePresence={onChangePresence}
        onOpenQuickProfile={onOpenQuickProfile}
        onOpenSettingsModal={onOpenSettingsModal}
      />

      {onResizeStart && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kanal panelini yeniden boyutlandır veya sola çekip gizle"
          title="Genişliği ayarlayın veya sola çekip gizleyin"
          onPointerDown={onResizeStart}
          style={{ touchAction: 'none' }}
          className="hidden md:block absolute top-0 -right-1.5 w-3 h-full cursor-col-resize z-20 group"
        >
          <span
            aria-hidden="true"
            className={`block w-0.5 h-full mx-auto transition-colors ${
              isResizing ? 'bg-[var(--kora-accent)]' : 'bg-transparent group-hover:bg-[var(--kora-accent)]/80'
            }`}
          />
        </div>
      )}
    </aside>
  );
}
